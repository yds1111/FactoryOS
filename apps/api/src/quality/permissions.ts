import type{DataScope}from'@prisma/client';
export const QUALITY_PERMISSIONS={
 'quality.read':'查看授权质量、缺陷和追溯','quality.standard.write':'编制统一质量标准及缺陷分类','quality.standard.approve':'审核统一质量标准',
 'quality.inspect':'记录统一检验','quality.approve':'复核统一检验','quality.disposition':'提出不合格处置','quality.disposition.approve':'审核质量处置','quality.concession':'独立批准让步接收','quality.post':'执行受控质量库存流水',
 'quality.capa.write':'创建与分派纠正预防措施','quality.capa.work':'办理本人整改','quality.capa.verify':'独立验证整改效果','quality.attach':'上传授权检验附件',
}as const;
const g=(p:string[],s:DataScope)=>p.map(permissionCode=>({permissionCode,scopeOverride:s}));
export const qualityGrants:Record<string,{permissionCode:string;scopeOverride:DataScope}[]>={
 ADMIN:g(Object.keys(QUALITY_PERMISSIONS),'ALL'),BOSS:g(['quality.read'],'ALL'),
 QUALITY:g(['quality.read','quality.standard.write','quality.standard.approve','quality.inspect','quality.approve','quality.disposition','quality.disposition.approve','quality.post','quality.capa.write','quality.capa.work','quality.capa.verify','quality.attach'],'DEPARTMENT'),
 SUPERVISOR:g(['quality.read','quality.approve','quality.disposition.approve','quality.capa.write','quality.capa.work','quality.capa.verify'],'DEPARTMENT'),
 WAREHOUSE:g(['quality.read','quality.disposition','quality.post'],'DEPARTMENT'),
 EMPLOYEE:g(['quality.capa.work'],'SELF'),
};
