const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { businessDate } = require('@factoryos/shared');
const { seedMasterFixtures } = require('../src/cli/seed-master');
const { seedWorkflowFixtures } = require('../src/cli/seed-workflow');
const { managementFixture } = require('./support/management.cjs');

test('R7-B 绩效评价、证据与申诉', { skip: process.env.PERFORMANCE_INTEGRATION !== '1' }, async t => {
  const { db, login, grant, send, ok, input, action, admin, owner } = await managementFixture(t);
  await seedMasterFixtures(db);
  await seedWorkflowFixtures(db);
  const p = name => 'hr.performance.' + name;
  const prefix = '/performance/';
  const users = {};
  for (const alias of ['supervisor', 'quality', 'employee', 'other', 'purchase']) {
    users[alias] = await db.user.findUniqueOrThrow({ where: { username: 'demo.' + alias }, include: { employee: true } });
  }
  const dept = users.supervisor.employee.departmentId;
  const today = businessDate();
  const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
  const criteria = [
    { code: 'OUTPUT', label: '虚构产量参考', description: '由主管参考来源后独立评分', weight: '60.00' },
    { code: 'QUALITY', label: '虚构质量参考', description: '按已发布的标准独立评分', weight: '40.00' },
  ];
  let evaluator, reviewer, employee, external, appealReviewer;
  let template, cycle, review, metrics, appeal;

  await t.test('默认权限、显式授权、作用域及自审校验', async () => {
    assert.equal((await send(prefix + 'reviews')).status, 401);
    assert.equal((await send(prefix + 'reviews?view=manage', admin)).status, 403);
    assert.equal((await send(prefix + 'reviews?view=manage', owner)).status, 403);
    await login('demo.supervisor');
    for (const name of ['manage', 'approve', 'evaluate', 'appeal']) await grant('demo.supervisor', p(name));
    await login('demo.quality');
    await grant('demo.quality', p('approve'));
    await login('demo.employee');
    await grant('demo.employee', p('self'), 'SELF');
    await login('demo.other');
    await grant('demo.other', p('manage'));
    await login('demo.purchase');
    await grant('demo.purchase', p('appeal'));
    evaluator = await login('demo.supervisor');
    reviewer = await login('demo.quality');
    employee = await login('demo.employee');
    external = await login('demo.other');
    appealReviewer = await login('demo.purchase');
    const data = input({ departmentId: dept, title: '虚构车间KPI', metrics: criteria });
    assert.equal((await send(prefix + 'templates', evaluator, data, { origin: 'http://incorrect.test' })).status, 403);
    assert.equal((await send(prefix + 'templates', evaluator, { ...data, metrics: [criteria[0]] })).status, 409);
    template = await ok(prefix + 'templates', evaluator, data);
    assert.deepEqual(await ok(prefix + 'templates', evaluator, data), template);
    assert.equal((await send(prefix + 'templates/' + template.id + '/approve', evaluator, action(template))).status, 403);
    assert.equal((await send(prefix + 'cycles', evaluator, input({ kpiVersionId: template.id, title: '虚构周期', startsOn: today,
      endsOn: today, appealBy: day(5) }))).status, 409);
    template = await ok(prefix + 'templates/' + template.id + '/approve', reviewer, action(template));
    assert.equal((await send(prefix + 'options?departmentId=' + dept, external)).status, 404);
    assert.ok((await ok(prefix + 'options', reviewer)).templates.some(row => row.id === template.id));
  });

  await t.test('周期固定KPI版本并唯一分配给不同员工和指定主管', async () => {
    cycle = await ok(prefix + 'cycles', evaluator, input({ kpiVersionId: template.id, title: '虚构考核周期',
      startsOn: today, endsOn: today, appealBy: day(5) }));
    const newVersion = await ok(prefix + 'templates', evaluator, input({ departmentId: dept, title: '虚构车间KPI',
      metrics: [{ ...criteria[0], weight: '100.00' }] }));
    assert.notEqual(newVersion.id, template.id);
    assert.equal((await ok(prefix + 'options?departmentId=' + dept, evaluator)).templates.find(row => row.id === newVersion.id).version, 2);
    const body = input({ cycleId: cycle.id, employeeId: users.employee.employeeId, evaluatorId: users.supervisor.id });
    assert.equal((await send(prefix + 'reviews', evaluator, { ...body, employeeId: users.other.employeeId })).status, 409);
    review = await ok(prefix + 'reviews', evaluator, body);
    assert.equal((await send(prefix + 'reviews', evaluator, input(body))).status, 409);
    assert.equal((await send(prefix + 'reviews/' + review.id, external)).status, 404);
    const detail = await ok(prefix + 'reviews/' + review.id, employee);
    metrics = detail.cycle.kpiVersion.metrics;
    assert.equal(detail.cycle.kpiVersion.id, template.id);
    assert.equal(metrics.length, 2);
    await assert.rejects(db.kpiMetric.update({ where: { id: metrics[0].id }, data: { weight: '30.00' } }));
  });

  await t.test('报工须批准才可引用，证据不能自动产生分数或薪资来源', async () => {
    const task = await db.employeeTask.findUniqueOrThrow({ where: { code: 'DEMO-TASK-001' } });
    let production = await ok('/workplace/reports', employee, {
      kind: 'PRODUCTION', taskId: task.id, workDate: today, startMinute: 480, endMinute: 510,
      content: '虚构证据来源', completedQuantity: '2', goodQuantity: '1', badQuantity: '1',
    });
    const evidence = input({ revision: review.revision, role: 'SELF', kind: 'WORK_REPORT',
      sourceCode: production.code, note: '虚构产量参考证据' });
    assert.equal((await send(prefix + 'reviews/' + review.id + '/evidence', employee, evidence)).status, 404);
    assert.equal((await send(prefix + 'reviews/' + review.id + '/evidence', employee,
      { ...evidence, kind: 'QUALITY', sourceCode: 'QA-' + randomUUID() })).status, 404);
    production = await ok('/workplace/reports/' + production.id + '/submit', employee, action(production));
    production = await ok('/workplace/reports/' + production.id + '/review', evaluator,
      { revision: production.revision, decision: 'APPROVED', note: '虚构核验通过' });
    review = await ok(prefix + 'reviews/' + review.id + '/evidence', employee, evidence);
    assert.deepEqual(await ok(prefix + 'reviews/' + review.id + '/evidence', employee, evidence), review);
    const proof = await db.performanceEvidence.findFirstOrThrow({ where: { reviewId: review.id } });
    assert.equal(proof.workReportId, production.id);
    assert.equal(await db.performanceScore.count({ where: { reviewId: review.id } }), 0);
    assert.equal(await db.payrollSource.count(), 0);
    await assert.rejects(db.performanceEvidence.delete({ where: { id: proof.id } }));
  });

  await t.test('员工自评、主管评价和发布分步，员工发布前无法看到主管意见', async () => {
    const path = prefix + 'reviews/' + review.id;
    const scores = values => metrics.map((metric, index) => ({ metricId: metric.id, value: values[index] }));
    assert.equal((await send(path + '/self', evaluator, input({ revision: review.revision, scores: scores(['60','60']), comment: '虚构自评' }))).status, 403);
    assert.equal((await send(path + '/self', employee, input({ revision: review.revision, scores: scores(['60','60']).slice(0, 1), comment: '缺一个指标' }))).status, 409);
    review = await ok(path + '/self', employee, input({ revision: review.revision, scores: scores(['60','60']), comment: '虚构自评私密文本' }));
    const values = input({ revision: review.revision, scores: scores(['80.25','90.00']), comment: '虚构主管私密文本' });
    const results = await Promise.all([values, input(values)].map(value => send(path + '/evaluate', evaluator, value)));
    assert.deepEqual(results.map(result => result.status).sort(), [201,409]);
    review = results.find(result => result.status === 201).data;
    const hidden = await ok(path, employee);
    assert.equal(hidden.supervisorTotal, null);
    assert.equal(hidden.supervisorComment, null);
    assert.equal(hidden.scores.filter(row => row.phase === 'SUPERVISOR').length, 0);
    review = await ok(path + '/publish', evaluator, action(review));
    const visible = await ok(path, employee);
    assert.equal(visible.supervisorTotal, '84.15');
    assert.equal(visible.supervisorComment, values.comment);
    assert.equal(await db.payrollSource.count(), 0);
    await assert.rejects(db.performanceReview.update({ where: { id: review.id }, data: { supervisorTotal: '99.00', revision: { increment: 1 } } }));
  });

  await t.test('本人一次申诉、独立处理、原评价保留，关闭和截止日受控', async () => {
    const path = prefix + 'reviews/' + review.id;
    const body = input({ revision: review.revision, reason: '虚构申诉私密说明' });
    appeal = await ok(path + '/appeal', employee, body);
    assert.deepEqual(await ok(path + '/appeal', employee, body), appeal);
    assert.equal((await send(path + '/appeal', employee, input(body))).status, 409);
    const resolve = prefix + 'appeals/' + appeal.id + '/resolve';
    const decision = input({ revision: appeal.revision, conclusion: '虚构独立核查结论' });
    assert.equal((await send(resolve, evaluator, decision)).status, 403);
    const closed = await send(prefix + 'cycles/' + cycle.id + '/close', evaluator, action(cycle));
    assert.equal(closed.status, 409);
    const extension = await ok(prefix + 'cycles/' + cycle.id + '/extend', evaluator, input({ revision: cycle.revision, appealBy: day(8) }));
    assert.equal(extension.revision, cycle.revision + 1);
    appeal = await ok(resolve, appealReviewer, decision);
    const detail = await ok(path, employee);
    assert.equal(detail.appeal.conclusion, decision.conclusion);
    assert.equal(detail.supervisorTotal, '84.15');
    assert.equal((await ok(prefix + 'reviews?view=appeals', appealReviewer)).total, 1);
    const logs = JSON.stringify(await db.auditLog.findMany({ where: { action: { startsWith: 'performance.' } } }));
    for (const value of [decision.conclusion, body.reason, '虚构主管私密文本', '84.15']) assert.ok(!logs.includes(value));
    const past = await ok(prefix + 'cycles', evaluator, input({ kpiVersionId: template.id, title: '虚构可关闭周期',
      startsOn: day(-3), endsOn: day(-2), appealBy: day(-1) }));
    assert.equal((await ok(prefix + 'cycles/' + past.id + '/close', evaluator, action(past))).status, 'CLOSED');
    await grant('demo.employee', p('self'), 'SELF', 'revoke');
    assert.equal((await send(path, employee)).status, 401);
    employee = await login('demo.employee');
    assert.equal((await send(path, employee)).status, 403);
  });
});
