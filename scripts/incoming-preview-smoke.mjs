import assert from 'node:assert/strict';
const origin=new URL(process.env.WEB_TEST_URL??'http://127.0.0.1:3311');
if(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname)||origin.username||origin.password)throw new Error('只允许本机隔离预览');
const get=path=>fetch(new URL(path,origin),{signal:AbortSignal.timeout(10000)});
const ready=await get('/api/health/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).database,'connected');
for(const path of ['/','/incoming','/procurement','/stock','/organization']){const r=await get(path);assert.equal(r.status,200);const html=await r.text();assert.ok(html.includes('FactoryOS')||html.includes('收货'));if(path==='/incoming')assert.ok(html.includes('href="/organization"'));console.log('PASS 页面 '+path);}
const unauth=await get('/api/incoming/receipts');assert.equal(unauth.status,401);
console.log('PASS 同源数据库就绪及未登录拒绝访问');
