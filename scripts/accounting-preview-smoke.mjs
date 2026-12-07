import assert from'node:assert/strict';
const origin=new URL(process.env.WEB_TEST_URL??'http://127.0.0.1:3311');
if(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname)||origin.username||origin.password)throw new Error('只检查本机隔离验收站点');
const get=p=>fetch(new URL(p,origin),{signal:AbortSignal.timeout(10000)}),ready=await get('/api/health/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).database,'connected');
for(const p of ['/','/accounting','/payroll','/organization']){const r=await get(p);assert.equal(r.status,200);const html=await r.text();if(p==='/accounting'){assert.ok(html.includes('会计核心与模拟账簿'));assert.ok(html.includes('返回首页'));}console.log('PASS 页面 '+p);}
for(const p of ['/api/accounting/books','/api/accounting/books/00000000-0000-4000-8000-000000000001/options','/api/accounting/journals/00000000-0000-4000-8000-000000000001'])assert.equal((await get(p)).status,401);
console.log('PASS 数据库就绪、同源代理及会计未登录拦截');
