/** Reserved domains: adding a permission never grants it to a built-in role. */
export const SENSITIVE_PERMISSIONS = {
  'hr.private.read': '查看人事私密资料',
  'hr.private.write': '维护人事私密资料',
  'hr.bank.read': '查看员工银行资料',
  'payroll.read': '查看薪资明细',
  'payroll.write': '编制薪资',
  'payroll.approve': '复核薪资',
  'payroll.export': '导出薪资',
  'finance.payment.execute': '执行资金支付',
  'finance.journal.post': '正式会计过账',
} as const;
export function isSensitivePermission(code: string) {
  return /^(hr|payroll|finance)\./.test(code);
}
export function sensitiveApproverIds(): string[] {
  return (process.env.SENSITIVE_APPROVER_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean);
}
export function hasSensitiveRole(user: { id?: string; roles: { role: { permissions: { permissionCode: string }[] } }[] }) {
  return (user.id !== undefined && sensitiveApproverIds().includes(user.id)) || user.roles.some(r => r.role.permissions.some(p => isSensitivePermission(p.permissionCode)));
}
