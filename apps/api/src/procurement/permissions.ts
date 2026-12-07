import type { DataScope } from '@prisma/client';
export const PROCUREMENT_PERMISSIONS={
 'purchase.read':'查看授权采购及价格','purchase.request.write':'维护需求及采购申请','purchase.request.approve':'审核采购申请',
 'purchase.order.write':'维护采购订单及修订','purchase.order.approve':'审核采购订单','purchase.issue':'正式下单及关闭',
 'purchase.quote':'记录采购询价比价','purchase.receive':'登记采购到货（未入库）','purchase.project.write':'维护工程采购项目基础档案','purchase.source.read':'选择采购生产来源（不含销售金额）',
} as const;
const grants=(codes:string[],scopeOverride:DataScope)=>codes.map(permissionCode=>({permissionCode,scopeOverride}));
export const procurementGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:grants(Object.keys(PROCUREMENT_PERMISSIONS),'ALL'),BOSS:grants(['purchase.read'],'ALL'),
 PURCHASE:grants(['purchase.read','purchase.request.write','purchase.order.write','purchase.issue','purchase.quote','purchase.project.write','purchase.source.read'],'DEPARTMENT'),
 SUPERVISOR:grants(['purchase.read','purchase.request.write','purchase.request.approve','purchase.order.approve','purchase.source.read','purchase.project.write'],'DEPARTMENT'),
 EMPLOYEE:grants(['purchase.read','purchase.request.write','purchase.source.read'],'SELF'),
 WAREHOUSE:grants(['purchase.receive'],'DEPARTMENT'),FINANCE:grants(['purchase.read'],'ALL'),
};
