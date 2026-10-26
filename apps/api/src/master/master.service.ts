import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { DatabaseService } from '../database.service';
import { securityLock } from '../iam/auth.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { Kind, permissionPrefix, listSchema, customerCreate, customerUpdate, supplierCreate, supplierUpdate, productCreate, productUpdate, statusSchema, reviewSchema } from './validation';
import { validateAttachment } from './file-validation';

const department = { department: { select: { id: true, name: true } } } as const;
const fileSelect = { id: true, originalName: true, mimeType: true, size: true, sha256: true, createdAt: true, uploadedById: true, productVersionId: true } as const;
type Tx = Prisma.TransactionClient;

@Injectable()
export class MasterService {
  constructor(private readonly db: DatabaseService) {}
  private async run<T>(req: AuthRequest, kind: Kind, action: 'read' | 'write' | 'review', fn: (tx: Tx, actor: Principal) => Promise<T>) {
    try {
      return await this.db.$transaction(async tx => {
        await securityLock(tx);
        const actor = await tx.user.findUnique({ where: { id: req.principal!.id }, include: userInclude });
        const session = await tx.session.findUnique({ where: { id: req.sessionId! } });
        if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.expiresAt <= new Date()) throw new UnauthorizedException('会话已失效');
        if (actor.mustChangePassword || !scopeFor(actor, `${permissionPrefix[kind]}.${action}`)) throw new ForbiddenException('没有此档案操作权限');
        return fn(tx, actor);
      }, { timeout: 15000 });
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException) await this.db.auditLog.create({ data: { actorId: req.principal?.id, action: 'master.access.denied', outcome: 'DENIED', ip: req.ip, details: { kind, action } } });
      throw error;
    }
  }
  private where(actor: Principal, kind: Kind, action = 'read') {
    const scope = scopeFor(actor, `${permissionPrefix[kind]}.${action}`);
    if (!scope) throw new ForbiddenException('没有此档案操作权限');
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id };
  }
  private async entity(tx: Tx, actor: Principal, kind: Kind, id: string, action = 'read') {
    const where = { id, ...this.where(actor, kind, action) };
    const row = kind === 'customers' ? await tx.customer.findFirst({ where, include: department })
      : kind === 'suppliers' ? await tx.supplier.findFirst({ where, include: department }) : await tx.product.findFirst({ where, include: department });
    if (!row) throw new NotFoundException('档案不存在或无权访问');
    return row;
  }
  private async log(tx: Tx, req: AuthRequest, kind: Kind, id: string, action: string, details?: Prisma.InputJsonObject) {
    await tx.auditLog.create({ data: { actorId: req.principal!.id, action: `${permissionPrefix[kind]}.${action}`, targetId: id, outcome: 'SUCCESS', ip: req.ip, details } });
  }
  list(req: AuthRequest, kind: Kind, query: unknown) {
    const input = listSchema.parse(query);
    return this.run(req, kind, 'read', async (tx, actor) => {
      const common = { ...this.where(actor, kind), ...(input.active === undefined ? {} : { active: input.active === 'true' }) };
      const paging = { skip: (input.page - 1) * input.pageSize, take: input.pageSize, orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }], include: department };
      const search = (key: 'code' | 'sku') => input.q ? { OR: [{ name: { contains: input.q, mode: 'insensitive' as const } }, { [key]: { contains: input.q, mode: 'insensitive' as const } }] } : {};
      let items, total;
      if (kind === 'customers') {
        if (input.category || input.reviewStatus || input.productionMode || input.businessType) throw new ConflictException('客户不支持此筛选条件');
        const where: Prisma.CustomerWhereInput = { ...common, ...search('code') };
        items = await tx.customer.findMany({ where, ...paging }); total = await tx.customer.count({ where });
      } else if (kind === 'suppliers') {
        if (input.productionMode || input.businessType) throw new ConflictException('供应商不支持产品筛选条件');
        const category = input.category ? z.enum(['MATERIAL', 'OUTSOURCE', 'SERVICE']).parse(input.category) : undefined;
        const where: Prisma.SupplierWhereInput = { ...common, ...search('code'), category, reviewStatus: input.reviewStatus };
        items = await tx.supplier.findMany({ where, ...paging }); total = await tx.supplier.count({ where });
      } else {
        if (input.reviewStatus) throw new ConflictException('产品不支持供应商审核筛选');
        const where: Prisma.ProductWhereInput = { ...common, ...search('sku'), category: input.category, businessType: input.businessType, productionMode: input.productionMode };
        items = await tx.product.findMany({ where, ...paging }); total = await tx.product.count({ where });
      }
      return { items, total, page: input.page, pageSize: input.pageSize };
    });
  }
  get(req: AuthRequest, kind: Kind, id: string) { return this.run(req, kind, 'read', (tx, actor) => this.entity(tx, actor, kind, id)); }
  create(req: AuthRequest, kind: Kind, body: unknown) {
    const input = kind === 'customers' ? customerCreate.parse(body) : kind === 'suppliers' ? supplierCreate.parse(body) : productCreate.parse(body);
    return this.run(req, kind, 'write', async (tx, actor) => {
      const departmentId = input.departmentId ?? actor.employee.departmentId;
      if (scopeFor(actor, `${permissionPrefix[kind]}.write`) !== 'ALL' && departmentId !== actor.employee.departmentId) throw new ForbiddenException('不能跨部门创建档案');
      if (!(await tx.department.findUnique({ where: { id: departmentId } }))?.active) throw new ConflictException('部门不可用');
      const ownership = { departmentId, createdById: actor.id };
      let row;
      if (kind === 'customers') { const data = customerCreate.parse(body); row = await tx.customer.create({ data: { ...data, ...ownership }, include: department }); }
      else if (kind === 'suppliers') { const data = supplierCreate.parse(body); row = await tx.supplier.create({ data: { ...data, ...ownership }, include: department }); }
      else {
        const { departmentId: _departmentId, ...data } = productCreate.parse(body);
        void _departmentId;
        const { sku, ...snapshot } = data;
        row = await tx.product.create({ data: { sku, ...snapshot, ...ownership, versions: { create: { ...snapshot, createdById: actor.id } } }, include: department });
      }
      await this.log(tx, req, kind, row.id, 'created', { revision: row.revision });
      return row;
    });
  }
  update(req: AuthRequest, kind: Kind, id: string, body: unknown) {
    const input = kind === 'customers' ? customerUpdate.parse(body) : kind === 'suppliers' ? supplierUpdate.parse(body) : productUpdate.parse(body);
    return this.run(req, kind, 'write', async (tx, actor) => {
      const before = await this.entity(tx, actor, kind, id, 'write');
      if (!before.active) throw new ConflictException('请先启用档案再编辑');
      if (before.revision !== input.revision) throw new ConflictException('记录已变化，请刷新后重试');
      let row;
      if (kind === 'customers') {
        const { revision, ...data } = customerUpdate.parse(body);
        row = await tx.customer.update({ where: { id }, data: { ...data, revision: revision + 1 }, include: department });
      } else if (kind === 'suppliers') {
        const { revision, ...data } = supplierUpdate.parse(body);
        row = await tx.supplier.update({ where: { id }, data: { ...data, revision: revision + 1, reviewStatus: 'PENDING', reviewNote: null, reviewedById: null }, include: department });
      } else {
        const { revision, sku, ...snapshot } = productUpdate.parse(body);
        if (sku !== ('sku' in before ? before.sku : '')) throw new ConflictException('已有产品SKU不可更改，请新建产品');
        if (await tx.productVersion.findUnique({ where: { productId_version: { productId: id, version: snapshot.version } } })) throw new ConflictException('请使用新的产品版本号，历史版本不可覆盖');
        row = await tx.product.update({ where: { id }, data: { ...snapshot, revision: revision + 1, versions: { create: { ...snapshot, createdById: actor.id } } }, include: department });
      }
      await this.log(tx, req, kind, id, 'updated', { fromRevision: before.revision, revision: row.revision, changedFields: Object.keys(input).filter(k => k !== 'revision') });
      return row;
    });
  }
  status(req: AuthRequest, kind: Kind, id: string, body: unknown) {
    const input = statusSchema.parse(body);
    return this.run(req, kind, 'write', async (tx, actor) => {
      const before = await this.entity(tx, actor, kind, id, 'write');
      if (before.revision !== input.revision) throw new ConflictException('记录已变化，请刷新后重试');
      const data = { active: input.active, revision: input.revision + 1 };
      const row = kind === 'customers' ? await tx.customer.update({ where: { id }, data }) : kind === 'suppliers' ? await tx.supplier.update({ where: { id }, data }) : await tx.product.update({ where: { id }, data });
      await this.log(tx, req, kind, id, input.active ? 'enabled' : 'disabled', { revision: row.revision });
      return row;
    });
  }
  review(req: AuthRequest, id: string, body: unknown) {
    const input = reviewSchema.parse(body);
    return this.run(req, 'suppliers', 'review', async (tx, actor) => {
      const before = await this.entity(tx, actor, 'suppliers', id, 'review');
      if (!before.active || before.revision !== input.revision) throw new ConflictException('档案已停用或已变化');
      if (before.createdById === actor.id) throw new ForbiddenException('不能审核自己创建的供应商');
      const row = await tx.supplier.update({ where: { id }, data: { reviewStatus: input.reviewStatus, reviewNote: input.reviewNote, reviewedById: actor.id, revision: input.revision + 1 } });
      await this.log(tx, req, 'suppliers', id, 'reviewed', { reviewStatus: input.reviewStatus, revision: row.revision });
      return row;
    });
  }
  versions(req: AuthRequest, id: string, query: unknown) {
    const page = listSchema.pick({ page: true, pageSize: true }).parse(query);
    return this.run(req, 'products', 'read', async (tx, actor) => {
      await this.entity(tx, actor, 'products', id);
      const where = { productId: id };
      return { items: await tx.productVersion.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page.page - 1) * page.pageSize, take: page.pageSize }), total: await tx.productVersion.count({ where }), ...page };
    });
  }
  history(req: AuthRequest, kind: Kind, id: string, query: unknown) {
    const page = listSchema.pick({ page: true, pageSize: true }).parse(query);
    return this.run(req, kind, 'read', async (tx, actor) => {
      await this.entity(tx, actor, kind, id);
      const where = { targetId: id, action: { startsWith: `${permissionPrefix[kind]}.` } };
      return { items: await tx.auditLog.findMany({ where, select: { id: true, actorId: true, action: true, outcome: true, details: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page.page - 1) * page.pageSize, take: page.pageSize }), total: await tx.auditLog.count({ where }), ...page };
    });
  }
  private attachmentWhere(kind: Kind, id: string, versionId?: string) {
    return kind === 'customers' ? { customerId: id } : kind === 'suppliers' ? { supplierId: id } : { productVersion: { productId: id }, ...(versionId ? { productVersionId: versionId } : {}) };
  }
  files(req: AuthRequest, kind: Kind, id: string, query: unknown) {
    const input = listSchema.pick({ page: true, pageSize: true }).extend({ versionId: z.string().uuid().optional() }).parse(query);
    return this.run(req, kind, 'read', async (tx, actor) => {
      await this.entity(tx, actor, kind, id);
      const where = this.attachmentWhere(kind, id, input.versionId);
      return { items: await tx.attachment.findMany({ where, select: fileSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.attachment.count({ where }), page: input.page, pageSize: input.pageSize };
    });
  }
  async upload(req: AuthRequest, kind: Kind, id: string, file: Express.Multer.File | undefined, body: unknown) {
    const { versionId } = z.object({ versionId: z.string().uuid().optional() }).strict().parse(body);
    // Authorize before expensive decoding, then recheck in the write transaction.
    await this.run(req, kind, 'write', (tx, actor) => this.entity(tx, actor, kind, id, 'write'));
    const data = await validateAttachment(file);
    return this.run(req, kind, 'write', async (tx, actor) => {
      const owner = await this.entity(tx, actor, kind, id, 'write');
      if (!owner.active) throw new ConflictException('停用档案不能上传附件');
      let foreignKey;
      if (kind === 'products') {
        const version = versionId ? await tx.productVersion.findFirst({ where: { id: versionId, productId: id } }) : null;
        if (!version || !('version' in owner) || version.version !== owner.version) throw new ConflictException('请选择本产品当前版本；历史版本附件已冻结');
        foreignKey = { productVersionId: version.id };
        if (await tx.bomRevision.count({where:{productVersionId:version.id,status:{in:['SUBMITTED','APPROVED']}}})) throw new ConflictException('产品版本已提交研发审批或批准，图纸已冻结；请使用新产品版本');
      } else {
        if (versionId) throw new ConflictException('只有产品附件可指定版本');
        foreignKey = kind === 'customers' ? { customerId: id } : { supplierId: id };
      }
      if (await tx.attachment.count({ where: this.attachmentWhere(kind, id, versionId) }) >= 50) throw new ConflictException('单档案/产品版本最多50个附件');
      const row = await tx.attachment.create({ data: { ...data, ...foreignKey, uploadedById: actor.id }, select: fileSelect });
      if (kind === 'suppliers') await tx.supplier.update({ where: { id }, data: { reviewStatus: 'PENDING', reviewNote: null, reviewedById: null, revision: { increment: 1 } } });
      await this.log(tx, req, kind, id, 'attachment.uploaded', { attachmentId: row.id, size: row.size, sha256: row.sha256, productVersionId: row.productVersionId });
      return row;
    });
  }
  download(req: AuthRequest, kind: Kind, id: string, fileId: string) {
    return this.run(req, kind, 'read', async (tx, actor) => {
      await this.entity(tx, actor, kind, id);
      const file = await tx.attachment.findFirst({ where: { id: fileId, ...this.attachmentWhere(kind, id) } });
      if (!file) throw new NotFoundException('附件不存在或不属于此档案');
      await this.log(tx, req, kind, id, 'attachment.downloaded', { attachmentId: file.id });
      return file;
    });
  }
}
