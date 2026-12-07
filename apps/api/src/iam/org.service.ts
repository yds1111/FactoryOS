import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../database.service';
import { AuthRequest, employeeWhere, PERMISSIONS, scopeFor, userInclude } from './policy';
import { securityLock } from './auth.service';
import { hashPassword } from './password';
import { accountSchema, accountUpdateSchema, departmentSchema, employeeSchema, positionSchema, roleSchema } from './validation';
import { hasSensitiveRole, isSensitivePermission } from './sensitive-policy';

const accountSelect = {
  id: true, username: true, enabled: true, mustChangePassword: true, employeeId: true,
  employee: { select: { name: true, employeeNo: true, departmentId: true } },
  roles: { include: { role: { select: { id: true, name: true, code: true } } } },
} satisfies Prisma.UserSelect;

@Injectable()
export class OrgService {
  constructor(private readonly db: DatabaseService) {}
  private async write<T>(req: AuthRequest, permission: string, action: string,
    fn: (tx: Prisma.TransactionClient, actor: NonNullable<AuthRequest['principal']>) => Promise<T>, targetId?: string,
    details?: Prisma.InputJsonObject) {
    return this.db.$transaction(async tx => {
      await securityLock(tx);
      const actor = await tx.user.findUnique({ where: { id: req.principal!.id }, include: userInclude });
      const session = await tx.session.findUnique({ where: { id: req.sessionId! } });
      if (!actor?.enabled || !actor.employee.active || !actor.employee.department.active || !session || session.expiresAt <= new Date())
        throw new UnauthorizedException('会话已失效');
      const scope = scopeFor(actor, permission);
      if (actor.mustChangePassword || !scope || (permission !== 'employee.write' && scope !== 'ALL'))
        throw new ForbiddenException('没有此操作权限');
      const result = await fn(tx, actor);
      await tx.auditLog.create({ data: {
        actorId: actor.id, action, targetId: targetId ?? ((result as { id?: string })?.id), outcome: 'SUCCESS', ip: req.ip,
        // Only preselected non-sensitive fields belong in audit details.
        details: { permission, ...details },
      } });
      return result;
    }, { timeout: 15000 });
  }

  departments(req: AuthRequest) {
    const scope = scopeFor(req.principal!, 'department.read');
    return this.db.department.findMany({ where: scope === 'ALL' ? {} : { id: req.principal!.employee.departmentId }, orderBy: { name: 'asc' }, take: 200 });
  }
  saveDepartment(req: AuthRequest, body: unknown, id?: string) {
    const input = departmentSchema.parse(body);
    return this.write(req, 'department.write', id ? 'department.updated' : 'department.created', async tx => {
      if (id && !await tx.department.findUnique({ where: { id } })) throw new NotFoundException('部门不存在');
      let parent = input.parentId;
      const visited = new Set<string>();
      while (parent) {
        if (parent === id || visited.has(parent)) throw new ConflictException('部门层级不能形成循环');
        visited.add(parent);
        const next = await tx.department.findUnique({ where: { id: parent } });
        if (!next || !next.active) throw new ConflictException('上级部门不存在或已停用');
        parent = next.parentId;
      }
      if (id && input.active === false) {
        if (await tx.employee.count({ where: { departmentId: id, active: true } }) || await tx.department.count({ where: { parentId: id, active: true } }))
          throw new ConflictException('请先转移或停用部门中的员工及子部门');
      }
      return id ? tx.department.update({ where: { id }, data: input }) : tx.department.create({ data: input });
    }, id, { name: input.name, active: input.active ?? null, parentId: input.parentId ?? null });
  }
  positions(req: AuthRequest) {
    const scope = scopeFor(req.principal!, 'position.read');
    return this.db.position.findMany({
      where: scope === 'ALL' ? {} : scope === 'DEPARTMENT'
        ? { employees: { some: { departmentId: req.principal!.employee.departmentId } } }
        : { id: req.principal!.employee.positionId ?? 'none' }, orderBy: { name: 'asc' }, take: 200,
    });
  }
  savePosition(req: AuthRequest, body: unknown, id?: string) {
    const input = positionSchema.parse(body);
    return this.write(req, 'position.write', id ? 'position.updated' : 'position.created', async tx => {
      if (id && input.active === false && await tx.employee.count({ where: { positionId: id, active: true } }))
        throw new ConflictException('岗位仍有在职员工，不能停用');
      return id ? tx.position.update({ where: { id }, data: input }) : tx.position.create({ data: input });
    }, id, { name: input.name, active: input.active ?? null });
  }
  employees(req: AuthRequest) {
    return this.db.employee.findMany({ where: employeeWhere(req.principal!, 'employee.read'),
      include: { department: true, position: true }, orderBy: { employeeNo: 'asc' }, take: 200 });
  }
  async employee(req: AuthRequest, id: string) {
    const row = await this.db.employee.findFirst({ where: { AND: [{ id }, employeeWhere(req.principal!, 'employee.read')] },
      include: { department: true, position: true } });
    if (!row) throw new NotFoundException('员工不存在或无权访问');
    return row;
  }
  saveEmployee(req: AuthRequest, body: unknown, id?: string) {
    const input = employeeSchema.parse(body);
    return this.write(req, 'employee.write', id ? 'employee.updated' : 'employee.created', async (tx, actor) => {
      const scope = scopeFor(actor, 'employee.write');
      if (id && !await tx.employee.findFirst({ where: { AND: [{ id }, employeeWhere(actor, 'employee.write')] } }))
        throw new NotFoundException('员工不存在或无权访问');
      if (!id && scope === 'SELF') throw new ForbiddenException('不能新增员工');
      if (scope !== 'ALL' && input.departmentId !== actor.employee.departmentId) throw new ForbiddenException('不能跨部门调整员工');
      const department = await tx.department.findUnique({ where: { id: input.departmentId } });
      if (!department?.active) throw new ConflictException('目标部门不可用');
      if (input.positionId && !(await tx.position.findUnique({ where: { id: input.positionId } }))?.active)
        throw new ConflictException('目标岗位不可用');
      if(id&&await tx.employmentAssignment.count({where:{employeeId:id}})){const current=await tx.employee.findUniqueOrThrow({where:{id}});if(current.departmentId!==input.departmentId||current.positionId!==(input.positionId??null)||current.active!==input.active)throw new ConflictException('已纳入人事任职的员工须通过生效事件调整部门、岗位或在职状态');}
      if (id) {
        const user = await tx.user.findUnique({ where: { employeeId: id }, include: userInclude });
        if (user && hasSensitiveRole(user)) throw new ForbiddenException('敏感岗位员工变更须先由受控授权流程处理');
        if (user?.roles.some(r => r.role.code === 'ADMIN') && (scope !== 'ALL' || input.active === false))
          throw new ForbiddenException('管理员员工不能由此操作停用或越权修改');
        if (user) {
          await tx.session.deleteMany({ where: { userId: user.id } });
          await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
          if (input.active === false) await tx.user.update({ where: { id: user.id }, data: { enabled: false } });
        }
      }
      return id ? tx.employee.update({ where: { id }, data: input }) : tx.employee.create({ data: input });
    }, id, { employeeNo: input.employeeNo, departmentId: input.departmentId, active: input.active ?? null });
  }
  accounts() { return this.db.user.findMany({ select: accountSelect, orderBy: { username: 'asc' }, take: 200 }); }
  async createAccount(req: AuthRequest, body: unknown) {
    const input = accountSchema.parse(body);
    const passwordHash = await hashPassword(input.password);
    return this.write(req, 'account.manage', 'account.created', async tx => {
      await this.assertOrdinaryRoles(tx, input.roleIds);
      const employee = await tx.employee.findUnique({ where: { id: input.employeeId }, include: { department: true } });
      if (!employee?.active || !employee.department.active) throw new ConflictException('员工或部门不可用');
      return tx.user.create({ data: {
        username: input.username, employeeId: input.employeeId, passwordHash,
        roles: { create: [...new Set(input.roleIds)].map(roleId => ({ roleId })) },
      }, select: accountSelect });
    }, undefined, { username: input.username, employeeId: input.employeeId, roleIds: input.roleIds });
  }
  updateAccount(req: AuthRequest, id: string, body: unknown) {
    const input = accountUpdateSchema.parse(body);
    return this.write(req, 'account.manage', 'account.updated', async (tx, actor) => {
      if (id === actor.id && (input.enabled === false || input.roleIds)) throw new ForbiddenException('不能停用自己或修改自己的角色');
      const user = await tx.user.findUnique({ where: { id }, include: userInclude });
      if (!user) throw new NotFoundException('账号不存在');
      if (hasSensitiveRole(user) && (input.roleIds || input.enabled === true)) throw new ForbiddenException('敏感岗位授权或重新启用须先由受控授权流程处理');
      if (input.roleIds) await this.assertOrdinaryRoles(tx, input.roleIds);
      if (input.enabled && (!user.employee.active || !user.employee.department.active)) throw new ConflictException('员工或部门不可用');
      if (user.roles.some(r => r.role.code === 'ADMIN')) {
        const admin = await tx.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
        if (input.enabled === false || (input.roleIds && !input.roleIds.includes(admin.id))) {
          const others = await tx.user.count({ where: {
            id: { not: id }, enabled: true, employee: { active: true, department: { active: true } }, roles: { some: { roleId: admin.id } },
          } });
          if (!others) throw new ConflictException('至少保留一个有效管理员');
        }
      }
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      if (input.roleIds) {
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({ data: [...new Set(input.roleIds)].map(roleId => ({ userId: id, roleId })) });
      }
      return tx.user.update({ where: { id }, data: { enabled: input.enabled }, select: accountSelect });
    }, id, { enabled: input.enabled ?? null, roleIds: input.roleIds ?? [] });
  }
  roles() { return this.db.role.findMany({ include: { permissions: true }, orderBy: { code: 'asc' } }); }
  private async assertOrdinaryRoles(tx: Prisma.TransactionClient, ids: string[]) {
    const roles = await tx.role.findMany({ where: { id: { in: ids } }, include: { permissions: true } });
    if (roles.some(r => r.code.startsWith('SENSITIVE_') || r.permissions.some(p => isSensitivePermission(p.permissionCode))))
      throw new ForbiddenException('敏感角色不能通过普通账号管理分配');
  }
  permissions() { return this.db.permission.findMany({ orderBy: { code: 'asc' } }); }
  saveRole(req: AuthRequest, body: unknown, id?: string) {
    const input = roleSchema.parse(body);
    if (input.code.startsWith('SENSITIVE_') || input.permissionCodes.some(isSensitivePermission)) throw new ForbiddenException('敏感权限只能通过受控服务器授权流程维护');
    if (input.permissionCodes.some(code => !Object.hasOwn(PERMISSIONS, code))) throw new ConflictException('未知权限');
    if (Object.keys(input.permissionScopes ?? {}).some(code => !input.permissionCodes.includes(code))) throw new ConflictException('范围对应的权限未选中');
    if (input.scope !== 'ALL' && input.permissionCodes.some(p => ['account.manage', 'role.manage', 'department.write', 'position.write', 'audit.read'].includes(p)))
      throw new ConflictException('全局管理权限必须使用全公司范围');
    return this.write(req, 'role.manage', id ? 'role.updated' : 'role.created', async tx => {
      if (id) {
        const role = await tx.role.findUniqueOrThrow({ where: { id } });
        await this.assertOrdinaryRoles(tx, [id]);
        if (role.code === 'ADMIN' || (role.builtIn && role.code !== input.code)) throw new ForbiddenException('内置管理员不可更改，内置角色编码不可更改');
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        await tx.session.deleteMany({ where: { user: { roles: { some: { roleId: id } } } } });
        await tx.passwordResetToken.updateMany({ where: { user: { roles: { some: { roleId: id } } }, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      const data = { code: input.code, name: input.name, scope: input.scope,
        permissions: { create: [...new Set(input.permissionCodes)].map(permissionCode => ({ permissionCode, scopeOverride: input.permissionScopes?.[permissionCode] ?? null })) } };
      return id ? tx.role.update({ where: { id }, data, include: { permissions: true } }) : tx.role.create({ data, include: { permissions: true } });
    }, id, { code: input.code, scope: input.scope, permissionCodes: input.permissionCodes });
  }
  audit() { return this.db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }); }
}
