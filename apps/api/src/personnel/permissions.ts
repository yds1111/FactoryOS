import type{DataScope}from'@prisma/client';
export const PERSONNEL_PERMISSIONS={'personnel.self':'查看本人任职、劳动合同摘要和交接任务'}as const;
export const personnelGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>=Object.fromEntries(['ADMIN','BOSS','SUPERVISOR','EMPLOYEE','PURCHASE','WAREHOUSE','FINANCE','QUALITY'].map(r=>[r,[{permissionCode:'personnel.self',scopeOverride:'SELF'}]]));
