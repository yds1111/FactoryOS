import type { DataScope } from '@prisma/client';
export const BUSINESS_PERMISSIONS = {
  'sales.read': '查看销售订单', 'sales.write': '维护及确认销售订单',
  'contract.read': '查看合同及附件', 'contract.write': '维护及提交合同', 'contract.approve': '审批合同',
  'plan.read': '查看自主备货计划', 'plan.write': '维护备货计划',
  'work.read': '查看及跟踪生产工单', 'work.write': '维护及执行生产工单',
} as const;
const grant = (codes: string[], scopeOverride: DataScope) => codes.map(permissionCode => ({ permissionCode, scopeOverride }));
export const businessGrants: Record<string, { permissionCode: string; scopeOverride: DataScope }[]> = {
  ADMIN: grant(Object.keys(BUSINESS_PERMISSIONS), 'ALL'),
  BOSS: grant(['sales.read', 'contract.read', 'contract.approve', 'plan.read', 'work.read'], 'ALL'),
  FINANCE: grant(['sales.read', 'contract.read'], 'ALL'),
  SUPERVISOR: grant(['sales.read', 'plan.read', 'plan.write', 'work.read', 'work.write'], 'DEPARTMENT'),
  EMPLOYEE: grant(['work.read'], 'SELF'),
  QUALITY: grant(['work.read'], 'DEPARTMENT'),
  WAREHOUSE: grant(['plan.read', 'work.read'], 'DEPARTMENT'),
};
