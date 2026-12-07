const assert = require('node:assert/strict');
const { test } = require('node:test');
const { businessDate } = require('@factoryos/shared');
const { managementFixture } = require('./support/management.cjs');

test('R7-D 设备维护、点检和停机统计', { skip: process.env.EQUIPMENT_INTEGRATION !== '1' }, async t => {
  const { db, login, admin, send, ok, input, action } = await managementFixture(t);
  const prefix = '/equipment/';
  const today = businessDate();
  const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0,10);
  const at = new Date(day(-2) + 'T23:30:00+08:00');
  const time = offset => new Date(at.getTime() + offset * 60000).toISOString();
  const supervisor = await db.user.findUniqueOrThrow({ where: { username: 'demo.supervisor' }, include: { employee: true } });
  const departmentId = supervisor.employee.departmentId;
  let mgr, reviewer, other, center, machine;

  async function operationalRole(name, username, permissions) {
    const role = await ok('/org/roles', admin, { code: name, name, scope: 'DEPARTMENT', permissionCodes: permissions.map(p => 'equipment.' + p) });
    const user = await db.user.findUniqueOrThrow({ where: { username } });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    return login(username);
  }

  await t.test('显式岗位与部门隔离，建立工作中心、产能基数与设备', async () => {
    assert.equal((await send(prefix + 'options')).status, 401);
    assert.equal((await send(prefix + 'options', admin)).status, 403);
    mgr = await operationalRole('EQUIPMENT_TEST_OP', 'demo.supervisor', ['read','manage','inspect','repair','verify']);
    reviewer = await operationalRole('EQUIPMENT_TEST_QA', 'demo.quality', ['read','verify']);
    other = await operationalRole('EQUIPMENT_TEST_OTHER', 'demo.other', ['read','manage']);
    const body = input({ departmentId, name: '虚构工作中心', dailyMinutes: 420 });
    assert.equal((await send(prefix + 'centers', mgr, body, { 'x-csrf-token': 'invalid' })).status, 403);
    assert.equal((await send(prefix + 'centers', other, body)).status, 404);
    center = await ok(prefix + 'centers', mgr, body);
    const spec = input({ workCenterId: center.id, name: '虚构设备', model: '虚构机型', commissionedOn: day(-2), checkEveryDays: 7 });
    machine = await ok(prefix + 'machines', mgr, spec);
    assert.deepEqual(await ok(prefix + 'machines', mgr, spec), machine);
    assert.equal((await send(prefix + 'machines', mgr, { ...spec, name: '改变内容' })).status, 409);
    const row = (await ok(prefix + 'options', mgr)).centers.find(item => item.id === center.id);
    assert.equal(row._count.machines * row.dailyMinutes, 420);
    assert.equal((await send(prefix + 'machines/' + machine.id, other)).status, 404);
  });

  await t.test('故障并发防重、独立复机及按业务日裁切停机', async () => {
    const path = prefix + 'machines/' + machine.id;
    const fault = input({ occurredAt: time(0), note: '虚构跨日停机' });
    const attempts = await Promise.all([fault, input(fault)].map(body => send(path + '/fault', mgr, body)));
    assert.deepEqual(attempts.map(row => row.status).sort(), [201,409]);
    let broken = attempts.find(row => row.status === 201).data;
    assert.equal((await send(path + '/retire', mgr, action(machine))).status, 409);
    const transition = (cmd, actor, value) => send(prefix + 'faults/' + broken.id + '/' + cmd, actor,
      input({ revision: broken.revision, note: '虚构维修依据', at: time(value) }));
    let result = await transition('start', mgr, 5);
    assert.equal(result.status, 201);
    broken = result.data;
    result = await transition('repair', mgr, 20);
    assert.equal(result.status, 201);
    broken = result.data;
    assert.equal((await transition('restore', mgr, 75)).status, 403);
    result = await transition('restore', reviewer, 75);
    assert.equal(result.status, 201);
    assert.equal(result.data.status, 'RESTORED');
    assert.equal((await ok(prefix + 'downtime?from=' + day(-2) + '&through=' + day(-2), mgr)).totalSeconds, 1800);
    assert.equal((await ok(prefix + 'downtime?from=' + day(-2) + '&through=' + day(-1), mgr)).totalSeconds, 4500);
    assert.equal((await ok(prefix + 'downtime?from=' + day(-2) + '&through=' + today, other)).totalSeconds, 0);
    assert.equal((await send(path + '/fault', mgr, input(fault))).status, 409);
    await assert.rejects(db.equipmentFault.update({ where: { id: broken.id }, data: { restoredAt: new Date(time(81)), revision: { increment: 1 } } }));
  });

  await t.test('异常点检与故障原子关联，同日不重复并保留历史', async () => {
    const path = prefix + 'machines/' + machine.id;
    const issue = input({ result: 'FAIL', note: '虚构点检异常' });
    const checked = await ok(path + '/inspect', mgr, issue);
    assert.deepEqual(await ok(path + '/inspect', mgr, issue), checked);
    assert.equal((await send(path + '/inspect', mgr, input(issue))).status, 409);
    const detail = await ok(path, mgr);
    assert.equal(detail.checks.length, 1);
    assert.equal(detail.faults[0].inspectionId, checked.id);
    assert.equal(detail.faults[0].status, 'REPORTED');
    await assert.rejects(db.equipmentInspection.delete({ where: { id: checked.id } }));
    const audit = await db.auditLog.count({ where: { action: 'equipment.inspection.create', targetId: checked.id } });
    assert.equal(audit, 1);
    await db.user.update({ where: { id: supervisor.id }, data: { enabled: false } });
    assert.equal((await send(path, mgr)).status, 401);
  });
});
