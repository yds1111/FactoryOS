import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseService } from '../database.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { securityLock } from '../iam/auth.service';
import { validateAttachment } from '../master/file-validation';
import { pageInput, reportInput, reportQuery, reviewInput, submitInput, taskInput, taskQuery } from './validation';
import { revision } from '../business/validation';
import { businessDate } from '@factoryos/shared';
type Tx = Prisma.TransactionClient;
const taskInclude = { assignee: { select: { id: true, name: true } }, workOrder: { select: { id: true, code: true, status: true, plannedQuantity: true, approvedGood: true, approvedBad: true, approvedMinutes: true, productVersion: { select: { name: true, version: true, unit: true } } } } } as const;
const fileSelect = { id: true, originalName: true, mimeType: true, size: true, createdAt: true } as const;
const reportInclude = { task: { include: taskInclude }, author: { select: { employee: { select: { name: true } } } }, attachments: { select: fileSelect } } as const;
function today() { return businessDate(); }
function code(prefix: string) { return `${prefix}-${randomUUID().replaceAll('-','').toUpperCase()}`; }

@Injectable()
export class WorkplaceService {
  constructor(private readonly db: DatabaseService) {}
  private async run<T>(req: AuthRequest, permission: string, fn: (tx: Tx, actor: Principal) => Promise<T>) {
    try {
      return await this.db.$transaction(async tx => {
        await securityLock(tx);
        const actor = await tx.user.findUnique({ where: { id: req.principal!.id }, include: userInclude });
        const session = await tx.session.findUnique({ where: { id: req.sessionId! } });
        if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.userId !== actor.id || session.expiresAt <= new Date()) throw new UnauthorizedException('会话失效');
        if (actor.mustChangePassword || !scopeFor(actor, permission)) throw new ForbiddenException('没有此员工平台操作权限');
        return fn(tx, actor);
      }, { timeout: 20000 });
    } catch (e) {
      if (e instanceof ForbiddenException || e instanceof NotFoundException) await this.db.auditLog.create({ data: { actorId: req.principal?.id, action: 'workplace.access.denied', outcome: 'DENIED', details: { permission } } });
      throw e;
    }
  }
  private department(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (!scope || scope === 'SELF') throw new ForbiddenException('此操作需要团队管理权限');
    return scope === 'ALL' ? {} : { departmentId: actor.employee.departmentId };
  }
  taskScope(actor: Principal) {
    const scope = scopeFor(actor, 'task.read');
    if (!scope) throw new ForbiddenException();
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { assigneeId: actor.employeeId };
  }
  private async task(tx: Tx, actor: Principal, id: string) {
    const row = await tx.employeeTask.findFirst({ where: { id, ...this.taskScope(actor) }, include: taskInclude });
    if (!row) throw new NotFoundException('任务不存在或无权访问');
    return row;
  }
  private async report(tx: Tx, actor: Principal, id: string, own = false) {
    const scope = scopeFor(actor, 'report.read');
    const where: Prisma.WorkReportWhereInput = own || scope === 'SELF' || !scope ? { authorId: actor.id } : { OR: [{ authorId: actor.id }, { status: { not: 'DRAFT' }, ...(scope === 'ALL' ? {} : { departmentId: actor.employee.departmentId }) }] };
    const row = await tx.workReport.findFirst({ where: { id, ...where }, include: reportInclude });
    if (!row) throw new NotFoundException('记录不存在或无权访问');
    return row;
  }
  private log(tx: Tx, req: AuthRequest, targetId: string, action: string, details: Prisma.InputJsonObject = {}) {
    return tx.auditLog.create({ data: { actorId: req.principal!.id, targetId, action: `workplace.${action}`, outcome: 'SUCCESS', ip: req.ip, details } });
  }
  tasks(req: AuthRequest, query: unknown) {
    const input = taskQuery.parse(query);
    return this.run(req, 'task.read', async (tx, actor) => {
      const where: Prisma.EmployeeTaskWhereInput = { ...(input.view === 'mine' ? { assigneeId: actor.employeeId } : this.department(actor, 'task.read')), status: input.overdue === 'true' ? 'OPEN' : input.status, ...(input.overdue === 'true' ? { dueDate: { lt: new Date(`${today()}T00:00:00Z`) } } : {}) };
      return { items: await tx.employeeTask.findMany({ where, include: taskInclude, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.employeeTask.count({ where }) };
    });
  }
  getTask(req: AuthRequest, id: string) { return this.run(req, 'task.read', (tx, actor) => this.task(tx, actor, id)); }
  options(req: AuthRequest, query: unknown) {
    const input = z.object({ type: z.enum(['employees','works']), q: z.string().max(120).default(''), page: z.coerce.number().int().min(1).default(1) }).strict().parse(query);
    return this.run(req, 'task.assign', async (tx, actor) => {
      const scope = this.department(actor, 'task.assign'), pagination = { take: 30, skip: (input.page - 1) * 30 };
      if (input.type === 'employees') return tx.employee.findMany({ where: { active: true, department: { active: true }, ...scope, name: { contains: input.q, mode: 'insensitive' } }, select: { id: true, name: true }, orderBy: { id: 'asc' }, ...pagination });
      return tx.businessDocument.findMany({ where: { kind: 'WORK_ORDER', status: { in: ['RELEASED','IN_PROGRESS'] }, ...scope, code: { contains: input.q, mode: 'insensitive' } }, select: { id: true, code: true, title: true, plannedQuantity: true }, orderBy: { id: 'asc' }, ...pagination });
    });
  }
  assign(req: AuthRequest, body: unknown) {
    const input = taskInput.parse(body);
    return this.run(req, 'task.assign', async (tx, actor) => {
      const assignee = await tx.employee.findFirst({ where: { id: input.assigneeId, active: true, department: { active: true }, user: { enabled: true }, ...this.department(actor, 'task.assign') } });
      if (!assignee) throw new NotFoundException('员工不可用或不在授权部门');
      if (input.workOrderId) {
        if(await tx.productionExecution.count({where:{workOrderId:input.workOrderId}}))throw new ConflictException('该工单采用工序派工，请在生产工作台分配工序');
        const work = await tx.businessDocument.findFirst({ where: { id: input.workOrderId, kind: 'WORK_ORDER', departmentId: assignee.departmentId, status: { in: ['RELEASED','IN_PROGRESS'] } } });
        if (!work) throw new ConflictException('工单未下达、已结束或部门不匹配');
        const allocated = await tx.employeeTask.aggregate({ where: { workOrderId: work.id }, _sum: { plannedQuantity: true } });
        if ((allocated._sum.plannedQuantity ?? new Prisma.Decimal(0)).plus(input.plannedQuantity!).greaterThan(work.plannedQuantity!)) throw new ConflictException('派工数量超过工单剩余未分配数量');
      }
      const row = await tx.employeeTask.create({ data: { ...input, dueDate: new Date(`${input.dueDate}T00:00:00Z`), code: code('TK'), departmentId: assignee.departmentId, assignedById: actor.id } });
      await this.log(tx, req, row.id, 'task.assigned', { assigneeId: row.assigneeId, kind: row.kind, workOrderId: row.workOrderId });
      return row;
    });
  }
  comments(req: AuthRequest, id: string, query: unknown) {
    const input = pageInput.parse(query);
    return this.run(req, 'task.read', async (tx, actor) => {
      await this.task(tx, actor, id);
      return { items: await tx.taskComment.findMany({ where: { taskId: id }, include: { author: { select: { employee: { select: { name: true } } } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.taskComment.count({ where: { taskId: id } }) };
    });
  }
  comment(req: AuthRequest, id: string, body: unknown) {
    const input = z.object({ content: z.string().trim().min(1).max(2000) }).strict().parse(body);
    return this.run(req, 'task.assign', async (tx, actor) => {
      if (!await tx.employeeTask.findFirst({ where: { id, ...this.department(actor, 'task.assign') } })) throw new NotFoundException();
      const row = await tx.taskComment.create({ data: { taskId: id, authorId: actor.id, content: input.content } });
      await this.log(tx, req, id, 'task.commented', { commentId: row.id });
      return row;
    });
  }
  reports(req: AuthRequest, query: unknown) {
    const input = reportQuery.parse(query);
    return this.run(req, 'report.read', async (tx, actor) => {
      const where: Prisma.WorkReportWhereInput = { ...(input.view === 'mine' ? { authorId: actor.id } : { ...this.department(actor, 'report.read'), NOT: { status: 'DRAFT' } }), kind: input.kind, status: input.status };
      return { items: await tx.workReport.findMany({ where, include: { author: { select: { employee: { select: { name: true } } } }, task: { select: { title: true, code: true } } }, orderBy: [{ workDate: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.workReport.count({ where }) };
    });
  }
  getReport(req: AuthRequest, id: string) { return this.run(req, 'report.read', (tx, actor) => this.report(tx, actor, id)); }
  save(req: AuthRequest, body: unknown, id?: string) {
    const raw = z.record(z.string(), z.unknown()).parse(body);
    const expected = id ? revision.parse(raw.revision) : undefined;
    const copy = { ...raw }; if (id) delete copy.revision;
    const input = reportInput.parse(copy);
    if (input.workDate > today()) throw new ConflictException('不能填写未来日期的工作记录');
    return this.run(req, 'report.write', async (tx, actor) => {
      const before = id ? await this.report(tx, actor, id, true) : undefined;
      if(before?.operationId)throw new ConflictException('工序报工请在工序生产工作台编辑，不能改变计量口径');
      if (before && (before.revision !== expected || !['DRAFT','RETURNED'].includes(before.status) || before.kind !== input.kind || before.taskId !== (input.taskId ?? null))) throw new ConflictException('只能修改自己的草稿或退回记录，类别及任务不可更换');
      let task;
      if (input.taskId) {
        task = await tx.employeeTask.findFirst({ where: { id: input.taskId, assigneeId: actor.employeeId, departmentId: actor.employee.departmentId, status: 'OPEN' }, include: { workOrder: true } });
        if (!task || task.kind !== (input.kind === 'DAILY' ? 'GENERAL' : 'PRODUCTION')) throw new ConflictException('任务不可用或与日报/报工类型不符');
        if (task.workOrder && !['RELEASED','IN_PROGRESS'].includes(task.workOrder.status)) throw new ConflictException('工单未下达或已结束');
        if(task.workOrderId&&await tx.productionExecution.count({where:{workOrderId:task.workOrderId}}))throw new ConflictException('该工单采用工序计量，请从工序报工，不得再累计工单级产量');
      }
      if (input.kind === 'DAILY' && !task && input.progress) throw new ConflictException('没有任务时不能填写任务进度');
      const good = new Prisma.Decimal(input.kind === 'PRODUCTION' ? input.goodQuantity : 0), bad = new Prisma.Decimal(input.kind === 'PRODUCTION' ? input.badQuantity : 0), completed = new Prisma.Decimal(input.kind === 'PRODUCTION' ? input.completedQuantity : 0);
      if (!good.plus(bad).equals(completed)) throw new ConflictException('完成数量必须等于合格数量加不良数量');
      if (input.kind === 'PRODUCTION' && completed.greaterThan(task!.plannedQuantity!)) throw new ConflictException('报工数量超过任务计划数量');
      const data = { kind: input.kind, taskId: input.taskId ?? null, workDate: new Date(`${input.workDate}T00:00:00Z`), startMinute: input.startMinute, endMinute: input.endMinute, minutes: input.endMinute - input.startMinute, content: input.content, exception: input.exception, goodQuantity: good, badQuantity: bad, completedQuantity: completed, progress: input.kind === 'DAILY' ? input.progress : 0 };
      const row = before ? await tx.workReport.update({ where: { id }, data: { ...data, revision: { increment: 1 } } }) : await tx.workReport.create({ data: { ...data, code: code(input.kind === 'DAILY' ? 'DR' : 'PR'), authorId: actor.id, departmentId: actor.employee.departmentId } });
      await this.log(tx, req, row.id, before ? 'report.edited' : 'report.drafted', { kind: row.kind, revision: row.revision });
      return row;
    });
  }
  private async noOverlap(tx: Tx, report: { id: string; authorId: string; workDate: Date; startMinute: number; endMinute: number }) {
    const overlap = await tx.workReport.findFirst({ where: { id: { not: report.id }, authorId: report.authorId, workDate: report.workDate, status: { in: ['SUBMITTED','APPROVED'] }, startMinute: { lt: report.endMinute }, endMinute: { gt: report.startMinute } } });
    if (overlap) throw new ConflictException('此时段已有待审核或已通过记录，普通日报与生产报工不能重复计时');
  }
  submit(req: AuthRequest, id: string, body: unknown) {
    const input = submitInput.parse(body);
    return this.run(req, 'report.write', async (tx, actor) => {
      const row = await this.report(tx, actor, id, true);
      if(row.operationId)throw new ConflictException('工序报工请从工序工作台提交');
      const duplicate = await tx.reportSubmission.findUnique({ where: { requestKey: input.requestKey } });
      if (duplicate) {
        if (duplicate.reportId !== id) throw new ConflictException('提交凭据已用于其他记录');
        return { id, duplicate: true, status: row.status, revision: row.revision };
      }
      if (row.revision !== input.revision || !['DRAFT','RETURNED'].includes(row.status)) throw new ConflictException('记录已提交或版本已变化');
      if (row.departmentId !== actor.employee.departmentId) throw new ForbiddenException('所属部门已变化，请联系主管处理原记录');
      if (row.task && (row.task.status !== 'OPEN' || row.task.assigneeId !== actor.employeeId || row.task.departmentId !== actor.employee.departmentId)) throw new ConflictException('任务已关闭或归属变化');
      if (row.task?.workOrder && !['RELEASED','IN_PROGRESS'].includes(row.task.workOrder.status)) throw new ConflictException('工单已结束');
      await this.noOverlap(tx, row);
      const updated = await tx.workReport.update({ where: { id }, data: { status: 'SUBMITTED', revision: { increment: 1 }, reviewNote: null } });
      const snapshot = { kind: row.kind, workDate: row.workDate.toISOString(), startMinute: row.startMinute, endMinute: row.endMinute, minutes: row.minutes, content: row.content, exception: row.exception, completedQuantity: row.completedQuantity.toString(), goodQuantity: row.goodQuantity.toString(), badQuantity: row.badQuantity.toString(), progress: row.progress, attachmentIds: row.attachments.map(f => f.id) };
      await tx.reportSubmission.create({ data: { requestKey: input.requestKey, reportId: id, revision: updated.revision, snapshot } });
      await this.log(tx, req, id, 'report.submitted', { revision: updated.revision });
      return updated;
    });
  }
  review(req: AuthRequest, id: string, body: unknown) {
    const input = reviewInput.parse(body);
    return this.run(req, 'report.review', async (tx, actor) => {
      const row = await tx.workReport.findFirst({ where: { id, ...this.department(actor, 'report.review') }, include: { task: { include: { workOrder: true } }, author: { include: { employee: true } } } });
      if (!row) throw new NotFoundException('记录不在授权团队');
      if(row.operationId)throw new ConflictException('工序报工请从工序工作台审核，避免重复累计工单产量');
      if (row.authorId === actor.id) throw new ForbiddenException('不能审核自己的记录');
      if (row.status !== 'SUBMITTED' || row.revision !== input.revision) throw new ConflictException('记录已审核或版本已变化');
      if (input.decision === 'APPROVED') {
        if (!row.author.enabled || !row.author.employee.active || row.author.employee.departmentId !== row.departmentId) throw new ConflictException('员工已停用或调动，请退回处理');
        await this.noOverlap(tx, row);
        if (row.task) {
          const task = row.task;
          if (task.status !== 'OPEN' || task.assigneeId !== row.author.employeeId || task.departmentId !== row.departmentId) throw new ConflictException('任务已完成或归属变化，请退回处理');
          if (row.kind === 'PRODUCTION') {
            if(task.workOrderId&&await tx.productionExecution.count({where:{workOrderId:task.workOrderId}}))throw new ConflictException('工序工单禁止旧工单级报工累计');
            const work = task.workOrder;
            if (!work || !['RELEASED','IN_PROGRESS'].includes(work.status)) throw new ConflictException('工单已结束，不能更新进度');
            const good = task.approvedGood.plus(row.goodQuantity), bad = task.approvedBad.plus(row.badQuantity), completed = good.plus(bad);
            const workGood = work.approvedGood.plus(row.goodQuantity), workBad = work.approvedBad.plus(row.badQuantity);
            if (completed.greaterThan(task.plannedQuantity!) || workGood.plus(workBad).greaterThan(work.plannedQuantity!)) throw new ConflictException('审核后数量超过任务或工单计划，请退回修改');
            await tx.employeeTask.update({ where: { id: task.id }, data: { approvedGood: good, approvedBad: bad, approvedMinutes: { increment: row.minutes }, progress: completed.div(task.plannedQuantity!).mul(100).floor().toNumber(), status: completed.equals(task.plannedQuantity!) ? 'COMPLETED' : 'OPEN', revision: { increment: 1 } } });
            await tx.businessDocument.update({ where: { id: work.id }, data: { approvedGood: workGood, approvedBad: workBad, approvedMinutes: { increment: row.minutes }, status: workGood.plus(workBad).equals(work.plannedQuantity!) ? 'COMPLETED' : 'IN_PROGRESS', revision: { increment: 1 } } });
            await this.log(tx, req, work.id, 'work.progress.updated', { reportId: id, good: row.goodQuantity.toString(), bad: row.badQuantity.toString(), minutes: row.minutes });
          } else {
            if (row.progress < task.progress) throw new ConflictException('任务进度不能回退，请退回修改');
            await tx.employeeTask.update({ where: { id: task.id }, data: { approvedMinutes: { increment: row.minutes }, progress: row.progress, status: row.progress === 100 ? 'COMPLETED' : 'OPEN', revision: { increment: 1 } } });
          }
          await this.log(tx, req, task.id, 'task.progress.updated', { reportId: id, kind: row.kind });
        }
      }
      const updated = await tx.workReport.update({ where: { id }, data: { status: input.decision, reviewNote: input.note, reviewedById: actor.id, approvedAt: input.decision === 'APPROVED' ? new Date() : null, revision: { increment: 1 } } });
      await this.log(tx, req, id, `report.${input.decision.toLowerCase()}`, { note: input.note, revision: updated.revision });
      return updated;
    });
  }
  history(req: AuthRequest, id: string, query: unknown) {
    const input = pageInput.parse(query);
    return this.run(req, 'report.read', async (tx, actor) => {
      await this.report(tx, actor, id);
      return { items: await tx.auditLog.findMany({ where: { targetId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize }), total: await tx.auditLog.count({ where: { targetId: id } }), submissions: await tx.reportSubmission.findMany({ where: { reportId: id }, select: { id: true, revision: true, snapshot: true, createdAt: true }, orderBy: { revision: 'desc' }, skip: (input.page - 1) * input.pageSize, take: input.pageSize }) };
    });
  }
  summary(req: AuthRequest, query: unknown) {
    const input = z.object({ view: z.enum(['mine','team']).default('mine'), from: z.iso.date(), to: z.iso.date() }).strict().refine(v => v.from <= v.to).parse(query);
    return this.run(req, 'report.read', async (tx, actor) => {
      const where: Prisma.WorkReportWhereInput = { ...(input.view === 'mine' ? { authorId: actor.id } : this.department(actor, 'report.read')), status: 'APPROVED', workDate: { gte: new Date(input.from), lte: new Date(input.to) } };
      const rows = await tx.workReport.groupBy({ by: ['kind'], where, _sum: { minutes: true, completedQuantity: true, goodQuantity: true, badQuantity: true }, _count: true });
      return { from: input.from, to: input.to, items: rows }; // Separate ledgers; no production quantity is ever sourced from DAILY.
    });
  }
  async upload(req: AuthRequest, id: string, file: Express.Multer.File | undefined, body: unknown) {
    const input = z.object({ revision: z.coerce.number().int().positive() }).strict().parse(body);
    await this.run(req, 'report.write', (tx, actor) => this.report(tx, actor, id, true));
    const data = await validateAttachment(file);
    if (!['image/png','image/jpeg'].includes(data.mimeType)) throw new ConflictException('工作记录附件仅允许PNG/JPEG照片');
    return this.run(req, 'report.write', async (tx, actor) => {
      const row = await this.report(tx, actor, id, true);
      if (!['DRAFT','RETURNED'].includes(row.status) || row.revision !== input.revision) throw new ConflictException('仅草稿或退回记录允许补充照片');
      if (row.attachments.length >= 20) throw new ConflictException('每条记录最多20张照片');
      const attachment = await tx.attachment.create({ data: { ...data, reportId: id, uploadedById: actor.id }, select: fileSelect });
      await tx.workReport.update({ where: { id }, data: { revision: { increment: 1 } } });
      await this.log(tx, req, id, 'photo.uploaded', { fileId: attachment.id, sha256: data.sha256 });
      return attachment;
    });
  }
  download(req: AuthRequest, id: string, fileId: string) { return this.run(req, 'report.read', async (tx, actor) => {
    await this.report(tx, actor, id);
    const file = await tx.attachment.findFirst({ where: { id: fileId, reportId: id } });
    if (!file) throw new NotFoundException('照片不存在或不属于该记录');
    await this.log(tx, req, id, 'photo.downloaded', { fileId });
    return file;
  }); }
}
