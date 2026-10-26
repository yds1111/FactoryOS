require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { PrismaClient } = require('@prisma/client');
const { PDFDocument } = require('pdf-lib');
const sharp = require('sharp');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { seedMasterFixtures } = require('../src/cli/seed-master');

test('真实PostgreSQL主数据、附件与权限集成', { skip: process.env.MASTER_INTEGRATION !== '1' }, async t => {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  const db = app.get(DatabaseService);
  t.after(() => app.close());
  const base = await app.getUrl();
  const origin = process.env.APP_ORIGIN;
  const accounts = await seedTestAccounts(db);
  await seedMasterFixtures(db);
  async function call(path, method = 'GET', body, auth, extraHeaders = {}) {
    const multipart = body instanceof FormData;
    const response = await fetch(`${base}${path}`, { method, headers: { origin,
      ...(!multipart && body ? { 'Content-Type': 'application/json' } : {}),
      ...(auth ? { cookie: auth.cookie, 'x-csrf-token': auth.csrfToken } : {}), ...extraHeaders }, body: body ? multipart ? body : JSON.stringify(body) : undefined });
    const data = response.headers.get('content-type')?.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, data, headers: response.headers };
  }
  async function login(name, password) {
    const pre = await fetch(`${base}/auth/csrf`);
    const { csrfToken } = await pre.json();
    const result = await call('/auth/login', 'POST', { username: name, password }, undefined, { cookie: pre.headers.getSetCookie()[0].split(';')[0], 'x-csrf-token': csrfToken });
    assert.equal(result.status, 201);
    return { cookie: result.headers.getSetCookie().find(v => v.startsWith('factoryos_sid=')).split(';')[0], csrfToken: result.data.csrfToken };
  }
  async function firstLogin(name) {
    const account = accounts.find(a => a.username === name);
    const session = await login(name, account.password);
    const next = randomBytes(24).toString('hex');
    assert.equal((await call('/auth/password', 'POST', { currentPassword: account.password, newPassword: next }, session)).status, 201);
    return login(name, next);
  }
  const admin = await firstLogin('demo.admin');
  const supervisor = await firstLogin('demo.supervisor');
  const purchase = await firstLogin('demo.purchase');
  const quality = await firstLogin('demo.quality');
  const employee = await firstLogin('demo.employee');
  const other = await firstLogin('demo.other');
  const departmentA = (await db.user.findUnique({ where: { username: 'demo.supervisor' }, include: { employee: true } })).employee.departmentId;
  const departmentB = (await db.user.findUnique({ where: { username: 'demo.other' }, include: { employee: true } })).employee.departmentId;
  const customerInput = { code: 'C-TEST-001', name: '虚构客户测试一', contact: '虚构联系人', phone: 'TEST-ONLY', address: '虚构地址', paymentTerms: '测试月结30天', departmentId: departmentA };
  const productInput = { sku: 'P-TEST-001', name: '虚构产品一', specification: '测试规格A', unit: '件', category: '零件', productionMode: 'MTO', businessType: 'CUSTOMER_MATERIAL', version: 'V1', departmentId: departmentA };
  let customer, supplier, product, versionId, fileId, png;
  await t.test('未登录的列表、详情和写入全部401', async () => {
    for (const kind of ['customers', 'suppliers', 'products']) {
      assert.equal((await call(`/master/${kind}`)).status, 401);
      assert.equal((await call(`/master/${kind}`, 'POST', {})).status, 401);
    }
  });
  await t.test('客户创建、编码规范化、编辑、编号唯一与乐观并发控制', async () => {
    customer = (await call('/master/customers', 'POST', customerInput, admin)).data;
    assert.equal(customer.code, 'C-TEST-001');
    assert.equal((await call('/master/customers', 'POST', customerInput, admin)).status, 409);
    const { departmentId: _dept, ...input } = customerInput; void _dept;
    const results = await Promise.all([1, 2].map(i => call(`/master/customers/${customer.id}`, 'PATCH', { ...input, name: `虚构客户编辑${i}`, revision: 1 }, admin)));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    customer = (await call(`/master/customers/${customer.id}`, 'GET', undefined, admin)).data;
    assert.equal(customer.revision, 2);
  });
  await t.test('查询、状态筛选、稳定分页、越界及非法页参数', async () => {
    await call('/master/customers', 'POST', { ...customerInput, code: 'C-TEST-002', name: '虚构客户测试二' }, admin);
    const first = await call('/master/customers?q=C-TEST&page=1&pageSize=1', 'GET', undefined, admin);
    const second = await call('/master/customers?q=C-TEST&page=2&pageSize=1', 'GET', undefined, admin);
    assert.equal(first.data.total, 2); assert.equal(first.data.items.length, 1);
    assert.notEqual(first.data.items[0].id, second.data.items[0].id);
    assert.equal((await call('/master/customers?q=C-TEST&page=99', 'GET', undefined, admin)).data.items.length, 0);
    assert.equal((await call('/master/customers?pageSize=101', 'GET', undefined, admin)).status, 400);
    assert.equal((await call('/master/customers?page=0', 'GET', undefined, admin)).status, 400);
  });
  await t.test('读写角色隔离，本部门过滤适用于列表、ID查询及创建', async () => {
    assert.equal((await call('/master/customers', 'GET', undefined, employee)).status, 403);
    assert.equal((await call('/master/customers', 'POST', customerInput, supervisor)).status, 403);
    assert.equal((await call(`/master/customers/${customer.id}`, 'GET', undefined, supervisor)).status, 200);
    const alien = await call('/master/customers', 'POST', { ...customerInput, code: 'C-ALIEN', departmentId: departmentB }, admin);
    assert.equal((await call(`/master/customers/${alien.data.id}`, 'GET', undefined, supervisor)).status, 404);
    const list = await call('/master/customers', 'GET', undefined, supervisor);
    assert.ok(list.data.items.every(r => r.departmentId === departmentA));
    assert.equal((await call('/master/products', 'POST', { ...productInput, departmentId: departmentB }, supervisor)).status, 403);
  });
  await t.test('供应商类别、资质、审核独立权限及修改后重新审核', async () => {
    const input = { code: 'S-TEST-001', name: '虚构材料供应商', category: 'MATERIAL', contact: '测试联系人', phone: 'TEST-ONLY', qualifications: '仅测试资质' };
    const result = await call('/master/suppliers', 'POST', input, purchase);
    assert.equal(result.status, 201); supplier = result.data;
    assert.equal(supplier.reviewStatus, 'PENDING');
    assert.equal((await call(`/master/suppliers/${supplier.id}/review`, 'POST', { reviewStatus: 'APPROVED', reviewNote: '自审', revision: 1 }, purchase)).status, 403);
    assert.equal((await call('/master/suppliers', 'POST', { ...input, reviewStatus: 'APPROVED' }, admin)).status, 400);
    const approved = await call(`/master/suppliers/${supplier.id}/review`, 'POST', { reviewStatus: 'APPROVED', reviewNote: '测试资质已核验', revision: 1 }, quality);
    assert.equal(approved.status, 201); assert.equal(approved.data.reviewStatus, 'APPROVED');
    const changed = await call(`/master/suppliers/${supplier.id}`, 'PATCH', { ...input, qualifications: '测试资质更新', revision: approved.data.revision }, purchase);
    assert.equal(changed.status, 200); assert.equal(changed.data.reviewStatus, 'PENDING'); supplier = changed.data;
    const filtered = await call('/master/suppliers?category=MATERIAL&reviewStatus=PENDING', 'GET', undefined, purchase);
    assert.ok(filtered.data.items.some(r => r.id === supplier.id));
  });
  await t.test('产品三类业务与MTO/MTS持久化，历史版本不可覆盖，BOM关联为真实外键', async () => {
    const result = await call('/master/products', 'POST', productInput, supervisor);
    assert.equal(result.status, 201); product = result.data;
    versionId = (await call(`/master/products/${product.id}/versions`, 'GET', undefined, supervisor)).data.items[0].id;
    const types = (await call('/master/products?pageSize=100', 'GET', undefined, employee)).data.items.map(p => p.businessType);
    for (const type of ['CUSTOM_PROCESSING', 'CUSTOMER_MATERIAL', 'OWN_PRODUCT']) assert.ok(types.includes(type));
    const own = await call('/master/products?businessType=OWN_PRODUCT&productionMode=MTS', 'GET', undefined, supervisor);
    assert.ok(own.data.items.length > 0); assert.ok(own.data.items.every(p => p.productionMode === 'MTS'));
    const { departmentId: _dept, ...input } = productInput; void _dept;
    assert.equal((await call(`/master/products/${product.id}`, 'PATCH', { ...input, specification: '试图覆盖', revision: 1 }, supervisor)).status, 409);
    await assert.rejects(() => db.productVersion.update({ where: { id: versionId }, data: { specification: '越过API覆盖' } }));
    const bom = await db.bomRevision.create({ data: { productVersionId: versionId, version: 'BOM-TEST' } });
    assert.equal(bom.productVersionId, versionId);
    await assert.rejects(() => db.bomRevision.create({ data: { productVersionId: 'not-found', version: 'INVALID' } }));
  });
  function multipart(buffer, name = 'drawing.png', type = 'image/png', version = versionId) {
    const form = new FormData(); form.set('file', new Blob([buffer], { type }), name);
    if (version) form.set('versionId', version);
    return form;
  }
  await t.test('真实图片上传、内容完整性、附件元数据不泄露字节、下载强制附件', async () => {
    png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#136b61' } }).png().toBuffer();
    const result = await call(`/master/products/${product.id}/attachments`, 'POST', multipart(png), supervisor);
    assert.equal(result.status, 201); fileId = result.data.id;
    assert.equal('content' in result.data, false); assert.equal(result.data.productVersionId, versionId);
    const download = await call(`/master/products/${product.id}/attachments/${fileId}`, 'GET', undefined, employee);
    assert.equal(download.status, 200); assert.deepEqual(download.data, png);
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
    assert.match(download.headers.get('content-security-policy'), /sandbox/);
  });
  await t.test('PDF可解析，活动脚本PDF拒绝，伪造类型、空文件和超5MB均拒绝', async () => {
    const doc = await PDFDocument.create(); doc.addPage();
    const pdf = await doc.save();
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(pdf, 'drawing.pdf', 'application/pdf'), supervisor)).status, 201);
    doc.addJavaScript('evil', 'app.alert("test")');
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(await doc.save(), 'active.pdf', 'application/pdf'), supervisor)).status, 400);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(Buffer.from('<script>alert(1)</script>')), supervisor)).status, 400);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(png, 'drawing.exe', 'image/png'), supervisor)).status, 400);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(png, 'drawing.jpg', 'image/jpeg'), supervisor)).status, 400);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(Buffer.alloc(0)), supervisor)).status, 400);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(Buffer.alloc(5 * 1024 * 1024 + 1)), supervisor)).status, 413);
  });
  await t.test('附件上传受CSRF、写权限和版本归属校验，下载及列表不能跨部门', async () => {
    const path = `/master/products/${product.id}/attachments`;
    assert.equal((await call(path, 'POST', multipart(png), supervisor, { 'x-csrf-token': '' })).status, 403);
    assert.equal((await call(path, 'POST', multipart(png), employee)).status, 403);
    assert.equal((await call(path, 'GET', undefined, other)).status, 404);
    assert.equal((await call(`${path}/${fileId}`, 'GET', undefined, other)).status, 404);
    assert.equal((await call(`${path}/${fileId}`)).status, 401);
    const otherVersion = await db.productVersion.findFirst({ where: { productId: { not: product.id } } });
    assert.equal((await call(path, 'POST', multipart(png, 'wrong-version.png', 'image/png', otherVersion.id), supervisor)).status, 409);
    const otherProduct = await db.product.findFirst({ where: { id: { not: product.id } } });
    assert.equal((await call(`/master/products/${otherProduct.id}/attachments/${fileId}`, 'GET', undefined, supervisor)).status, 404);
  });
  await t.test('升版保留旧规格和图纸，历史版本冻结且新版本不能复用版本号', async () => {
    const { departmentId: _dept, ...input } = productInput; void _dept;
    const result = await call(`/master/products/${product.id}`, 'PATCH', { ...input, specification: '测试规格B', version: 'V2', revision: 1 }, supervisor);
    assert.equal(result.status, 200); product = result.data;
    const versions = (await call(`/master/products/${product.id}/versions?pageSize=1`, 'GET', undefined, supervisor)).data;
    assert.equal(versions.total, 2); assert.equal(versions.items[0].version, 'V2');
    const original = await db.productVersion.findUnique({ where: { id: versionId } });
    assert.equal(original.specification, '测试规格A');
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(png), supervisor)).status, 409);
    assert.equal((await call(`/master/products/${product.id}/attachments/${fileId}`, 'GET', undefined, employee)).status, 200);
    assert.equal((await call(`/master/products/${product.id}`, 'PATCH', { ...input, version: 'V1', revision: product.revision }, supervisor)).status, 409);
    assert.equal(await db.productVersion.count({ where: { productId: product.id } }), 2);
  });
  await t.test('停用可筛选、禁止编辑和上传、保留历史、支持重新启用', async () => {
    const result = await call(`/master/products/${product.id}/status`, 'PATCH', { active: false, revision: product.revision }, supervisor);
    assert.equal(result.status, 200); product = result.data;
    assert.ok((await call('/master/products?active=false', 'GET', undefined, supervisor)).data.items.some(p => p.id === product.id));
    const { departmentId: _dept, ...input } = productInput; void _dept;
    assert.equal((await call(`/master/products/${product.id}`, 'PATCH', { ...input, version: 'V3', revision: product.revision }, supervisor)).status, 409);
    assert.equal((await call(`/master/products/${product.id}/attachments`, 'POST', multipart(png), supervisor)).status, 409);
    assert.equal((await call(`/master/products/${product.id}/attachments/${fileId}`, 'GET', undefined, employee)).status, 200);
    assert.equal((await call(`/master/products/${product.id}/status`, 'PATCH', { active: true, revision: product.revision }, supervisor)).status, 200);
  });
  await t.test('客户供应商附件持久化，供应商新资质使审核失效', async () => {
    const approved = await call(`/master/suppliers/${supplier.id}/review`, 'POST', { reviewStatus: 'APPROVED', reviewNote: '虚构复审', revision: supplier.revision }, quality);
    assert.equal(approved.status, 201);
    const result = await call(`/master/suppliers/${supplier.id}/attachments`, 'POST', multipart(png, 'qualification.png', 'image/png', null), purchase);
    assert.equal(result.status, 201);
    const updated = (await call(`/master/suppliers/${supplier.id}`, 'GET', undefined, purchase)).data;
    assert.equal(updated.reviewStatus, 'PENDING');
    assert.equal(updated.revision, approved.data.revision + 1);
    assert.equal((await call(`/master/customers/${customer.id}/attachments`, 'POST', multipart(png, 'contract.png', 'image/png', null), admin)).status, 201);
    assert.equal((await call(`/master/customers/${customer.id}/attachments`, 'GET', undefined, supervisor)).data.total, 1);
  });
  await t.test('真实数据库重连读取和附件约束，审计记录与业务对应且不可越权查询', async () => {
    const connection = new PrismaClient();
    try {
      assert.equal((await connection.customer.findUnique({ where: { id: customer.id } })).revision, 2);
      const stored = await connection.attachment.findUnique({ where: { id: fileId } });
      assert.deepEqual(Buffer.from(stored.content), png);
      await assert.rejects(() => connection.attachment.update({ where: { id: fileId }, data: { originalName: 'changed.png' } }));
    } finally { await connection.$disconnect(); }
    const audit = (await call(`/master/products/${product.id}/audit?pageSize=100`, 'GET', undefined, supervisor)).data;
    for (const action of ['product.created', 'product.updated', 'product.disabled', 'product.enabled', 'product.attachment.uploaded', 'product.attachment.downloaded']) assert.ok(audit.items.some(r => r.action === action), action);
    assert.equal((await call(`/master/products/${product.id}/audit`, 'GET', undefined, other)).status, 404);
    assert.ok(await db.auditLog.count({ where: { action: 'master.access.denied' } }) > 0);
  });
  await t.test('账号禁用之后档案和附件不能继续访问', async () => {
    const user = await db.user.findUnique({ where: { username: 'demo.employee' } });
    assert.equal((await call(`/org/accounts/${user.id}`, 'PATCH', { enabled: false }, admin)).status, 200);
    assert.equal((await call('/master/products', 'GET', undefined, employee)).status, 401);
    assert.equal((await call(`/master/products/${product.id}/attachments/${fileId}`, 'GET', undefined, employee)).status, 401);
  });
  await t.test('客户与供应商停用、重新启用及各自审计可查询', async () => {
    for (const [kind, id, auth, prefix] of [['customers', customer.id, admin, 'customer'], ['suppliers', supplier.id, purchase, 'supplier']]) {
      const before = (await call(`/master/${kind}/${id}`, 'GET', undefined, auth)).data;
      const disabled = await call(`/master/${kind}/${id}/status`, 'PATCH', { active: false, revision: before.revision }, auth);
      assert.equal(disabled.status, 200);
      assert.ok((await call(`/master/${kind}?active=false`, 'GET', undefined, auth)).data.items.some(r => r.id === id));
      assert.equal((await call(`/master/${kind}/${id}/status`, 'PATCH', { active: true, revision: disabled.data.revision }, auth)).status, 200);
      const audit = (await call(`/master/${kind}/${id}/audit`, 'GET', undefined, auth)).data.items;
      assert.ok(audit.some(r => r.action === `${prefix}.disabled`));
      assert.ok(audit.some(r => r.action === `${prefix}.enabled`));
    }
  });
});
