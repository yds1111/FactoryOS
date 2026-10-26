import { ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { DatabaseService } from '../database.service';
import { securityLock } from './auth.service';
import { AuthRequest, scopeFor, userInclude } from './policy';
import { digest, hashPassword, randomToken, verifyPassword } from './password';
import { loginSchema, passwordSchema } from './validation';
import { hasSensitiveRole } from './sensitive-policy';

export const forgotSchema = loginSchema.pick({ username: true });
export const resetSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), newPassword: passwordSchema }).strict();
const issueSchema = z.object({ currentPassword: z.string().min(1).max(128), reason: z.string().trim().min(3).max(500), identityVerified: z.literal(true) }).strict();
const genericMessage = '申请已受理。如账号可用，管理员核实身份后会提供15分钟内有效的一次性重置链接；请通过公司内部渠道联系管理员。';
type Tx = Prisma.TransactionClient;

@Injectable()
export class RecoveryService {
  constructor(private readonly db: DatabaseService) {}
  private async limit(ip: string, key: string, identity: string) {
    const allowed = await this.db.$transaction(async tx => {
      await securityLock(tx); const now = new Date(); let blocked = false;
      for (const [raw, max] of [[`recovery:${key}:ip:${ip}`, 30], [`recovery:${key}:identity:${identity}`, 5]] as const) {
        const keyHash = digest(raw), previous = await tx.loginRateLimit.findUnique({ where: { key: keyHash } });
        const reset = !previous || now.getTime() - previous.windowStart.getTime() >= 900000;
        const row = await tx.loginRateLimit.upsert({ where: { key: keyHash }, create: { key: keyHash, attempts: 1, windowStart: now }, update: reset ? { attempts: 1, windowStart: now } : { attempts: { increment: 1 } } });
        if (row.attempts > max) blocked = true;
      }
      if (blocked) await tx.auditLog.create({ data: { action: 'password.recovery.throttled', outcome: 'DENIED', ip, details: { operation: key } } });
      return !blocked;
    });
    if (!allowed) throw new HttpException('操作过于频繁，请15分钟后重试', 429);
  }
  private async admin(tx: Tx, req: AuthRequest, credential?: string) {
    const actor = await tx.user.findUnique({ where: { id: req.principal!.id }, include: userInclude });
    const session = await tx.session.findUnique({ where: { id: req.sessionId! } });
    if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.userId !== actor.id || session.expiresAt <= new Date() || (credential && actor.passwordHash !== credential)) throw new UnauthorizedException('会话已失效');
    if (actor.mustChangePassword || scopeFor(actor, 'account.manage') !== 'ALL') throw new ForbiddenException('需要全公司账号管理权限');
    return actor;
  }
  async request(body: unknown, ip: string) {
    const input = forgotSchema.parse(body);
    await this.limit(ip, 'request', input.username);
    await this.db.$transaction(async tx => {
      await securityLock(tx);
      const user = await tx.user.findUnique({ where: { username: input.username }, include: { employee: { include: { department: true } } } });
      if (user?.enabled && user.employee.active && user.employee.department.active) {
        const previous = await tx.passwordResetRequest.findUnique({ where: { userId: user.id } });
        await tx.passwordResetRequest.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: { requestedAt: new Date(), ...(['RESOLVED','DISMISSED'].includes(previous?.status ?? '') ? { status: 'PENDING', handledAt: null } : {}) } });
        await tx.auditLog.create({ data: { targetId: user.id, action: 'password.reset.requested', outcome: 'SUCCESS', ip } });
      } else await tx.auditLog.create({ data: { action: 'password.reset.request.received', outcome: 'SUCCESS', ip } });
    });
    return { message: genericMessage };
  }
  list(req: AuthRequest, query: unknown) {
    const input = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20), status: z.enum(['PENDING','ISSUED','RESOLVED','DISMISSED']).optional() }).strict().parse(query);
    return this.db.$transaction(async tx => {
      await securityLock(tx); await this.admin(tx, req);
      const where = { status: input.status };
      return { items: await tx.passwordResetRequest.findMany({ where, orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize, include: { user: { select: { id: true, username: true, enabled: true, employee: { select: { name: true, employeeNo: true, department: { select: { name: true } } } } } } } }), total: await tx.passwordResetRequest.count({ where }) };
    });
  }
  async issue(req: AuthRequest, userId: string, body: unknown) {
    const input = issueSchema.parse(body);
    await this.limit(req.ip ?? 'unknown', 'issue', req.principal!.id);
    const actor = await this.db.user.findUniqueOrThrow({ where: { id: req.principal!.id } });
    if (!await verifyPassword(input.currentPassword, actor.passwordHash)) {
      await this.db.auditLog.create({ data: { actorId: actor.id, action: 'password.reset.issue.denied', targetId: userId, outcome: 'DENIED', ip: req.ip } });
      throw new ForbiddenException('管理员当前密码不正确');
    }
    const origin = new URL(process.env.APP_ORIGIN ?? 'http://localhost:3000');
    if (!['http:', 'https:'].includes(origin.protocol) || (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:')) throw new ConflictException('站点地址配置不安全');
    const token = randomToken(), expiresAt = new Date(Date.now() + 900000);
    await this.db.$transaction(async tx => {
      await securityLock(tx); const fresh = await this.admin(tx, req, actor.passwordHash);
      if (fresh.id === userId) throw new ConflictException('请使用修改密码入口，管理员不能为自己生成重置链接');
      const user = await tx.user.findUnique({ where: { id: userId }, include: userInclude });
      if (!user) throw new NotFoundException('账号不存在');
      if (hasSensitiveRole(user)) throw new ForbiddenException('敏感账号须先经受控流程撤销敏感授权，再核实身份重置密码；重新授权需重新审批');
      if (!user.enabled || !user.employee.active || !user.employee.department.active) throw new ConflictException('账号、员工或部门已停用，不能重置');
      await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.create({ data: { userId, issuedById: fresh.id, tokenHash: digest(token), credentialDigest: digest(user.passwordHash), expiresAt } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.passwordResetRequest.upsert({ where: { userId }, create: { userId, status: 'ISSUED', handledAt: new Date() }, update: { status: 'ISSUED', handledAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: fresh.id, targetId: userId, action: 'password.reset.issued', outcome: 'SUCCESS', ip: req.ip, details: { reason: input.reason, identityVerified: true, expiresAt: expiresAt.toISOString() } } });
    });
    // Fragment keeps the bearer token out of HTTP URLs, proxy access logs and referrers.
    return { resetUrl: `${origin.origin}/reset-password#token=${token}`, expiresAt, message: '链接仅显示这一次，请核实身份后私下交给本人。原会话已退出，重新生成会使旧链接失效。' };
  }
  dismiss(req: AuthRequest, id: string, body: unknown) {
    const input = z.object({ reason: z.string().trim().min(3).max(500) }).strict().parse(body);
    return this.db.$transaction(async tx => {
      await securityLock(tx); const actor = await this.admin(tx, req);
      const request = await tx.passwordResetRequest.findUnique({ where: { id } });
      if (!request) throw new NotFoundException('申请不存在');
      if (!['PENDING','ISSUED'].includes(request.status)) throw new ConflictException('申请已经处理');
      await tx.passwordResetToken.updateMany({ where: { userId: request.userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetRequest.update({ where: { id }, data: { status: 'DISMISSED', handledAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: actor.id, targetId: request.userId, action: 'password.reset.dismissed', outcome: 'SUCCESS', details: { reason: input.reason }, ip: req.ip } });
      return { message: '申请已关闭，尚未使用的重置链接已撤销' };
    });
  }
  async reset(body: unknown, ip: string) {
    const input = resetSchema.parse(body);
    await this.limit(ip, 'consume', digest(input.token));
    const candidate = await this.db.passwordResetToken.findUnique({ where: { tokenHash: digest(input.token) }, include: { user: { include: userInclude } } });
    const valid = candidate && !hasSensitiveRole(candidate.user) && !candidate.usedAt && !candidate.revokedAt && candidate.expiresAt > new Date() && candidate.user.enabled && candidate.user.employee.active && candidate.user.employee.department.active && candidate.credentialDigest === digest(candidate.user.passwordHash);
    if (!valid) { await this.db.auditLog.create({ data: { action: 'password.reset.denied', outcome: 'DENIED', ip } }); throw new ConflictException('链接无效、已过期或已使用，请联系管理员重新生成'); }
    if (await verifyPassword(input.newPassword, candidate.user.passwordHash)) throw new ConflictException('新密码不能与原密码相同');
    const passwordHash = await hashPassword(input.newPassword);
    const applied = await this.db.$transaction(async tx => {
      await securityLock(tx);
      const current = await tx.passwordResetToken.findUnique({ where: { id: candidate.id }, include: { user: { include: userInclude } } });
      if (!current || hasSensitiveRole(current.user) || current.usedAt || current.revokedAt || current.expiresAt <= new Date() || !current.user.enabled || !current.user.employee.active || !current.user.employee.department.active || current.user.passwordHash !== candidate.user.passwordHash || current.credentialDigest !== digest(current.user.passwordHash)) {
        await tx.auditLog.create({ data: { action: 'password.reset.denied', outcome: 'DENIED', ip } }); return false;
      }
      await tx.user.update({ where: { id: current.userId }, data: { passwordHash, mustChangePassword: false } });
      await tx.passwordResetToken.update({ where: { id: current.id }, data: { usedAt: new Date() } });
      await tx.passwordResetToken.updateMany({ where: { userId: current.userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: current.userId } });
      await tx.passwordResetRequest.updateMany({ where: { userId: current.userId }, data: { status: 'RESOLVED', handledAt: new Date() } });
      await tx.auditLog.create({ data: { actorId: current.userId, targetId: current.userId, action: 'password.reset.completed', outcome: 'SUCCESS', ip } });
      return true;
    });
    if (!applied) throw new ConflictException('链接无效、已过期或已使用，请联系管理员重新生成');
    return { message: '密码已重置，所有会话已退出，请使用新密码登录' };
  }
}
