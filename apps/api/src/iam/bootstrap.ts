import{planningGrants}from'../planning/permissions';
import{personnelGrants}from'../personnel/permissions';
import{qualityGrants}from'../quality/permissions';
import { PrismaClient } from '@prisma/client';
import { outsourceGrants } from '../outsource/permissions';
import { securityLock } from './auth.service';
import { hashPassword } from './password';
import { PERMISSIONS, roleDefinitions } from './policy';
import { accountSchema } from './validation';
import { masterGrants } from '../master/permissions';
import { businessGrants } from '../business/permissions';
import { workplaceGrants } from '../workplace/permissions';
import { plmGrants } from '../plm/permissions';
import { inventoryGrants } from '../inventory/permissions';
import { productionGrants } from '../production/permissions';
import { deliveryGrants } from '../delivery/permissions';
import { incomingGrants } from '../incoming/permissions';
import { procurementGrants } from '../procurement/permissions';

export async function initializeAdministrator(db: PrismaClient, username: string, password: string) {
  const valid = accountSchema.pick({ username: true, password: true }).parse({ username, password });
  const hash = await hashPassword(valid.password);
  return db.$transaction(async tx => {
    await securityLock(tx);
    if (await tx.bootstrapState.count() || await tx.user.count()) throw new Error('初始化已完成或账号已存在，拒绝再次初始化');
    for (const [code, name] of Object.entries(PERMISSIONS)) await tx.permission.upsert({ where: { code }, create: { code, name }, update: {} });
    for (const role of roleDefinitions) await tx.role.create({ data: {
      code: role.code, name: role.name, scope: role.scope, builtIn: true,
      permissions: { create: [
        ...role.permissions.filter(p => ![...(masterGrants[role.code] ?? []), ...(businessGrants[role.code] ?? []), ...(workplaceGrants[role.code] ?? []), ...(plmGrants[role.code] ?? [])].some(g => g.permissionCode === p)).map(permissionCode => ({ permissionCode })),
        ...(masterGrants[role.code] ?? []),
        ...(businessGrants[role.code] ?? []),
        ...(workplaceGrants[role.code] ?? []),
        ...(plmGrants[role.code] ?? []),
        ...(inventoryGrants[role.code] ?? []),
        ...(procurementGrants[role.code] ?? []),
        ...(incomingGrants[role.code] ?? []),
        ...(deliveryGrants[role.code] ?? []),
        ...(productionGrants[role.code] ?? []),
        ...(outsourceGrants[role.code] ?? []),
        ...(qualityGrants[role.code] ?? []),
        ...(personnelGrants[role.code] ?? []),
        ...(planningGrants[role.code] ?? []),
      ] },
    } });
    const department = await tx.department.create({ data: { name: '管理部' } });
    const employee = await tx.employee.create({ data: { employeeNo: 'ADMIN-001', name: '初始管理员', departmentId: department.id } });
    const admin = await tx.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
    const user = await tx.user.create({ data: {
      username: valid.username, passwordHash: hash, employeeId: employee.id, mustChangePassword: true,
      roles: { create: { roleId: admin.id } },
    } });
    await tx.bootstrapState.create({ data: { id: 'administrator-v1' } });
    await tx.auditLog.create({ data: { actorId: user.id, action: 'administrator.initialized', targetId: user.id, outcome: 'SUCCESS' } });
    return { id: user.id, username: user.username };
  }, { timeout: 15000 });
}
