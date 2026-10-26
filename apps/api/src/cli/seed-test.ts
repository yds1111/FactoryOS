import { PrismaClient } from '@prisma/client';
import { initializeAdministrator } from '../iam/bootstrap';
import { hashPassword, randomToken } from '../iam/password';

export function assertTestDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.APP_ENV !== 'test' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !url.pathname.endsWith('_test'))
    throw new Error('虚构账号只允许写入本机且库名以_test结尾的APP_ENV=test数据库');
}
export async function seedTestAccounts(db: PrismaClient) {
  assertTestDatabase();
  const adminPassword = randomToken();
  await initializeAdministrator(db, 'demo.admin', adminPassword);
  const department = await db.department.create({ data: { name: '虚构一车间' } });
  const otherDepartment = await db.department.create({ data: { name: '虚构二车间' } });
  const position = await db.position.create({ data: { name: '虚构测试岗位' } });
  const accounts = [{ username: 'demo.admin', password: adminPassword, role: '管理员' }];
  const roles = await db.role.findMany({ where: { code: { not: 'ADMIN' } }, orderBy: { code: 'asc' } });
  for (const [index, role] of roles.entries()) {
    const password = randomToken();
    const employee = await db.employee.create({ data: {
      employeeNo: `TEST-${index + 1}`, name: `虚构${role.name}`, positionId: position.id, departmentId: department.id,
    } });
    const username = `demo.${role.code.toLowerCase()}`;
    await db.user.create({ data: {
      username, passwordHash: await hashPassword(password), employeeId: employee.id, mustChangePassword: true,
      roles: { create: { roleId: role.id } },
    } });
    accounts.push({ username, password, role: role.name });
  }
  const employee = await db.employee.create({ data: { employeeNo: 'TEST-OTHER', name: '虚构异部门员工', departmentId: otherDepartment.id, positionId: position.id } });
  const otherPassword = randomToken();
  await db.user.create({ data: { username: 'demo.other', passwordHash: await hashPassword(otherPassword), employeeId: employee.id,
    roles: { create: { roleId: roles.find(r => r.code === 'EMPLOYEE')!.id } } } });
  accounts.push({ username: 'demo.other', password: otherPassword, role: '异部门普通员工' });
  await db.auditLog.create({ data: { action: 'test.fixtures.created', outcome: 'SUCCESS' } });
  return accounts;
}
