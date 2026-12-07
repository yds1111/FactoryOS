import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import * as v from './validation';

export const trainingPermissions = {
  self: 'hr.training.self', read: 'hr.training.read', manage: 'hr.training.manage',
  assess: 'hr.training.assess', certify: 'hr.training.certify',
} as const;
const p = trainingPermissions;
const today = () => new Date(businessDate());
const code = (prefix: string) => prefix + '-' + randomUUID();
type Tx = Prisma.TransactionClient;
type Receipt = { id: string; departmentId: string; status: string; revision: number };
const receipt = (row: { id: string; status?: string; revision?: number }, departmentId: string): Receipt =>
  ({ id: row.id, departmentId, status: row.status ?? 'RECORDED', revision: row.revision ?? 1 });
const courseDetails = { qualification: true, department: { select: { name: true } } } as const;
const sessionDetails = { course: { include: courseDetails }, trainer: { select: { name: true } } } as const;
const participantDetails = { session: { include: { course: { include: { qualification: true } } } } } as const;

@Injectable()
export class TrainingService {
  constructor(private readonly transactions: InventoryService) {}

  private department(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (scope === 'ALL') return undefined;
    if (scope === 'DEPARTMENT') return actor.employee.departmentId;
    throw new ForbiddenException('该操作需要公司或部门培训授权');
  }

  private allow(actor: Principal, permission: string, departmentId: string) {
    const allowed = this.department(actor, permission);
    if (allowed && allowed !== departmentId) throw new NotFoundException('记录不在培训授权范围');
  }

  private revision(row: { revision: number }, expected: number) {
    if (row.revision !== expected) throw new ConflictException('记录已变化，请刷新');
  }

  private command(req: AuthRequest, permission: string, action: string, input: { requestKey: string },
    run: (tx: Tx, actor: Principal) => Promise<Receipt>) {
    return this.transactions.run(req, permission, async (tx, actor) => {
      const session = await tx.session.findUniqueOrThrow({ where: { id: req.sessionId! }, select: { tokenHash: true } });
      const fingerprint = createHmac('sha256', session.tokenHash).update(JSON.stringify([action, input])).digest('hex');
      const where = { actorId_requestKey: { actorId: actor.id, requestKey: input.requestKey } };
      const previous = await tx.trainingMutation.findUnique({ where });
      if (previous) {
        this.allow(actor, permission, previous.departmentId);
        if (previous.fingerprint !== fingerprint) throw new ConflictException('请求编号已用于不同操作或会话');
        return { id: previous.targetId, status: previous.status, revision: previous.revision };
      }
      const row = await run(tx, actor);
      this.allow(actor, permission, row.departmentId);
      await tx.trainingMutation.create({ data: {
        actorId: actor.id, requestKey: input.requestKey, targetId: row.id, fingerprint,
        departmentId: row.departmentId, status: row.status, revision: row.revision,
      } });
      await tx.auditLog.create({ data: {
        actorId: actor.id, targetId: row.id, action: 'training.' + action.split(':')[0], outcome: 'SUCCESS', details: { revision: row.revision },
      } });
      return { id: row.id, status: row.status, revision: row.revision };
    });
  }

  options(req: AuthRequest, query: unknown) {
    const input = v.options.parse(query);
    return this.transactions.run(req, p.manage, async (tx, actor) => {
      const scope = this.department(actor, p.manage);
      if (input.departmentId) this.allow(actor, p.manage, input.departmentId);
      const departmentId = input.departmentId ?? scope;
      const [departments, qualifications, courses, employees] = await Promise.all([
        tx.department.findMany({ where: { active: true, id: scope }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
        tx.trainingQualification.findMany({ where: { departmentId }, orderBy: { name: 'asc' }, take: 200 }),
        tx.trainingCourse.findMany({ where: { departmentId }, include: courseDetails, orderBy: { title: 'asc' }, take: 200 }),
        departmentId ? tx.employee.findMany({ where: { departmentId, active: true }, select: { id: true, name: true, employeeNo: true },
          orderBy: { employeeNo: 'asc' }, take: 250 }) : [],
      ]);
      return { departments, qualifications, courses, employees };
    });
  }

  sessions(req: AuthRequest, query: unknown) {
    const q = v.list.parse(query);
    const permission = q.view === 'mine' ? p.self : p.read;
    return this.transactions.run(req, permission, async (tx, actor) => {
      const where = {
        ...(q.view === 'mine' ? { participants: { some: { employeeId: actor.employeeId } } } :
          { course: { departmentId: this.department(actor, p.read) } }),
        ...(q.q && { OR: [{ code: { contains: q.q } }, { title: { contains: q.q } }, { course: { title: { contains: q.q } } }] }),
      };
      return {
        items: await tx.trainingSession.findMany({ where, include: sessionDetails,
          orderBy: [{ sessionOn: 'desc' }, { id: 'desc' }], take: 15, skip: (q.page - 1) * 15 }),
        total: await tx.trainingSession.count({ where }), pageSize: 15,
      };
    });
  }

  detail(req: AuthRequest, id: string, query: unknown) {
    const q = v.list.pick({ view: true }).parse(query);
    const permission = q.view === 'mine' ? p.self : p.read;
    return this.transactions.run(req, permission, async (tx, actor) => {
      const session = await tx.trainingSession.findUnique({ where: { id }, include: sessionDetails });
      if (!session) throw new NotFoundException('培训班次不存在');
      const departmentId = session.course.departmentId;
      if (permission === p.read) this.allow(actor, p.read, departmentId);
      const participants = await tx.trainingParticipant.findMany({
        where: { sessionId: id, employeeId: permission === p.self ? actor.employeeId : undefined },
        include: { certificate: { select: { id: true, code: true, issuedOn: true, validThrough: true, revokedOn: true, revision: true } } },
        orderBy: [{ employeeName: 'asc' }, { id: 'asc' }], take: 250,
      });
      if (permission === p.self && !participants.length) throw new NotFoundException('本人未参加该培训');
      await tx.auditLog.create({ data: { actorId: actor.id, action: 'training.read', targetId: id, outcome: 'SUCCESS' } });
      return { ...session, participants };
    });
  }

  private async activeDepartment(tx: Tx, actor: Principal, departmentId: string) {
    this.allow(actor, p.manage, departmentId);
    if (!(await tx.department.findUnique({ where: { id: departmentId } }))?.active) throw new ConflictException('部门不可用');
  }

  qualification(req: AuthRequest, raw: unknown) {
    const { requestKey, ...fields } = v.qualification.parse(raw);
    return this.command(req, p.manage, 'qualification.create', { requestKey, ...fields }, async (tx, actor) => {
      await this.activeDepartment(tx, actor, fields.departmentId);
      return receipt(await tx.trainingQualification.create({ data: { ...fields, code: code('QUAL'), createdById: actor.id } }), fields.departmentId);
    });
  }

  course(req: AuthRequest, raw: unknown) {
    const { requestKey, ...fields } = v.course.parse(raw);
    return this.command(req, p.manage, 'course.create', { requestKey, ...fields }, async (tx, actor) => {
      await this.activeDepartment(tx, actor, fields.departmentId);
      if (fields.qualificationId && !await tx.trainingQualification.findFirst({ where: { id: fields.qualificationId, departmentId: fields.departmentId } }))
        throw new NotFoundException('资质不在课程所属部门');
      return receipt(await tx.trainingCourse.create({ data: { ...fields, code: code('COURSE'), createdById: actor.id } }), fields.departmentId);
    });
  }

  private async employee(tx: Tx, id: string, departmentId: string) {
    const row = await tx.employee.findFirst({ where: { id, departmentId, active: true }, select: { id: true, name: true } });
    if (!row) throw new NotFoundException('请选择本部门在职员工');
    return row;
  }

  session(req: AuthRequest, raw: unknown) {
    const input = v.session.parse(raw);
    return this.command(req, p.manage, 'session.create', input, async (tx, actor) => {
      const course = await tx.trainingCourse.findUnique({ where: { id: input.courseId } });
      if (!course) throw new NotFoundException('课程不存在');
      await this.activeDepartment(tx, actor, course.departmentId);
      const trainer = await this.employee(tx, input.trainerId, course.departmentId);
      const sessionOn = new Date(input.sessionOn);
      if (sessionOn < today()) throw new ConflictException('新培训班次不能倒填历史日期');
      const row = await tx.trainingSession.create({ data: {
        code: code('CLASS'), courseId: course.id, trainerId: trainer.id, title: input.title, sessionOn, createdById: actor.id,
      } });
      return receipt(row, course.departmentId);
    });
  }

  private async sessionRow(tx: Tx, actor: Principal, id: string) {
    const row = await tx.trainingSession.findUnique({ where: { id }, include: { course: true } });
    if (!row) throw new NotFoundException('培训班次不存在');
    this.allow(actor, p.manage, row.course.departmentId);
    if (row.status !== 'OPEN') throw new ConflictException('培训班次已关闭');
    return row;
  }

  enroll(req: AuthRequest, id: string, raw: unknown) {
    const input = v.enroll.parse(raw);
    return this.command(req, p.manage, 'enroll:' + id, input, async (tx, actor) => {
      const session = await this.sessionRow(tx, actor, id);
      if (session.sessionOn < today()) throw new ConflictException('班次日期已过');
      if (await tx.trainingParticipant.count({ where: { sessionId: id } }) >= 250) throw new ConflictException('此班次已达 250 人');
      const employee = await this.employee(tx, input.employeeId, session.course.departmentId);
      if (employee.id === session.trainerId) throw new ConflictException('讲师不能同时作为本班学员');
      const row = await tx.trainingParticipant.create({ data: { sessionId: id, employeeId: employee.id, employeeName: employee.name } });
      return receipt(row, session.course.departmentId);
    });
  }

  close(req: AuthRequest, id: string, raw: unknown) {
    const input = v.close.parse(raw);
    return this.command(req, p.manage, 'session.close:' + id, input, async (tx, actor) => {
      const row = await this.sessionRow(tx, actor, id);
      this.revision(row, input.revision);
      if (row.sessionOn > today()) throw new ConflictException('培训日期尚未到达');
      if (await tx.trainingParticipant.count({ where: { sessionId: id, status: { in: ['ENROLLED', 'ATTENDED'] } } }))
        throw new ConflictException('请完成签到和考核');
      return receipt(await tx.trainingSession.update({ where: { id }, data: { status: 'CLOSED', revision: { increment: 1 } } }), row.course.departmentId);
    });
  }

  private async participant(tx: Tx, actor: Principal, permission: string, id: string, revision: number) {
    const row = await tx.trainingParticipant.findUnique({ where: { id }, include: participantDetails });
    if (!row) throw new NotFoundException('培训参加记录不存在');
    this.allow(actor, permission, row.session.course.departmentId);
    this.revision(row, revision);
    if (actor.employeeId === row.employeeId) throw new ForbiddenException('不能登记本人培训事实');
    return row;
  }

  attendance(req: AuthRequest, id: string, raw: unknown) {
    const input = v.attendance.parse(raw);
    return this.command(req, p.manage, 'attendance:' + id, input, async (tx, actor) => {
      const row = await this.participant(tx, actor, p.manage, id, input.revision);
      if (row.session.status !== 'OPEN' || row.session.sessionOn > today() || row.status !== 'ENROLLED')
        throw new ConflictException('签到仅限已开始的开放班次且每人一次');
      const next = await tx.trainingParticipant.update({ where: { id }, data: {
        status: input.attended ? 'ATTENDED' : 'ABSENT', attendanceById: actor.id, revision: { increment: 1 },
      } });
      return receipt(next, row.session.course.departmentId);
    });
  }

  assess(req: AuthRequest, id: string, raw: unknown) {
    const input = v.assess.parse(raw);
    return this.command(req, p.assess, 'assess:' + id, input, async (tx, actor) => {
      const row = await this.participant(tx, actor, p.assess, id, input.revision);
      if (row.session.status !== 'OPEN' || row.status !== 'ATTENDED') throw new ConflictException('仅已签到且未考核的开放班次可登记成绩');
      const { passScore, departmentId } = row.session.course;
      const next = await tx.trainingParticipant.update({ where: { id }, data: {
        status: input.score >= passScore ? 'PASSED' : 'FAILED', score: input.score, assessedById: actor.id, revision: { increment: 1 },
      } });
      return receipt(next, departmentId);
    });
  }

  certify(req: AuthRequest, id: string, raw: unknown) {
    const input = v.close.parse(raw);
    return this.command(req, p.certify, 'certificate.issue:' + id, input, async (tx, actor) => {
      const row = await this.participant(tx, actor, p.certify, id, input.revision);
      const { qualification, departmentId } = row.session.course;
      if (row.status !== 'PASSED' || !qualification) throw new ConflictException('通过资质课程才可签发证书');
      if (row.assessedById === actor.id) throw new ForbiddenException('考核人不能签发本次培训的证书');
      await this.employee(tx, row.employeeId, departmentId);
      const issuedOn = today();
      const validThrough = new Date(issuedOn);
      validThrough.setUTCDate(validThrough.getUTCDate() + qualification.validityDays - 1);
      const next = await tx.trainingCertificate.create({ data: {
        code: code('CERT'), participantId: id, employeeId: row.employeeId, qualificationId: qualification.id,
        issuedOn, validThrough, issuedById: actor.id,
      } });
      return receipt(next, departmentId);
    });
  }

  revoke(req: AuthRequest, id: string, raw: unknown) {
    const input = v.revoke.parse(raw);
    return this.command(req, p.certify, 'certificate.revoke:' + id, input, async (tx, actor) => {
      const row = await tx.trainingCertificate.findUnique({ where: { id }, include: { qualification: true } });
      if (!row) throw new NotFoundException('证书不存在');
      const { departmentId } = row.qualification;
      this.allow(actor, p.certify, departmentId);
      this.revision(row, input.revision);
      if (row.employeeId === actor.employeeId) throw new ForbiddenException('不能撤销本人证书');
      if (row.revokedOn) throw new ConflictException('证书已撤销');
      const next = await tx.trainingCertificate.update({ where: { id }, data: {
        revokedById: actor.id, revokedOn: today(), revocationNote: input.note, revision: { increment: 1 },
      } });
      return receipt({ ...next, status: 'REVOKED' }, departmentId);
    });
  }
}
