import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { securityLock } from './auth.service';
import { SENSITIVE_PERMISSIONS, sensitiveApproverIds } from './sensitive-policy';
import { verifyPassword } from './password';
import { userInclude } from './policy';

const requestSchema = z.object({
  username: z.string().min(3).max(50),
  permission: z.enum(Object.keys(SENSITIVE_PERMISSIONS) as [keyof typeof SENSITIVE_PERMISSIONS, ...(keyof typeof SENSITIVE_PERMISSIONS)[]]),
  action: z.enum(['grant', 'revoke']), scope: z.enum(['SELF', 'DEPARTMENT', 'ALL']),
  operator: z.string().trim().min(3).max(100), approvalReference: z.string().trim().min(3).max(200),
  approver: z.string().trim().min(3).max(100),
  operatorPassword: z.string().min(1).max(128), approverPassword: z.string().min(1).max(128),
}).strict();

/** Server operator only. Deliberately not exposed through NestJS HTTP services. */
export async function changeSensitiveGrant(db: PrismaClient, raw: unknown) {
  const input = requestSchema.parse(raw);
  return db.$transaction(async tx => {
    await securityLock(tx);
    const operator = await tx.user.findUnique({ where: { username: input.operator }, include: userInclude });
    const approver = await tx.user.findUnique({ where: { username: input.approver }, include: userInclude });
    if (!approver || !sensitiveApproverIds().includes(approver.id)) throw new Error('审批人不在服务器显式信任名单中');
    for (const [actor, password, code] of [[operator, input.operatorPassword, 'ADMIN'], [approver, input.approverPassword, 'BOSS']] as const) {
      if (!actor?.enabled || actor.mustChangePassword || !actor.employee.active || !actor.employee.department.active || !actor.roles.some(r => r.role.builtIn && r.role.code === code) || !await verifyPassword(password, actor.passwordHash)) throw new Error('操作人或审批人身份无效');
    }
    if (operator!.id === approver!.id || input.approver === input.username) throw new Error('操作与审批必须分离，不能审批本人敏感授权');
    const previous = await tx.auditLog.findFirst({ where: { action: 'sensitive.approval.applied', details: { path: ['approvalReference'], equals: input.approvalReference } } });
    const approved = { username: input.username, action: input.action, permission: input.permission, scope: input.scope, operatorId: operator!.id, approverId: approver!.id, approvalReference: input.approvalReference };
    if (previous) {
      if (JSON.stringify(previous.details) !== JSON.stringify(approved)) {
        const details = previous.details as Record<string, unknown>;
        if (Object.entries(approved).some(([key, value]) => details[key] !== value)) throw new Error('审批编号已用于其他操作');
      }
      return { changed: false, action: input.action, permission: input.permission };
    }
    const user = await tx.user.findUnique({ where: { username: input.username }, include: { employee: { include: { department: true } } } });
    if (!user) throw new Error('目标账号不存在');
    if (input.action === 'grant' && (!user.enabled || user.mustChangePassword || !user.employee.active || !user.employee.department.active)) throw new Error('不能授权停用或未完成首次改密账号');
    const code = `SENSITIVE_${user.id.replaceAll('-', '')}`;
    let role = await tx.role.findUnique({ where: { code }, include: { users: true, permissions: true } });
    if (role && (role.builtIn || role.users.some(u => u.userId !== user.id))) throw new Error('敏感角色归属不一致');
    if (input.action === 'grant') {
      const codes = new Set([...(role?.permissions.map(p => p.permissionCode) ?? []), input.permission]);
      if (codes.has('payroll.write') && codes.has('payroll.approve')) throw new Error('薪资编制和复核不能授予同一账号');
      await tx.permission.upsert({ where: { code: input.permission }, create: { code: input.permission, name: SENSITIVE_PERMISSIONS[input.permission] }, update: {} });
      if (!role) role = await tx.role.create({ data: { code, name: '受控敏感授权', scope: 'SELF', builtIn: false }, include: { users: true, permissions: true } });
      await tx.rolePermission.upsert({ where: { roleId_permissionCode: { roleId: role.id, permissionCode: input.permission } }, create: { roleId: role.id, permissionCode: input.permission, scopeOverride: input.scope }, update: { scopeOverride: input.scope } });
      await tx.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
    } else if (role) {
      await tx.rolePermission.deleteMany({ where: { roleId: role.id, permissionCode: input.permission } });
    }
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({ data: { action: `sensitive.permission.${input.action}`, targetId: user.id, outcome: 'SUCCESS', details: { permission: input.permission, scope: input.scope, operator: input.operator, approvalReference: input.approvalReference, channel: 'server-cli' } } });
    await tx.auditLog.create({ data: { actorId: operator!.id, action: 'sensitive.approval.applied', targetId: user.id, outcome: 'SUCCESS', details: approved } });
    return { changed: true, action: input.action, permission: input.permission };
  }, { timeout: 15000 });
}
