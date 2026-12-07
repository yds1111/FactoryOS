import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { securityLock } from '../iam/auth.service';
import { inventoryQuery, locationInput, warehouseInput } from './validation';
import { notifyInventory } from './notices';
type Tx = Prisma.TransactionClient;
type Kind = 'warehouses' | 'locations';
const includeWarehouse = { department: { select: { id: true, name: true } }, supplier: { select: { id: true, code: true, name: true } }, _count: { select: { locations: true } } } as const;
@Injectable()
export class InventoryService {
  constructor(private readonly db: DatabaseService) {}
  async run<T>(req: AuthRequest, permission: string, fn: (tx: Tx, actor: Principal) => Promise<T>) {
    try {
      return await this.db.$transaction(async tx => {
        await securityLock(tx);
        const actor = req.principal && await tx.user.findUnique({ where: { id: req.principal.id }, include: userInclude });
        const session = req.sessionId && await tx.session.findUnique({ where: { id: req.sessionId } });
        if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.userId !== actor.id || session.expiresAt <= new Date()) throw new UnauthorizedException('会话已失效');
        if (actor.mustChangePassword || !scopeFor(actor, permission)) throw new ForbiddenException('没有此库存操作权限');
        return fn(tx, actor);
      }, { timeout: 15000 });
    } catch (error) {
      let failure=error;
      if (error instanceof Prisma.PrismaClientUnknownRequestError && /23514|P0001|Error querying the database: ERROR:/.test(error.message)) failure=new ConflictException('库存数量、权属、质量或单据约束不满足，请核对后重试');
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2004','P2007','P2010','P2028'].includes(error.code)) failure=new ConflictException('库存不足、期间关闭或单据约束不满足，请刷新并核对数量、来源及状态');
      if (failure instanceof ForbiddenException || failure instanceof NotFoundException || failure instanceof ConflictException) await this.db.auditLog.create({ data: { actorId: req.principal?.id, action: 'inventory.access.denied', targetId: typeof req.params?.id==='string'?req.params.id:undefined, outcome: 'DENIED', ip: req.ip, details: { permission, status: failure.getStatus() } } });
      throw failure;
    }
  }
  scope(actor: Principal, permission: string): Prisma.WarehouseWhereInput {
    const scope = scopeFor(actor, permission);
    if (!scope) throw new ForbiddenException('无库存权限');
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id };
  }
  async warehouse(tx: Tx, actor: Principal, id: string, permission: string) {
    const row = await tx.warehouse.findFirst({ where: { id, ...this.scope(actor, permission) } });
    if (!row) throw new NotFoundException('仓库不存在或无权访问');
    return row;
  }
  list(req: AuthRequest, kind: Kind, query: unknown) {
    const input = inventoryQuery.parse(query);
    return this.run(req, 'inventory.read', async (tx, actor) => {
      const filter = { ...(input.active === undefined ? {} : { active: input.active === 'true' }), ...(input.q ? { OR: [{ code: { contains: input.q, mode: 'insensitive' as const } }, { name: { contains: input.q, mode: 'insensitive' as const } }] } : {}) };
      const paging = { skip: (input.page - 1) * input.pageSize, take: input.pageSize, orderBy: [{ code: 'asc' as const }, { id: 'asc' as const }] };
      if (kind === 'warehouses') {
        const where = { ...this.scope(actor, 'inventory.read'), ...filter };
        return { items: await tx.warehouse.findMany({ where, ...paging, include: includeWarehouse }), total: await tx.warehouse.count({ where }) };
      }
      if (input.warehouseId) await this.warehouse(tx, actor, input.warehouseId, 'inventory.read');
      const where = { ...filter, warehouseId: input.warehouseId, warehouse: this.scope(actor, 'inventory.read') };
      return { items: await tx.location.findMany({ where, ...paging, include: { warehouse: { select: { id: true, code: true, name: true } } } }), total: await tx.location.count({ where }) };
    });
  }
  get(req: AuthRequest, kind: Kind, id: string) {
    return this.run(req, 'inventory.read', async (tx, actor) => {
      if (kind === 'warehouses') {
        await this.warehouse(tx, actor, id, 'inventory.read');
        return tx.warehouse.findUniqueOrThrow({ where: { id }, include: includeWarehouse });
      }
      const row = await tx.location.findFirst({ where: { id, warehouse: this.scope(actor, 'inventory.read') }, include: { warehouse: { select: { id: true, code: true, name: true } } } });
      if (!row) throw new NotFoundException('库位不存在或无权访问');
      return row;
    });
  }
  options(req: AuthRequest) {
    return this.run(req, 'inventory.read', async (tx, actor) => {
      const all = scopeFor(actor, 'inventory.write') === 'ALL';
      const supplierScope = scopeFor(actor, 'supplier.read');
      return {
        departments: await tx.department.findMany({ where: { active: true, ...(all ? {} : { id: actor.employee.departmentId }) }, select: { id: true, name: true }, take: 200 }),
        suppliers: supplierScope ? await tx.supplier.findMany({ where: { active: true, category: 'OUTSOURCE', reviewStatus: 'APPROVED', ...(supplierScope === 'ALL' ? {} : supplierScope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id }) }, select: { id: true, name: true, code: true }, take: 200 }) : [],
      };
    });
  }
  save(req: AuthRequest, kind: Kind, raw: unknown, id?: string) {
    const input = kind === 'warehouses' ? warehouseInput.parse(raw) : locationInput.parse(raw);
    if (!!id !== !!input.revision) throw new ConflictException('编辑必须提交当前版本，新建不提交版本');
    return this.run(req, 'inventory.write', async (tx, actor) => {
      const fingerprint = createHash('sha256').update(JSON.stringify({ kind, id, input })).digest('hex');
      // Recheck current object scope before returning an idempotent response.
      if (id) {
        if (kind === 'warehouses') await this.warehouse(tx, actor, id, 'inventory.write');
        else {
          const location = await tx.location.findUnique({ where: { id } });
          if (!location) throw new NotFoundException('库位不存在或无权访问');
          await this.warehouse(tx, actor, location.warehouseId, 'inventory.write');
        }
      }
      const previous = await tx.inventoryMutation.findUnique({ where: { actorId_requestKey: { actorId: actor.id, requestKey: input.requestKey } } });
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new ConflictException('重复请求的内容不同，请刷新后重试');
        const previousId = (previous.result as { id: string }).id;
        if (kind === 'warehouses') await this.warehouse(tx, actor, previousId, 'inventory.write');
        else {
          const row = await tx.location.findUniqueOrThrow({ where: { id: previousId } });
          await this.warehouse(tx, actor, row.warehouseId, 'inventory.write');
        }
        return previous.result;
      }
      let result;
      if ('departmentId' in input) {
        if (scopeFor(actor, 'inventory.write') !== 'ALL' && input.departmentId !== actor.employee.departmentId) throw new ForbiddenException('不能跨部门创建或调整仓库');
        if (!(await tx.department.findUnique({ where: { id: input.departmentId } }))?.active) throw new ConflictException('部门不可用');
        if (input.kind === 'OUTSOURCE' && !input.supplierId) throw new ConflictException('外协仓必须关联审核通过的外协供应商');
        if (input.supplierId) {
          const scope = scopeFor(actor, 'supplier.read');
          const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, active: true, category: 'OUTSOURCE', reviewStatus: 'APPROVED', ...(scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id }) } });
          if (!scope || !supplier) throw new ForbiddenException('外协供应商不可用或无权关联');
        }
        if (input.kind !== 'OUTSOURCE' && input.supplierId) throw new ConflictException('只有外协仓可关联供应商');
        const old = id ? await this.warehouse(tx, actor, id, 'inventory.write') : null;
        if (old && old.revision !== input.revision) throw new ConflictException('仓库已被修改，请刷新');
        if (old && (old.departmentId !== input.departmentId || old.kind !== input.kind || old.code !== input.code || old.supplierId !== (input.supplierId ?? null)) && await tx.location.count({ where: { warehouseId: id } })) throw new ConflictException('已有库位的仓库不能更改编号、归属、类型或保管方');
        if (id && !input.active && await tx.location.count({ where: { warehouseId: id, active: true } })) throw new ConflictException('请先停用仓库中的库位');
        const data = { code: input.code, name: input.name, kind: input.kind, departmentId: input.departmentId, supplierId: input.supplierId ?? null, active: input.active };
        result = id ? await tx.warehouse.update({ where: { id }, data: { ...data, revision: { increment: 1 } } }) : await tx.warehouse.create({ data: { ...data, createdById: actor.id } });
      } else {
        const warehouse = await this.warehouse(tx, actor, input.warehouseId, 'inventory.write');
        if (!warehouse.active && input.active) throw new ConflictException('仓库已停用');
        const old = id ? await tx.location.findUniqueOrThrow({ where: { id } }) : null;
        if (old && old.revision !== input.revision) throw new ConflictException('库位已被修改，请刷新');
        if (old && (old.warehouseId !== input.warehouseId || old.code !== input.code) && await tx.stockBalance.count({ where: { locationId: id } })) throw new ConflictException('已有库存记录的库位不能改变编号或仓库');
        if (id && !input.active && await tx.stockBalance.count({ where: { locationId: id, OR: [{ onHand: { gt: 0 } }, { reserved: { gt: 0 } }] } })) throw new ConflictException('库位仍有库存或占用，不能停用');
        const data = { warehouseId: input.warehouseId, code: input.code, name: input.name, active: input.active };
        result = id ? await tx.location.update({ where: { id }, data: { ...data, revision: { increment: 1 } } }) : await tx.location.create({ data });
      }
      await tx.auditLog.create({ data: { actorId: actor.id, targetId: result.id, action: `inventory.${kind}.${id ? 'updated' : 'created'}`, outcome: 'SUCCESS', ip: req.ip, details: { code: result.code, active: result.active, revision: result.revision } } });
      const json = JSON.parse(JSON.stringify(result)) as Prisma.InputJsonObject;
      await tx.inventoryMutation.create({ data: { actorId: actor.id, requestKey: input.requestKey, fingerprint, result: json } });
      return json;
    });
  }
  // Shared atomic posting primitive; HTTP workflow adds submission and approval gates.
  postApprovedDocument(req: AuthRequest, id: string, revision: number) {
    return this.run(req, 'inventory.post', (tx, actor) => this.postInside(tx, actor, id, revision));
  }
  async postInside(tx: Tx, actor: Principal, id: string, revision: number) {
      const document = await tx.inventoryDocument.findUnique({ where: { id }, include: { lines: true } });
      const postingScope = scopeFor(actor, 'inventory.post');
      if (!postingScope) throw new ForbiddenException('无库存核心过账权限');
      if (!document || (postingScope === 'DEPARTMENT' && document.departmentId !== actor.employee.departmentId) || (postingScope === 'SELF' && document.createdById !== actor.id)) throw new NotFoundException('库存单不存在或无权访问');
      if (document.sourceDocumentId) {
        const source = await tx.businessDocument.findUniqueOrThrow({ where: { id: document.sourceDocumentId } });
        const scope = scopeFor(actor, source.kind === 'SALES_ORDER' ? 'sales.read' : 'work.read') ?? scopeFor(actor,'inventory.source.read');
        if (!['SALES_ORDER','WORK_ORDER'].includes(source.kind) || !scope || (scope === 'DEPARTMENT' && source.departmentId !== actor.employee.departmentId) || (scope === 'SELF' && source.createdById !== actor.id && source.responsibleId !== actor.employeeId)) throw new ForbiddenException('无权使用来源业务单据');
      }
      for (const line of document.lines) for (const balanceId of [line.fromBalanceId, line.toBalanceId]) if (balanceId) {
        const balance = await tx.stockBalance.findUniqueOrThrow({ where: { id: balanceId }, include: { location: true } });
        await this.warehouse(tx, actor, balance.location.warehouseId, 'inventory.post');
      }
      if (document.status === 'POSTED' && document.revision === revision) return document;
      if (document.status !== 'APPROVED' || document.revision !== revision) throw new ConflictException('仅允许过账当前已批准版本');
      if (document.kind === 'REVERSAL' && !scopeFor(actor, 'inventory.reverse')) throw new ForbiddenException('无反向调整权限');
      for (const line of document.lines) {
        const from = line.fromBalanceId ? await tx.stockBalance.findUniqueOrThrow({ where: { id: line.fromBalanceId } }) : null;
        const to = line.toBalanceId ? await tx.stockBalance.findUniqueOrThrow({ where: { id: line.toBalanceId } }) : null;
        if (document.kind === 'QUALITY' && to?.quality === 'BLOCKED') {
          if (!scopeFor(actor, 'inventory.freeze')) throw new ForbiddenException('无冻结权限');
          const reservations = await tx.stockReservation.findMany({ where: { balanceId: from!.id } });
          for (const r of reservations) {
            const remaining = r.quantity.minus(r.consumedQuantity).minus(r.releasedQuantity);
            if (remaining.gt(0)) {
              await tx.stockReservation.update({ where: { id: r.id }, data: { releasedQuantity: r.releasedQuantity.plus(remaining), revision: { increment: 1 } } });
              await tx.reservationEvent.create({ data: { reservationId: r.id, kind: 'RELEASE', quantity: remaining, actorId: actor.id, reason: `冻结释放：${document.code}` } });
            }
          }
        }
        if (from && to?.quality === 'RELEASED' && from.quality !== 'RELEASED' && !scopeFor(actor, 'inventory.release')) throw new ForbiddenException('无质量放行权限，反向调整也不能绕过冻结');
        if (line.reservationId) {
          const reservation = await tx.stockReservation.findUniqueOrThrow({ where: { id: line.reservationId } });
          if (!['CONSUME','DELIVERY'].includes(document.kind) || reservation.balanceId !== line.fromBalanceId || reservation.sourceDocumentId !== document.sourceDocumentId || reservation.quantity.minus(reservation.consumedQuantity).minus(reservation.releasedQuantity).lt(line.quantity)) throw new ConflictException('预留来源、余额或剩余数量不匹配');
          await tx.stockReservation.update({ where: { id: reservation.id }, data: { consumedQuantity: reservation.consumedQuantity.plus(line.quantity), revision: { increment: 1 } } });
          await tx.reservationEvent.create({ data: { reservationId: reservation.id, lineId: line.id, kind: 'CONSUME', quantity: line.quantity, actorId: actor.id, reason: document.code } });
        }
      }
      await tx.inventoryDocument.update({ where: { id }, data: { status: 'POSTED', postedById: actor.id, postedAt: new Date() } });
      for (const line of document.lines.sort((a,b) => a.lineNo-b.lineNo)) {
        if (line.fromBalanceId) {
          const source = await tx.stockBalance.findUniqueOrThrow({ where: { id: line.fromBalanceId } });
          if (source.onHand.minus(source.reserved).lt(line.quantity)) throw new ConflictException('可用库存不足，不能侵占其他预留或产生负库存');
          await tx.stockMovement.create({ data: { lineId: line.id, balanceId: line.fromBalanceId, direction: 'OUT', quantity: line.quantity } });
        }
        if (line.toBalanceId) await tx.stockMovement.create({ data: { lineId: line.id, balanceId: line.toBalanceId, direction: 'IN', quantity: line.quantity } });
      }
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'inventory.posted', targetId: id, outcome: 'SUCCESS', details: { sourceFactKey: document.sourceFactKey, revision } } });
      await tx.inventoryOutbox.create({ data: { eventKey: `inventory.posted:${id}`, eventType: 'inventory.posted', documentId: id, payload: { documentId: id, revision, sourceFactKey: document.sourceFactKey, businessDate: document.businessDate.toISOString().slice(0,10) } } });
      await notifyInventory(tx,document,'POSTED','inventory.document.write');
      return tx.inventoryDocument.findUniqueOrThrow({ where: { id } });

  }
}
