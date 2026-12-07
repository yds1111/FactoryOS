import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import { applyDueEmployment } from '../personnel/effective';
import * as v from './validation';

type Tx = Prisma.TransactionClient;
type Input = { requestKey: string };
type Receipt = { id: string; departmentId: string; status: string; revision: number };
type Revision = { revision: number };
export const recruitmentPermissions = {
  read: 'hr.recruitment.read',
  write: 'hr.recruitment.write',
  review: 'hr.recruitment.review',
  contactRead: 'hr.recruitment.contact.read',
  contactWrite: 'hr.recruitment.contact.write',
  offerRead: 'hr.recruitment.offer.read',
  offerWrite: 'hr.recruitment.offer.write',
  offerReview: 'hr.recruitment.offer.review',
  hire: 'hr.recruitment.hire',
} as const;

const p = recruitmentPermissions;
const org = { department: { select: { id: true, name: true } }, position: { select: { id: true, name: true } } } as const;
const candidateChain = { request: { include: { plan: true } } } as const;
const offerChain = { candidate: { include: candidateChain } } as const;
const openOffers = ['DRAFT', 'SUBMITTED', 'APPROVED', 'ACCEPTED'];
const number = (prefix: string) => prefix + '-' + randomUUID().toUpperCase();
const pageSize = 15;
const page = (n: number) => ({ take: pageSize, skip: (n - 1) * pageSize });

function receipt(row: { id: string; status: string; revision: number }, departmentId: string): Receipt {
  return { id: row.id, departmentId, status: row.status, revision: row.revision };
}

@Injectable()
export class RecruitmentService {
  constructor(private readonly transactions: InventoryService) {}

  private scope(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (scope === 'ALL') return {};
    if (scope === 'DEPARTMENT') return { departmentId: actor.employee.departmentId };
    throw new ForbiddenException('招聘岗位需公司或部门范围授权');
  }

  private allow(actor: Principal, permission: string, departmentId: string) {
    const scope = this.scope(actor, permission);
    if (scope.departmentId && scope.departmentId !== departmentId) throw new NotFoundException('记录不在招聘授权范围');
  }

  private revision(row: Revision, input: Revision) {
    if (row.revision !== input.revision) throw new ConflictException('记录已变化，请刷新后重试');
  }

  private command(req: AuthRequest, permission: string, action: string, input: Input,
    execute: (tx: Tx, actor: Principal) => Promise<Receipt>) {
    return this.transactions.run(req, permission, async (tx, actor) => {
      this.scope(actor, permission);
      const session = await tx.session.findUniqueOrThrow({ where: { id: req.sessionId! }, select: { tokenHash: true } });
      const fingerprint = createHmac('sha256', session.tokenHash).update(JSON.stringify([action, input])).digest('hex');
      const where = { actorId_requestKey: { actorId: actor.id, requestKey: input.requestKey } };
      const existing = await tx.recruitmentMutation.findUnique({ where });
      if (existing) {
        this.allow(actor, permission, existing.departmentId);
        if (existing.fingerprint !== fingerprint) throw new ConflictException('请求编号已用于不同操作或会话');
        return { id: existing.targetId, revision: existing.revision, status: existing.status };
      }
      const result = await execute(tx, actor);
      await tx.recruitmentMutation.create({
        data: { actorId: actor.id, requestKey: input.requestKey, fingerprint, departmentId: result.departmentId,
          targetId: result.id, status: result.status, revision: result.revision },
      });
      await this.audit(tx, actor, action.split(':')[0], result.id, result.revision);
      return { id: result.id, revision: result.revision, status: result.status };
    });
  }

  private audit(tx: Tx, actor: Principal, action: string, id: string, revision: number) {
    return tx.auditLog.create({
      data: { actorId: actor.id, action: 'recruitment.' + action, targetId: id, outcome: 'SUCCESS', details: { revision } },
    });
  }

  options(req: AuthRequest) {
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const scope = this.scope(actor, p.read);
      return {
        departments: await tx.department.findMany({ where: { active: true, id: scope.departmentId }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
        positions: await tx.position.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 200 }),
      };
    });
  }

  plans(req: AuthRequest, query: unknown) {
    const q = v.list.parse(query);
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const where = { ...this.scope(actor, p.read), status: q.status || undefined,
        ...(q.q && { OR: [{ code: { contains: q.q } }, { position: { name: { contains: q.q } } }, { department: { name: { contains: q.q } } }] }) };
      const rows = await tx.headcountPlan.findMany({ where, include: org, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...page(q.page) });
      const items = [];
      for (const row of rows) items.push({ ...row, ...await this.capacity(tx, row.departmentId, row.positionId) });
      return { items, total: await tx.headcountPlan.count({ where }), pageSize };
    });
  }

  requests(req: AuthRequest, query: unknown) {
    const q = v.list.parse(query);
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const where = { plan: this.scope(actor, p.read), status: q.status || undefined,
        ...(q.q && { OR: [{ title: { contains: q.q } }, { code: { contains: q.q } }] }) };
      return {
        items: await tx.recruitmentRequest.findMany({ where, include: { plan: { include: org }, _count: { select: { candidates: true } } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...page(q.page) }),
        total: await tx.recruitmentRequest.count({ where }), pageSize,
      };
    });
  }

  requestDetail(req: AuthRequest, id: string) {
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const row = await tx.recruitmentRequest.findUnique({ where: { id }, include: { plan: { include: org } } });
      if (!row) throw new NotFoundException('招聘需求不存在');
      this.allow(actor, p.read, row.plan.departmentId);
      const interviewerOptions = await tx.employee.findMany({ where: { departmentId: row.plan.departmentId, active: true },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 200 });
      const filled = await tx.recruitmentCandidate.count({ where: { requestId: id, status: 'HIRED' } });
      return { ...row, interviewerOptions, filled };
    });
  }

  candidates(req: AuthRequest, requestId: string, query: unknown) {
    const q = v.list.parse(query);
    return this.transactions.run(req, p.read, async (tx, actor) => {
      await this.requestRow(tx, actor, p.read, requestId);
      const where = { requestId, status: q.status || undefined,
        ...(q.q && { OR: [{ displayName: { contains: q.q } }, { code: { contains: q.q } }] }) };
      return {
        items: await tx.recruitmentCandidate.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...page(q.page) }),
        total: await tx.recruitmentCandidate.count({ where }), pageSize,
      };
    });
  }

  candidateDetail(req: AuthRequest, id: string) {
    return this.transactions.run(req, p.read, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.read, id);
      const detail = await tx.recruitmentCandidate.findUniqueOrThrow({
        where: { id },
        include: {
          interviews: { include: { interviewer: { select: { name: true } } }, orderBy: [{ interviewOn: 'desc' }, { createdAt: 'desc' }] },
          offers: { orderBy: { version: 'desc' } },
          hire: { select: { eventId: true, employee: { select: { id: true, employeeNo: true } } } },
        },
      });
      return { ...detail, departmentId: row.request.plan.departmentId };
    });
  }

  private async capacity(tx: Tx, departmentId: string, positionId: string) {
    const active = await tx.employee.count({ where: { departmentId, positionId, active: true } });
    const requests = await tx.recruitmentRequest.findMany({ where: { status: 'OPEN', plan: { departmentId, positionId } },
      select: { openings: true, _count: { select: { candidates: { where: { status: 'HIRED' } } } } } });
    return { active, reserved: requests.reduce((sum, r) => sum + r.openings - r._count.candidates, 0) };
  }

  private async validateOrganization(tx: Tx, departmentId: string, positionId: string) {
    const department = await tx.department.findUnique({ where: { id: departmentId }, select: { active: true } });
    const position = await tx.position.findUnique({ where: { id: positionId }, select: { active: true } });
    if (!department?.active || !position?.active) throw new ConflictException('部门或岗位已停用');
  }

  createPlan(req: AuthRequest, body: unknown) {
    const input = v.plan.parse(body);
    return this.command(req, p.write, 'plan.create', input, async (tx, actor) => {
      this.allow(actor, p.write, input.departmentId);
      await this.validateOrganization(tx, input.departmentId, input.positionId);
      const row = await tx.headcountPlan.create({ data: {
        code: number('HC'), departmentId: input.departmentId, positionId: input.positionId,
        seats: input.seats, rationale: input.rationale, createdById: actor.id,
      } });
      return receipt(row, row.departmentId);
    });
  }

  planAction(req: AuthRequest, id: string, action: string, body: unknown) {
    const input = v.action.parse(body);
    const permission = action === 'approve' ? p.review : p.write;
    return this.command(req, permission, 'plan.' + action + ':' + id, input, async (tx, actor) => {
      const row = await tx.headcountPlan.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('编制不存在');
      this.allow(actor, permission, row.departmentId);
      this.revision(row, input);
      let status: string;
      if (row.status === 'DRAFT' && action === 'submit') status = 'SUBMITTED';
      else if (['DRAFT', 'SUBMITTED'].includes(row.status) && action === 'cancel') status = 'CANCELLED';
      else if (row.status === 'SUBMITTED' && action === 'approve') {
        if (row.createdById === actor.id) throw new ForbiddenException('编制人不能审核本人编制');
        await this.validateOrganization(tx, row.departmentId, row.positionId);
        const capacity = await this.capacity(tx, row.departmentId, row.positionId);
        if (capacity.active + capacity.reserved > row.seats) throw new ConflictException('新编制低于在职与已批准招聘名额合计');
        await tx.headcountPlan.updateMany({
          where: { departmentId: row.departmentId, positionId: row.positionId, status: 'APPROVED' },
          data: { status: 'SUPERSEDED', revision: { increment: 1 } },
        });
        status = 'APPROVED';
      } else throw new ConflictException('该编制状态不允许此操作');
      return receipt(await tx.headcountPlan.update({ where: { id }, data: {
        status, approvedById: action === 'approve' ? actor.id : undefined, revision: { increment: 1 },
      } }), row.departmentId);
    });
  }

  createRequest(req: AuthRequest, body: unknown) {
    const input = v.request.parse(body);
    return this.command(req, p.write, 'request.create', input, async (tx, actor) => {
      const plan = await tx.headcountPlan.findUnique({ where: { id: input.planId } });
      if (!plan) throw new NotFoundException('编制不存在');
      this.allow(actor, p.write, plan.departmentId);
      if (plan.status !== 'APPROVED') throw new ConflictException('请选择当前批准的岗位编制');
      const row = await tx.recruitmentRequest.create({ data: {
        code: number('REQ'), planId: plan.id, title: input.title, rationale: input.rationale, openings: input.openings, createdById: actor.id,
      } });
      return receipt(row, plan.departmentId);
    });
  }

  private async requestRow(tx: Tx, actor: Principal, permission: string, id: string) {
    const row = await tx.recruitmentRequest.findUnique({ where: { id }, include: { plan: true } });
    if (!row) throw new NotFoundException('招聘需求不存在');
    this.allow(actor, permission, row.plan.departmentId);
    return row;
  }

  requestAction(req: AuthRequest, id: string, action: string, body: unknown) {
    const input = v.action.parse(body);
    const permission = action === 'approve' ? p.review : p.write;
    return this.command(req, permission, 'request.' + action + ':' + id, input, async (tx, actor) => {
      const row = await this.requestRow(tx, actor, permission, id);
      this.revision(row, input);
      const plan = row.plan;
      let status: string;
      if (row.status === 'DRAFT' && action === 'submit') status = 'SUBMITTED';
      else if (['DRAFT', 'SUBMITTED'].includes(row.status) && action === 'cancel') status = 'CANCELLED';
      else if (row.status === 'SUBMITTED' && action === 'approve') {
        if (row.createdById === actor.id) throw new ForbiddenException('需求编制人不能自审');
        if (plan.status !== 'APPROVED') throw new ConflictException('编制已换版，请按当前编制新建需求');
        await this.validateOrganization(tx, plan.departmentId, plan.positionId);
        const capacity = await this.capacity(tx, plan.departmentId, plan.positionId);
        if (capacity.active + capacity.reserved + row.openings > plan.seats) throw new ConflictException('可用编制不足');
        status = 'OPEN';
      } else if (row.status === 'OPEN' && action === 'close') {
        if (await tx.recruitmentCandidate.count({ where: { requestId: id, status: { notIn: ['HIRED', 'REJECTED'] } } }))
          throw new ConflictException('请先处理仍在流程中的候选人');
        status = 'CLOSED';
      } else throw new ConflictException('该需求状态不允许此操作');
      return receipt(await tx.recruitmentRequest.update({ where: { id }, data: {
        status, approvedById: action === 'approve' ? actor.id : undefined, revision: { increment: 1 },
      } }), plan.departmentId);
    });
  }

  createCandidate(req: AuthRequest, body: unknown) {
    const input = v.candidate.parse(body);
    return this.command(req, p.write, 'candidate.create', input, async (tx, actor) => {
      const request = await this.requestRow(tx, actor, p.write, input.requestId);
      if (request.status !== 'OPEN') throw new ConflictException('仅可在开放的需求登记候选人');
      const row = await tx.recruitmentCandidate.create({ data: {
        code: number('CAND'), requestId: request.id, displayName: input.displayName, channel: input.channel, createdById: actor.id,
      } });
      return receipt(row, request.plan.departmentId);
    });
  }

  private async candidateRow(tx: Tx, actor: Principal, permission: string, id: string) {
    const row = await tx.recruitmentCandidate.findUnique({ where: { id }, include: candidateChain });
    if (!row) throw new NotFoundException('候选人不存在');
    this.allow(actor, permission, row.request.plan.departmentId);
    return row;
  }

  private activeCandidate(row: { status: string; request: { status: string } }) {
    if (!['NEW', 'INTERVIEW'].includes(row.status) || row.request.status !== 'OPEN') throw new ConflictException('候选流程已结束');
  }

  private async assertNoOpenOffer(tx: Tx, candidateId: string) {
    if (await tx.recruitmentOffer.count({ where: { candidateId, status: { in: openOffers } } }))
      throw new ConflictException('请先处理进行中的 Offer');
  }

  reject(req: AuthRequest, id: string, body: unknown) {
    const input = v.action.parse(body);
    return this.command(req, p.write, 'candidate.reject:' + id, input, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.write, id);
      this.revision(row, input);
      this.activeCandidate(row);
      await this.assertNoOpenOffer(tx, id);
      const next = await tx.recruitmentCandidate.update({ where: { id }, data: { status: 'REJECTED', revision: { increment: 1 } } });
      return receipt(next, row.request.plan.departmentId);
    });
  }

  contact(req: AuthRequest, id: string) {
    return this.transactions.run(req, p.contactRead, async (tx, actor) => {
      await this.candidateRow(tx, actor, p.contactRead, id);
      const row = await tx.recruitmentContact.findUnique({ where: { candidateId: id }, select: { email: true, phone: true, revision: true } });
      await this.audit(tx, actor, 'contact.read', id, row?.revision ?? 0);
      return row ?? { email: null, phone: null, revision: 0 };
    });
  }

  saveContact(req: AuthRequest, id: string, body: unknown) {
    const input = v.contact.parse(body);
    return this.command(req, p.contactWrite, 'contact.write:' + id, input, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.contactWrite, id);
      this.activeCandidate(row);
      const previous = await tx.recruitmentContact.findUnique({ where: { candidateId: id }, select: { revision: true } });
      this.revision(previous ?? { revision: 0 }, input);
      const fields = { email: input.email, phone: input.phone };
      const contact = await tx.recruitmentContact.upsert({ where: { candidateId: id }, create: { candidateId: id, ...fields },
        update: { ...fields, revision: { increment: 1 } }, select: { revision: true } });
      return { id, revision: contact.revision, status: row.status, departmentId: row.request.plan.departmentId };
    });
  }

  interview(req: AuthRequest, id: string, body: unknown) {
    const input = v.interview.parse(body);
    return this.command(req, p.write, 'interview.record:' + id, input, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.write, id);
      this.revision(row, input);
      this.activeCandidate(row);
      await this.assertNoOpenOffer(tx, id);
      const departmentId = row.request.plan.departmentId;
      const interviewer = await tx.employee.findFirst({ where: { id: input.interviewerId, active: true, departmentId }, select: { id: true } });
      if (!interviewer) throw new NotFoundException('面试官须为该需求部门在职员工');
      if (input.interviewOn > businessDate()) throw new ConflictException('只登记已发生的面试');
      await tx.recruitmentInterview.create({ data: { candidateId: id, interviewerId: interviewer.id, interviewOn: new Date(input.interviewOn),
        outcome: input.outcome, notes: input.notes, createdById: actor.id } });
      const next = await tx.recruitmentCandidate.update({ where: { id }, data: { status: 'INTERVIEW', revision: { increment: 1 } } });
      return receipt(next, departmentId);
    });
  }

  createOffer(req: AuthRequest, id: string, body: unknown) {
    const input = v.offer.parse(body);
    return this.command(req, p.offerWrite, 'offer.create:' + id, input, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.offerWrite, id);
      this.revision(row, input);
      this.activeCandidate(row);
      await this.assertNoOpenOffer(tx, id);
      const last = await tx.recruitmentInterview.findFirst({ where: { candidateId: id },
        orderBy: [{ interviewOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], select: { outcome: true } });
      if (last?.outcome !== 'PASS') throw new ConflictException('最近一次面试须通过');
      if (input.expiresOn < businessDate() || input.startsOn < input.expiresOn) throw new ConflictException('请核对 Offer 有效期和入职日');
      const version = (await tx.recruitmentOffer.aggregate({ where: { candidateId: id }, _max: { version: true } }))._max.version ?? 0;
      const next = await tx.recruitmentOffer.create({ data: {
        code: number('OFF'), candidateId: id, version: version + 1, startsOn: new Date(input.startsOn), expiresOn: new Date(input.expiresOn),
        grade: input.grade, createdById: actor.id, compensation: { create: { grossMonthly: new Prisma.Decimal(input.grossMonthly) } },
      } });
      await tx.recruitmentCandidate.update({ where: { id }, data: { revision: { increment: 1 } } });
      return receipt(next, row.request.plan.departmentId);
    });
  }

  compensation(req: AuthRequest, id: string) {
    return this.transactions.run(req, p.offerRead, async (tx, actor) => {
      const offer = await this.offerRow(tx, actor, p.offerRead, id);
      const fields = await tx.recruitmentOfferCompensation.findUniqueOrThrow({ where: { offerId: id }, select: { currency: true, grossMonthly: true } });
      await this.audit(tx, actor, 'offer.compensation.read', id, offer.revision);
      return { ...fields, grossMonthly: fields.grossMonthly.toFixed(2) };
    });
  }

  private async offerRow(tx: Tx, actor: Principal, permission: string, id: string) {
    const row = await tx.recruitmentOffer.findUnique({ where: { id }, include: offerChain });
    if (!row) throw new NotFoundException('Offer 不存在');
    this.allow(actor, permission, row.candidate.request.plan.departmentId);
    return row;
  }

  offerAction(req: AuthRequest, id: string, action: string, body: unknown) {
    const input = v.action.parse(body);
    const permission = ['approve', 'withdraw'].includes(action) ? p.offerReview : ['accept', 'decline'].includes(action) ? p.write : p.offerWrite;
    return this.command(req, permission, 'offer.' + action + ':' + id, input, async (tx, actor) => {
      const row = await this.offerRow(tx, actor, permission, id);
      this.revision(row, input);
      this.activeCandidate(row.candidate);
      const departmentId = row.candidate.request.plan.departmentId;
      const current = row.expiresOn >= new Date(businessDate());
      let status: string;
      if (action === 'submit' && row.status === 'DRAFT' && current) status = 'SUBMITTED';
      else if (action === 'cancel' && ['DRAFT', 'SUBMITTED'].includes(row.status)) status = 'CANCELLED';
      else if (action === 'approve' && row.status === 'SUBMITTED' && current) {
        if (actor.id === row.createdById) throw new ForbiddenException('Offer 编制人不能自审');
        this.allow(actor, p.offerRead, departmentId);
        status = 'APPROVED';
      } else if (action === 'withdraw' && ['APPROVED', 'ACCEPTED'].includes(row.status)) {
        if (actor.id === row.createdById) throw new ForbiddenException('Offer 编制人不能撤销已批准版本');
        status = 'WITHDRAWN';
      } else if (action === 'accept' && row.status === 'APPROVED' && current) status = 'ACCEPTED';
      else if (action === 'decline' && row.status === 'APPROVED') status = 'DECLINED';
      else throw new ConflictException('Offer 状态或有效期不允许此操作');
      return receipt(await tx.recruitmentOffer.update({ where: { id }, data: {
        status, revision: { increment: 1 }, approvedById: action === 'approve' ? actor.id : undefined,
      } }), departmentId);
    });
  }

  hire(req: AuthRequest, id: string, body: unknown) {
    const input = v.hire.parse(body);
    return this.command(req, p.hire, 'hire.execute:' + id, input, async (tx, actor) => {
      const row = await this.candidateRow(tx, actor, p.hire, id);
      this.revision(row, input);
      this.activeCandidate(row);
      const offer = await tx.recruitmentOffer.findFirst({ where: { candidateId: id, status: 'ACCEPTED' } });
      if (!offer || !offer.approvedById) throw new ConflictException('须先确认候选人已接受已批准的 Offer');
      if (actor.id === offer.createdById) throw new ForbiddenException('Offer 编制人不能执行该录用');
      const today = businessDate();
      if (offer.startsOn.toISOString().slice(0, 10) !== today) throw new ConflictException('请在约定入职当天执行，日期变化须重新签发 Offer');
      const { departmentId, positionId } = row.request.plan;
      await this.validateOrganization(tx, departmentId, positionId);
      const plan = await tx.headcountPlan.findFirst({ where: { departmentId, positionId, status: 'APPROVED' } });
      const { active, reserved } = await this.capacity(tx, departmentId, positionId);
      const filled = await tx.recruitmentCandidate.count({ where: { requestId: row.requestId, status: 'HIRED' } });
      if (!plan || active + reserved > plan.seats || active >= plan.seats || filled >= row.request.openings)
        throw new ConflictException('岗位编制或该需求录用名额不足');
      const employee = await tx.employee.create({ data: { employeeNo: input.employeeNo, name: row.displayName, departmentId, positionId, active: false } });
      const event = await tx.employmentEvent.create({ data: {
        code: number('EMP-EVENT'), employeeId: employee.id, departmentId, targetDepartmentId: departmentId, targetPositionId: positionId,
        createdById: offer.createdById, kind: 'ONBOARD', effectiveOn: offer.startsOn, grade: offer.grade, reason: '经批准的招聘录用',
        priorSnapshot: { departmentId, positionId, active: false },
      } });
      await tx.employmentEvent.update({ where: { id: event.id }, data: { status: 'SUBMITTED', revision: 2 } });
      await tx.employmentEvent.update({ where: { id: event.id }, data: { status: 'APPROVED', revision: 3, approvedById: offer.approvedById } });
      await applyDueEmployment(tx, today, event.id);
      const applied = await tx.employmentEvent.findUniqueOrThrow({ where: { id: event.id }, select: { status: true } });
      if (applied.status !== 'APPLIED') throw new ConflictException('人事入职校验未通过');
      await tx.recruitmentHire.create({ data: { candidateId: id, offerId: offer.id, employeeId: employee.id, eventId: event.id, actorId: actor.id } });
      const next = await tx.recruitmentCandidate.update({ where: { id }, data: { status: 'HIRED', revision: { increment: 1 } } });
      return receipt(next, departmentId);
    });
  }
}
