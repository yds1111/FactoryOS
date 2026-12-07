import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseService } from '../database.service';
import { securityLock } from '../iam/auth.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { validateAttachment } from '../master/file-validation';
import { effectiveBom } from '../plm/effective-bom';
import {bindRouting} from '../production/domain';
import { Kind, kinds, prefixes, salesInput, planInput, contractInput, workInput, listInput, transitionInput, revision } from './validation';

type Tx = Prisma.TransactionClient;
const ExactQuantity = Prisma.Decimal.clone({ precision: 60 });
const details = { bomRevision:{include:{lines:{orderBy:{position:'asc' as const},include:{componentVersion:true,substitutes:{include:{componentVersion:true}}}}}}, responsible: { select: { id: true, name: true } }, customer: { select: { id: true, name: true, code: true } }, lines: { orderBy: { position: 'asc' as const }, include: { productVersion: true } }, productVersion: true } as const;
const fileSelect = { id: true, originalName: true, size: true, mimeType: true, createdAt: true, contractVersionId: true } as const;
const flows: Record<Kind, Record<string, string[]>> = {
  sales: { DRAFT: ['CONFIRMED','CANCELLED'], CONFIRMED: ['COMPLETED','CANCELLED'] },
  contracts: { DRAFT: ['SUBMITTED','CANCELLED'], REJECTED: ['CANCELLED'], SUBMITTED: ['APPROVED','REJECTED'], APPROVED: ['CANCELLED'] },
  plans: { DRAFT: ['RELEASED','CANCELLED'], RELEASED: ['COMPLETED','CANCELLED'] },
  works: { DRAFT: ['RELEASED','CANCELLED'], RELEASED: ['IN_PROGRESS','CANCELLED'], IN_PROGRESS: ['COMPLETED','CANCELLED'] },
};

@Injectable()
export class BusinessService {
  constructor(private readonly db: DatabaseService) {}
  private async run<T>(req: AuthRequest, kind: Kind, action: string, fn: (tx: Tx, actor: Principal) => Promise<T>) {
    try {
      return await this.db.$transaction(async tx => {
        await securityLock(tx); // Shared lock also serializes source allocations, transitions and account revocation.
        const actor = await tx.user.findUnique({ where: { id: req.principal!.id }, include: userInclude });
        const session = await tx.session.findUnique({ where: { id: req.sessionId! } });
        if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.userId !== actor.id || session.expiresAt <= new Date()) throw new UnauthorizedException('会话失效');
        if (actor.mustChangePassword || !scopeFor(actor, `${prefixes[kind]}.${action}`)) throw new ForbiddenException('没有此业务操作权限');
        return fn(tx, actor);
      }, { timeout: 20000 });
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof NotFoundException) await this.db.auditLog.create({ data: { actorId: req.principal?.id, action: 'business.access.denied', outcome: 'DENIED', details: { kind, action } } });
      throw e;
    }
  }
  scope(actor: Principal, permission: string): Prisma.BusinessDocumentWhereInput {
    const scope = scopeFor(actor, permission);
    if (!scope) throw new ForbiddenException('无权访问此类记录');
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { OR: [{ createdById: actor.id }, { responsibleId: actor.employeeId }] };
  }
  private async record(tx: Tx, actor: Principal, kind: Kind, id: string, action = 'read') {
    const row = await tx.businessDocument.findFirst({ where: { id, kind: kinds[kind], ...this.scope(actor, `${prefixes[kind]}.${action}`) }, include: details });
    if (!row) throw new NotFoundException('单据不存在或无权访问');
    return row;
  }
  private log(tx: Tx, req: AuthRequest, id: string, action: string, data: Prisma.InputJsonObject = {}) {
    return tx.auditLog.create({ data: { actorId: req.principal!.id, targetId: id, action: `business.${action}`, outcome: 'SUCCESS', ip: req.ip, details: data } });
  }
  private masterScope(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (!scope) throw new ForbiddenException('缺少关联档案读取权限');
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id };
  }
  private async product(tx: Tx, actor: Principal, id: string) {
    const row = await tx.productVersion.findFirst({ where: { id, product: { active: true, ...this.masterScope(actor, 'product.read') } } });
    if (!row) throw new NotFoundException('产品版本不可用或无权引用');
    return row;
  }
  list(req: AuthRequest, kind: Kind, query: unknown) {
    const input = listInput.parse(query);
    return this.run(req, kind, 'read', async (tx, actor) => {
      const where: Prisma.BusinessDocumentWhereInput = { kind: kinds[kind], AND: [this.scope(actor, `${prefixes[kind]}.read`), input.q ? { OR: [{ code: { contains: input.q, mode: 'insensitive' } }, { title: { contains: input.q, mode: 'insensitive' } }] } : {}], status: input.status };
      return { items: await tx.businessDocument.findMany({ where, include: { responsible: { select: { name: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.businessDocument.count({ where }), page: input.page, pageSize: input.pageSize };
    });
  }
  get(req: AuthRequest, kind: Kind, id: string) { return this.run(req, kind, 'read', async (tx, actor) => {
    const row = await this.record(tx, actor, kind, id);
    return { ...row, materialRequirements: row.bomRevision?.lines.map(line=>({componentVersionId:line.componentVersionId,name:line.componentVersion.name,version:line.componentVersion.version,unit:line.componentVersion.unit,quantity:new ExactQuantity(line.quantity.toString()).mul(row.plannedQuantity?.toString()??'0').toFixed(8),substitutes:line.substitutes.map(s=>({componentVersionId:s.componentVersionId,name:s.componentVersion.name,version:s.componentVersion.version,quantity:new ExactQuantity(line.quantity.toString()).mul(row.plannedQuantity?.toString()??'0').mul(s.ratio.toString()).toFixed(12)}))}))??[], versions: kind === 'contracts' ? await tx.contractVersion.findMany({ where: { documentId: id }, orderBy: { createdAt: 'desc' }, include: { attachments: { select: fileSelect } } }) : [] };
  }); }
  history(req: AuthRequest, kind: Kind, id: string, query: unknown) {
    const input = listInput.pick({ page: true, pageSize: true }).parse(query);
    return this.run(req, kind, 'read', async (tx, actor) => {
      await this.record(tx, actor, kind, id);
      const where = { targetId: id };
      return { items: await tx.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.auditLog.count({ where }) };
    });
  }
  tracking(req: AuthRequest, kind: Kind, id: string) { return this.run(req, kind, 'read', async (tx, actor) => {
    const row = await this.record(tx, actor, kind, id);
    if (kind !== 'sales' && kind !== 'plans') return { items: [] };
    const scope = this.scope(actor, 'work.read');
    const items = await tx.businessDocument.findMany({ where: { kind: 'WORK_ORDER', sourceLine: { documentId: id }, ...scope }, orderBy: { createdAt: 'asc' } });
    return { items, lines: row.lines.map(line => ({ id: line.id, position: line.position, quantity: line.quantity.toString(), allocated: items.filter(w => w.sourceLineId === line.id && w.status !== 'CANCELLED').reduce((sum, w) => sum.plus(w.plannedQuantity!), new Prisma.Decimal(0)).toString(), completed: items.filter(w => w.sourceLineId === line.id && w.status === 'COMPLETED').reduce((sum, w) => sum.plus(w.plannedQuantity!), new Prisma.Decimal(0)).toString() })) };
  }); }
  // Form selectors expose only the minimal fields, scoped by both business and master permissions.
  options(req: AuthRequest, kind: Kind, query: unknown) {
    const input = z.object({ type: z.enum(['customers','products','employees','orders','sources']), q: z.string().max(120).default(''), page: z.coerce.number().int().min(1).default(1) }).strict().parse(query);
    return this.run(req, kind, 'write', async (tx, actor) => {
      const page = { take: 30, skip: (input.page - 1) * 30 };
      if (input.type === 'customers') return tx.customer.findMany({ where: { active: true, ...this.masterScope(actor, 'customer.read'), name: { contains: input.q, mode: 'insensitive' } }, select: { id: true, name: true, code: true }, orderBy: { id: 'asc' }, ...page });
      if (input.type === 'products') return tx.productVersion.findMany({ where: { name: { contains: input.q, mode: 'insensitive' }, product: { active: true, ...this.masterScope(actor, 'product.read') } }, select: { id: true, name: true, version: true, businessType: true }, orderBy: { id: 'asc' }, ...page });
      if (input.type === 'employees') return tx.employee.findMany({ where: { active: true, department: { active: true }, ...(scopeFor(actor, `${prefixes[kind]}.write`) === 'ALL' ? {} : { departmentId: actor.employee.departmentId }), name: { contains: input.q, mode: 'insensitive' } }, select: { id: true, name: true, departmentId: true }, orderBy: { id: 'asc' }, ...page });
      if (input.type === 'orders') return tx.businessDocument.findMany({ where: { kind: 'SALES_ORDER', status: { not: 'CANCELLED' }, ...this.scope(actor, 'sales.read'), code: { contains: input.q, mode: 'insensitive' } }, select: { id: true, code: true, title: true }, orderBy: { id: 'asc' }, ...page });
      const allowed: Prisma.BusinessDocumentWhereInput[] = [];
      if (scopeFor(actor, 'sales.read')) allowed.push({ kind: 'SALES_ORDER', status: 'CONFIRMED', productionMode: 'MTO', ...this.scope(actor, 'sales.read') });
      if (scopeFor(actor, 'plan.read')) allowed.push({ kind: 'STOCK_PLAN', status: 'RELEASED', ...this.scope(actor, 'plan.read') });
      return tx.documentLine.findMany({ where: { document: { OR: allowed, code: { contains: input.q, mode: 'insensitive' } } }, select: { id: true, productVersionId: true, quantity: true, position: true, document: { select: { code: true, productionMode: true } }, productVersion: { select: { name: true, version: true } } }, orderBy: { id: 'asc' }, ...page });
    });
  }
  save(req: AuthRequest, kind: Kind, body: unknown, id?: string) { return this.run(req,kind,'write',(tx,actor)=>this.saveInTransaction(tx,actor,req,kind,body,id)); }
  async saveInTransaction(tx:Tx,actor:Principal,req:AuthRequest,kind:Kind,body:unknown,id?:string,planningOrderId?:string){
    if(!scopeFor(actor, `${prefixes[kind]}.write`))throw new ForbiddenException();
    const object = z.record(z.string(), z.unknown()).parse(body);
    const expected = id ? revision.parse(object.revision) : undefined;
    const raw = { ...object }; if (id) delete raw.revision;
    const input = kind === 'sales' ? salesInput.parse(raw) : kind === 'plans' ? planInput.parse(raw) : kind === 'contracts' ? contractInput.parse(raw) : workInput.parse(raw);

      const before = id ? await this.record(tx, actor, kind, id, 'write') : null;
      if (before && (before.revision !== expected || !(kind === 'contracts' ? ['DRAFT','REJECTED','APPROVED'] : ['DRAFT']).includes(before.status))) throw new ConflictException('单据已变化或当前状态不能编辑');
      const owner = await tx.employee.findFirst({ where: { id: input.responsibleId, active: true, department: { active: true } } });
      if (!owner) throw new ConflictException('负责人不可用');
      const departmentId = before?.departmentId ?? owner.departmentId;
      if (owner.departmentId !== departmentId || (scopeFor(actor, `${prefixes[kind]}.write`) !== 'ALL' && departmentId !== actor.employee.departmentId)) throw new ForbiddenException('负责人必须属于单据部门，且不能越权创建');
      const data: Prisma.BusinessDocumentUncheckedCreateInput = { id: before?.id ?? randomUUID(), code: before?.code ?? `${{ sales: 'SO', contracts: 'CT', plans: 'SP', works: 'WO' }[kind]}-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().replaceAll('-','').slice(0,16).toUpperCase()}`, kind: kinds[kind], title: input.title, responsibleId: input.responsibleId, dueDate: input.dueDate, notes: input.notes, departmentId, createdById: before?.createdById ?? actor.id, revision: (before?.revision ?? 0) + 1, status: 'DRAFT' };
      let lines: { position: number; productVersionId: string; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; amount: Prisma.Decimal }[] = [];
      if (kind === 'sales' || kind === 'plans') {
        const sales = kind === 'sales' ? salesInput.parse(raw) : undefined;
        const parsed = sales ?? planInput.parse(raw);
        if (sales) {
          if (!await tx.customer.findFirst({ where: { id: sales.customerId, active: true, ...this.masterScope(actor, 'customer.read') } })) throw new NotFoundException('客户不可用或无权引用');
          data.customerId = sales.customerId; data.productionMode = sales.productionMode;
        } else data.productionMode = 'MTS';
        lines = await Promise.all(parsed.lines.map(async (line, i) => {
          const product = await this.product(tx, actor, line.productVersionId);
          if (kind === 'plans' && product.businessType !== 'OWN_PRODUCT') throw new ConflictException('自主备货仅支持自主产品');
          const quantity = new Prisma.Decimal(line.quantity), unitPrice = new Prisma.Decimal(sales?.lines[i].unitPrice ?? '0');
          const amount = quantity.mul(unitPrice).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          return { position: i + 1, productVersionId: line.productVersionId, quantity, unitPrice, amount };
        }));
        const total = lines.reduce((sum, line) => sum.plus(line.amount), new Prisma.Decimal(0));
        if (total.greaterThan('9999999999999999.99')) throw new ConflictException('订单金额超出允许范围');
        data.totalAmount = total;
      }
      if (kind === 'contracts') {
        const parsed = contractInput.parse(raw);
        const order = await this.record(tx, actor, 'sales', parsed.orderId);
        if (order.status === 'CANCELLED' || order.departmentId !== departmentId) throw new ConflictException('关联订单不可用或部门不同');
        if (before?.orderId && before.orderId !== parsed.orderId) throw new ConflictException('合同关联订单不可更换');
        if (before && await tx.contractVersion.findUnique({ where: { documentId_version: { documentId: before.id, version: parsed.version } } })) throw new ConflictException('编辑合同须使用新的版本号');
        data.orderId = parsed.orderId; data.currentVersion = parsed.version;
      }
      if (kind === 'works') {
        const parsed = workInput.parse(raw);
        const product = await this.product(tx, actor, parsed.productVersionId);
        const bom = await effectiveBom(tx, parsed.productVersionId, parsed.startDate, parsed.bomRevisionId);
        let planning=null;
        if(planningOrderId){planning=await tx.plannedOrder.findFirst({where:{id:planningOrderId,kind:'MAKE',status:'APPROVED',productVersionId:parsed.productVersionId,run:{departmentId}},include:{demand:{include:{mpsLine:true}}}});if(!planning||!planning.quantity.eq(parsed.plannedQuantity)||planning.bomRevisionId!==bom.id||before||parsed.startDate.getTime()!==planning.startOn.getTime()||parsed.dueDate.getTime()!==planning.dueDate.getTime())throw new ConflictException('计划转单来源、数量或版本不匹配');data.planningOrderId=planning.id;}
        data.bomRevisionId = bom.id;
        data.startDate = parsed.startDate; data.productionMode = parsed.productionMode; data.productVersionId = parsed.productVersionId; data.plannedQuantity = new Prisma.Decimal(parsed.plannedQuantity); data.sourceLineId = parsed.sourceLineId ?? null;
        if (before && (before.sourceLineId ?? undefined) !== parsed.sourceLineId) throw new ConflictException('工单来源不可更换');
        if (parsed.productionMode === 'MTO' && !parsed.sourceLineId && !planning) throw new ConflictException('MTO工单必须关联已确认销售明细');
        if (parsed.productionMode === 'MTS' && product.businessType !== 'OWN_PRODUCT') throw new ConflictException('MTS工单仅支持自主产品');
        if (parsed.sourceLineId) {
          const line = await tx.documentLine.findUnique({ where: { id: parsed.sourceLineId }, include: { document: true } });
          if (!line) throw new NotFoundException('来源明细不存在');
          const sourceKind = parsed.productionMode === 'MTO' ? 'sales' : 'plans';
          const source = await this.record(tx, actor, sourceKind, line.documentId);
          if (source.status !== (sourceKind === 'sales' ? 'CONFIRMED' : 'RELEASED') || source.productionMode !== parsed.productionMode || source.departmentId !== departmentId || line.productVersionId !== parsed.productVersionId) throw new ConflictException('来源状态、部门、产品版本或生产模式不匹配');
          const allocated = await tx.businessDocument.aggregate({ where: { sourceLineId: line.id, status: { not: 'CANCELLED' }, ...(id ? { id: { not: id } } : {}) }, _sum: { plannedQuantity: true } });
          if ((allocated._sum.plannedQuantity ?? new Prisma.Decimal(0)).plus(parsed.plannedQuantity).greaterThan(line.quantity)) throw new ConflictException('工单拆分累计数量超过来源明细数量');
        }
      }
      const row = before ? await tx.businessDocument.update({ where: { id: before.id }, data }) : await tx.businessDocument.create({ data });
      if(planningOrderId){const po=await tx.plannedOrder.findUniqueOrThrow({where:{id:planningOrderId}});if(!po.routingVersionId)throw new ConflictException('计划工单须固定批准路线');await bindRouting(tx,row.id,actor.id,po.routingVersionId);}
      if (kind === 'sales' || kind === 'plans') {
        await tx.documentLine.deleteMany({ where: { documentId: row.id } });
        await tx.documentLine.createMany({ data: lines.map(line => ({ ...line, documentId: row.id })) });
      }
      if (kind === 'contracts') {
        const parsed = contractInput.parse(raw);
        await tx.contractVersion.create({ data: { documentId: row.id, version: parsed.version, title: parsed.title, terms: parsed.terms } });
      }
      await this.log(tx, req, row.id, before ? 'edited' : 'created', { kind, revision: row.revision, version: row.currentVersion, totalAmount: row.totalAmount.toString() });
      return tx.businessDocument.findUniqueOrThrow({ where: { id: row.id }, include: details });
  }
  transition(req: AuthRequest, kind: Kind, id: string, body: unknown) {
    const input = transitionInput.parse(body);
    const action = kind === 'contracts' && ['APPROVED','REJECTED'].includes(input.status) ? 'approve' : 'write';
    return this.run(req, kind, action, async (tx, actor) => {
      const row = await this.record(tx, actor, kind, id, action);
      if(kind==='sales'&&input.status==='CANCELLED'&&await tx.delivery.count({where:{orderId:id,status:{not:'CANCELLED'}}}))throw new ConflictException('此订单已有交付分配，请先处理交付或退货，不可直接取消');
      if (row.revision !== input.revision || !flows[kind][row.status]?.includes(input.status)) throw new ConflictException('状态流转不允许或单据已变化');
      if (action === 'approve' && (row.createdById === actor.id || row.responsibleId === actor.employeeId)) throw new ForbiddenException('合同创建人及负责人不能自审');
      if (action === 'approve' && await tx.auditLog.findFirst({ where: { targetId: id, actorId: actor.id, action: { in: ['business.created','business.edited'] }, details: { path: ['version'], equals: row.currentVersion! } } })) throw new ForbiddenException('当前合同版本的编辑人不能自审');
      if (kind === 'contracts' && input.status === 'SUBMITTED') {
        const version = await tx.contractVersion.findUniqueOrThrow({ where: { documentId_version: { documentId: id, version: row.currentVersion! } } });
        if (!await tx.attachment.count({ where: { contractVersionId: version.id } })) throw new ConflictException('提交审批前须上传本版本合同附件');
      }
      if ((kind === 'sales' || kind === 'plans') && ['COMPLETED','CANCELLED'].includes(input.status)) {
        const children = await tx.businessDocument.findMany({ where: { sourceLine: { documentId: id }, status: { not: 'CANCELLED' } } });
        if (input.status === 'CANCELLED' && (children.length || await tx.businessDocument.count({ where: { orderId: id, status: { not: 'CANCELLED' } } }))) throw new ConflictException('先处理关联工单及合同，再取消来源单据');
        if (input.status === 'COMPLETED' && (kind === 'plans' || row.productionMode === 'MTO')) {
          for (const line of row.lines) {
            const completed = children.filter(w => w.sourceLineId === line.id && w.status === 'COMPLETED').reduce((sum, w) => sum.plus(w.plannedQuantity!), new Prisma.Decimal(0));
            if (!completed.equals(line.quantity)) throw new ConflictException('所有明细的计划数量须由已完成工单覆盖');
          }
        }
      }
      if (kind === 'works' && input.status === 'RELEASED') {
        if (!row.bomRevisionId || !row.productVersionId || !row.startDate) throw new ConflictException('工单须先选择有效产品/BOM版本；历史未关联工单不自动补填');
        await effectiveBom(tx,row.productVersionId,row.startDate,row.bomRevisionId);
        const execution=await bindRouting(tx,row.id,actor.id);
        if(execution){const scope=scopeFor(actor,'production.release');if(!scope||scope==='DEPARTMENT'&&row.departmentId!==actor.employee.departmentId||scope==='SELF'&&row.createdById!==actor.id)throw new ForbiddenException('工序模式下达还需要生产下达权限');}
        if (!row.productVersionId || !(await tx.productVersion.findUnique({ where: { id: row.productVersionId }, include: { product: true } }))?.product.active) throw new ConflictException('产品已停用');
      }
      if (kind === 'works' && input.status === 'COMPLETED' && !row.approvedGood.plus(row.approvedBad).equals(row.plannedQuantity!)) throw new ConflictException('只有已审核报工达到计划数量才能完成工单');
      if(kind==='works'&&input.status==='COMPLETED'&&await tx.workOrderOperation.count({where:{execution:{workOrderId:id},status:{not:'COMPLETED'}}}))throw new ConflictException('工序尚未全部完工，不能结束工单');
      if(kind==='works'&&input.status==='CANCELLED'&&await tx.outsourceOrder.count({where:{workOrderId:id,status:{not:'CANCELLED'}}}))throw new ConflictException('工单已有外协交接来源，不能直接取消');
      if(kind==='works'&&input.status==='COMPLETED'&&await tx.outsourceOrder.count({where:{workOrderId:id,status:{notIn:['CLOSED','CANCELLED']}}}))throw new ConflictException('外协交接尚未结清，不能结束工单');
      if(kind==='works'&&input.status==='CANCELLED'&&await tx.productionExecution.count({where:{workOrderId:id}}))throw new ConflictException('工序工单已固定执行快照，不能直接取消');
      if (kind === 'works' && input.status === 'CANCELLED' && await tx.employeeTask.count({ where: { workOrderId: id } })) throw new ConflictException('工单已经派工，不能直接取消');
      const updated = await tx.businessDocument.update({ where: { id }, data: { status: input.status, revision: { increment: 1 } } });
      await this.log(tx, req, id, 'status', { from: row.status, to: input.status, note: input.note, version: row.currentVersion });
      return updated;
    });
  }
  async upload(req: AuthRequest, id: string, file: Express.Multer.File | undefined, body: unknown) {
    const input = z.object({ revision: z.coerce.number().int().positive() }).strict().parse(body);
    // Authorize before invoking parsers on untrusted files.
    await this.run(req, 'contracts', 'write', (tx, actor) => this.record(tx, actor, 'contracts', id, 'write'));
    const data = await validateAttachment(file);
    return this.run(req, 'contracts', 'write', async (tx, actor) => {
      const row = await this.record(tx, actor, 'contracts', id, 'write');
      if (row.status !== 'DRAFT' || row.revision !== input.revision) throw new ConflictException('只有当前草稿版本可上传，请刷新后重试');
      const version = await tx.contractVersion.findUniqueOrThrow({ where: { documentId_version: { documentId: id, version: row.currentVersion! } } });
      if (await tx.attachment.count({ where: { contractVersionId: version.id } }) >= 50) throw new ConflictException('版本附件数量已达上限');
      const attachment = await tx.attachment.create({ data: { ...data, contractVersionId: version.id, uploadedById: actor.id }, select: fileSelect });
      await tx.businessDocument.update({ where: { id }, data: { revision: { increment: 1 } } });
      await this.log(tx, req, id, 'attachment.uploaded', { fileId: attachment.id, version: row.currentVersion, sha256: data.sha256 });
      return attachment;
    });
  }
  download(req: AuthRequest, id: string, fileId: string) { return this.run(req, 'contracts', 'read', async (tx, actor) => {
    await this.record(tx, actor, 'contracts', id);
    const file = await tx.attachment.findFirst({ where: { id: fileId, contractVersion: { documentId: id } } });
    if (!file) throw new NotFoundException('附件不存在或不属于本合同');
    await this.log(tx, req, id, 'attachment.downloaded', { fileId });
    return file;
  }); }
}
