import assert from 'node:assert/strict';
const origin=new URL(process.env.WEB_TEST_URL??'http://127.0.0.1:3311');
if(origin.protocol!=='http:'||!['127.0.0.1','localhost'].includes(origin.hostname)||origin.username||origin.password)throw new Error('仅检查本机验收环境');
const get=p=>fetch(new URL(p,origin),{signal:AbortSignal.timeout(10000)});
const ready=await get('/api/health/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).database,'connected');
for(const p of ['/','/delivery','/business','/stock','/organization']){const r=await get(p);assert.equal(r.status,200);const html=await r.text();assert.ok(html.includes('FactoryOS')||html.includes('交付'));if(p==='/delivery')assert.ok(html.includes('href="/organization"'));console.log('PASS 页面 '+p);}
for(const p of ['/api/delivery/options','/api/delivery/deliveries','/api/delivery/returns'])assert.equal((await get(p)).status,401);
console.log('PASS 数据库就绪、同源代理及未登录拦截');
