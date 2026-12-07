import type { DataScope } from '@prisma/client';
export const INVENTORY_PERMISSIONS = {
  'inventory.read': '查看库存基础档案', 'inventory.write': '维护仓库和库位', 'inventory.post': '库存核心过账',
  'inventory.document.write': '维护及提交库存单据', 'inventory.approve': '审核库存单据',
  'inventory.reserve': '预留和释放库存', 'inventory.freeze': '冻结库存', 'inventory.release': '质量放行库存', 'inventory.reverse': '创建反向调整',
  'inventory.source.read': '选择库存来源单据（不含金额）',
  'inventory.count': '创建及录入盘点', 'inventory.count.approve': '审核盘点差异',
  'inventory.export': '导出授权库存台账', 'inventory.reconcile': '库存一致性核验',
  'inventory.safety': '维护安全库存标准',
} as const;
export const inventoryGrants: Record<string, { permissionCode: string; scopeOverride: DataScope }[]> = {
  ADMIN: Object.keys(INVENTORY_PERMISSIONS).map(permissionCode => ({ permissionCode, scopeOverride: 'ALL' })),
  BOSS: ['inventory.read','inventory.export','inventory.reconcile'].map(permissionCode => ({permissionCode,scopeOverride:'ALL'})),
  WAREHOUSE: ['inventory.read','inventory.write','inventory.document.write','inventory.post','inventory.reserve','inventory.freeze','inventory.reverse','inventory.source.read','customer.read','inventory.count','inventory.export','inventory.reconcile','inventory.safety'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
  SUPERVISOR: ['inventory.read','inventory.approve','inventory.freeze','inventory.count.approve','inventory.reconcile'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
  QUALITY: ['inventory.read','inventory.approve','inventory.release','inventory.post'].map(permissionCode => ({ permissionCode, scopeOverride: 'DEPARTMENT' })),
};
