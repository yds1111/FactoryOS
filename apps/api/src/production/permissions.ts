import type {DataScope} from '@prisma/client';
export const PRODUCTION_PERMISSIONS={
 'production.read':'查看授权工序及生产用料','production.routing.write':'编制工艺路线版本','production.routing.approve':'审核工艺路线',
 'production.release':'固定BOM与路线下达工单','production.assign':'工序派工','production.execute':'工序开工暂停完工',
 'production.report':'填写工序报工','production.review':'审核工序报工',
 'production.material.write':'登记生产领退料','production.material.approve':'审核生产领退料','production.material.post':'生产领退料过账',
 'production.receipt.write':'登记完工待检入库','production.receipt.approve':'审核完工入库','production.receipt.post':'完工库存过账',
 'production.inspect':'记录完工检验','production.inspect.approve':'复核完工检验','production.quality.release':'按批准检验放行成品',
} as const;
const g=(p:string[],scopeOverride:DataScope)=>p.map(permissionCode=>({permissionCode,scopeOverride}));
export const productionGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:g(Object.keys(PRODUCTION_PERMISSIONS),'ALL'),
 BOSS:g(['production.read'],'ALL'),
 SUPERVISOR:g(['production.read','production.routing.write','production.release','production.assign','production.execute','production.review','production.material.approve','production.receipt.approve'],'DEPARTMENT'),
 EMPLOYEE:g(['production.read','production.execute','production.report'],'SELF'),
 QUALITY:g(['production.read','production.routing.approve','production.inspect','production.inspect.approve','production.quality.release'],'DEPARTMENT'),
 WAREHOUSE:g(['production.read','production.material.write','production.material.post','production.receipt.write','production.receipt.post'],'DEPARTMENT'),
};
