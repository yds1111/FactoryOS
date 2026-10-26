import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
const base = 'http://localhost:3000/api';
const accounts = JSON.parse(await readFile('work/demo-credentials.json', 'utf8'));
const admin = accounts.find(a => a.username === 'demo.admin');
assert.ok(admin);
async function login() {
  const pre = await fetch(`${base}/auth/csrf`);
  assert.equal(pre.status, 200);
  const { csrfToken } = await pre.json();
  const response = await fetch(`${base}/auth/login`, { method: 'POST', headers: {
    origin: 'http://localhost:3000', 'Content-Type': 'application/json',
    cookie: pre.headers.getSetCookie()[0].split(';')[0], 'x-csrf-token': csrfToken,
  }, body: JSON.stringify({ username: admin.username, password: admin.password }) });
  assert.equal(response.status, 201);
  return { ...(await response.json()), cookie: response.headers.getSetCookie().find(v => v.startsWith('factoryos_sid=')).split(';')[0] };
}
let session = await login();
if (session.mustChangePassword) {
  const next = randomBytes(32).toString('hex');
  const response = await fetch(`${base}/auth/password`, { method: 'POST', headers: {
    origin: 'http://localhost:3000', 'Content-Type': 'application/json', cookie: session.cookie, 'x-csrf-token': session.csrfToken,
  }, body: JSON.stringify({ currentPassword: admin.password, newPassword: next }) });
  assert.equal(response.status, 201);
  admin.password = next;
  admin.note = '已由本机虚构账号冒烟测试完成首次改密，此处为当前随机密码。';
  await writeFile('work/demo-credentials.json', JSON.stringify(accounts, null, 2), { mode: 0o600 });
  session = await login();
}
for (const kind of ['customers', 'suppliers', 'products']) {
  const response = await fetch(`${base}/master/${kind}`, { headers: { cookie: session.cookie } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.total > 0);
  console.log(`${kind}: HTTP 200，虚构档案 ${data.total} 条`);
}
const ready = await fetch(`${base}/health/ready`);
assert.equal(ready.status, 200);
console.log('同源网页代理、登录、真实PostgreSQL及三类档案读取全部通过。');
await fetch(`${base}/auth/logout`, { method: 'POST', headers: { origin: 'http://localhost:3000', cookie: session.cookie, 'x-csrf-token': session.csrfToken } });
