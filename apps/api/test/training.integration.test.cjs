const assert = require('node:assert/strict');
const { test } = require('node:test');
const { businessDate } = require('@factoryos/shared');
const { managementFixture } = require('./support/management.cjs');
const { seedMasterFixtures } = require('../src/cli/seed-master');
const { findValidCertificate } = require('../src/training/qualification-gate');

test('R7-C 培训与关键工序资质', { skip: process.env.TRAINING_INTEGRATION !== '1' }, async t => {
  const { db, login, grant, send, ok, input, action, admin, owner } = await managementFixture(t);
  await seedMasterFixtures(db);
  const p = '/training/';
  const today = businessDate();
  const tomorrow = new Date(Date.parse(today) + 86400000);
  const supervisor = await db.user.findUniqueOrThrow({ where: { username: 'demo.supervisor' }, include: { employee: true } });
  const worker = await db.user.findUniqueOrThrow({ where: { username: 'demo.employee' } });
  const outsider = await db.user.findUniqueOrThrow({ where: { username: 'demo.other' }, include: { employee: true } });
  const departmentId = supervisor.employee.departmentId;
  let mgr, qa, self, external, qualification, course, session, person, certificate, operation;
  const details = who => ok(p + 'sessions/' + session.id + '?view=' + (who === self ? 'mine' : 'department'), who);
  const forOperation = (revision, fields = {}) => input({ revision, note: '虚构资质门禁测试', ...fields });

  await t.test('显式培训授权、部门与本人隔离，拒绝无效请求', async () => {
    assert.equal((await send(p + 'sessions')).status, 401);
    for (const actor of [admin, owner]) assert.equal((await send(p + 'sessions?view=department', actor)).status, 403);
    await login('demo.supervisor');
    for (const name of ['read', 'manage', 'assess', 'certify']) await grant('demo.supervisor', 'hr.training.' + name);
    await login('demo.quality');
    for (const name of ['read', 'certify']) await grant('demo.quality', 'hr.training.' + name);
    await login('demo.employee');
    await grant('demo.employee', 'hr.training.self', 'SELF');
    await login('demo.other');
    await grant('demo.other', 'hr.training.read');
    mgr = await login('demo.supervisor');
    qa = await login('demo.quality');
    self = await login('demo.employee');
    external = await login('demo.other');
    const body = input({ departmentId, name: '虚构安全工序资质', validityDays: 1 });
    assert.equal((await send(p + 'qualifications', mgr, body, { origin: 'http://forbidden.example' })).status, 403);
    assert.equal((await send(p + 'qualifications', mgr, { ...body, departmentId: outsider.employee.departmentId })).status, 404);
    qualification = await ok(p + 'qualifications', mgr, body);
    assert.deepEqual(await ok(p + 'qualifications', mgr, body), qualification);
    course = await ok(p + 'courses', mgr, input({ departmentId, title: '虚构操作培训', description: '虚构作业课程',
      qualificationId: qualification.id, passScore: 70 }));
    session = await ok(p + 'sessions', mgr, input({ courseId: course.id, title: '虚构白班', trainerId: supervisor.employeeId, sessionOn: today }));
    assert.equal((await send(p + 'sessions/' + session.id + '?view=department', external)).status, 404);
    assert.equal((await send(p + 'sessions/' + session.id, self)).status, 404);
    assert.equal((await send(p + 'sessions/' + session.id + '/enroll', mgr, input({ employeeId: outsider.employeeId }))).status, 404);
  });

  await t.test('签到、考核、独立签证和过期边界', async () => {
    person = await ok(p + 'sessions/' + session.id + '/enroll', mgr, input({ employeeId: worker.employeeId }));
    assert.equal((await send(p + 'sessions/' + session.id + '/enroll', mgr, input({ employeeId: worker.employeeId }))).status, 409);
    assert.equal((await send(p + 'participants/' + person.id + '/assess', mgr, input({ revision: person.revision, score: 81 }))).status, 409);
    person = await ok(p + 'participants/' + person.id + '/attendance', mgr, input({ revision: person.revision, attended: true }));
    person = await ok(p + 'participants/' + person.id + '/assess', mgr, input({ revision: person.revision, score: 81 }));
    assert.equal(person.status, 'PASSED');
    assert.equal((await send(p + 'participants/' + person.id + '/certify', mgr, action(person))).status, 403);
    const results = await Promise.all([action(person), action(person)].map(body => send(p + 'participants/' + person.id + '/certify', qa, body)));
    assert.deepEqual(results.map(result => result.status).sort(), [201,409]);
    certificate = (await details(self)).participants[0].certificate;
    assert.equal(certificate.validThrough.slice(0,10), today);
    assert.equal((await details(qa)).participants[0].score, 81);
    assert.equal(await findValidCertificate(db, qualification.id, worker.employeeId, tomorrow), null);
    assert.equal((await findValidCertificate(db, qualification.id, worker.employeeId, new Date(today))).id, certificate.id);
    assert.equal((await ok(p + 'sessions/' + session.id + '/close', mgr, action(session))).status, 'CLOSED');
    await assert.rejects(db.trainingParticipant.update({ where: { id: person.id }, data: { score: 90, revision: { increment: 1 } } }));
  });

  await t.test('关键工序引用批准路线，派工和开工记录证书，其余员工不得冒用', async () => {
    const productVersion = await db.productVersion.findFirstOrThrow({ where: { product: { sku: 'DEMO-P003' } } });
    const component = await db.productVersion.findFirstOrThrow({ where: { product: { sku: 'DEMO-P001' } } });
    const bom = await db.bomRevision.create({ data: { productVersionId: productVersion.id, version: 'TRAIN-1', effectiveFrom: new Date('2026-01-01'),
      lines: { create: { position: 1, componentVersionId: component.id, quantity: '1' } } } });
    await db.bomRevision.update({ where: { id: bom.id }, data: { status: 'APPROVED', approvedAt: new Date('2026-01-01') } });
    const work = await db.businessDocument.create({ data: {
      code: 'R7C-FICTIONAL-WORK', kind: 'WORK_ORDER', title: '虚构资质工单', departmentId, createdById: supervisor.id, responsibleId: supervisor.employeeId,
      startDate: new Date(today), dueDate: tomorrow, productVersionId: productVersion.id, bomRevisionId: bom.id, plannedQuantity: '1', productionMode: 'MTS',
    } });
    let route = await ok('/production/routes', mgr, input({ code: 'R7C-FICTIONAL-ROUTE', version: 1, productVersionId: productVersion.id, effectiveFrom: today,
      note: '虚构关键工序路线', steps: [{ code: 'TEST', name: '虚构关键工序', workCenter: '虚构工位', instructions: '虚构工作规范', qualificationId: qualification.id }] }));
    route = await ok('/production/routes/' + route.id + '/approve', qa, forOperation(route.revision));
    const execution = await ok('/production/works/' + work.id + '/release', mgr, forOperation(work.revision, { routingVersionId: route.id }));
    const snapshot = await ok('/production/executions/' + execution.id, mgr);
    assert.equal(snapshot.snapshot.routing.steps[0].trainingRequirement.qualification.id, qualification.id);
    operation = snapshot.mes_WorkOrderOperation_execution[0];
    const path = '/production/operations/' + operation.id;
    assert.equal((await send(path + '/start', mgr, forOperation(operation.revision))).status, 409);
    assert.equal((await send(path + '/assign', mgr, forOperation(operation.revision, { assigneeId: supervisor.employeeId }))).status, 409);
    await assert.rejects(db.workOrderOperation.update({ where: { id: operation.id }, data: { status: 'RUNNING', revision: { increment: 1 } } }));
    operation = await ok(path + '/assign', mgr, forOperation(operation.revision, { assigneeId: worker.employeeId }));
    operation = await ok(path + '/start', self, forOperation(operation.revision));
    const checks = await db.operationQualificationCheck.findMany({ where: { operationId: operation.id }, orderBy: { operationRevision: 'asc' } });
    assert.deepEqual(checks.map(row => row.action), ['ASSIGN','START']);
    assert.ok(checks.every(row => row.certificateId === certificate.id));
    operation = await ok(path + '/pause', self, forOperation(operation.revision));
  });

  await t.test('撤销后禁止恢复工序，保留已完成校验和培训历史', async () => {
    const payload = input({ revision: certificate.revision, note: '虚构证书撤销核验' });
    const revoked = await ok(p + 'certificates/' + certificate.id + '/revoke', qa, payload);
    assert.deepEqual(await ok(p + 'certificates/' + certificate.id + '/revoke', qa, payload), revoked);
    const path = '/production/operations/' + operation.id;
    assert.equal((await send(path + '/resume', self, forOperation(operation.revision))).status, 409);
    assert.equal(await db.operationQualificationCheck.count({ where: { operationId: operation.id } }), 2);
    await grant('demo.employee', 'hr.training.self', 'SELF', 'revoke');
    assert.equal((await send(p + 'sessions/' + session.id, self)).status, 401);
    self = await login('demo.employee');
    assert.equal((await send(p + 'sessions/' + session.id, self)).status, 403);
  });
});
