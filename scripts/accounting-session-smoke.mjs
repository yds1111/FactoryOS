import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {randomBytes} from 'node:crypto';
const directory=resolve(process.env.ACCOUNTING_PREVIEW_DIR??''),rel=relative(resolve('work'),directory);
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('只允许本项目work下的虚构预览');
const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
if(result.accounting!=='PASS'||result.sourceDatabaseAccessed!==false)throw new Error('隔离会计证据不完整');
const file=join(directory,'preview-credentials.json'),credentials=JSON.parse(await readFile(file,'utf8'));
if(!credentials.purpose?.includes('虚构隔离预览'))throw new Error('拒绝真实账号');
const origin='http://127.0.0.1:3311';let auth;
async function request(path,method='GET',body){const r=await fetch(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()};}
for(const username of ['demo.admin','demo.supervisor','demo.quality','demo.finance']){
 const account=credentials.accounts.find(a=>a.username===username);assert.ok(account);
 async function login(){const pre=await request('/auth/csrf');auth={cookie:pre.cookies[0].split(';')[0],csrfToken:pre.data.csrfToken};const r=await request('/auth/login','POST',{username,password:account.password});assert.equal(r.status,201);auth={cookie:r.cookies.find(c=>c.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};return r.data.mustChangePassword;}
 if(await login()){const next=randomBytes(32).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:account.password,newPassword:next})).status,201);account.password=next;if(username==='demo.admin')credentials.password=next;credentials.passwordChangeComplete=[...new Set([...(credentials.passwordChangeComplete??[]),username])];await writeFile(file,JSON.stringify(credentials,null,2),{mode:0o600});await login();}
 try{const books=await request('/accounting/books');if(username==='demo.admin')assert.equal(books.status,403);else{assert.equal(books.status,200);assert.ok(books.data.items.length>0);const book=books.data.items.find(b=>b.code.startsWith('SIM-BOOK-'));assert.ok(book);assert.equal(book.mode,'SIMULATION');const opts=await request('/accounting/books/'+book.id+'/options');assert.equal(opts.status,200);assert.equal((await request('/accounting/books/'+book.id+'/journals')).status,200);const report=await request('/accounting/books/'+book.id+'/report?from=2026-01-01&to=2026-02-28');assert.equal(report.status,200);assert.equal(report.data.mode,'SIMULATION');}console.log('PASS '+username+' 真实会话会计账套和明细权限');}
 finally{assert.equal((await request('/auth/logout','POST',{})).status,201);assert.equal((await request('/accounting/books')).status,401);}
}
console.log('PASS 同源真实会话、首次改密和退出撤权；密码仅更新私有凭据文件');
