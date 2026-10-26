import { ForbiddenException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../database.service';
import { digest, hashPassword, randomToken, verifyPassword } from './password';
import { userInclude } from './policy';

// Shared lock serializes security-state mutations with account/role/organization changes.
export async function securityLock(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(46102917)`;
}

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword(randomToken());
  constructor(private readonly db: DatabaseService) {}

  async login(username: string, password: string, ip: string) {
    const now = new Date();
    const allowed = await this.db.$transaction(async tx => {
      await securityLock(tx);
      let blocked = false;
      for (const [key, limit] of [[`ip:${ip}`, 300], [`user:${username}`, 10], [`pair:${ip}:${username}`, 5]] as const) {
        const old = await tx.loginRateLimit.findUnique({ where: { key: digest(key) } });
        const reset = !old || now.getTime() - old.windowStart.getTime() >= 15 * 60 * 1000;
        const row = await tx.loginRateLimit.upsert({
          where: { key: digest(key) },
          create: { key: digest(key), attempts: 1, windowStart: now },
          update: reset ? { attempts: 1, windowStart: now } : { attempts: { increment: 1 } },
        });
        if (row.attempts > limit) blocked = true;
      }
      if (blocked) await tx.auditLog.create({ data: { action: 'login.throttled', outcome: 'DENIED', ip } });
      return !blocked;
    });
    if (!allowed) throw new HttpException('登录尝试过多，请15分钟后重试', 429);
    const candidate = await this.db.user.findUnique({ where: { username }, include: userInclude });
    const validPassword = await verifyPassword(password, candidate?.passwordHash ?? await this.dummyHash);
    const raw = randomToken();
    const csrfToken = randomToken();
    const result = await this.db.$transaction(async tx => {
      await securityLock(tx);
      const user = candidate ? await tx.user.findUnique({ where: { id: candidate.id }, include: userInclude }) : null;
      if (!user || !validPassword || user.passwordHash !== candidate?.passwordHash || !user.enabled || !user.employee.active || !user.employee.department.active) {
        await tx.auditLog.create({ data: { actorId: user?.id, action: 'login.failed', outcome: 'DENIED', ip } });
        return null;
      }
      const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
      await tx.session.create({ data: { userId: user.id, tokenHash: digest(raw), csrfToken, expiresAt } });
      await tx.auditLog.create({ data: { actorId: user.id, action: 'login.succeeded', outcome: 'SUCCESS', ip } });
      return { mustChangePassword: user.mustChangePassword, expiresAt };
    });
    if (!result) throw new UnauthorizedException('账号或密码错误，或账号不可用');
    return { ...result, raw, csrfToken };
  }

  async logout(userId: string, sessionId: string, ip: string) {
    await this.db.$transaction(async tx => {
      await securityLock(tx);
      await tx.session.deleteMany({ where: { id: sessionId, userId } });
      await tx.auditLog.create({ data: { actorId: userId, action: 'logout', outcome: 'SUCCESS', ip } });
    });
  }

  async changePassword(userId: string, sessionId: string, current: string, next: string, ip: string) {
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!await verifyPassword(current, user.passwordHash)) throw new ForbiddenException('当前密码不正确');
    if (current === next) throw new ForbiddenException('新密码不能与当前密码相同');
    const hash = await hashPassword(next);
    await this.db.$transaction(async tx => {
      await securityLock(tx);
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!fresh.enabled || fresh.passwordHash !== user.passwordHash || !session || session.expiresAt <= new Date())
        throw new UnauthorizedException('会话已失效');
      await tx.user.update({ where: { id: userId }, data: { passwordHash: hash, mustChangePassword: false } });
      await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetRequest.updateMany({ where: { userId, status: { in: ['PENDING','ISSUED'] } }, data: { status: 'RESOLVED', handledAt: new Date() } });
      await tx.session.deleteMany({ where: { userId } });
      await tx.auditLog.create({ data: { actorId: userId, action: 'password.changed', outcome: 'SUCCESS', ip } });
    });
  }
}
