require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { changeSensitiveGrant } = require('../src/iam/sensitive-grants');
const { businessDate } = require('@factoryos/shared');

test('R7-A 招聘真实数据库端到端', { skip: process.env.RECRUITMENT_INTEGRATION !== '1' }, async t => {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const db = app.get(DatabaseService);
  const url = await app.getUrl();
  const accounts = await seedTestAccounts(db);
  const origin = process.env.APP_ORIGIN;
  const body = fields => ({ ...fields, requestKey: randomUUID() });
  const act = row => body({ revision: row.revision });
  const passwordFor = username => accounts.find(account => account.username === username);
  const base = '/recruitment/';

  async function send(path, method = 'GET', input, auth, extra = {}) {
    const response = await fetch(url + path, {
      method, headers: { origin, 'Content-Type': 'application/json', cookie: auth?.cookie ?? '',
        'x-csrf-token': auth?.csrfToken ?? '', ...extra }, body: input ? JSON.stringify(input) : undefined,
    });
    return { status: response.status, data: await response.json(),
      cookie: response.headers.getSetCookie().map(item => item.split(';')[0]).find(item => item.startsWith('factoryos_sid=')) };
  }

  async function login(username) {
    const pre = await fetch(url + '/auth/csrf');
    const csrfToken = (await pre.json()).csrfToken;
    const result = await send('/auth/login', 'POST', { username, password: passwordFor(username).password },
      { csrfToken, cookie: pre.headers.getSetCookie()[0].split(';')[0] });
    assert.equal(result.status, 201);
    return { csrfToken: result.data.csrfToken, cookie: result.cookie, initial: result.data.mustChangePassword };
  }

  async function initialize(username) {
    const auth = await login(username);
    if (!auth.initial) return auth;
    const newPassword = randomBytes(30).toString('hex');
    const result = await send('/auth/password', 'POST', { currentPassword: passwordFor(username).password, newPassword }, auth);
    assert.equal(result.status, 201);
    passwordFor(username).password = newPassword;
    return login(username);
  }

  const admin = await initialize('demo.admin');
  const boss = await initialize('demo.boss');
  let writer = await initialize('demo.supervisor');
  let reviewer = await initialize('demo.quality');
  let other = await initialize('demo.other');
  const department = await db.department.findFirstOrThrow({ where: { employees: { some: { user: { username: 'demo.supervisor' } } } } });
  const position = await db.position.create({ data: { name: '虚构招聘独立岗位' } });
  const interviewer = await db.employee.findFirstOrThrow({ where: { user: { username: 'demo.supervisor' } } });
  const approver = await db.user.findUniqueOrThrow({ where: { username: 'demo.boss' } });
  process.env.SENSITIVE_APPROVER_IDS = approver.id;
  t.after(() => { delete process.env.SENSITIVE_APPROVER_IDS; });

  async function grant(username, name, action = 'grant') {
    await changeSensitiveGrant(db, { username, permission: 'hr.recruitment.' + name, scope: 'DEPARTMENT', action,
      operator: 'demo.admin', approver: 'demo.boss', operatorPassword: passwordFor('demo.admin').password,
      approverPassword: passwordFor('demo.boss').password, approvalReference: randomUUID() });
  }

  async function ok(path, input, auth = writer) {
    const result = await send(base + path, input ? 'POST' : 'GET', input, auth);
    assert.ok([200, 201].includes(result.status), path + ' HTTP ' + result.status + ' ' + JSON.stringify(result.data));
    return result.data;
  }

  let plan, request, candidate, offer;
  await t.test('管理员和老板无默认敏感权限，显式授权、撤销会话及CSRF', async () => {
    assert.equal((await send(base + 'options')).status, 401);
    assert.equal((await send(base + 'options', 'GET', undefined, admin)).status, 403);
    assert.equal((await send(base + 'options', 'GET', undefined, boss)).status, 403);
    for (const name of ['read', 'write', 'review', 'contact.read', 'contact.write', 'offer.read', 'offer.write', 'offer.review', 'hire'])
      await grant('demo.supervisor', name);
    for (const name of ['read', 'review', 'offer.read', 'offer.review', 'hire']) await grant('demo.quality', name);
    for (const name of ['read', 'contact.read', 'offer.read']) await grant('demo.other', name);
    assert.equal((await send(base + 'options', 'GET', undefined, writer)).status, 401);
    writer = await login('demo.supervisor');
    reviewer = await login('demo.quality');
    other = await login('demo.other');
    assert.deepEqual((await ok('options')).departments.map(item => item.id), [department.id]);
    assert.equal((await send(base + 'plans', 'POST', {}, writer, { 'x-csrf-token': 'bad' })).status, 403);
    assert.equal((await send(base + 'plans', 'POST', {}, writer, { origin: 'http://wrong.example' })).status, 403);
  });

  await t.test('编制独立审核、并发需求只能占用一个名额', async () => {
    const input = body({ departmentId: department.id, positionId: position.id, seats: 1, rationale: '虚构编制依据' });
    plan = await ok('plans', input);
    assert.deepEqual(await ok('plans', input), plan);
    assert.equal((await send(base + 'plans', 'POST', { ...input, seats: 2 }, writer)).status, 409);
    plan = await ok('plans/' + plan.id + '/submit', act(plan));
    assert.equal((await send(base + 'plans/' + plan.id + '/approve', 'POST', act(plan), writer)).status, 403);
    plan = await ok('plans/' + plan.id + '/approve', act(plan), reviewer);
    const requests = [];
    for (const title of ['虚构需求一', '虚构需求二']) {
      let opening = await ok('requests', body({ planId: plan.id, title, openings: 1, rationale: '虚构用工申请' }));
      opening = await ok('requests/' + opening.id + '/submit', act(opening));
      requests.push(opening);
    }
    const results = await Promise.all(requests.map(row => send(base + 'requests/' + row.id + '/approve', 'POST', act(row), reviewer)));
    assert.deepEqual(results.map(item => item.status).sort(), [201, 409]);
    request = results.find(item => item.status === 201).data;
    assert.equal((await ok('plans')).items.find(item => item.id === plan.id).reserved, 1);
    assert.equal((await ok('requests?status=OPEN&q=' + encodeURIComponent('虚构需求'))).total, 1);
    assert.equal((await ok('requests', undefined, other)).total, 0);
    assert.equal((await send(base + 'requests/' + request.id, 'GET', undefined, other)).status, 404);
  });

  await t.test('候选资料分字段授权，面试失败不签Offer，联系方式不进入审计或概要', async () => {
    candidate = await ok('candidates', body({ requestId: request.id, displayName: '虚构候选人甲', channel: '虚构内部推荐' }));
    assert.equal(await db.employee.count({ where: { name: '虚构候选人甲' } }), 0);
    const privateInput = body({ revision: 0, email: 'fictional-candidate@example.test', phone: null });
    await ok('candidates/' + candidate.id + '/contact', privateInput);
    assert.equal((await ok('candidates/' + candidate.id + '/contact')).email, privateInput.email);
    assert.equal((await send(base + 'candidates/' + candidate.id + '/contact', 'GET', undefined, reviewer)).status, 403);
    assert.equal((await send(base + 'candidates/' + candidate.id + '/contact', 'GET', undefined, other)).status, 404);
    const view = await ok('candidates/' + candidate.id);
    assert.ok(!Object.hasOwn(view, 'contact'));
    assert.ok(!JSON.stringify(await ok('requests/' + request.id + '/candidates')).includes(privateInput.email));
    const interviewInput = { interviewerId: interviewer.id, interviewOn: businessDate(), notes: '虚构岗位能力记录' };
    candidate = await ok('candidates/' + candidate.id + '/interviews', body({ ...interviewInput, revision: candidate.revision, outcome: 'FAIL' }));
    const terms = { startsOn: businessDate(), expiresOn: businessDate(), grade: '虚构等级', grossMonthly: '1234.56' };
    assert.equal((await send(base + 'candidates/' + candidate.id + '/offers', 'POST', body({ ...terms, revision: candidate.revision }), writer)).status, 409);
    candidate = await ok('candidates/' + candidate.id + '/interviews', body({ ...interviewInput, revision: candidate.revision, outcome: 'PASS' }));
    await assert.rejects(db.recruitmentInterview.updateMany({ where: { candidateId: candidate.id }, data: { outcome: 'HOLD' } }));
  });

  await t.test('Offer版本、精度、自审、跨部门和历史不可覆盖', async () => {
    const terms = { startsOn: businessDate(), expiresOn: businessDate(), grade: '虚构等级', grossMonthly: '1234.56' };
    assert.equal((await send(base + 'candidates/' + candidate.id + '/offers', 'POST',
      body({ ...terms, grossMonthly: '1.234', revision: candidate.revision }), writer)).status, 400);
    offer = await ok('candidates/' + candidate.id + '/offers', body({ ...terms, revision: candidate.revision }));
    offer = await ok('offers/' + offer.id + '/submit', act(offer));
    assert.equal((await send(base + 'offers/' + offer.id + '/approve', 'POST', act(offer), writer)).status, 403);
    offer = await ok('offers/' + offer.id + '/approve', act(offer), reviewer);
    assert.equal((await ok('offers/' + offer.id + '/compensation', undefined, reviewer)).grossMonthly, terms.grossMonthly);
    assert.equal((await send(base + 'offers/' + offer.id + '/compensation', 'GET', undefined, other)).status, 404);
    assert.ok(!JSON.stringify(await ok('candidates/' + candidate.id)).includes(terms.grossMonthly));
    await assert.rejects(db.recruitmentOfferCompensation.update({ where: { offerId: offer.id }, data: { grossMonthly: '42.00' } }));
    offer = await ok('offers/' + offer.id + '/decline', act(offer));
    candidate = await ok('candidates/' + candidate.id);
    offer = await ok('candidates/' + candidate.id + '/offers', body({ ...terms, grossMonthly: '3456.78', revision: candidate.revision }));
    offer = await ok('offers/' + offer.id + '/submit', act(offer));
    offer = await ok('offers/' + offer.id + '/approve', act(offer), reviewer);
    offer = await ok('offers/' + offer.id + '/accept', act(offer));
    candidate = await ok('candidates/' + candidate.id);
    assert.deepEqual(candidate.offers.map(row => [row.version, row.status]), [[2, 'ACCEPTED'], [1, 'DECLINED']]);
  });

  await t.test('并发录用只创建一次员工与任职，保留原有User和审计脱敏', async () => {
    const before = await db.user.count();
    const input = body({ employeeNo: 'R7A-FICTIONAL', revision: candidate.revision });
    assert.equal((await send(base + 'candidates/' + candidate.id + '/hire', 'POST', input, writer)).status, 403);
    const attempts = [input, body(input)];
    const results = await Promise.all(attempts.map(value =>
      send(base + 'candidates/' + candidate.id + '/hire', 'POST', value, reviewer)));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    const winner = results.findIndex(result => result.status === 201);
    assert.deepEqual(await ok('candidates/' + candidate.id + '/hire', attempts[winner], reviewer), results[winner].data);
    const employee = await db.employee.findUniqueOrThrow({ where: { employeeNo: 'R7A-FICTIONAL' } });
    const hire = await db.recruitmentHire.findUniqueOrThrow({ where: { candidateId: candidate.id } });
    assert.equal(hire.employeeId, employee.id);
    assert.equal(hire.offerId, offer.id);
    assert.equal(employee.active, true);
    assert.equal(await db.employmentAssignment.count({ where: { eventId: hire.eventId, employeeId: employee.id, employmentStatus: 'PROBATION' } }), 1);
    assert.equal(await db.user.count(), before);
    assert.equal(await db.user.count({ where: { employeeId: employee.id } }), 0);
    assert.equal((await ok('requests/' + request.id)).filled, 1);
    assert.equal((await ok('plans')).items.find(item => item.id === plan.id).reserved, 0);
    const history = JSON.stringify(await db.auditLog.findMany({ where: { action: { startsWith: 'recruitment.' } } }));
    for (const value of ['fictional-candidate@example.test', '1234.56', '3456.78', '虚构候选人甲']) assert.ok(!history.includes(value));
    await assert.rejects(db.recruitmentHire.delete({ where: { id: hire.id } }));
    await assert.rejects(db.recruitmentCandidate.update({ where: { id: candidate.id }, data: { status: 'INTERVIEW', revision: { increment: 1 } } }));
  });

  await t.test('需求关闭、编制换版保留旧历史，撤权及禁用后不可读取', async () => {
    await ok('requests/' + request.id + '/close', act(request));
    let replacement = await ok('plans', body({ departmentId: department.id, positionId: position.id, seats: 2, rationale: '虚构扩编依据' }));
    replacement = await ok('plans/' + replacement.id + '/submit', act(replacement));
    await ok('plans/' + replacement.id + '/approve', act(replacement), reviewer);
    assert.equal((await db.headcountPlan.findUniqueOrThrow({ where: { id: plan.id } })).status, 'SUPERSEDED');
    assert.equal((await ok('requests/' + request.id)).plan.id, plan.id);
    await grant('demo.supervisor', 'contact.read', 'revoke');
    assert.equal((await send(base + 'options', 'GET', undefined, writer)).status, 401);
    writer = await login('demo.supervisor');
    assert.equal((await send(base + 'candidates/' + candidate.id + '/contact', 'GET', undefined, writer)).status, 403);
    await db.user.update({ where: { username: 'demo.quality' }, data: { enabled: false } });
    assert.equal((await send(base + 'options', 'GET', undefined, reviewer)).status, 401);
  });
});
