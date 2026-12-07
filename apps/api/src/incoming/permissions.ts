import type { DataScope } from '@prisma/client';
export const INCOMING_PERMISSIONS={
 'incoming.read':'查看收货、质检和批次追溯（不含采购价格）',
 'incoming.write':'登记及提交收货与退货', 'incoming.approve':'审核收货与退货',
 'incoming.post':'收货与退货过账', 'incoming.inspect':'提交来料检验',
 'incoming.quality.approve':'复核来料检验并放行或隔离',
 'incoming.spec.write':'创建来料检验规范版本','incoming.spec.approve':'审核来料检验规范版本',
 'incoming.tolerance.request':'申请采购超收上限','incoming.tolerance.approve':'审核采购超收上限',
} as const;
const g=(codes:string[],scopeOverride:DataScope)=>codes.map(permissionCode=>({permissionCode,scopeOverride}));
export const incomingGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:g(Object.keys(INCOMING_PERMISSIONS),'ALL'),
 WAREHOUSE:g(['incoming.read','incoming.write','incoming.post'],'DEPARTMENT'),
 QUALITY:g(['incoming.read','incoming.inspect','incoming.quality.approve','incoming.spec.write'],'DEPARTMENT'),
 SUPERVISOR:g(['incoming.read','incoming.approve','incoming.spec.approve','incoming.tolerance.approve'],'DEPARTMENT'),
 PURCHASE:g(['incoming.read','incoming.tolerance.request'],'DEPARTMENT'),
 BOSS:g(['incoming.read'],'ALL'),
};
