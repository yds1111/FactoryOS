import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
const base = 'http://localhost:3000/api';
const accounts = JSON.parse(await readFile('work/demo-credentials.json', 'utf8'));
for (const username of ['demo.employee','demo.supervisor']) {
  const account = accounts.find(a => a.username === username);
  assert.ok(account);
  async function login() {
    const pre = await fetch(`${base}/auth/csrf`);
    assert.equal(pre.status, 200);
    const { csrfToken } = await pre.json();
    const res = await fetch(`${base}/auth/login`, { method: 'POST', headers: { origin: 'http://localhost:3000', 'Content-Type': 'application/json', cookie: pre.headers.getSetCookie()[0].split(';')[0], 'x-csrf-token': csrfToken }, body: JSON.stringify({ username, password: account.password }) });
    assert.equal(res.status, 201);
    return { ...(await res.json()), cookie: res.headers.getSetCookie().find(v => v.startsWith('factoryos_sid=')).split(';')[0] };
  }
  let session = await login();
  if (session.mustChangePassword) {
    const password = randomBytes(32).toString('hex');
    const res = await fetch(`${base}/auth/password`, { method: 'POST', headers: { origin: 'http://localhost:3000', 'Content-Type': 'application/json', cookie: session.cookie, 'x-csrf-token': session.csrfToken }, body: JSON.stringify({ currentPassword: account.password, newPassword: password }) });
    assert.equal(res.status, 201);
    account.password = password; account.note = '虚构测试账号已通过API首次改密，当前随机密码仅存于本机。';
    await writeFile('work/demo-credentials.json', JSON.stringify(accounts, null, 2), { mode: 0o600 });
    session = await login();
  }
  const view = username === 'demo.employee' ? 'mine' : 'team';
  const res = await fetch(`${base}/workplace/tasks?view=${view}`, { headers: { cookie: session.cookie } });
  assert.equal(res.status, 200); const data = await res.json(); assert.ok(data.total >= 2);
  console.log(`${username}: 登录、同源代理、${view === 'mine' ? '我的任务' : '团队任务'} HTTP 200，共 ${data.total} 条虚构任务`);
  const logout = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { origin: 'http://localhost:3000', cookie: session.cookie, 'x-csrf-token': session.csrfToken } });
  assert.equal(logout.status, 201);
}
