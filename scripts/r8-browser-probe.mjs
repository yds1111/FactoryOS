import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

function debuggerClient(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    socket.addEventListener('error', () => reject(new Error('浏览器调试连接失败')));
    socket.addEventListener('close', () => {
      for (const item of pending.values()) item.reject(new Error('浏览器调试连接关闭'));
    });
    socket.addEventListener('message', event => {
      const reply = JSON.parse(event.data);
      const item = pending.get(reply.id);
      if (!item) return;
      pending.delete(reply.id);
      if (reply.error) item.reject(new Error('浏览器命令失败：' + item.method));
      else item.resolve(reply.result);
    });
    socket.addEventListener('open', () => resolve({
      call(method, params = {}) {
        return new Promise((resolve, reject) => {
          const requestId = ++id;
          pending.set(requestId, { resolve, reject, method });
          socket.send(JSON.stringify({ id: requestId, method, params }));
        });
      },
      close: () => socket.close(),
    }));
  });
}

export async function exerciseBrowser({ directory, cert, png, origin, byName, businessDate, login, request, until }) {
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const profile = join(directory, 'chrome-profile');
  const hash = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  const file = join(directory, 'synthetic-camera.png');
  await writeFile(file, png);
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1',
    '--user-data-dir=' + profile, '--ignore-certificate-errors-spki-list=' + hash, '--disable-background-networking',
    '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--no-first-run', '--disable-gpu', 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let diagnostics = '';
  proc.stderr.on('data', data => { diagnostics = (diagnostics + data).slice(-12000); });
  proc.on('error', () => {});
  let client;
  try {
    let port;
    await until(async () => {
      const value = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      port = Number(value.split('\n')[0]);
      return Boolean(port);
    }, '隔离 Chrome 未启动');
    const targets = await fetch('http://127.0.0.1:' + port + '/json').then(res => res.json());
    client = await debuggerClient(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    const { call } = client;
    const evaluate = async expression => {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error('浏览器页面检查失败');
      return result.result.value;
    };
    const navigate = async path => {
      const result = await call('Page.navigate', { url: origin + path });
      if (result.errorText) throw new Error('Chrome HTTPS 导航失败：' + result.errorText);
    };
    const see = (text, message) => until(() => evaluate('document.body?.innerText.includes(' + JSON.stringify(text) + ') === true'), message);
    const press = label => evaluate('Array.from(document.querySelectorAll("button,[role=tab]")).find(e=>e.textContent.replace(/\\s/g,"")===' + JSON.stringify(label) + '&&e.offsetParent!==null)?.click()');
    const formValue = (selector, value) => evaluate('(()=>{const el=document.querySelector(' + JSON.stringify(selector) + ');const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,"value").set.call(el,' + JSON.stringify(value) + ');el.dispatchEvent(new Event("input",{bubbles:true}));})()');
    const results = [];
    const employee = await login('demo.employee', byName['demo.employee']);
    const path = '/api/workplace/reports';
    for (const [index, profile] of [
      { device: '手机仿真', width: 390, height: 844, mobile: true },
      { device: '平板仿真', width: 820, height: 1180, mobile: true },
      { device: '电脑', width: 1440, height: 900, mobile: false },
    ].entries()) {
      await call('Emulation.setDeviceMetricsOverride', { width: profile.width, height: profile.height, deviceScaleFactor: 1, mobile: profile.mobile });
      await call('Emulation.setTouchEmulationEnabled', { enabled: profile.mobile });
      const asSupervisor = index === 1;
      const username = asSupervisor ? 'demo.supervisor' : 'demo.employee';
      await navigate('/organization');
      try {
        await until(() => evaluate('document.querySelector("input[autocomplete=username]") !== null'), '中文登录表单未显示');
      } catch (error) {
        const view = await evaluate('({title:document.title,secure:window.isSecureContext,text:document.body?.innerText.slice(0,200),scripts:document.scripts.length})').catch(() => null);
        throw new Error(error.message + ' ' + JSON.stringify(view));
      }
      await formValue('input[autocomplete=username]', username);
      await formValue('input[autocomplete=current-password]', byName[username]);
      await press('登录');
      await until(() => evaluate('fetch("/api/auth/me",{cache:"no-store"}).then(r=>r.status===200)'), '浏览器登录失败');
      const label = 'R8浏览器验收记录 ' + index;
      const draft = await request(path, { method: 'POST', session: employee, body: { kind: 'DAILY', content: label,
        workDate: businessDate(), startMinute: 720 + index * 30, endMinute: 740 + index * 30 } });
      assert.equal(draft.status, 201);
      const reportPath = path + '/' + draft.json.id;
      if (asSupervisor) {
        const submitted = await request(reportPath + '/submit', { method: 'POST', session: employee,
          body: { revision: draft.json.revision, requestKey: crypto.randomUUID() } });
        assert.equal(submitted.status, 201);
      }
      await navigate('/workplace');
      await see('普通日报', '员工工作台未渲染');
      if (asSupervisor) await evaluate('document.querySelector("button[role=switch]")?.click()');
      await press('普通日报');
      await see(label, '日报标签中未显示指定虚构记录');
      await evaluate('Array.from(document.querySelectorAll(".ant-card")).find(e=>e.innerText.includes(' + JSON.stringify(label) + '))?.querySelector("button")?.click()');
      await see('照片附件', '未打开日报详情');
      if (asSupervisor) {
        await formValue('textarea[aria-label="审核意见"]', '浏览器平板验收');
        await press('审核通过');
        await until(async () => (await request(reportPath, { session: employee })).json?.status === 'APPROVED', '主管审核未持久化');
      } else {
        const doc = await call('DOM.getDocument');
        const { nodeId } = await call('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[capture="environment"][type="file"]' });
        assert.ok(nodeId);
        await call('DOM.setFileInputFiles', { nodeId, files: [file] });
        await see('synthetic-camera.png', '浏览器上传后未显示附件');
        await press('提交审核');
        await until(async () => (await request(reportPath, { session: employee })).json?.status === 'SUBMITTED', '员工提交未持久化');
      }
      await navigate('/organization');
      await see('退出登录', '未显示退出入口');
      await press('退出登录');
      await until(() => evaluate('fetch("/api/auth/me",{cache:"no-store"}).then(r=>r.status===401)'), '退出后的员工会话仍可用');
      results.push({ ...profile, login: 'PASS', workplace: 'PASS', flow: asSupervisor ? '审批' : '照片文件上传和提交', logout: 'PASS' });
      console.log(profile.device + '浏览器流程通过。');
    }
    return { results, physicalCamera: 'not exercised', browser: 'Chrome headless CDP' };
  } finally {
    // Browser.close gracefully tears down all processes in this dedicated profile.
    if (client) {
      await Promise.race([client.call('Browser.close').catch(() => {}), delay(3000)]);
      client.close();
    } else if (proc.pid && proc.exitCode === null) proc.kill();
    await writeFile(join(directory, 'chrome.log'), diagnostics);
  }
}
