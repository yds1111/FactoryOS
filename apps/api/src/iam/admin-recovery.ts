import type { PrismaClient } from '@prisma/client';
import { securityLock } from './auth.service';
import { accountSchema } from './validation';
import { hashPassword, verifyPassword } from './password';
import { hasSensitiveRole } from './sensitive-policy';
import { userInclude } from './policy';

// Server-console recovery only. Never expose through an HTTP controller.
export async function recoverAdministrator(db: PrismaClient, username: string, password: string) {
  const input = accountSchema.pick({ username: true, password: true }).parse({ username, password });
  const hash = await hashPassword(input.password);
  return db.$transaction(async tx => {
    await securityLock(tx);
    const user = await tx.user.findUnique({ where: { username: input.username }, include: userInclude });
    if (!user?.enabled || !user.employee.active || !user.employee.department.active || !user.roles.some(r => r.role.code === 'ADMIN')) throw new Error('仅允许恢复已有、启用的管理员账号，不创建账号或改变角色');
    if (hasSensitiveRole(user)) throw new Error('须先受控撤销敏感授权，恢复后重新审批，不得通过恢复管理员绕过敏感权限');
    if (await verifyPassword(input.password, user.passwordHash)) throw new Error('临时密码不能与当前密码相同');
    await tx.user.update({ where: { id: user.id }, data: { passwordHash: hash, mustChangePassword: true } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.passwordResetRequest.updateMany({ where: { userId: user.id }, data: { status: 'RESOLVED', handledAt: new Date() } });
    await tx.auditLog.create({ data: { targetId: user.id, action: 'administrator.recovered.from.console', outcome: 'SUCCESS', details: { mustChangePassword: true } } });
    return { username: user.username };
  });
}
