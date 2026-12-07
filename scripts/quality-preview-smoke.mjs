import assert from'node:assert/strict';
const origin=new URL(process.env.WEB_TEST_URL??'http://127.0.0.1:3311');
if(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname)||origin.username||origin.password)throw new Error('只检查本机隔离验收站点');
const get=p=>fetch(new URL(p,origin),{signal:AbortSignal.timeout(10000)});
const ready=await get('/api/health/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).database,'connected');
for(const path of ['/','/quality','/production','/incoming','/outsource','/delivery','/organization']){const r=await get(path);assert.equal(r.status,200);const html=await r.text();if(path==='/quality'){assert.ok(html.includes('质量管理与追溯'));assert.ok(html.includes('返回首页'));assert.ok(html.includes('href="/organization"'));}console.log('PASS 页面 '+path);}
for(const path of ['/api/quality/options','/api/quality/records','/api/quality/standards','/api/quality/dashboard','/api/quality/capas','/api/quality/trace/00000000-0000-4000-8000-000000000001'])assert.equal((await get(path)).status,401);
console.log('PASS 就绪、同源代理、质量查询/整改/追溯未登录拦截');
