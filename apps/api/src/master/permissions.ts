import type { DataScope } from '@prisma/client';
export const MASTER_PERMISSIONS = {
  'customer.read': '查看客户档案及附件', 'customer.write': '维护客户档案及附件',
  'supplier.read': '查看供应商档案及附件', 'supplier.write': '维护供应商档案及附件',
  'supplier.review': '审核供应商',
  'product.read': '查看产品版本及图纸', 'product.write': '维护产品版本及图纸',
} as const;
export const masterGrants: Record<string, { permissionCode: string; scopeOverride: DataScope }[]> = {
  ADMIN: Object.keys(MASTER_PERMISSIONS).map(permissionCode => ({ permissionCode, scopeOverride: 'ALL' })),
  BOSS: ['customer.read', 'supplier.read', 'product.read'].map(permissionCode => ({ permissionCode, scopeOverride: 'ALL' })),
  SUPERVISOR: ['customer.read', 'product.read', 'product.write'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
  PURCHASE: ['supplier.read', 'supplier.write', 'product.read'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
  QUALITY: ['supplier.read', 'supplier.review', 'product.read'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
  WAREHOUSE: [{ permissionCode: 'product.read', scopeOverride: 'DEPARTMENT' }],
  EMPLOYEE: [{ permissionCode: 'product.read', scopeOverride: 'DEPARTMENT' }],
  FINANCE: ['customer.read', 'supplier.read', 'product.read'].map(permissionCode => ({ permissionCode, scopeOverride: 'ALL' })),
};
