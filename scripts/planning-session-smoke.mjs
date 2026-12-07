import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {randomBytes} from 'node:crypto';
const directory=resolve(process.env.PLANNING_PREVIEW_DIR??''),rel=relative(resolve('work'),directory);
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('只允许项目work下的虚构隔离预览');
const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
if(result.planning!=='PASS'||result.sourceDatabaseAccessed!==false)throw new Error('隔离计划证据不足');
const file=join(directory,'preview-credentials.json'),credentials=JSON.parse(await readFile(file,'utf8'));
if(!credentials.purpose?.includes('虚构隔离预览'))throw new Error('拒绝使用真实账号');
const origin='http://127.0.0.1:3311';let auth;
async function request(path,method='GET',body){const r=await fetch(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)});return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()};}
for(const username of ['demo.admin','demo.supervisor','demo.warehouse','demo.employee']){
 const account=credentials.accounts.find(a=>a.username===username);assert.ok(account);
 async function login(){const pre=await request('/auth/csrf');auth={cookie:pre.cookies[0].split(';')[0],csrfToken:pre.data.csrfToken};const r=await request('/auth/login','POST',{username,password:account.password});assert.equal(r.status,201);auth={cookie:r.cookies.find(c=>c.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};return r.data.mustChangePassword;}
 if(await login()){const next=randomBytes(32).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:account.password,newPassword:next})).status,201);account.password=next;if(username==='demo.admin')credentials.password=next;credentials.passwordChangeComplete=[...new Set([...(credentials.passwordChangeComplete??[]),username])];await writeFile(file,JSON.stringify(credentials,null,2),{mode:0o600});await login();}
 try{const allowed=['demo.admin','demo.supervisor'].includes(username),options=await request('/planning/options');if(!allowed)assert.equal(options.status,403);else{assert.equal(options.status,200);const versions=await request('/planning/versions');assert.equal(versions.status,200);const main=versions.data.items.find(v=>v.name==='虚构十二月计划');assert.ok(main);const detail=await request('/planning/versions/'+main.id);assert.equal(detail.status,200);assert.ok(detail.data.runs.length>0);const r=await request('/planning/runs/'+detail.data.runs[0].id);assert.equal(r.status,200);assert.equal(r.data.engineVersion,'MRP-1');assert.ok(r.data.planning_MrpDemand_run.length>0);if(username==='demo.supervisor'){const customer=versions.data.items.find(v=>v.name==='虚构客户来料计划');assert.ok(customer);assert.equal((await request('/planning/versions/'+customer.id+'/run','POST',{requestKey:crypto.randomUUID(),asOf:'2026-12-01'})).status,403);}}console.log('PASS '+username+' 同源会话、计划范围与客户料权限');
 }finally{assert.equal((await request('/auth/logout','POST',{})).status,201);assert.equal((await request('/planning/options')).status,401);}
}
for(const path of ['/','/planning']){const r=await fetch(origin+path);assert.equal(r.status,200);const html=await r.text();assert.ok(html.includes(path==='/'?'FactoryOS':'生产计划'));console.log('PASS 页面 '+path);}
console.log('PASS 首次改密、会话、计划权限及退出；凭据仅更新私有本地文件');
