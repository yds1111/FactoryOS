import type { DataScope } from '@prisma/client';
export const PLM_PERMISSIONS={'plm.read':'查看研发项目、设计与图纸','plm.write':'维护研发项目、任务与BOM','plm.approve':'审批设计与BOM版本'} as const;
const grant=(codes:string[],scopeOverride:DataScope)=>codes.map(permissionCode=>({permissionCode,scopeOverride}));
export const plmGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={ADMIN:grant(Object.keys(PLM_PERMISSIONS),'ALL'),BOSS:grant(['plm.read','plm.approve'],'ALL'),SUPERVISOR:grant(['plm.read','plm.write'],'DEPARTMENT')};
