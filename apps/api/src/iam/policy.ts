import { OA_PERMISSIONS } from '../oa/permissions';
import { EQUIPMENT_PERMISSIONS } from '../equipment/permissions';
import{PLANNING_PERMISSIONS}from'../planning/permissions';
import{PERSONNEL_PERMISSIONS}from'../personnel/permissions';
import{QUALITY_PERMISSIONS}from'../quality/permissions';
import { SetMetadata } from '@nestjs/common';
import { OUTSOURCE_PERMISSIONS } from '../outsource/permissions';
import type { Prisma, DataScope } from '@prisma/client';
import type { Request } from 'express';
import { MASTER_PERMISSIONS } from '../master/permissions';
import { BUSINESS_PERMISSIONS } from '../business/permissions';
import { WORKPLACE_PERMISSIONS } from '../workplace/permissions';
import { PLM_PERMISSIONS } from '../plm/permissions';
import { isSensitivePermission, SENSITIVE_PERMISSIONS } from './sensitive-policy';
import { INVENTORY_PERMISSIONS } from '../inventory/permissions';
import { PRODUCTION_PERMISSIONS } from '../production/permissions';
import { DELIVERY_PERMISSIONS } from '../delivery/permissions';
import { INCOMING_PERMISSIONS } from '../incoming/permissions';
import { PROCUREMENT_PERMISSIONS } from '../procurement/permissions';

export const Public = () => SetMetadata('public', true);
export const Require = (permission: string) => SetMetadata('permission', permission);
export const SessionOnly = () => Require('session');
export const SensitiveAllowed = () => SetMetadata('passwordChangeAllowed', true);
export const PERMISSIONS = {
 ...OA_PERMISSIONS,
 ...EQUIPMENT_PERMISSIONS,
 ...PLANNING_PERMISSIONS,
  ...PERSONNEL_PERMISSIONS,
  ...QUALITY_PERMISSIONS,
  ...OUTSOURCE_PERMISSIONS,
  ...PRODUCTION_PERMISSIONS,
  ...DELIVERY_PERMISSIONS,
  ...INCOMING_PERMISSIONS,
  ...PROCUREMENT_PERMISSIONS,
  ...INVENTORY_PERMISSIONS,
  ...SENSITIVE_PERMISSIONS,
  ...PLM_PERMISSIONS,
  ...WORKPLACE_PERMISSIONS,
  ...BUSINESS_PERMISSIONS,
  ...MASTER_PERMISSIONS,
  'department.read': '查看部门',
  'department.write': '维护部门',
  'position.read': '查看岗位',
  'position.write': '维护岗位',
  'employee.read': '查看员工',
  'employee.write': '维护员工',
  'account.manage': '管理账号',
  'role.manage': '管理角色与权限',
  'audit.read': '查看审计日志',
} as const;
export const roleDefinitions: { code: string; name: string; scope: DataScope; permissions: string[] }[] = [
  { code: 'BOSS', name: '老板', scope: 'ALL', permissions: ['department.read', 'position.read', 'employee.read', 'audit.read'] },
  { code: 'ADMIN', name: '管理员', scope: 'ALL', permissions: ['department.read', 'department.write', 'position.read', 'position.write', 'employee.read', 'employee.write', 'account.manage', 'role.manage', 'audit.read'] },
  { code: 'SUPERVISOR', name: '车间主管', scope: 'DEPARTMENT', permissions: ['department.read', 'position.read', 'employee.read', 'employee.write'] },
  ...[['EMPLOYEE', '普通员工'], ['PURCHASE', '采购'], ['WAREHOUSE', '仓库'], ['FINANCE', '财务'], ['QUALITY', '质检']].map(([code, name]) => ({
    code, name, scope: 'SELF' as const, permissions: ['department.read', 'position.read', 'employee.read'],
  })),
];
export const userInclude = {
  employee: { include: { department: true } },
  roles: { include: { role: { include: { permissions: true } } } },
} satisfies Prisma.UserInclude;
export type Principal = Prisma.UserGetPayload<{ include: typeof userInclude }>;
export type AuthRequest = Request & { principal?: Principal; sessionId?: string; csrfToken?: string };
export function scopeFor(user: Principal, permission: string): DataScope | undefined {
  if (isSensitivePermission(permission) && !Object.hasOwn(SENSITIVE_PERMISSIONS, permission)) return undefined;
  const scopes = user.roles.filter(r => !isSensitivePermission(permission) || (!r.role.builtIn && r.role.code === `SENSITIVE_${user.id.replaceAll('-', '')}`)).flatMap(r => r.role.permissions.filter(p => p.permissionCode === permission).map(p => p.scopeOverride ?? r.role.scope));
  return scopes.includes('ALL') ? 'ALL' : scopes.includes('DEPARTMENT') ? 'DEPARTMENT' : scopes.includes('SELF') ? 'SELF' : undefined;
}
export function employeeWhere(user: Principal, permission: string): Prisma.EmployeeWhereInput {
  const scope = scopeFor(user, permission);
  if (scope === 'ALL') return {};
  if (scope === 'DEPARTMENT') return { departmentId: user.employee.departmentId };
  return { id: user.employeeId };
}
export function cookieName() { return process.env.NODE_ENV === 'production' ? '__Host-factoryos_sid' : 'factoryos_sid'; }
export function preCsrfCookieName() { return process.env.NODE_ENV === 'production' ? '__Host-factoryos_precsrf' : 'factoryos_precsrf'; }
export function readCookie(req: Request, name: string) {
  const values = (req.headers.cookie ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(`${name}=`));
  return values.length === 1 ? values[0].slice(name.length + 1) : '';
}
