import assert from'node:assert/strict';
import{readFile,writeFile}from'node:fs/promises';
import{resolve,relative,isAbsolute,join}from'node:path';
import{randomBytes}from'node:crypto';
const directory=resolve(process.env.QUALITY_PREVIEW_DIR??''),rel=relative(resolve('work'),directory);
if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('只允许本项目work下的虚构预览');
const result=JSON.parse(await readFile(join(directory,'result.json'),'utf8'));
if(result.quality!=='PASS'||result.sourceDatabaseAccessed!==false)throw new Error('隔离质量证据不完整');
const file=join(directory,'preview-credentials.json'),credentials=JSON.parse(await readFile(file,'utf8'));
if(!credentials.purpose?.includes('虚构隔离预览'))throw new Error('拒绝真实账号');
const account=credentials.accounts.find(a=>a.username==='demo.admin');if(!account)throw new Error('缺少虚构管理员');
const origin='http://127.0.0.1:3311';let auth;
async function request(path,method='GET',body){const r=await fetch(origin+'/api'+path,{method,headers:{origin,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});return{status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()};}
async function login(){const pre=await request('/auth/csrf');auth={cookie:pre.cookies[0].split(';')[0],csrfToken:pre.data.csrfToken};const r=await request('/auth/login','POST',{username:account.username,password:account.password});assert.equal(r.status,201);auth={cookie:r.cookies.find(c=>c.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};return r.data.mustChangePassword;}
if(await login()){const next=randomBytes(32).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:account.password,newPassword:next})).status,201);account.password=next;credentials.password=next;credentials.passwordChangeComplete=['demo.admin'];await writeFile(file,JSON.stringify(credentials,null,2),{mode:0o600});await login();}
try{const records=await request('/quality/records');assert.equal(records.status,200);assert.ok(records.data.total>0);const id=records.data.items[0].id;assert.equal((await request('/quality/records/'+id)).status,200);const board=await request('/quality/dashboard');assert.equal(board.status,200);assert.ok(board.data.records.some(x=>x.stage==='OUTSOURCE'));assert.equal((await request('/quality/capas')).status,200);const options=await request('/quality/options');assert.equal(options.status,200);const lot=options.data.lots[0];assert.ok(lot);assert.equal((await request('/quality/trace/'+lot.id)).status,200);console.log('PASS 真实会话质量列表、详情、看板、整改和授权批次追溯；首次改密已同步私有文件。');}finally{assert.equal((await request('/auth/logout','POST',{})).status,201);assert.equal((await request('/quality/options')).status,401);console.log('PASS 退出后旧会话失效');}
