require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../../src/app.module');
const { assertTestDatabase, seedTestAccounts } = require('../../src/cli/seed-test');
const { changeSensitiveGrant } = require('../../src/iam/sensitive-grants');

async function managementFixture(t) {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const db = app.get(DatabaseService);
  const url = await app.getUrl();
  const accounts = await seedTestAccounts(db);
  const passwordFor = username => accounts.find(account => account.username === username);
  const approvals = process.env.SENSITIVE_APPROVER_IDS;
  const boss = await db.user.findUniqueOrThrow({ where: { username: 'demo.boss' } });
  process.env.SENSITIVE_APPROVER_IDS = boss.id;
  t.after(() => {
    if (approvals === undefined) delete process.env.SENSITIVE_APPROVER_IDS;
    else process.env.SENSITIVE_APPROVER_IDS = approvals;
  });

  async function send(path, auth, input, extra = {}) {
    const response = await fetch(url + path, {
      method: input === undefined ? 'GET' : 'POST', body: input === undefined ? undefined : JSON.stringify(input),
      headers: { 'Content-Type': 'application/json', origin: process.env.APP_ORIGIN, cookie: auth?.cookie ?? '',
        'x-csrf-token': auth?.csrfToken ?? '', ...extra },
    });
    return { status: response.status, data: await response.json(),
      cookie: response.headers.getSetCookie().map(item => item.split(';')[0]).find(item => item.startsWith('factoryos_sid=')) };
  }

  async function login(username) {
    const pre = await fetch(url + '/auth/csrf');
    const csrfToken = (await pre.json()).csrfToken;
    const result = await send('/auth/login', { csrfToken, cookie: pre.headers.getSetCookie()[0].split(';')[0] },
      { username, password: passwordFor(username).password });
    assert.equal(result.status, 201, username + ' login');
    const auth = { csrfToken: result.data.csrfToken, cookie: result.cookie };
    if (!result.data.mustChangePassword) return auth;
    const newPassword = randomBytes(26).toString('hex');
    const changed = await send('/auth/password', auth, { currentPassword: passwordFor(username).password, newPassword });
    assert.equal(changed.status, 201);
    passwordFor(username).password = newPassword;
    return login(username);
  }

  const admin = await login('demo.admin');
  const owner = await login('demo.boss');

  async function grant(username, permission, scope = 'DEPARTMENT', action = 'grant') {
    return changeSensitiveGrant(db, { username, permission, scope, action, operator: 'demo.admin', approver: 'demo.boss',
      operatorPassword: passwordFor('demo.admin').password, approverPassword: passwordFor('demo.boss').password, approvalReference: randomUUID() });
  }

  async function ok(path, auth, input) {
    const response = await send(path, auth, input);
    assert.ok([200, 201].includes(response.status), path + ' HTTP ' + response.status + ' ' + JSON.stringify(response.data));
    return response.data;
  }

  const input = fields => ({ ...fields, requestKey: randomUUID() });
  const action = row => input({ revision: row.revision });
  return { db, url, login, grant, send, ok, input, action, admin, owner };
}

module.exports = { managementFixture };
