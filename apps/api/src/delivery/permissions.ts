import type {DataScope} from '@prisma/client';
export const DELIVERY_PERMISSIONS={
 'delivery.read':'查看交付、物流、签收及批次追溯','delivery.write':'维护交付并拣货提交','delivery.approve':'审核交付及退回修改',
 'delivery.post':'交付实物出库','delivery.ship':'登记发货物流','delivery.accept':'登记客户签收、验收及拒收',
 'delivery.return.write':'登记销售退货','delivery.return.approve':'审核销售退货','delivery.return.post':'退货实物入待检库',
 'delivery.attach':'上传交付及退货凭据','delivery.milestone.write':'维护工程交付里程碑',
} as const;
const g=(p:string[],scopeOverride:DataScope)=>p.map(permissionCode=>({permissionCode,scopeOverride}));
export const deliveryGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:g(Object.keys(DELIVERY_PERMISSIONS),'ALL'),BOSS:g(['delivery.read'],'ALL'),
 SUPERVISOR:g(['delivery.read','delivery.write','delivery.approve','delivery.accept','delivery.return.approve','delivery.attach','delivery.milestone.write'],'DEPARTMENT'),
 WAREHOUSE:g(['delivery.read','delivery.write','delivery.post','delivery.ship','delivery.return.write','delivery.return.post','delivery.attach'],'DEPARTMENT'),
 QUALITY:g(['delivery.read'],'DEPARTMENT'),
};
