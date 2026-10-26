import type { DataScope } from '@prisma/client';
export const WORKPLACE_PERMISSIONS = {
  'task.read': '查看任务与评论', 'task.assign': '主管派工及评论',
  'report.write': '填写及提交自己的日报报工', 'report.read': '查看日报报工', 'report.review': '审核团队日报报工',
} as const;
const grant = (codes: string[], scopeOverride: DataScope) => codes.map(permissionCode => ({ permissionCode, scopeOverride }));
export const workplaceGrants: Record<string, { permissionCode: string; scopeOverride: DataScope }[]> = {
  ADMIN: grant(Object.keys(WORKPLACE_PERMISSIONS), 'ALL'),
  BOSS: grant(['task.read','report.read','report.review','task.assign'], 'ALL'),
  SUPERVISOR: [...grant(['task.read','task.assign','report.read','report.review'], 'DEPARTMENT'), ...grant(['report.write'], 'SELF')],
  ...Object.fromEntries(['EMPLOYEE','PURCHASE','WAREHOUSE','FINANCE','QUALITY'].map(role => [role, grant(['task.read','report.write','report.read'], 'SELF')])),
};
