import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {randomBytes} from 'node:crypto';
const directory=resolve(process.env.COSTING_PREVIEW_DIR??''),rel=relative(resolve('work'),directory);
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('只允许项目work下的虚构隔离预览');
const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
if(result.costing!=='PASS'||result.sourceDatabaseAccessed!==false)throw new Error('隔离计价证据不足');
const file=join(directory,'preview-credentials.json'),credentials=JSON.parse(await readFile(file,'utf8'));
if(!credentials.purpose?.includes('虚构隔离预览'))throw new Error('拒绝使用真实账号');
const origin='http://127.0.0.1:3311';let auth;
async function request(path,method='GET',body){const r=await fetch(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()};}
for(const username of ['demo.admin','demo.supervisor','demo.quality','demo.finance','demo.purchase']){
 const account=credentials.accounts.find(a=>a.username===username);assert.ok(account);
 async function login(){const pre=await request('/auth/csrf');auth={cookie:pre.cookies[0].split(';')[0],csrfToken:pre.data.csrfToken};const r=await request('/auth/login','POST',{username,password:account.password});assert.equal(r.status,201);auth={cookie:r.cookies.find(c=>c.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};return r.data.mustChangePassword;}
 if(await login()){const next=randomBytes(32).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:account.password,newPassword:next})).status,201);account.password=next;if(username==='demo.admin')credentials.password=next;credentials.passwordChangeComplete=[...new Set([...(credentials.passwordChangeComplete??[]),username])];await writeFile(file,JSON.stringify(credentials,null,2),{mode:0o600});await login();}
 try{const dashboard=username==='demo.purchase',books=await request(dashboard?'/costing/dashboard-books':'/costing/books');if(username==='demo.admin')assert.equal(books.status,403);else{assert.equal(books.status,200);const book=books.data.items.find(b=>b.code==='SIM-COSTING');assert.ok(book);assert.equal((await request('/costing/books/'+book.id+'/'+(dashboard?'dashboard-options':'options'))).status,200);const options=await request('/costing/books/'+book.id+'/'+(dashboard?'dashboard-options':'options')),mapping=options.data.mappings[0];assert.ok(mapping);const d=await request('/costing/books/'+book.id+'/'+(dashboard?'dashboard':'report')+'?from=2026-11-01&to=2026-11-30&mappingId='+mapping.id);assert.equal(d.status,200);assert.equal(d.data.statutoryUseAllowed,false);assert.equal(d.data.financial.ready,true);assert.equal(d.data.financial.profit.netProfit,'30.00');if(dashboard){assert.equal(d.data.entries.length,0);assert.equal((await request('/costing/books/'+book.id+'/options')).status,403);}}
 console.log('PASS '+username+' 同源会话、成本/汇总范围与模拟限制');
 }finally{assert.equal((await request('/auth/logout','POST',{})).status,201);assert.equal((await request('/costing/books')).status,401);}
}
for(const path of ['/','/costing']){const r=await fetch(origin+path);assert.equal(r.status,200);const html=await r.text();assert.ok(html.includes(path==='/'?'FactoryOS':'存货计价'));console.log('PASS 页面 '+path);}
console.log('PASS 首次改密、会话、敏感权限及退出；凭据仅更新私有本地文件');
