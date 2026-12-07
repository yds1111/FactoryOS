import assert from 'node:assert/strict';
import{readFile,writeFile}from'node:fs/promises';
import{resolve,relative,isAbsolute,join}from'node:path';
import{randomBytes}from'node:crypto';
const directory=resolve(process.env.OUTSOURCE_PREVIEW_DIR??''),rel=relative(resolve('work'),directory);
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('只允许本仓库work下的虚构预览');
const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
if(result.outsource!=='PASS'||result.sourceDatabaseAccessed!==false)throw new Error('预览环境证据不完整');
const file=join(directory,'preview-credentials.json'),credentials=JSON.parse(await readFile(file,'utf8'));
if(!credentials.purpose?.includes('虚构隔离预览'))throw new Error('拒绝真实账号');
const account=credentials.accounts.find(a=>a.username==='demo.admin');if(!account)throw new Error('缺少虚构管理员');
const origin='http://127.0.0.1:3311';let auth;
async function request(path,method='GET',body){const r=await fetch(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()};}
async function login(){const pre=await request('/auth/csrf');auth={cookie:pre.cookies[0].split(';')[0],csrfToken:pre.data.csrfToken};const r=await request('/auth/login','POST',{username:account.username,password:account.password});assert.equal(r.status,201);auth={cookie:r.cookies.find(c=>c.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};return r.data.mustChangePassword;}
if(await login()){const next=randomBytes(32).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:account.password,newPassword:next})).status,201);account.password=next;credentials.password=next;credentials.passwordChangeComplete=['demo.admin'];await writeFile(file,JSON.stringify(credentials,null,2),{mode:0o600});await login();}
try{const orders=await request('/outsource/orders');assert.equal(orders.status,200);const o=orders.data.items.find(o=>o.status==='APPROVED');assert.ok(o);const w=await request('/business/works/'+o.workOrderId);assert.equal(w.status,200);assert.equal((await request('/business/works/'+o.workOrderId+'/status','POST',{revision:w.data.revision,status:'CANCELLED',note:'虚构验收：关联外协的来源工单禁止直接取消'})).status,409);console.log('PASS 本机真实会话登录、外协详情、来源工单取消保护；仅更新虚构管理员密码，已同步私有凭据文件。');assert.equal((await request('/outsource/orders/'+o.id)).status,200);}finally{assert.equal((await request('/auth/logout','POST',{})).status,201);assert.equal((await request('/outsource/options')).status,401);console.log('PASS 退出后旧会话不能访问外协接口');}
