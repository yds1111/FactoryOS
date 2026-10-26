require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { initializeAdministrator } = require('../src/iam/bootstrap');
const { verifyPassword, digest } = require('../src/iam/password');

test('真实PostgreSQL组织权限安全集成', { skip: process.env.IAM_INTEGRATION !== '1' }, async t => {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  const db = app.get(DatabaseService);
  t.after(() => app.close());
  const url = await app.getUrl();
  const origin = process.env.APP_ORIGIN;
  const accounts = await seedTestAccounts(db);
  const info = name => accounts.find(a => a.username === name);
  const cookie = response => response.headers.getSetCookie().map(v => v.split(';')[0]).find(v => v.startsWith('factoryos_sid='));
  async function request(path, method = 'GET', body, auth, headers = {}) {
    const response = await fetch(`${url}${path}`, {
      method, headers: { origin, ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? { cookie: auth.cookie, 'x-csrf-token': auth.csrfToken } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json(), response };
  }
  async function login(username, password, extraHeaders = {}) {
    const pre = await fetch(`${url}/auth/csrf`);
    const preData = await pre.json();
    const response = await fetch(`${url}/auth/login`, {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json', cookie: pre.headers.getSetCookie()[0].split(';')[0], 'x-csrf-token': preData.csrfToken, ...extraHeaders },
      body: JSON.stringify({ username, password }),
    });
    return { status: response.status, ...(await response.json()), cookie: cookie(response), headers: response.headers };
  }
  async function firstLogin(name) {
    const account = info(name);
    const initial = await login(name, account.password);
    assert.equal(initial.status, 201);
    const next = randomBytes(24).toString('hex');
    assert.equal((await request('/auth/password', 'POST', { currentPassword: account.password, newPassword: next }, initial)).status, 201);
    account.password = next;
    return login(name, next);
  }
  let admin, supervisor, employee, other;
  await t.test('数据库真实连接且初始化不能重复执行', async () => {
    assert.equal((await request('/health/ready')).status, 200);
    await assert.rejects(() => initializeAdministrator(db, 'another.admin', randomBytes(24).toString('hex')));
    assert.equal(await db.bootstrapState.count(), 1);
    assert.equal(await db.role.count(), 8);
  });
  await t.test('未登录不能读取组织和账号或修改员工', async () => {
    for (const path of ['/org/departments', '/org/positions', '/org/employees', '/org/accounts', '/org/roles', '/org/permissions', '/org/audit', '/auth/me'])
      assert.equal((await request(path)).status, 401, path);
    assert.equal((await request('/org/employees', 'POST', {})).status, 401);
  });
  await t.test('登录CSRF和来源校验，安全Cookie，初次登录必须改密', async () => {
    assert.equal((await request('/auth/login', 'POST', { username: 'demo.admin', password: info('demo.admin').password })).status, 403);
    const initial = await login('demo.admin', info('demo.admin').password);
    assert.equal(initial.status, 201);
    assert.match(initial.headers.getSetCookie().join(' '), /HttpOnly/);
    assert.match(initial.headers.getSetCookie().join(' '), /SameSite=Strict/);
    assert.equal((await request('/org/accounts', 'GET', undefined, initial)).status, 403);
    assert.equal((await request('/auth/logout', 'POST', {}, initial, { origin: 'https://evil.invalid' })).status, 403);
    admin = await firstLogin('demo.admin');
    assert.equal((await request('/auth/me', 'GET', undefined, initial)).status, 401);
    supervisor = await firstLogin('demo.supervisor');
    employee = await firstLogin('demo.employee');
    other = await firstLogin('demo.other');
  });
  await t.test('密码仅保存scrypt哈希，会话仅保存令牌摘要，响应不泄露密码', async () => {
    const user = await db.user.findUnique({ where: { username: 'demo.admin' } });
    assert.match(user.passwordHash, /^scrypt\$32768\$8\$1\$/);
    assert.equal(await verifyPassword(info('demo.admin').password, user.passwordHash), true);
    const raw = admin.cookie.split('=')[1];
    const sessions = await db.session.findMany({ where: { userId: user.id } });
    assert.ok(sessions.some(s => s.tokenHash === digest(raw)));
    assert.ok(sessions.every(s => s.tokenHash !== raw));
    const response = await request('/org/accounts', 'GET', undefined, admin);
    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(response.data).includes('passwordHash'), false);
  });
  await t.test('普通员工不能访问管理接口或批量给自己提权', async () => {
    for (const path of ['/org/accounts', '/org/roles', '/org/permissions', '/org/audit'])
      assert.equal((await request(path, 'GET', undefined, employee)).status, 403);
    assert.equal((await request('/org/accounts', 'POST', { roleIds: [] }, employee)).status, 403);
    const own = await request('/org/employees', 'GET', undefined, employee);
    assert.equal(own.data.length, 1);
    assert.equal(own.data[0].name, '虚构普通员工');
  });
  let otherEmployee;
  await t.test('主管仅见本部门，按ID和修改接口均不能越权到另一部门', async () => {
    otherEmployee = (await request('/org/employees', 'GET', undefined, other)).data[0];
    const own = await request('/org/employees', 'GET', undefined, supervisor);
    assert.ok(own.data.length > 1);
    assert.ok(own.data.every(row => row.departmentId !== otherEmployee.departmentId));
    assert.equal((await request(`/org/employees/${otherEmployee.id}`, 'GET', undefined, supervisor)).status, 404);
    assert.equal((await request(`/org/employees/${otherEmployee.id}`, 'PATCH', {
      name: '试图越权', employeeNo: 'TEST-OTHER', departmentId: otherEmployee.departmentId,
    }, supervisor)).status, 404);
    assert.equal((await request(`/org/employees/${own.data[0].id}`, 'PATCH', {
      name: own.data[0].name, employeeNo: own.data[0].employeeNo, departmentId: otherEmployee.departmentId,
    }, supervisor)).status, 403);
  });
  await t.test('缺少CSRF不能写入；未知字段不能注入；部门树不能循环', async () => {
    assert.equal((await request('/org/positions', 'POST', { name: '非法' }, admin, { 'x-csrf-token': '' })).status, 403);
    assert.equal((await request('/org/positions', 'POST', { name: '非法', enabled: true }, admin)).status, 400);
    const dept = await request('/org/departments', 'POST', { name: '测试循环部门' }, admin);
    assert.equal(dept.status, 201);
    assert.equal((await request(`/org/departments/${dept.data.id}`, 'PATCH', { name: dept.data.name, parentId: dept.data.id }, admin)).status, 409);
  });
  let created, tempPassword;
  await t.test('管理员创建部门、岗位、员工与账号，创建重复账号回滚', async () => {
    const dept = await request('/org/departments', 'POST', { name: '虚构新增部' }, admin);
    const pos = await request('/org/positions', 'POST', { name: '虚构新岗位' }, admin);
    const person = await request('/org/employees', 'POST', { name: '虚构新员工', employeeNo: 'TEST-NEW', departmentId: dept.data.id, positionId: pos.data.id }, admin);
    const roles = await request('/org/roles', 'GET', undefined, admin);
    const roleId = roles.data.find(r => r.code === 'EMPLOYEE').id;
    tempPassword = randomBytes(24).toString('hex');
    const payload = { username: 'demo.new', password: tempPassword, employeeId: person.data.id, roleIds: [roleId] };
    created = await request('/org/accounts', 'POST', payload, admin);
    assert.equal(created.status, 201);
    assert.equal((await request('/org/accounts', 'POST', payload, admin)).status, 409);
    assert.equal(await db.user.count({ where: { username: 'demo.new' } }), 1);
  });
  await t.test('禁用账号立即撤销旧会话，禁止再次登录，重新启用不恢复旧会话', async () => {
    const session = await login('demo.new', tempPassword);
    assert.equal(session.status, 201);
    assert.equal((await request(`/org/accounts/${created.data.id}`, 'PATCH', { enabled: false }, admin)).status, 200);
    assert.equal((await request('/auth/me', 'GET', undefined, session)).status, 401);
    assert.equal((await login('demo.new', tempPassword)).status, 401);
    assert.equal((await request(`/org/accounts/${created.data.id}`, 'PATCH', { enabled: true }, admin)).status, 200);
    assert.equal((await request('/auth/me', 'GET', undefined, session)).status, 401);
    assert.equal((await login('demo.new', tempPassword)).status, 201);
  });
  await t.test('不能停用或降权自身管理员，管理员内置角色受保护', async () => {
    const me = await request('/auth/me', 'GET', undefined, admin);
    assert.equal((await request(`/org/accounts/${me.data.id}`, 'PATCH', { enabled: false }, admin)).status, 403);
    const roles = (await request('/org/roles', 'GET', undefined, admin)).data;
    const role = roles.find(r => r.code === 'ADMIN');
    assert.equal((await request(`/org/roles/${role.id}`, 'PATCH', { code: 'ADMIN', name: '管理员', scope: 'ALL', permissionCodes: [] }, admin)).status, 403);
  });
  await t.test('权限撤销不依赖重新登录，角色变更使现有会话失效', async () => {
    const roles = (await request('/org/roles', 'GET', undefined, admin)).data;
    const role = roles.find(r => r.code === 'SUPERVISOR');
    assert.equal((await request(`/org/roles/${role.id}`, 'PATCH', {
      code: role.code, name: role.name, scope: 'DEPARTMENT', permissionCodes: ['employee.read'],
    }, admin)).status, 200);
    assert.equal((await request('/org/employees', 'GET', undefined, supervisor)).status, 401);
  });
  await t.test('修改密码撤销全部会话，旧密码失败，退出后旧Cookie失败', async () => {
    const second = await login('demo.other', info('demo.other').password);
    const next = randomBytes(24).toString('hex');
    assert.equal((await request('/auth/password', 'POST', { currentPassword: info('demo.other').password, newPassword: next }, other)).status, 201);
    assert.equal((await request('/auth/me', 'GET', undefined, second)).status, 401);
    assert.equal((await login('demo.other', info('demo.other').password)).status, 401);
    const fresh = await login('demo.other', next);
    assert.equal(fresh.status, 201);
    assert.equal((await request('/auth/logout', 'POST', {}, fresh)).status, 201);
    assert.equal((await request('/auth/me', 'GET', undefined, fresh)).status, 401);
  });
  await t.test('持久化登录限流：第六次尝试429，不信任伪造转发IP', async () => {
    for (let i = 0; i < 5; i++) assert.equal((await login('nonexistent.test', 'invalid-password')).status, 401);
    assert.equal((await login('nonexistent.test', 'invalid-password', { 'x-forwarded-for': '192.0.2.99' })).status, 429);
  });
  await t.test('过期和伪造会话Cookie均被拒绝', async () => {
    const raw = employee.cookie.split('=')[1];
    await db.session.update({ where: { tokenHash: digest(raw) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await request('/auth/me', 'GET', undefined, employee)).status, 401);
    assert.equal((await request('/auth/me', 'GET', undefined, { ...employee, cookie: `factoryos_sid=${randomBytes(32).toString('hex')}` })).status, 401);
  });
  await t.test('关键操作及登录失败有日志，日志不含密码或会话令牌', async () => {
    const logs = (await request('/org/audit', 'GET', undefined, admin)).data;
    for (const action of ['login.succeeded', 'login.failed', 'login.throttled', 'account.created', 'account.updated', 'password.changed', 'role.updated', 'access.denied'])
      assert.ok(logs.some(log => log.action === action), action);
    const text = JSON.stringify(logs);
    assert.equal(text.includes(tempPassword), false);
    assert.equal(text.includes(admin.cookie.split('=')[1]), false);
    assert.equal(text.includes('scrypt$'), false);
  });
});
