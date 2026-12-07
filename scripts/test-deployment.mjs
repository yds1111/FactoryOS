import assert from 'node:assert/strict';
import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { freePort, gateway, loopback, photoUpload } from './r8-https-probe.mjs';
import { exerciseBrowser } from './r8-browser-probe.mjs';

// This Windows probe creates its own cluster. It does not read a developer .env.
if (process.platform !== 'win32') throw new Error('此验证入口使用 Windows 的证书与数据库工具');
const apiDir = resolve('apps/api');
const webDir = resolve('apps/web');
const directory = resolve('work', 'r8-staging-' + Date.now());
const database = 'factoryos_r8_staging_test';
const pgdata = join(directory, 'pgdata');
const pgBin = resolve('work/r0-tools/pgsql/bin');
const requireApi = createRequire(join(apiDir, 'package.json'));
const { PrismaClient } = requireApi('@prisma/client');
const sharp = requireApi('sharp');
const { seedTestAccounts } = requireApi('./dist/cli/seed-test.js');
const { hashPassword } = requireApi('./dist/iam/password.js');
const { businessDate } = requireApi('@factoryos/shared');
const pgPort = await freePort();
const apiPort = await freePort();
const webPort = await freePort();
const user = 'factoryos_r8_test';
const pgPassword = randomBytes(32).toString('hex');
const url = 'postgresql://' + user + ':' + pgPassword + '@127.0.0.1:' + pgPort + '/' + database;
const token = randomBytes(32).toString('hex');
const db = new EmbeddedPostgres({ databaseDir: pgdata, user, password: pgPassword, port: pgPort,
  persistent: true, authMethod: 'scram-sha-256', createPostgresUser: false,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: () => {},
});
const evidence = { database, portScope: 'loopback', security: {}, browser: null, capacity: [] };
const children = [];
let initialized = false;
let prisma, ingress, monitor;
let stage = '准备';

function command(executable, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { ...options, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', part => { output += part; });
    child.stderr.resume();
    child.once('error', () => reject(new Error('验证命令无法启动')));
    child.once('close', code => code === 0 ? resolve(output.trim()) : reject(new Error('验证命令退出码 ' + code)));
  });
}

function service(args, cwd, env, label) {
  const child = spawn(process.execPath, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostics = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { diagnostics = (diagnostics + data).slice(-12000); });
  child.on('error', () => {});
  child.diagnostics = () => writeFile(join(directory, label + '.log'), diagnostics);
  children.push(child);
  return child;
}

async function until(check, message) {
  const end = performance.now() + 45000;
  while (performance.now() < end) {
    if (await check().catch(() => false)) return;
    await delay(250);
  }
  throw new Error(message);
}

async function fixtures() {
  process.env.APP_ENV = 'test';
  process.env.DATABASE_URL = url;
  prisma = new PrismaClient({ datasourceUrl: url });
  const accounts = await seedTestAccounts(prisma);
  await prisma.user.updateMany({ data: { mustChangePassword: false } });
  const byName = Object.fromEntries(accounts.map(account => [account.username, account.password]));
  const employee = await prisma.user.findUniqueOrThrow({ where: { username: 'demo.employee' }, include: { employee: true, roles: true } });
  const loadDepartment = await prisma.department.create({ data: { name: '虚构容量车间' } });
  const password = randomBytes(24).toString('hex');
  const passwordHash = await hashPassword(password);
  const workers = [];
  for (let index = 1; index <= 100; index++) {
    const username = 'r8.staff.' + index;
    const row = await prisma.employee.create({ data: { employeeNo: 'R8-LOAD-' + index, name: '虚构容量员工' + index,
      departmentId: loadDepartment.id, positionId: employee.employee.positionId,
      user: { create: { username, passwordHash, mustChangePassword: false, roles: { create: { roleId: employee.roles[0].roleId } } } },
    } });
    workers.push({ username, password, employeeId: row.id });
  }
  return { byName, workers };
}

function write(method, session, body, headers) { return { method, session, body, headers }; }

async function checkSecurity(byName, png) {
  const employee = await ingress.login('demo.employee', byName['demo.employee']);
  const supervisor = await ingress.login('demo.supervisor', byName['demo.supervisor']);
  const outsider = await ingress.login('demo.other', byName['demo.other']);
  const path = '/api/workplace/reports';
  const body = { kind: 'DAILY', workDate: businessDate(), startMinute: 360, endMinute: 380, content: 'R8 人工流程的虚构照片与内容' };
  const direct = await new Promise(resolve => {
    const req = request({ host: loopback, port: apiPort, path: '/health', headers: { host: new URL(ingress.origin).host, 'x-forwarded-proto': 'https', 'x-forwarded-for': '127.0.0.1' } }, res => { res.resume(); resolve(res.statusCode); });
    req.end();
  });
  assert.equal(direct, 403);
  assert.equal((await ingress.request('/api/health/ready')).status, 404);
  assert.equal((await ingress.request('/api/Health/Ready/')).status, 404);
  assert.equal((await ingress.request(path)).status, 401);
  assert.equal((await ingress.request(path, write('POST', employee, body, { origin: 'https://untrusted.invalid' }))).status, 403);
  assert.equal((await ingress.request(path, write('POST', employee, body, { 'x-csrf-token': '' }))).status, 403);
  const created = await ingress.request(path, write('POST', employee, body, { 'x-forwarded-for': '192.0.2.5', 'x-factoryos-ingress': 'spoofed' }));
  assert.equal(created.status, 201);
  assert.equal(created.headers['cache-control'], 'no-store');
  const reportPath = path + '/' + created.json.id;
  const photo = await ingress.request(reportPath + '/photos', { ...photoUpload(png, created.json.revision), method: 'POST', session: employee });
  assert.equal(photo.status, 201);
  const detail = await ingress.request(reportPath, { session: employee });
  assert.equal(detail.json.attachments.length, 1);
  const file = reportPath + '/photos/' + detail.json.attachments[0].id;
  const fetched = await ingress.request(file, { session: employee });
  assert.equal(fetched.status, 200);
  assert.deepEqual(fetched.data, png);
  assert.ok([403, 404].includes((await ingress.request(file, { session: outsider })).status));
  assert.ok([403, 404].includes((await ingress.request(reportPath, { session: outsider })).status));
  const submit = { revision: detail.json.revision, requestKey: randomUUID() };
  ingress.dropOnce(reportPath + '/submit');
  await assert.rejects(ingress.request(reportPath + '/submit', write('POST', employee, submit)), { code: 'ECONNRESET' });
  const retry = await ingress.request(reportPath + '/submit', write('POST', employee, submit));
  assert.equal(retry.json?.duplicate, true);
  assert.equal(await prisma.reportSubmission.count({ where: { reportId: created.json.id } }), 1);
  const decision = { revision: retry.json.revision, decision: 'APPROVED', note: '隔离验收' };
  assert.equal((await ingress.request(reportPath + '/review', write('POST', employee, decision))).status, 403);
  assert.equal((await ingress.request(reportPath + '/review', write('POST', supervisor, decision))).status, 201);
  assert.equal((await ingress.request(reportPath, { session: employee })).json.status, 'APPROVED');
  const spare = await ingress.login('demo.other', byName['demo.other']);
  assert.equal((await ingress.request('/api/auth/logout', write('POST', outsider))).status, 201);
  assert.equal((await ingress.request('/api/auth/me', { session: outsider })).status, 401);
  assert.equal((await ingress.request('/api/auth/me', { session: spare })).status, 200);
  assert.equal((await ingress.request('/api/auth/password', write('POST', spare, {
    currentPassword: byName['demo.other'], newPassword: randomBytes(24).toString('hex'),
  }))).status, 201);
  assert.equal((await ingress.request('/api/auth/me', { session: spare })).status, 401);
  const actor = await prisma.user.findUniqueOrThrow({ where: { username: 'demo.employee' } });
  const forwarded = await prisma.auditLog.findFirst({ where: { actorId: actor.id, action: 'workplace.report.drafted' }, orderBy: { createdAt: 'desc' } });
  assert.equal(forwarded?.ip, loopback);
  Object.assign(evidence.security, {
    direct: 403, readyExternal: 404, anonymous: 401, originCsrf: 403, ip: 'trusted transport',
    cookie: 'Secure HttpOnly SameSite=Strict __Host- Path=/ no Domain', privatePhoto: 'PASS',
    lostSubmitResponse: 'PASS, one persisted submission', supervisorApproval: 'PASS', logoutAndPasswordRevocation: 'PASS',
  });
}

function stats(values) {
  if (!values.length) return { requests: 0, p50: null, p95: null, p99: null, max: null };
  const sorted = values.slice().sort((a, b) => a - b);
  const at = q => Math.round(sorted[Math.ceil(sorted.length * q) - 1]);
  return { requests: values.length, p50: at(.5), p95: at(.95), p99: at(.99), max: at(1) };
}

async function load(workers) {
  const sessions = [];
  const loginTimes = [];
  for (let first = 0; first < workers.length; first += 8) {
    await Promise.all(workers.slice(first, first + 8).map(async (worker, i) => {
      const start = performance.now();
      sessions[first + i] = await ingress.login(worker.username, worker.password);
      loginTimes.push(performance.now() - start);
    }));
  }
  evidence.loginBatchOfEightMs = stats(loginTimes);
  monitor = db.getPgClient(database);
  await monitor.connect();
  const today = businessDate();
  for (const [wave, users] of [30, 60, 100].entries()) {
    const reading = [], drafts = [], submits = [];
    const statuses = {};
    let errors = 0;
    let peakLockWait = 0, peakConnections = 0, samples = 0, observing = true;
    const observe = async () => {
      while (observing) {
        const { rows: [row] } = await monitor.query("SELECT count(*) FILTER (WHERE wait_event_type='Lock' AND wait_event='advisory')::int waiting, count(*)::int total FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()");
        peakLockWait = Math.max(peakLockWait, row.waiting);
        peakConnections = Math.max(peakConnections, row.total);
        samples++;
        await delay(25);
      }
    };
    const sampled = observe();
    const time = performance.now();
    const measure = async (values, path, options, expected) => {
      const start = performance.now();
      try {
        const result = await ingress.request(path, options);
        statuses[result.status] = (statuses[result.status] ?? 0) + 1;
        if (result.status === expected) return result.json;
      } catch {
        statuses.transportFailure = (statuses.transportFailure ?? 0) + 1;
      } finally {
        values.push(performance.now() - start);
      }
      errors++;
    };
    try {
      await Promise.all(sessions.slice(0, users).map(async (session, index) => {
        for (const path of ['/api/workplace/tasks', '/api/workplace/reports', '/api/workplace/tasks', '/api/workplace/reports']) {
          await measure(reading, path, { session }, 200);
        }
        if (index % 4 !== 0) return;
        const draft = await measure(drafts, '/api/workplace/reports', write('POST', session, {
          kind: 'DAILY', workDate: today, startMinute: 480 + wave * 30, endMinute: 500 + wave * 30,
          content: 'R8虚构负载记录 ' + wave + '-' + index,
        }), 201);
        if (!draft?.id) return;
        await measure(submits, '/api/workplace/reports/' + draft.id + '/submit', write('POST', session, {
          revision: draft.revision, requestKey: randomUUID(),
        }), 201);
      }));
    } finally {
      observing = false;
      await sampled;
    }
    const elapsed = performance.now() - time;
    const result = { users, read: stats(reading), draft: stats(drafts), submit: stats(submits), statuses, errors,
      elapsedMs: Math.round(elapsed), requestsPerSecond: Number(((reading.length + drafts.length + submits.length) * 1000 / elapsed).toFixed(1)),
      peakAdvisoryWaiters: peakLockWait, peakPgConnections: peakConnections, samples };
    evidence.capacity.push(result);
    console.log(JSON.stringify(result));
  }
}

try {
  await mkdir(directory);
  const identity = await command('whoami.exe', []);
  await command('icacls.exe', [directory, '/inheritance:r', '/grant:r', identity + ':(OI)(CI)F']);
  stage = '准备本机TLS';
  await command('pwsh.exe', ['-NoProfile', '-File', resolve('scripts/r8-cert.ps1'), '-Destination', directory]);
  const [key, cert] = await Promise.all(['key.pem', 'cert.pem'].map(name => readFile(join(directory, name))));
  stage = '隔离数据库与迁移';
  await db.initialise();
  await db.start();
  initialized = true;
  await db.createDatabase(database);
  await command(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    { cwd: apiDir, env: { ...process.env, DATABASE_URL: url, APP_ENV: 'test', NODE_ENV: 'test' } });
  const { byName, workers } = await fixtures();
  stage = '启动本机预发布';
  ingress = await gateway({ key, cert, apiPort, webPort, token });
  const env = { ...process.env, APP_ENV: 'staging', NODE_ENV: 'production', APP_ORIGIN: ingress.origin, API_PORT: String(apiPort),
    DATABASE_URL: url, FACTORYOS_EXPECTED_DB: database, FACTORYOS_PROXY_TOKEN: token,
    FACTORYOS_VALIDATION_BUILD: '1', FACTORYOS_API_INTERNAL_ORIGIN: 'http://127.0.0.1:' + apiPort,
  };
  service(['dist/main.js'], apiDir, env, 'api');
  service(['node_modules/next/dist/bin/next', 'start', '--hostname', loopback, '--port', String(webPort)], webDir,
    { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production', FACTORYOS_VALIDATION_BUILD: '1',
      FACTORYOS_API_INTERNAL_ORIGIN: env.FACTORYOS_API_INTERNAL_ORIGIN }, 'web');
  await until(async () => (await ingress.request('/api/health')).status === 200 && (await ingress.request('/organization')).status === 200, 'HTTPS预发布服务未就绪');
  assert.equal((await ingress.request('/')).status, 200);
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#136b61' } }).png().toBuffer();
  stage = '权限、附件与弱网';
  await checkSecurity(byName, png);
  console.log('HTTPS 权限、虚构附件、提交断线重试及会话撤销通过。');
  stage = '容量';
  if (!process.argv.includes('--browser-only')) await load(workers);
  stage = '浏览器';
  evidence.browser = await exerciseBrowser({ directory, cert, png, origin: ingress.origin, byName, businessDate, login: ingress.login, request: ingress.request, until });
  stage = '容量状态核对';
  assert.equal(evidence.capacity.reduce((sum, sample) => sum + sample.errors, 0), 0);
  evidence.result = 'PASS';
} catch (error) {
  process.exitCode = 1;
  evidence.result = 'FAIL';
  evidence.failedStage = stage;
  const assertFailure = error instanceof assert.AssertionError;
  const diagnostic = { type: error.name, code: error.code, line: error.stack?.split('\n').find(line => line.includes('r8-browser-probe') || line.includes('test-deployment'))?.trim(),
    ...(assertFailure ? { expected: typeof error.expected === 'number' ? error.expected : undefined, actual: typeof error.actual === 'number' ? error.actual : undefined } : { message: error.message }) };
  console.error(JSON.stringify({ stage, ...diagnostic }));
} finally {
  await monitor?.end();
  await prisma?.$disconnect();
  await ingress?.stop();
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      const ended = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await ended;
    }
    await child.diagnostics();
  }
  if (initialized) {
    try {
      await command(join(pgBin, 'pg_ctl.exe'), ['-D', pgdata, 'stop', '-m', 'fast', '-w', '-t', '20']);
      db.process = undefined;
    } catch {
      process.exitCode = 1;
      console.error('独立 PostgreSQL 停止失败，请检查本轮运行目录');
    }
  }
  await writeFile(join(directory, 'result.json'), JSON.stringify(evidence, null, 2));
  console.log('R8 隔离证据：' + join(directory, 'result.json'));
}
process.exit(process.exitCode ?? 0);
