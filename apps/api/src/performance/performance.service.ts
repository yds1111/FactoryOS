import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import * as v from './validation';

type Tx = Prisma.TransactionClient;
type MutationInput = { requestKey: string };
type Scoped = { departmentId: string; employeeId?: string | null };
type Receipt = Scoped & { id: string; revision: number; status: string };
export const performancePermissions = {
  self: 'hr.performance.self', manage: 'hr.performance.manage', approve: 'hr.performance.approve',
  evaluate: 'hr.performance.evaluate', appeal: 'hr.performance.appeal',
} as const;
const p = performancePermissions;
const views = { self: p.self, team: p.evaluate, manage: p.manage, appeals: p.appeal };
const cycleFields = { include: { kpiVersion: { include: { metrics: { orderBy: { code: 'asc' } } } } } } satisfies Prisma.PerformanceCycleDefaultArgs;
const reviewRelations = { cycle: true, appeal: true } as const;
type Review = Prisma.PerformanceReviewGetPayload<{ include: typeof reviewRelations }>;
const code = (prefix: string) => prefix + '-' + randomUUID();
const date = (value: Date) => value.toISOString().slice(0, 10);
const decimal = (value: string) => new Prisma.Decimal(value);
const receipt = (row: { id: string; status: string; revision: number }, departmentId: string, employeeId?: string) =>
  ({ id: row.id, status: row.status, revision: row.revision, departmentId, employeeId });

@Injectable()
export class PerformanceService {
  constructor(private readonly transaction: InventoryService) {}

  private departmentWhere(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (scope === 'ALL') return {};
    if (scope === 'DEPARTMENT') return { departmentId: actor.employee.departmentId };
    throw new ForbiddenException('该操作需要公司或部门绩效授权');
  }

  private allow(actor: Principal, permission: string, row: Scoped) {
    if (permission === p.self) {
      if (actor.employeeId !== row.employeeId) throw new NotFoundException('考核记录不在本人范围');
      return;
    }
    const scope = this.departmentWhere(actor, permission);
    if (scope.departmentId && scope.departmentId !== row.departmentId) throw new NotFoundException('记录不在绩效授权范围');
  }

  private revision(current: number, expected: number) {
    if (current !== expected) throw new ConflictException('记录已变化，请刷新');
  }

  private command(req: AuthRequest, permission: string, operation: string, input: MutationInput,
    run: (tx: Tx, actor: Principal) => Promise<Receipt>) {
    return this.transaction.run(req, permission, async (tx, actor) => {
      const session = await tx.session.findUniqueOrThrow({ where: { id: req.sessionId! }, select: { tokenHash: true } });
      const fingerprint = createHmac('sha256', session.tokenHash).update(JSON.stringify([operation, input])).digest('hex');
      const previous = await tx.performanceMutation.findUnique({ where: { actorId_requestKey: { actorId: actor.id, requestKey: input.requestKey } } });
      if (previous) {
        this.allow(actor, permission, previous);
        if (fingerprint !== previous.fingerprint) throw new ConflictException('请求编号与原操作不一致');
        return { id: previous.targetId, revision: previous.revision, status: previous.status };
      }
      const row = await run(tx, actor);
      await tx.performanceMutation.create({ data: {
        actorId: actor.id, requestKey: input.requestKey, fingerprint, departmentId: row.departmentId,
        employeeId: row.employeeId, targetId: row.id, revision: row.revision, status: row.status,
      } });
      await tx.auditLog.create({ data: {
        actorId: actor.id, targetId: row.id, action: 'performance.' + operation.split(':')[0],
        outcome: 'SUCCESS', details: { revision: row.revision },
      } });
      return { id: row.id, revision: row.revision, status: row.status };
    });
  }

  private findPermission(req: AuthRequest, choices: string[]) {
    const actor = req.principal!;
    const permission = choices.find(item => scopeFor(actor, item));
    if (!permission) throw new ForbiddenException('没有绩效权限');
    return permission;
  }

  options(req: AuthRequest, query: unknown) {
    const q = v.scoped.parse(query);
    const permission = this.findPermission(req, [p.manage, p.approve]);
    return this.transaction.run(req, permission, async (tx, actor) => {
      const scope = this.departmentWhere(actor, permission);
      if (q.departmentId) this.allow(actor, permission, { departmentId: q.departmentId });
      const departmentId = q.departmentId ?? scope.departmentId;
      const departments = await tx.department.findMany({ where: { active: true, id: scope.departmentId },
        select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 });
      const where = { departmentId };
      const [templates, cycles] = await Promise.all([
        tx.kpiVersion.findMany({ where, include: { department: { select: { name: true } }, metrics: { orderBy: { code: 'asc' } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 100 }),
        tx.performanceCycle.findMany({ where, include: { department: { select: { name: true } } },
          orderBy: [{ startsOn: 'desc' }, { id: 'desc' }], take: 100 }),
      ]);
      if (!departmentId || !scopeFor(actor, p.manage)) return { departments, templates, cycles, employees: [], evaluators: [] };
      this.allow(actor, p.manage, { departmentId });
      const employees = await tx.employee.findMany({ where: { departmentId, active: true, user: { enabled: true } },
        select: { id: true, name: true, employeeNo: true }, orderBy: { employeeNo: 'asc' }, take: 250 });
      const users = await tx.user.findMany({ where: { enabled: true, employee: { departmentId, active: true } }, include: userInclude, take: 250 });
      const evaluators = users.filter(user => ['ALL', 'DEPARTMENT'].includes(scopeFor(user, p.evaluate) ?? ''))
        .map(user => ({ id: user.id, name: user.employee.name, employeeId: user.employeeId }));
      return { departments, templates, cycles, employees, evaluators };
    });
  }

  reviews(req: AuthRequest, query: unknown) {
    const q = v.list.parse(query);
    const permission = views[q.view];
    return this.transaction.run(req, permission, async (tx, actor) => {
      const where: Prisma.PerformanceReviewWhereInput = {
        ...(q.view === 'self' ? { employeeId: actor.employeeId } : { cycle: this.departmentWhere(actor, permission) }),
        ...(q.view === 'team' && { evaluatorId: actor.id }),
        ...(q.view === 'appeals' && { appeal: { isNot: null } }),
        ...(q.q && { OR: [{ employeeNo: { contains: q.q } }, { employeeName: { contains: q.q } }, { cycle: { title: { contains: q.q } } }] }),
      };
      const items = await tx.performanceReview.findMany({ where, select: {
        id: true, code: true, employeeName: true, employeeNo: true, status: true, revision: true,
        cycle: { select: { title: true, startsOn: true, endsOn: true } }, appeal: { select: { status: true } },
      }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 15, skip: (q.page - 1) * 15 });
      return { items, total: await tx.performanceReview.count({ where }), pageSize: 15 };
    });
  }

  detail(req: AuthRequest, id: string) {
    const first = this.findPermission(req, Object.values(p).filter(item => item !== p.approve));
    return this.transaction.run(req, first, async (tx, actor) => {
      const row = await tx.performanceReview.findUnique({ where: { id }, include: {
        cycle: cycleFields, appeal: true, scores: true,
        evidence: { select: { id: true, note: true, createdAt: true,
          workReport: { select: { code: true } }, qualityRecord: { select: { code: true } } }, orderBy: { createdAt: 'asc' } },
      } });
      if (!row) throw new NotFoundException('绩效记录不存在');
      const own = actor.employeeId === row.employeeId && !!scopeFor(actor, p.self);
      const canDepartment = (permission: string) => {
        const scope = scopeFor(actor, permission);
        return scope === 'ALL' || scope === 'DEPARTMENT' && actor.employee.departmentId === row.cycle.departmentId;
      };
      const assigned = row.evaluatorId === actor.id && canDepartment(p.evaluate);
      const canManage = canDepartment(p.manage);
      const canResolve = !!row.appeal && canDepartment(p.appeal);
      if (!own && !assigned && !canManage && !canResolve) throw new NotFoundException('绩效记录不在授权范围');
      const visible = row.status === 'PUBLISHED' || actor.employeeId !== row.employeeId && (assigned || canManage);
      const result = { ...row, scores: visible ? row.scores : row.scores.filter(score => score.phase === 'SELF'),
        supervisorComment: visible ? row.supervisorComment : null, supervisorTotal: visible ? row.supervisorTotal : null,
        actions: { own, assigned, canResolve: canResolve && actor.employeeId !== row.employeeId && row.evaluatorId !== actor.id } };
      await tx.auditLog.create({ data: { actorId: actor.id, targetId: id, action: 'performance.read', outcome: 'SUCCESS',
        details: { revision: row.revision } } });
      return result;
    });
  }

  createTemplate(req: AuthRequest, body: unknown) {
    const input = v.template.parse(body);
    return this.command(req, p.manage, 'template.create', input, async (tx, actor) => {
      this.allow(actor, p.manage, input);
      if (!(await tx.department.findUnique({ where: { id: input.departmentId } }))?.active) throw new ConflictException('部门不可用');
      const total = input.metrics.reduce((sum, row) => sum.add(row.weight), decimal('0'));
      if (!total.eq(100) || input.metrics.some(metric => decimal(metric.weight).lte(0)) ||
        new Set(input.metrics.map(metric => metric.code)).size !== input.metrics.length)
        throw new ConflictException('指标编码须唯一，各权重大于零，合计 100%');
      const version = (await tx.kpiVersion.aggregate({ where: { departmentId: input.departmentId, title: input.title },
        _max: { version: true } }))._max.version ?? 0;
      const row = await tx.kpiVersion.create({ data: {
        code: code('KPI'), departmentId: input.departmentId, title: input.title, version: version + 1, createdById: actor.id,
        metrics: { create: input.metrics.map(metric => ({ ...metric, weight: decimal(metric.weight) })) },
      } });
      return receipt(row, row.departmentId);
    });
  }

  approveTemplate(req: AuthRequest, id: string, body: unknown) {
    const input = v.action.parse(body);
    return this.command(req, p.approve, 'template.approve:' + id, input, async (tx, actor) => {
      const row = await tx.kpiVersion.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('KPI 版本不存在');
      this.allow(actor, p.approve, row);
      this.revision(row.revision, input.revision);
      if (row.status !== 'DRAFT') throw new ConflictException('KPI 版本已批准');
      if (row.createdById === actor.id) throw new ForbiddenException('KPI 编制者不能自审');
      return receipt(await tx.kpiVersion.update({ where: { id }, data: { status: 'APPROVED', approvedById: actor.id, revision: { increment: 1 } } }), row.departmentId);
    });
  }

  createCycle(req: AuthRequest, body: unknown) {
    const input = v.cycle.parse(body);
    return this.command(req, p.manage, 'cycle.create', input, async (tx, actor) => {
      const version = await tx.kpiVersion.findUnique({ where: { id: input.kpiVersionId } });
      if (!version) throw new NotFoundException('KPI 版本不存在');
      this.allow(actor, p.manage, version);
      if (version.status !== 'APPROVED' || input.startsOn > input.endsOn || input.endsOn > input.appealBy)
        throw new ConflictException('请选择已批准 KPI，并核对周期起止及申诉日期');
      const row = await tx.performanceCycle.create({ data: {
        code: code('PC'), departmentId: version.departmentId, kpiVersionId: version.id, title: input.title,
        startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn), appealBy: new Date(input.appealBy), createdById: actor.id,
      } });
      return receipt(row, row.departmentId);
    });
  }

  extendCycle(req: AuthRequest, id: string, body: unknown) {
    const input = v.extend.parse(body);
    return this.command(req, p.manage, 'cycle.extend:' + id, input, async (tx, actor) => {
      const cycle = await tx.performanceCycle.findUnique({ where: { id } });
      if (!cycle) throw new NotFoundException('绩效周期不存在');
      this.allow(actor, p.manage, cycle);
      this.revision(cycle.revision, input.revision);
      const oldDeadline = date(cycle.appealBy);
      if (cycle.status !== 'OPEN' || input.appealBy <= oldDeadline || input.appealBy <= businessDate())
        throw new ConflictException('只能延长开放周期的办理期限，新期限须晚于今天和原截止日');
      const next = await tx.performanceCycle.update({ where: { id }, data: { appealBy: new Date(input.appealBy), revision: { increment: 1 } } });
      await tx.auditLog.create({ data: { actorId: actor.id, targetId: id, action: 'performance.cycle.deadline', outcome: 'SUCCESS',
        details: { previous: oldDeadline, current: input.appealBy, revision: next.revision } } });
      return receipt(next, cycle.departmentId);
    });
  }

  closeCycle(req: AuthRequest, id: string, body: unknown) {
    const input = v.action.parse(body);
    return this.command(req, p.manage, 'cycle.close:' + id, input, async (tx, actor) => {
      const cycle = await tx.performanceCycle.findUnique({ where: { id } });
      if (!cycle) throw new NotFoundException('绩效周期不存在');
      this.allow(actor, p.manage, cycle);
      this.revision(cycle.revision, input.revision);
      if (cycle.status !== 'OPEN' || businessDate() <= date(cycle.appealBy)) throw new ConflictException('申诉窗口结束后方可关闭');
      if (await tx.performanceReview.count({ where: { cycleId: id, OR: [{ status: { not: 'PUBLISHED' } }, { appeal: { status: 'OPEN' } }] } }))
        throw new ConflictException('周期仍有未发布考核或待处理申诉');
      return receipt(await tx.performanceCycle.update({ where: { id }, data: { status: 'CLOSED', revision: { increment: 1 } } }), cycle.departmentId);
    });
  }

  createReview(req: AuthRequest, body: unknown) {
    const input = v.review.parse(body);
    return this.command(req, p.manage, 'review.create', input, async (tx, actor) => {
      const cycle = await tx.performanceCycle.findUnique({ where: { id: input.cycleId } });
      if (!cycle) throw new NotFoundException('绩效周期不存在');
      this.allow(actor, p.manage, cycle);
      if (cycle.status !== 'OPEN' || businessDate() > date(cycle.appealBy)) throw new ConflictException('周期已结束');
      const employee = await tx.employee.findFirst({ where: { id: input.employeeId, active: true, departmentId: cycle.departmentId,
        user: { enabled: true } }, select: { id: true, employeeNo: true, name: true } });
      const evaluator = await tx.user.findFirst({ where: { id: input.evaluatorId, enabled: true,
        employee: { active: true, departmentId: cycle.departmentId } }, include: userInclude });
      if (!employee || !evaluator || evaluator.employeeId === employee.id || !['ALL', 'DEPARTMENT'].includes(scopeFor(evaluator, p.evaluate) ?? ''))
        throw new ConflictException('员工和指定主管须为周期同部门的不同有效人员，主管需要评价权限');
      const row = await tx.performanceReview.create({ data: {
        code: code('PERF'), cycleId: cycle.id, employeeId: employee.id, employeeName: employee.name,
        employeeNo: employee.employeeNo, evaluatorId: evaluator.id, createdById: actor.id,
      } });
      return receipt(row, cycle.departmentId, employee.id);
    });
  }

  private async review(tx: Tx, actor: Principal, permission: string, id: string) {
    const row = await tx.performanceReview.findUnique({ where: { id }, include: reviewRelations });
    if (!row) throw new NotFoundException('绩效记录不存在');
    this.allow(actor, permission, { departmentId: row.cycle.departmentId, employeeId: row.employeeId });
    if (permission === p.evaluate && (row.evaluatorId !== actor.id || row.employeeId === actor.employeeId)) throw new ForbiddenException('只能评价明确指派给本人的考核');
    return row;
  }

  private open(row: Review, allowLate = false) {
    const today = businessDate();
    if (row.cycle.status !== 'OPEN' || today < date(row.cycle.startsOn) || !allowLate && today > date(row.cycle.appealBy))
      throw new ConflictException('当前业务日期不在考核办理窗口');
  }

  submit(req: AuthRequest, id: string, body: unknown, phase: 'SELF' | 'SUPERVISOR') {
    const input = v.submission.parse(body);
    const permission = phase === 'SELF' ? p.self : p.evaluate;
    return this.command(req, permission, 'score.' + phase.toLowerCase() + ':' + id, input, async (tx, actor) => {
      const row = await this.review(tx, actor, permission, id);
      this.revision(row.revision, input.revision);
      this.open(row, phase === 'SUPERVISOR');
      if (row.status !== (phase === 'SELF' ? 'DRAFT' : 'SELF_SUBMITTED')) throw new ConflictException('当前状态不能提交此阶段评价');
      const metrics = await tx.kpiMetric.findMany({ where: { versionId: row.cycle.kpiVersionId }, select: { id: true, weight: true } });
      const scores = new Map(input.scores.map(item => [item.metricId, decimal(item.value)]));
      if (metrics.length !== input.scores.length || !metrics.every(metric => scores.has(metric.id))) throw new ConflictException('请逐项完成固定版本的全部指标');
      await tx.performanceScore.createMany({ data: metrics.map(metric => ({ reviewId: id, metricId: metric.id, phase, value: scores.get(metric.id)! })) });
      const total = metrics.reduce((sum, metric) => sum.add(metric.weight.mul(scores.get(metric.id)!)), decimal('0'))
        .div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const next = await tx.performanceReview.update({ where: { id }, data: {
        revision: { increment: 1 },
        ...(phase === 'SELF' ? { selfComment: input.comment, status: 'SELF_SUBMITTED' } :
          { supervisorComment: input.comment, supervisorTotal: total, status: 'EVALUATED' }),
      } });
      return receipt(next, row.cycle.departmentId, row.employeeId);
    });
  }

  publish(req: AuthRequest, id: string, body: unknown) {
    const input = v.action.parse(body);
    return this.command(req, p.evaluate, 'review.publish:' + id, input, async (tx, actor) => {
      const row = await this.review(tx, actor, p.evaluate, id);
      this.revision(row.revision, input.revision);
      this.open(row, true);
      if (row.status !== 'EVALUATED') throw new ConflictException('请先提交主管评价');
      if (businessDate() >= date(row.cycle.appealBy)) throw new ConflictException('请在申诉截止日前发布，以保留员工申诉时间');
      const next = await tx.performanceReview.update({ where: { id }, data: { status: 'PUBLISHED', revision: { increment: 1 }, publishedAt: new Date() } });
      return receipt(next, row.cycle.departmentId, row.employeeId);
    });
  }

  evidence(req: AuthRequest, id: string, body: unknown) {
    const input = v.evidence.parse(body);
    const self = input.role === 'SELF';
    const permission = self ? p.self : p.evaluate;
    return this.command(req, permission, 'evidence.add:' + id, input, async (tx, actor) => {
      const row = await this.review(tx, actor, permission, id);
      this.revision(row.revision, input.revision);
      this.open(row, !self);
      if (row.status !== (self ? 'DRAFT' : 'SELF_SUBMITTED')) throw new ConflictException('本阶段证据已封存');
      const where = { code: input.sourceCode, departmentId: row.cycle.departmentId };
      const within = { gte: row.cycle.startsOn, lte: row.cycle.endsOn };
      const report = input.kind === 'WORK_REPORT' ? await tx.workReport.findFirst({ where: {
        ...where, author: { employeeId: row.employeeId }, kind: 'PRODUCTION', status: 'APPROVED', workDate: within,
      }, select: { id: true } }) : null;
      const quality = input.kind === 'QUALITY' ? await tx.qualityRecord.findFirst({ where: {
        ...where, operation: { assigneeId: row.employeeId }, stage: 'PROCESS', status: 'APPROVED', businessDate: within,
      }, select: { id: true } }) : null;
      if (input.kind === 'WORK_REPORT' && !report || input.kind === 'QUALITY' && !quality)
        throw new NotFoundException('来源不在此员工、周期或部门的已批准事实范围');
      await tx.performanceEvidence.create({ data: { reviewId: id, authorId: actor.id, note: input.note,
        workReportId: report?.id, qualityRecordId: quality?.id } });
      return receipt(await tx.performanceReview.update({ where: { id }, data: { revision: { increment: 1 } } }), row.cycle.departmentId, row.employeeId);
    });
  }

  appeal(req: AuthRequest, id: string, body: unknown) {
    const input = v.appeal.parse(body);
    return this.command(req, p.self, 'appeal.create:' + id, input, async (tx, actor) => {
      const row = await this.review(tx, actor, p.self, id);
      this.revision(row.revision, input.revision);
      this.open(row);
      if (row.status !== 'PUBLISHED' || row.appeal) throw new ConflictException('仅可对已发布评价发起一次申诉');
      const appeal = await tx.performanceAppeal.create({ data: { reviewId: id, authorId: actor.id, reason: input.reason } });
      return receipt(appeal, row.cycle.departmentId, row.employeeId);
    });
  }

  resolve(req: AuthRequest, id: string, body: unknown) {
    const input = v.resolve.parse(body);
    return this.command(req, p.appeal, 'appeal.resolve:' + id, input, async (tx, actor) => {
      const row = await tx.performanceAppeal.findUnique({ where: { id }, include: { review: { include: { cycle: true } } } });
      if (!row) throw new NotFoundException('申诉不存在');
      const review = row.review;
      this.allow(actor, p.appeal, { departmentId: review.cycle.departmentId });
      this.revision(row.revision, input.revision);
      if (row.authorId === actor.id || review.evaluatorId === actor.id || review.employeeId === actor.employeeId)
        throw new ForbiddenException('本人和原主管评价人不能处理该申诉');
      if (row.status !== 'OPEN' || review.cycle.status !== 'OPEN') throw new ConflictException('申诉已处理或周期已关闭');
      return receipt(await tx.performanceAppeal.update({ where: { id }, data: {
        status: 'RESOLVED', resolvedById: actor.id, resolvedAt: new Date(), conclusion: input.conclusion, revision: { increment: 1 },
      } }), review.cycle.departmentId, review.employeeId);
    });
  }
}
