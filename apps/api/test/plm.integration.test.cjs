require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {Test}=require('@nestjs/testing');
const {PrismaClient}=require('@prisma/client');
const sharp=require('sharp');
const {AppModule,DatabaseService}=require('../src/app.module');
const {seedTestAccounts,assertTestDatabase}=require('../src/cli/seed-test');
const {seedMasterFixtures}=require('../src/cli/seed-master');
test('真实PostgreSQL研发BOM生效与历史追溯',{skip:process.env.PLM_INTEGRATION!=='1'},async t=>{
 assertTestDatabase();const module=await Test.createTestingModule({imports:[AppModule]}).compile();const app=module.createNestApplication();await app.listen(0,'127.0.0.1');t.after(()=>app.close());
 const db=app.get(DatabaseService),base=await app.getUrl(),origin=process.env.APP_ORIGIN;
 const accounts=await seedTestAccounts(db);await seedMasterFixtures(db);
 const users=await db.user.findMany({include:{employee:true}}),user=name=>users.find(u=>u.username===name);
 const supervisorRole=await db.role.findUnique({where:{code:'SUPERVISOR'}});await db.userRole.create({data:{userId:user('demo.other').id,roleId:supervisorRole.id}});
 async function call(path,method='GET',body,auth,extra={}){const form=body instanceof FormData;const r=await fetch(base+path,{method,headers:{origin,...(form?{}:{'Content-Type':'application/json'}),...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{}),...extra},body:form?body:body?JSON.stringify(body):undefined});return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():Buffer.from(await r.arrayBuffer()),headers:r.headers};}
 async function ok(path,method='GET',body,auth,expected=method==='POST'?201:200){const r=await call(path,method,body,auth);assert.equal(r.status,expected,JSON.stringify(r.data));return r.data;}
 async function login(name,password){const p=await fetch(base+'/auth/csrf'),csrf=(await p.json()).csrfToken;const r=await call('/auth/login','POST',{username:name,password},undefined,{cookie:p.headers.getSetCookie()[0].split(';')[0],'x-csrf-token':csrf});assert.equal(r.status,201);return {cookie:r.headers.getSetCookie().find(v=>v.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};}
 async function first(name){const a=accounts.find(a=>a.username===name),s=await login(name,a.password),password=randomBytes(24).toString('hex');await ok('/auth/password','POST',{currentPassword:a.password,newPassword:password},s);return login(name,password);}
 const admin=await first('demo.admin'),boss=await first('demo.boss'),sup=await first('demo.supervisor'),emp=await first('demo.employee'),other=await first('demo.other');
 const products=await db.product.findMany({orderBy:{sku:'asc'},include:{versions:true}}),own=products[2].versions[0],component=products[1].versions[0],alternate=products[0].versions[0];
 const projectBody={name:'虚构自主研发项目',businessType:'OWN_PRODUCT',responsibleId:user('demo.supervisor').employeeId,dueDate:'2032-12-31',description:'仅自动化测试'};
 const designBody={productVersionId:own.id,version:'B1',effectiveFrom:'2030-01-01',effectiveTo:'2031-01-01',notes:'测试设计',lines:[{componentVersionId:component.id,quantity:'0.1',substitutes:[{componentVersionId:alternate.id,ratio:'0.3',reason:'相同单位替代'}]}]};
 const workBody={title:'虚构BOM追溯工单',responsibleId:user('demo.supervisor').employeeId,dueDate:'2032-12-31',startDate:'2030-06-01',productionMode:'MTS',productVersionId:own.id,plannedQuantity:'0.3'};
 const png=await sharp({create:{width:8,height:8,channels:3,background:'#136b61'}}).png().toBuffer();
 async function upload(row,auth=admin,version='V1',bytes=png,name='drawing.png',mime='image/png'){const body=new FormData();body.append('revision',String(row.revision));body.append('documentCode','DRAWING-001');body.append('version',version);body.append('file',new Blob([bytes],{type:mime}),name);return call(`/plm/designs/${row.id}/files`,'POST',body,auth);}
 const getDesign=id=>ok(`/plm/designs/${id}`,'GET',undefined,admin);
 const transition=(row,status,auth=admin)=>call(`/plm/designs/${row.id}/status`,'POST',{revision:row.revision,status,note:'虚构研发审批测试'},auth);
 let project,design,task,fileId,work,second;
 async function readyVersion(body,projectId=project.id){let row=await ok(`/plm/projects/${projectId}/designs`,'POST',body,admin);assert.equal((await upload(row)).status,201);row=await getDesign(row.id);assert.equal((await transition(row,'SUBMITTED')).status,201);return getDesign(row.id);}
 await t.test('未登录、无研发权限、CSRF与跨部门项目访问被拒绝',async()=>{
  assert.equal((await call('/plm/projects')).status,401);assert.equal((await call('/plm/projects','GET',undefined,emp)).status,403);
  assert.equal((await call('/plm/projects','POST',projectBody,admin,{'x-csrf-token':''})).status,403);
  project=await ok('/plm/projects','POST',projectBody,admin);
  assert.equal((await call(`/plm/projects/${project.id}`,'GET',undefined,other)).status,404);assert.equal((await ok('/plm/projects','GET',undefined,other)).total,0);
  assert.equal((await call('/plm/projects','POST',projectBody,other)).status,403);
 });
 await t.test('项目任务创建、更新、并发版本与项目关闭校验',async()=>{
  const payload={title:'虚构设计校核',assignedToId:user('demo.employee').employeeId,dueDate:'2030-01-01',progress:0};
  task=await ok(`/plm/projects/${project.id}/tasks`,'POST',payload,sup);
  assert.equal((await call(`/plm/projects/${project.id}/tasks`,'POST',{...payload,assignedToId:user('demo.other').employeeId},sup)).status,409);
  assert.equal((await call(`/plm/projects/${project.id}`,'PATCH',{...projectBody,status:'COMPLETED',revision:project.revision},admin)).status,409);
  task=await ok(`/plm/projects/${project.id}/tasks/${task.id}`,'PATCH',{...payload,progress:100,revision:task.revision},sup);
  assert.equal((await call(`/plm/projects/${project.id}/tasks/${task.id}`,'PATCH',{...payload,progress:50,revision:1},sup)).status,409);
 });
 await t.test('BOM数量和替代比例必须正数Decimal，重复与自引用拒绝',async()=>{
  for(const quantity of ['0','-1','0.12345','1e3',0.1])assert.equal((await call(`/plm/projects/${project.id}/designs`,'POST',{...designBody,lines:[{componentVersionId:component.id,quantity}]},admin)).status,400);
  assert.equal((await call(`/plm/projects/${project.id}/designs`,'POST',{...designBody,lines:[{componentVersionId:own.id,quantity:'1'}]},admin)).status,409);
  assert.equal((await call(`/plm/projects/${project.id}/designs`,'POST',{...designBody,lines:[designBody.lines[0],designBody.lines[0]]},admin)).status,409);
  assert.equal((await call(`/plm/projects/${project.id}/designs`,'POST',{...designBody,lines:[{...designBody.lines[0],substitutes:[{componentVersionId:alternate.id,ratio:'0',reason:'不合法'}]}]},admin)).status,400);
  design=await ok(`/plm/projects/${project.id}/designs`,'POST',designBody,admin);assert.equal(design.lines[0].quantity,'0.1');assert.equal(design.lines[0].substitutes[0].ratio,'0.3');
  assert.equal((await call(`/plm/projects/${project.id}/designs`,'POST',designBody,admin)).status,409);
 });
 await t.test('草稿和未生效BOM不能用于工单，不能无图纸提交',async()=>{
  assert.equal((await call('/business/works','POST',workBody,sup)).status,409);
  assert.equal((await transition(design,'SUBMITTED')).status,409);
 });
 await t.test('图纸鉴别、大小限制、版本追加及文件访问隔离',async()=>{
  assert.equal((await upload(design,admin,'BAD',Buffer.from('not a png'))).status,400);
  assert.equal((await upload(design,admin,'BIG',Buffer.alloc(5*1024*1024+1))).status,413);
  const result=await upload(design);assert.equal(result.status,201);fileId=result.data.id;design=await getDesign(design.id);
  assert.equal((await upload(design)).status,409);
  assert.equal((await upload(design,admin,'V2')).status,201);design=await getDesign(design.id);assert.equal(design.files.length,2);
  assert.equal(JSON.stringify(design.files).includes('content'),false);
  assert.equal((await call(`/plm/designs/${design.id}/files/${fileId}`,'GET',undefined,emp)).status,403);
  assert.equal((await call(`/plm/designs/${design.id}/files/${fileId}`,'GET',undefined,other)).status,404);
  const download=await call(`/plm/designs/${design.id}/files/${fileId}`,'GET',undefined,boss);assert.equal(download.status,200);assert.deepEqual(download.data,png);assert.match(download.headers.get('content-disposition'),/attachment/);
 });
 await t.test('退回、修改、重新提交，编制人和负责人不能自审',async()=>{
  assert.equal((await transition(design,'SUBMITTED')).status,201);design=await getDesign(design.id);
  assert.equal((await transition(design,'APPROVED',admin)).status,403);
  assert.equal((await transition(design,'REJECTED',boss)).status,201);design=await getDesign(design.id);
  design=await ok(`/plm/projects/${project.id}/designs/${design.id}`,'PATCH',{...designBody,revision:design.revision,notes:'退回后修订'},admin);
  assert.equal(design.files.length,2);assert.equal((await transition(design,'SUBMITTED')).status,201);design=await getDesign(design.id);
  assert.equal((await transition(design,'APPROVED',boss)).status,201);design=await getDesign(design.id);
 });
 await t.test('批准版本在API及数据库层冻结，工单日期和产品/BOM必须匹配',async()=>{
  assert.equal((await call(`/plm/projects/${project.id}/designs/${design.id}`,'PATCH',{...designBody,revision:design.revision},admin)).status,409);
  assert.equal((await upload(design,admin,'V3')).status,409);
  await assert.rejects(()=>db.bomRevision.update({where:{id:design.id},data:{notes:'直接覆盖'}}));
  await assert.rejects(()=>db.bomLine.update({where:{id:design.lines[0].id},data:{quantity:'99'}}));
  await assert.rejects(()=>db.bomSubstitute.update({where:{id:design.lines[0].substitutes[0].id},data:{ratio:'99'}}));
  await assert.rejects(()=>db.plmFile.update({where:{id:fileId},data:{content:Buffer.from('overwrite')}}));
  assert.equal((await call('/business/works','POST',{...workBody,startDate:'2029-12-31'},sup)).status,409);
  assert.equal((await call('/business/works','POST',{...workBody,startDate:'2031-01-01'},sup)).status,409);
  assert.equal((await call('/business/works','POST',{...workBody,bomRevisionId:randomUUID()},sup)).status,409);
  work=await ok('/business/works','POST',workBody,sup);assert.equal(work.bomRevisionId,design.id);
  const traced=await ok(`/business/works/${work.id}`,'GET',undefined,sup);assert.equal(traced.materialRequirements[0].quantity,'0.03000000');assert.equal(traced.materialRequirements[0].substitutes[0].quantity,'0.009000000000');
  work=await ok(`/business/works/${work.id}/status`,'POST',{revision:work.revision,status:'RELEASED',note:'开始生产'},sup);
 });
 await t.test('新版本生效不会覆盖旧工单的产品、BOM、图纸及用量',async()=>{
  const before=await ok(`/business/works/${work.id}`,'GET',undefined,sup);
  second=await readyVersion({...designBody,version:'B2',effectiveFrom:'2031-01-01',effectiveTo:'2032-01-01',lines:[{componentVersionId:component.id,quantity:'0.2'}]});
  assert.equal((await transition(second,'APPROVED',boss)).status,201);second=await getDesign(second.id);
  const newWork=await ok('/business/works','POST',{...workBody,startDate:'2031-01-01'},sup);assert.equal(newWork.bomRevisionId,second.id);
  const after=await ok(`/business/works/${work.id}`,'GET',undefined,sup);assert.deepEqual(after.bomRevision,before.bomRevision);assert.deepEqual(after.materialRequirements,before.materialRequirements);assert.equal(after.productVersionId,own.id);
  await assert.rejects(()=>db.businessDocument.update({where:{id:work.id},data:{bomRevisionId:second.id}}));
  assert.deepEqual((await call(`/plm/designs/${design.id}/files/${fileId}`,'GET',undefined,boss)).data,png);
 });
 await t.test('重叠生效区间拒绝，两个并发审批最多一个成功',async()=>{
  const overlap=await readyVersion({...designBody,version:'OVERLAP',effectiveFrom:'2030-12-01',effectiveTo:'2031-02-01'});
  assert.equal((await transition(overlap,'APPROVED',boss)).status,409);
  const a=await readyVersion({...designBody,version:'RACE-A',effectiveFrom:'2032-01-01',effectiveTo:null});const b=await readyVersion({...designBody,version:'RACE-B',effectiveFrom:'2032-01-01',effectiveTo:null});
  const results=await Promise.all([transition(a,'APPROVED',boss),transition(b,'APPROVED',boss)]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
 });
 await t.test('禁止追溯生效，图纸冻结覆盖基础档案上传入口',async()=>{
  const retro=await readyVersion({...designBody,version:'RETRO',effectiveFrom:'2000-01-01',effectiveTo:'2001-01-01'});assert.equal((await transition(retro,'APPROVED',boss)).status,409);
  const body=new FormData();body.append('versionId',own.id);body.append('file',new Blob([png],{type:'image/png'}),'drawing.png');
  assert.equal((await call(`/master/products/${products[2].id}/attachments`,'POST',body,admin)).status,409);
 });
 await t.test('客户定制研发及物料循环引用保护',async()=>{
  const custom=await ok('/plm/projects','POST',{...projectBody,name:'虚构客户定制研发',businessType:'CUSTOM_PROCESSING'},admin);
  const circular=await readyVersion({...designBody,productVersionId:alternate.id,version:'CUSTOM-CYCLE',lines:[{componentVersionId:own.id,quantity:'1'}]},custom.id);
  assert.equal((await transition(circular,'APPROVED',boss)).status,409);
  const valid=await readyVersion({...designBody,productVersionId:alternate.id,version:'CUSTOM-OK',lines:[{componentVersionId:component.id,quantity:'2'}]},custom.id);
  assert.equal((await transition(valid,'APPROVED',boss)).status,201);
 });
 await t.test('大数量与四位小数相乘不丢精度，需求不重复累加替代料',async()=>{
  const large=await readyVersion({...designBody,version:'LARGE',effectiveFrom:'2028-01-01',effectiveTo:'2029-01-01',lines:[{componentVersionId:component.id,quantity:'999999999.9999',substitutes:[{componentVersionId:alternate.id,ratio:'999999999.9999',reason:'测试高精度边界'}]}]});
  assert.equal((await transition(large,'APPROVED',boss)).status,201);
  const largeWork=await ok('/business/works','POST',{...workBody,startDate:'2028-06-01',plannedQuantity:'999999999.9999'},sup);
  const traced=await ok(`/business/works/${largeWork.id}`,'GET',undefined,sup);assert.equal(traced.materialRequirements.length,1);
  const scaled=9999999999999n;
  const fixed=(n,places)=>{const text=n.toString().padStart(places+1,'0');return text.slice(0,-places)+'.'+text.slice(-places);};
  assert.equal(traced.materialRequirements[0].quantity,fixed(scaled*scaled,8));
  assert.equal(traced.materialRequirements[0].substitutes[0].quantity,fixed(scaled*scaled*scaled,12));
 });
 await t.test('研发项目完成后可查历史，删除保留任务、图纸和工单引用',async()=>{
  const path='/plm/projects/'+project.id;
  const completed=await ok(path,'PATCH',{...projectBody,status:'COMPLETED',revision:project.revision},sup);
  assert.equal(completed.status,'COMPLETED');
  assert.equal((await call(path+'/history','GET',undefined,other)).status,404);
  assert.equal((await call(path,'DELETE',{revision:project.revision},sup)).status,409);
  assert.equal((await call(path,'DELETE',{revision:completed.revision},other)).status,404);
  assert.equal((await call(path,'DELETE',{revision:completed.revision},emp)).status,403);
  const removed=await ok(path,'DELETE',{revision:completed.revision},sup);
  assert.ok(removed.deletedAt);
  assert.equal((await ok(path,'DELETE',{revision:completed.revision},sup)).revision,removed.revision);
  assert.equal((await ok('/plm/projects','GET',undefined,sup)).items.some(x=>x.id===project.id),false);
  for(const view of ['COMPLETED','DELETED'])assert.ok((await ok('/plm/projects?view='+view,'GET',undefined,sup)).items.some(x=>x.id===project.id));
  const retained=await ok(path,'GET',undefined,sup);
  assert.ok(retained.tasks.some(x=>x.id===task.id));
  assert.ok(retained.designs.some(x=>x.id===design.id));
  const entries=await ok(path+'/history','GET',undefined,sup);
  for(const event of ['plm.project.completed','plm.project.deleted','plm.task.saved'])assert.ok(entries.items.some(x=>x.action===event));
  assert.equal(entries.items.filter(x=>x.action==='plm.project.deleted').length,1);
  assert.equal((await db.businessDocument.findUnique({where:{id:work.id}})).bomRevisionId,design.id);
 });
 await t.test('删除进行中研发项目后拒绝新增任务或设计，记录仍可查询',async()=>{
  const draft=await ok('/plm/projects','POST',{...projectBody,name:'虚构待删除研发项目'},admin);
  const path='/plm/projects/'+draft.id;
  assert.equal((await call(path,'DELETE',{revision:draft.revision},admin,{'x-csrf-token':''})).status,403);
  await ok(path,'DELETE',{revision:draft.revision},admin);
  assert.equal((await call(path+'/designs','POST',designBody,admin)).status,409);
  assert.equal((await call(path+'/tasks','POST',{title:'试图在已删除项目新增任务',assignedToId:projectBody.responsibleId,dueDate:projectBody.dueDate},sup)).status,409);
  assert.equal((await ok(path,'GET',undefined,sup)).status,'ACTIVE');
 });
 await t.test('独立数据库连接验证持久化、审计、分页和禁用账号',async()=>{
  const reconnect=new PrismaClient();try{const saved=await reconnect.businessDocument.findUnique({where:{id:work.id},include:{bomRevision:{include:{lines:true}}}});assert.equal(saved.bomRevisionId,design.id);assert.equal(saved.bomRevision.lines[0].quantity.toString(),'0.1');}finally{await reconnect.$disconnect();}
  const history=await ok(`/plm/designs/${design.id}/history`,'GET',undefined,boss);for(const action of ['plm.design.edited','plm.file.uploaded','plm.design.status'])assert.ok(history.some(h=>h.action===action));
  assert.equal((await call('/plm/projects?pageSize=101','GET',undefined,admin)).status,400);
  assert.equal((await call(`/plm/designs/${design.id}/history`,'GET',undefined,other)).status,404);
  await ok(`/org/accounts/${user('demo.supervisor').id}`,'PATCH',{enabled:false},admin);
  assert.equal((await call(`/plm/designs/${design.id}`,'GET',undefined,sup)).status,401);
 });
});
