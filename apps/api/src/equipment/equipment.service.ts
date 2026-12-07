import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHash, randomUUID } from 'node:crypto';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import { equipmentPermissions as p } from './permissions';
import * as v from './validation';

type Tx = Prisma.TransactionClient;
type Receipt = { id: string; status?: string; revision?: number };
const center = { include: { department: { select: { name: true } } } } as const;
const ref = (type: string) => type + '-' + randomUUID();
const dayMs = 86400000;
const activeFault = { not: 'RESTORED' };

@Injectable()
export class EquipmentService {
  constructor(private readonly transactions: InventoryService) {}

  private scope(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (scope === 'ALL') return undefined;
    if (scope === 'DEPARTMENT') return actor.employee.departmentId;
    throw new ForbiddenException('设备操作需要全公司或部门授权');
  }

  private allow(actor: Principal, permission: string, departmentId: string) {
    const scope = this.scope(actor, permission);
    if (scope && scope !== departmentId) throw new NotFoundException('设备记录不在授权部门');
  }

  private command(req: AuthRequest, permission: string, op: string, i: { requestKey: string },
    run: (tx: Tx, actor: Principal) => Promise<Receipt & { departmentId: string }>) {
    return this.transactions.run(req, permission, async (tx, actor) => {
      const where = { actorId_requestKey: { actorId: actor.id, requestKey: i.requestKey } };
      const fingerprint = createHash('sha256').update(JSON.stringify([op, i])).digest('hex');
      const previous = await tx.equipmentMutation.findUnique({ where });
      if (previous) {
        this.allow(actor, permission, previous.departmentId);
        if (previous.fingerprint !== fingerprint) throw new ConflictException('请求编号已用于不同操作');
        return { id: previous.targetId, status: previous.status, revision: previous.revision };
      }
      const { id, status = 'RECORDED', revision = 1, departmentId } = await run(tx, actor);
      this.allow(actor, permission, departmentId);
      await tx.equipmentMutation.create({ data: { targetId: id, status, revision, departmentId, fingerprint, requestKey: i.requestKey, actorId: actor.id } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'equipment.' + op.split(':')[0], targetId: id, outcome: 'SUCCESS', details: { status, revision } } });
      return { id, status, revision };
    });
  }

  options(req: AuthRequest) {
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const departmentId = this.scope(actor, p.read);
      return {
        departments: await tx.department.findMany({ where: { active: true, id: departmentId }, select: { id: true, name: true }, take: 200 }),
        centers: await tx.workCenter.findMany({ where: { departmentId }, include: { ...center.include,
          _count: { select: { machines: { where: { status: 'ACTIVE' } } } } }, orderBy: { name: 'asc' }, take: 200 }),
      };
    });
  }

  machines(req: AuthRequest, query: unknown) {
    const q = v.list.parse(query);
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const where = { workCenter: { departmentId: this.scope(actor, p.read) },
        ...(q.q && { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }, { workCenter: { name: { contains: q.q } } }] }) };
      const rows = await tx.equipment.findMany({
        where, include: { workCenter: center, checks: { orderBy: { checkedOn: 'desc' }, take: 1 },
          faults: { where: { status: activeFault }, select: { id: true, status: true }, take: 1 } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 15, skip: (q.page - 1) * 15,
      });
      return { items: rows.map(row => ({ ...row, nextCheckOn: new Date(
        row.checks.length ? row.checks[0].checkedOn.getTime() + row.checkEveryDays * dayMs : row.commissionedOn.getTime(),
      ).toISOString().slice(0,10) })), total: await tx.equipment.count({ where }), pageSize: 15 };
    });
  }

  detail(req: AuthRequest, id: string) {
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const row = await this.machineRow(tx, actor, p.read, id);
      const [checks, faults] = await Promise.all([
        tx.equipmentInspection.findMany({ where: { equipmentId: id }, orderBy: { checkedOn: 'desc' }, take: 50 }),
        tx.equipmentFault.findMany({ where: { equipmentId: id }, orderBy: { occurredAt: 'desc' }, take: 50 }),
      ]);
      return { ...row, checks, faults };
    });
  }

  downtime(req: AuthRequest, query: unknown) {
    const q = v.window.parse(query);
    const from = new Date(q.from + 'T00:00:00+08:00');
    const through = new Date(Date.parse(q.through + 'T00:00:00+08:00') + dayMs);
    if (through <= from || through.getTime() - from.getTime() > 31 * dayMs) throw new ConflictException('查询区间最多 31 个业务日');
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const cutoff = new Date(Math.min(through.getTime(), Date.now()));
      const departmentId = this.scope(actor, p.read);
      const faults = cutoff <= from ? [] : await tx.equipmentFault.findMany({
        where: { equipment: { workCenter: { departmentId } }, occurredAt: { lt: cutoff },
          OR: [{ restoredAt: null }, { restoredAt: { gt: from } }] },
        select: { code: true, status: true, occurredAt: true, restoredAt: true,
          equipment: { select: { id: true, name: true, workCenter: { select: { name: true } } } } },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }], take: 1001,
      });
      if (faults.length > 1000) throw new ConflictException('停机记录超过 1000 条，请缩小日期范围');
      const items = faults.map(row => ({ ...row,
        seconds: Math.floor((Math.min(row.restoredAt?.getTime() ?? cutoff.getTime(), cutoff.getTime()) -
          Math.max(from.getTime(), row.occurredAt.getTime())) / 1000),
      }));
      return { items, totalSeconds: items.reduce((sum, row) => sum + row.seconds, 0), asOf: cutoff };
    });
  }

  center(req: AuthRequest, raw: unknown) {
    const i = v.center.parse(raw);
    return this.command(req, p.manage, 'center.create', i, async (tx, actor) => {
      this.allow(actor, p.manage, i.departmentId);
      if (!(await tx.department.findUnique({ where: { id: i.departmentId } }))?.active) throw new ConflictException('部门不可用');
      return tx.workCenter.create({ data: { code: ref('WC'), name: i.name, departmentId: i.departmentId, dailyMinutes: i.dailyMinutes, createdById: actor.id } });
    });
  }

  machine(req: AuthRequest, raw: unknown) {
    const i = v.machine.parse(raw);
    return this.command(req, p.manage, 'machine.create', i, async (tx, actor) => {
      const row = await tx.workCenter.findUnique({ where: { id: i.workCenterId }, include: { department: { select: { active: true } } } });
      if (!row) throw new NotFoundException('工作中心不存在');
      this.allow(actor, p.manage, row.departmentId);
      if (!row.department.active || i.commissionedOn > businessDate()) throw new ConflictException('部门不可用或投用日期晚于今天');
      const machine = await tx.equipment.create({ data: { code: ref('EQ'), name: i.name, model: i.model, commissionedOn: new Date(i.commissionedOn),
        checkEveryDays: i.checkEveryDays, workCenterId: row.id, createdById: actor.id } });
      return { ...machine, departmentId: row.departmentId };
    });
  }

  private async machineRow(tx: Tx, actor: Principal, permission: string, id: string) {
    const row = await tx.equipment.findUnique({ where: { id }, include: { workCenter: center } });
    if (!row) throw new NotFoundException('设备不存在');
    this.allow(actor, permission, row.workCenter.departmentId);
    return row;
  }

  edit(req: AuthRequest, id: string, raw: unknown) {
    const i = v.change.parse(raw);
    return this.command(req, p.manage, 'machine.edit:' + id, i, async (tx, actor) => {
      const row = await this.machineRow(tx, actor, p.manage, id);
      if (row.status !== 'ACTIVE' || row.revision !== i.revision) throw new ConflictException('设备已停用或版本已变化');
      const updated = await tx.equipment.update({ where: { id }, data: { name: i.name, model: i.model, checkEveryDays: i.checkEveryDays, revision: { increment: 1 } } });
      return { ...updated, departmentId: row.workCenter.departmentId };
    });
  }

  retire(req: AuthRequest, id: string, raw: unknown) {
    const i = v.retire.parse(raw);
    return this.command(req, p.manage, 'machine.retire:' + id, i, async (tx, actor) => {
      const row = await this.machineRow(tx, actor, p.manage, id);
      if (row.status !== 'ACTIVE' || row.revision !== i.revision) throw new ConflictException('设备已停用或版本已变化');
      if (await tx.equipmentFault.count({ where: { equipmentId: id, status: activeFault } })) throw new ConflictException('请先处理未恢复故障');
      const updated = await tx.equipment.update({ where: { id }, data: { status: 'RETIRED', revision: { increment: 1 } } });
      return { ...updated, departmentId: row.workCenter.departmentId };
    });
  }

  private async registerFault(tx: Tx, actor: Principal, equipmentId: string, note: string, occurredAt: Date, inspectionId?: string) {
    const previous = await tx.equipmentFault.findFirst({ where: { equipmentId }, orderBy: { occurredAt: 'desc' } });
    if (previous && (!previous.restoredAt || occurredAt < previous.restoredAt)) throw new ConflictException('尚有未恢复故障或新停机与历史重叠');
    return tx.equipmentFault.create({ data: { code: ref('FAULT'), equipmentId, note, occurredAt, reportedById: actor.id, inspectionId } });
  }

  inspect(req: AuthRequest, id: string, raw: unknown) {
    const i = v.inspection.parse(raw);
    return this.command(req, p.inspect, 'inspection.create:' + id, i, async (tx, actor) => {
      const machine = await this.machineRow(tx, actor, p.inspect, id);
      if (machine.status !== 'ACTIVE') throw new ConflictException('设备已停用');
      if (await tx.equipmentFault.count({ where: { equipmentId: id, status: activeFault } })) throw new ConflictException('请先处理当前故障');
      const checkedOn = new Date(businessDate());
      const row = await tx.equipmentInspection.create({ data: { equipmentId: id, checkedOn, result: i.result, note: i.note, actorId: actor.id } });
      if (i.result === 'FAIL') await this.registerFault(tx, actor, id, i.note, new Date(), row.id);
      return { id: row.id, departmentId: machine.workCenter.departmentId, status: i.result };
    });
  }

  fault(req: AuthRequest, id: string, raw: unknown) {
    const i = v.fault.parse(raw);
    return this.command(req, p.inspect, 'fault.report:' + id, i, async (tx, actor) => {
      const machine = await this.machineRow(tx, actor, p.inspect, id);
      const occurredAt = new Date(i.occurredAt);
      const commissioned = new Date(machine.commissionedOn.toISOString().slice(0,10) + 'T00:00:00+08:00');
      if (machine.status !== 'ACTIVE' || occurredAt < commissioned || occurredAt > new Date()) throw new ConflictException('设备或故障时间不允许登记');
      return { ...await this.registerFault(tx, actor, id, i.note, occurredAt), departmentId: machine.workCenter.departmentId };
    });
  }

  transition(req: AuthRequest, id: string, action: string, raw: unknown) {
    const i = v.transition.parse(raw);
    const permission = action === 'restore' ? p.verify : p.repair;
    return this.command(req, permission, 'fault.' + action + ':' + id, i, async (tx, actor) => {
      const row = await tx.equipmentFault.findUnique({ where: { id }, include: { equipment: { include: { workCenter: true } } } });
      if (!row) throw new NotFoundException('故障记录不存在');
      const { departmentId } = row.equipment.workCenter;
      this.allow(actor, permission, departmentId);
      if (row.revision !== i.revision) throw new ConflictException('故障版本已变化');
      const at = new Date(i.at);
      const now = new Date();
      if (at > now) throw new ConflictException('不能登记未来维修或恢复时间');
      let data: Prisma.EquipmentFaultUncheckedUpdateInput;
      if (action === 'start' && row.status === 'REPORTED' && at >= row.occurredAt) {
        data = { status: 'REPAIRING', repairById: actor.id, repairStartedAt: at };
      } else if (action === 'repair' && row.status === 'REPAIRING' && row.repairStartedAt && at >= row.repairStartedAt) {
        if (row.repairById !== actor.id) throw new ForbiddenException('只有登记开修的人可提交此次维修完工');
        data = { status: 'AWAITING_VERIFY', repairedAt: at, repairNote: i.note };
      } else if (action === 'restore' && row.status === 'AWAITING_VERIFY' && row.repairedAt && at >= row.repairedAt) {
        if (row.repairById === actor.id) throw new ForbiddenException('维修人员不能验证本人维修');
        data = { status: 'RESTORED', restoredAt: at, verifiedById: actor.id, verificationNote: i.note };
      } else throw new ConflictException('故障状态或办理时间不允许此操作');
      return { ...await tx.equipmentFault.update({ where: { id }, data: { ...data, revision: { increment: 1 } } }), departmentId };
    });
  }
}
