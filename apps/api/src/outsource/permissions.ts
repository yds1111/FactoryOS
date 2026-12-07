import type {DataScope} from '@prisma/client';
export const OUTSOURCE_PERMISSIONS={
 'outsource.read':'查看外协、在外库存及对账','outsource.write':'编制外协订单及组装反馈','outsource.approve':'审核外协订单及组装反馈',
 'outsource.issue':'登记外协交接','outsource.issue.approve':'审核外协发出','outsource.post':'外协库存过账',
 'outsource.inspect':'记录外协检验与损耗','outsource.inspect.approve':'复核外协检验','outsource.link':'关联外协直交凭据',
} as const;
const g=(p:string[],s:DataScope)=>p.map(permissionCode=>({permissionCode,scopeOverride:s}));
export const outsourceGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:g(Object.keys(OUTSOURCE_PERMISSIONS),'ALL'),BOSS:g(['outsource.read'],'ALL'),
 FINANCE:g(['outsource.read'],'DEPARTMENT'),
 SUPERVISOR:g(['outsource.read','outsource.write','outsource.approve','outsource.issue.approve','outsource.inspect.approve','outsource.link'],'DEPARTMENT'),
 PURCHASE:g(['outsource.read','outsource.write','outsource.link'],'DEPARTMENT'),
 WAREHOUSE:g(['outsource.read','outsource.issue','outsource.post'],'DEPARTMENT'),
 QUALITY:g(['outsource.read','outsource.inspect','outsource.inspect.approve','outsource.post'],'DEPARTMENT'),
};
