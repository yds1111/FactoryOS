require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { digest, verifyPassword } = require('../src/iam/password');
const { recoverAdministrator } = require('../src/iam/admin-recovery');

test('真实PostgreSQL账号找回完整流程', { skip: process.env.RECOVERY_INTEGRATION !== '1' }, async t => {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const db = app.get(DatabaseService), url = await app.getUrl(), origin = process.env.APP_ORIGIN;
  const accounts = await seedTestAccounts(db), info = name => accounts.find(a => a.username === name);
  const freshPassword = () => randomBytes(24).toString('hex');
  async function request(path, method = 'GET', body, auth, extra = {}) {
    const response = await fetch(url + path, { method, headers: { origin, 'Content-Type': 'application/json', ...(auth ? { cookie: auth.cookie, 'x-csrf-token': auth.csrfToken } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json(), cookie: response.headers.getSetCookie().map(v => v.split(';')[0]).find(v => v.startsWith('factoryos_sid=')) };
  }
  async function publicPost(path, body, extra = {}) {
    const response = await fetch(url + '/auth/csrf'), data = await response.json();
    return request(path, 'POST', body, { cookie: response.headers.getSetCookie()[0].split(';')[0], csrfToken: data.csrfToken }, extra);
  }
  async function login(name) {
    const result = await publicPost('/auth/login', { username: name, password: info(name).password });
    assert.equal(result.status, 201);
    return { cookie: result.cookie, csrfToken: result.data.csrfToken };
  }
  async function initialize(name) {
    const session = await login(name), password = freshPassword();
    assert.equal((await request('/auth/password', 'POST', { currentPassword: info(name).password, newPassword: password }, session)).status, 201);
    info(name).password = password;
    return login(name);
  }
  const admin = await initialize('demo.admin'), employee = await initialize('demo.employee'), supervisor = await initialize('demo.supervisor');
  const user = await db.user.findUnique({ where: { username: 'demo.employee' } });
  const issueBody = () => ({ currentPassword: info('demo.admin').password, reason: '已当面核实虚构测试员工身份', identityVerified: true });
  const issue = () => request(`/org/accounts/${user.id}/password-reset`, 'POST', issueBody(), admin);
  const tokenOf = result => new URLSearchParams(new URL(result.data.resetUrl).hash.slice(1)).get('token');
  const consume = (token, newPassword = freshPassword()) => publicPost('/auth/reset-password', { token, newPassword });
  t.beforeEach(async () => { await db.loginRateLimit.deleteMany(); });
  await t.test('公开找回需要来源和CSRF；管理接口拒绝未登录及越权', async () => {
    assert.equal((await request('/auth/forgot-password', 'POST', { username: user.username })).status, 403);
    assert.equal((await publicPost('/auth/forgot-password', { username: user.username }, { origin: 'https://evil.invalid' })).status, 403);
    assert.equal((await request('/org/password-reset-requests')).status, 401);
    for (const session of [employee, supervisor]) {
      assert.equal((await request('/org/password-reset-requests', 'GET', undefined, session)).status, 403);
      assert.equal((await request(`/org/accounts/${user.id}/password-reset`, 'POST', issueBody(), session)).status, 403);
    }
  });
  await t.test('已知和未知账号返回一致；重复申请不踢下线且只有一条待办', async () => {
    const known = await publicPost('/auth/forgot-password', { username: user.username });
    const unknown = await publicPost('/auth/forgot-password', { username: 'missing.person' });
    assert.equal(known.status, 201); assert.deepEqual(known.data, unknown.data);
    await publicPost('/auth/forgot-password', { username: user.username });
    assert.equal(await db.passwordResetRequest.count({ where: { userId: user.id } }), 1);
    assert.equal((await request('/auth/me', 'GET', undefined, employee)).status, 200);
    const queue = await request('/org/password-reset-requests', 'GET', undefined, admin);
    assert.equal(queue.data.total, 1); assert.equal(JSON.stringify(queue.data).includes('passwordHash'), false);
  });
  await t.test('签发要求身份确认和管理员密码，禁止自助管理员重置', async () => {
    assert.equal((await request(`/org/accounts/${user.id}/password-reset`, 'POST', { ...issueBody(), identityVerified: false }, admin)).status, 400);
    assert.equal((await request(`/org/accounts/${user.id}/password-reset`, 'POST', { ...issueBody(), currentPassword: 'incorrect-password' }, admin)).status, 403);
    const actor = await db.user.findUnique({ where: { username: 'demo.admin' } });
    assert.equal((await request(`/org/accounts/${actor.id}/password-reset`, 'POST', issueBody(), admin)).status, 409);
  });
  let lastToken, newPassword;
  await t.test('签发仅保存摘要、撤销旧会话；并发重置只有一次成功', async () => {
    const issued = await issue(); assert.equal(issued.status, 201);
    lastToken = tokenOf(issued); assert.match(lastToken, /^[a-f0-9]{64}$/);
    const stored = await db.passwordResetToken.findUnique({ where: { tokenHash: digest(lastToken) } });
    assert.ok(stored); assert.notEqual(stored.tokenHash, lastToken);
    assert.equal((await request('/auth/me', 'GET', undefined, employee)).status, 401);
    newPassword = freshPassword();
    const results = await Promise.all([consume(lastToken, newPassword), consume(lastToken, newPassword)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await publicPost('/auth/login', { username: user.username, password: info(user.username).password })).status, 401);
    info(user.username).password = newPassword;
    assert.ok((await login(user.username)).cookie);
    assert.equal((await consume(lastToken)).status, 409);
    assert.equal(await db.auditLog.count({ where: { action: 'password.reset.completed', targetId: user.id } }), 1);
  });
  await t.test('过期链接和被新链接替换的旧链接拒绝使用', async () => {
    const first = tokenOf(await issue());
    await db.passwordResetToken.update({ where: { tokenHash: digest(first) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await consume(first)).status, 409);
    const second = tokenOf(await issue()); await issue();
    assert.equal((await consume(second)).status, 409);
  });
  await t.test('主动改密撤销找回链接；新密码不能等于旧密码', async () => {
    const token = tokenOf(await issue());
    assert.equal((await consume(token, info(user.username).password)).status, 409);
    const session = await login(user.username), next = freshPassword();
    assert.equal((await request('/auth/password', 'POST', { currentPassword: info(user.username).password, newPassword: next }, session)).status, 201);
    info(user.username).password = next;
    assert.equal((await consume(token)).status, 409);
  });
  await t.test('停用账号不能找回或签发；重新启用不恢复旧链接', async () => {
    const token = tokenOf(await issue());
    assert.equal((await request(`/org/accounts/${user.id}`, 'PATCH', { enabled: false }, admin)).status, 200);
    const disabled = await publicPost('/auth/forgot-password', { username: user.username });
    const unknown = await publicPost('/auth/forgot-password', { username: 'missing.person' });
    assert.deepEqual(disabled.data, unknown.data);
    assert.equal((await issue()).status, 409);
    assert.equal((await consume(token)).status, 409);
    assert.equal((await request(`/org/accounts/${user.id}`, 'PATCH', { enabled: true }, admin)).status, 200);
    assert.equal((await consume(token)).status, 409);
  });
  await t.test('管理员关闭申请撤销链接，不能重复处理', async () => {
    const token = tokenOf(await issue());
    const row = await db.passwordResetRequest.findUnique({ where: { userId: user.id } });
    const path = `/org/password-reset-requests/${row.id}/dismiss`;
    assert.equal((await request(path, 'POST', { reason: '本人取消找回申请' }, admin)).status, 201);
    assert.equal((await consume(token)).status, 409);
    assert.equal((await request(path, 'POST', { reason: '本人取消找回申请' }, admin)).status, 409);
  });
  await t.test('找回和令牌尝试第六次限流，伪造转发IP不能绕过', async () => {
    const token = randomBytes(32).toString('hex');
    for (let i = 0; i < 5; i++) {
      assert.equal((await publicPost('/auth/forgot-password', { username: 'missing.limited' })).status, 201);
      assert.equal((await consume(token)).status, 409);
    }
    assert.equal((await publicPost('/auth/forgot-password', { username: 'missing.limited' }, { 'x-forwarded-for': '192.0.2.99' })).status, 429);
    assert.equal((await consume(token)).status, 429);
  });
  await t.test('关键操作审计不记录原始令牌或密码', async () => {
    const logs = await db.auditLog.findMany(), text = JSON.stringify(logs);
    for (const action of ['password.reset.requested', 'password.reset.issued', 'password.reset.completed', 'password.reset.dismissed', 'password.recovery.throttled']) assert.ok(logs.some(row => row.action === action), action);
    assert.equal(text.includes(lastToken), false); assert.equal(text.includes(newPassword), false); assert.equal(text.includes('scrypt$'), false);
  });
  await t.test('服务器恢复仅允许已有启用管理员，强制改密并撤销会话', async () => {
    await assert.rejects(() => recoverAdministrator(db, user.username, freshPassword()));
    await assert.rejects(() => recoverAdministrator(db, 'missing.admin', freshPassword()));
    const password = freshPassword(); await recoverAdministrator(db, 'demo.admin', password);
    assert.equal((await request('/auth/me', 'GET', undefined, admin)).status, 401);
    const actor = await db.user.findUnique({ where: { username: 'demo.admin' } });
    assert.equal(actor.mustChangePassword, true); assert.equal(await verifyPassword(password, actor.passwordHash), true);
  });
});
