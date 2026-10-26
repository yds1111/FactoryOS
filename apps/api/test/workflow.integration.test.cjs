require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { PrismaClient } = require('@prisma/client');
const sharp = require('sharp');
const { PDFDocument } = require('pdf-lib');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { seedMasterFixtures } = require('../src/cli/seed-master');

test('真实PostgreSQL订单合同、派工、报工及审核全流程', {skip:process.env.WORKFLOW_INTEGRATION!=='1'}, async t=>{
  assertTestDatabase();
  const module=await Test.createTestingModule({imports:[AppModule]}).compile();
  const app=module.createNestApplication();await app.listen(0,'127.0.0.1');t.after(()=>app.close());
  const db=app.get(DatabaseService), base=await app.getUrl(), origin=process.env.APP_ORIGIN;
  const accounts=await seedTestAccounts(db);await seedMasterFixtures(db);
  const employee=await db.user.findUnique({where:{username:'demo.employee'},include:{employee:true}});
  const supervisor=await db.user.findUnique({where:{username:'demo.supervisor'},include:{employee:true}});
  const otherUser=await db.user.findUnique({where:{username:'demo.other'},include:{employee:true}});
  const supervisorRole=await db.role.findUnique({where:{code:'SUPERVISOR'}});
  await db.userRole.create({data:{userId:otherUser.id,roleId:supervisorRole.id}});
  async function call(path,method='GET',body,auth,headers={}) {
    const multipart=body instanceof FormData;
    const r=await fetch(`${base}${path}`,{method,headers:{origin,...(body&&!multipart?{'Content-Type':'application/json'}:{}),...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{}),...headers},body:body?multipart?body:JSON.stringify(body):undefined});
    return {status:r.status,data:r.headers.get('content-type')?.includes('json')?await r.json():Buffer.from(await r.arrayBuffer()),headers:r.headers};
  }
  async function ok(path,method,body,auth,expected=method==='POST'?201:200){const r=await call(path,method,body,auth);assert.equal(r.status,expected,JSON.stringify(r.data));return r.data;}
  async function login(name,password){const pre=await fetch(`${base}/auth/csrf`), token=(await pre.json()).csrfToken;const r=await call('/auth/login','POST',{username:name,password},undefined,{cookie:pre.headers.getSetCookie()[0].split(';')[0],'x-csrf-token':token});assert.equal(r.status,201);return {cookie:r.headers.getSetCookie().find(v=>v.startsWith('factoryos_sid=')).split(';')[0],csrfToken:r.data.csrfToken};}
  async function first(name){const a=accounts.find(a=>a.username===name), session=await login(name,a.password), password=randomBytes(24).toString('hex');await ok('/auth/password','POST',{currentPassword:a.password,newPassword:password},session);return login(name,password);}
  const admin=await first('demo.admin'), sup=await first('demo.supervisor'), emp=await first('demo.employee'), other=await first('demo.other'), boss=await first('demo.boss');
  const customer=await db.customer.findUnique({where:{code:'DEMO-C001'}});
  const products=await db.product.findMany({orderBy:{sku:'asc'},include:{versions:true}});
  const version=products[0].versions[0].id, ownVersion=products[2].versions[0].id;
  // Historical, isolated fixtures for the pre-existing business workflow tests.
  // PLM approval/selection itself is exercised through HTTP in plm.integration.
  for(const productVersionId of [version,ownVersion]){
    const bom=await db.bomRevision.create({data:{productVersionId,version:'WORKFLOW-FIXTURE',effectiveFrom:new Date('2026-01-01T00:00:00Z')}});
    await db.bomLine.create({data:{bomRevisionId:bom.id,position:1,componentVersionId:products[1].versions[0].id,quantity:'1'}});
    await db.bomRevision.update({where:{id:bom.id},data:{status:'APPROVED',approvedAt:new Date('2025-12-31T00:00:00Z')}});
  }
  const common={title:'虚构业务流程测试',responsibleId:supervisor.employeeId,dueDate:'2026-12-31',notes:'虚构验收'};
  const orderInput={...common,customerId:customer.id,productionMode:'MTO',lines:[{productVersionId:version,quantity:'10',unitPrice:'0.105'},{productVersionId:version,quantity:'3',unitPrice:'0.1'}]};
  const workInput={...common,startDate:'2026-01-01',productionMode:'MTO',productVersionId:version,plannedQuantity:'6'};
  let order,work,contract,plan,task,report,photoId,ordinary;
  const status=async(kind,row,to,auth=admin)=>ok(`/business/${kind}/${row.id}/status`,'POST',{revision:row.revision,status:to,note:'虚构流程验收'},auth);
  await t.test('所有新增接口未登录拒绝访问',async()=>{for(const p of ['/business/sales','business/contracts','/workplace/tasks','/workplace/reports','/workplace/summary?from=2026-01-01&to=2026-12-31'])assert.equal((await call(p.startsWith('/')?p:`/${p}`)).status,401);});
  await t.test('Decimal逐行金额精确计算，拒绝数值类型与多余小数',async()=>{
    order=await ok('/business/sales','POST',orderInput,admin);assert.equal(order.totalAmount,'1.35');assert.equal(order.lines[0].amount,'1.05');assert.equal(order.lines[1].amount,'0.3');
    const rounded=await ok('/business/sales','POST',{...orderInput,lines:[{productVersionId:version,quantity:'0.1',unitPrice:'0.05'},{productVersionId:version,quantity:'0.1',unitPrice:'0.05'}]},admin);assert.equal(rounded.totalAmount,'0.02');
    for(const unitPrice of [0.1,'0.12345','-1','1e3'])assert.equal((await call('/business/sales','POST',{...orderInput,lines:[{productVersionId:version,quantity:'1',unitPrice}]},admin)).status,400);
  });
  await t.test('订单草稿不可拆工单；确认后不能编辑或跳状态',async()=>{
    assert.equal((await call('/business/works','POST',{...workInput,sourceLineId:order.lines[0].id},admin)).status,409);
    assert.equal((await call(`/business/sales/${order.id}/status`,'POST',{revision:1,status:'COMPLETED',note:'非法'},admin)).status,409);
    await status('sales',order,'CONFIRMED');order=await ok(`/business/sales/${order.id}`,'GET',undefined,admin);
    assert.equal((await call(`/business/sales/${order.id}`,'PATCH',{...orderInput,revision:order.revision},admin)).status,409);
  });
  await t.test('一单多工单及并发超量保护，来源产品版本必须匹配',async()=>{
    work=await ok('/business/works','POST',{...workInput,sourceLineId:order.lines[0].id},sup);
    const results=await Promise.all([1,2].map(()=>call('/business/works','POST',{...workInput,sourceLineId:order.lines[0].id,plannedQuantity:'4'},sup)));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.equal((await call('/business/works','POST',{...workInput,sourceLineId:order.lines[0].id,productVersionId:ownVersion,plannedQuantity:'1'},sup)).status,409);
    assert.equal((await call(`/business/sales/${order.id}/status`,'POST',{revision:order.revision,status:'CANCELLED',note:'仍有工单'},admin)).status,409);
    const tracking=await ok(`/business/sales/${order.id}/tracking`,'GET',undefined,sup);assert.equal(tracking.items.length,2);assert.equal(tracking.lines[0].allocated,'10');
  });
  await t.test('MTS备货计划及独立工单不需要客户订单',async()=>{
    plan=await ok('/business/plans','POST',{...common,lines:[{productVersionId:ownVersion,quantity:'5'}]},sup);assert.equal(plan.customerId,null);assert.equal(plan.productionMode,'MTS');
    await status('plans',plan,'RELEASED',sup);plan=await ok(`/business/plans/${plan.id}`,'GET',undefined,sup);
    const standalone=await ok('/business/works','POST',{...workInput,productionMode:'MTS',productVersionId:ownVersion,plannedQuantity:'2'},sup);assert.equal(standalone.sourceLineId,null);
    await ok('/business/works','POST',{...workInput,productionMode:'MTS',productVersionId:ownVersion,plannedQuantity:'5',sourceLineId:plan.lines[0].id},sup);
    assert.equal((await call('/business/plans','POST',{...common,lines:[{productVersionId:version,quantity:'5'}]},sup)).status,409);
  });
  await t.test('销售与合同权限、跨部门ID和列表隔离',async()=>{
    assert.equal((await call('/business/sales','POST',orderInput,sup)).status,403);
    assert.equal((await call('/business/sales','GET',undefined,emp)).status,403);
    assert.equal((await call(`/business/sales/${order.id}`,'GET',undefined,other)).status,404);
    assert.equal((await ok('/business/sales','GET',undefined,other)).total,0);
    assert.equal((await call('/business/sales?pageSize=101','GET',undefined,admin)).status,400);
  });
  await t.test('合同附件归属、提交审批、禁止自审、批准版本冻结',async()=>{
    contract=await ok('/business/contracts','POST',{...common,orderId:order.id,version:'V1',terms:'虚构合同条款'},admin);
    assert.equal((await call(`/business/contracts/${contract.id}/status`,'POST',{revision:1,status:'SUBMITTED',note:'无附件'},admin)).status,409);
    const pdf=await PDFDocument.create();pdf.addPage();const bytes=await pdf.save();const body=new FormData();body.append('file',new Blob([bytes],{type:'application/pdf'}),'test.pdf');body.append('revision','1');
    const file=await ok(`/business/contracts/${contract.id}/attachments`,'POST',body,admin);contract=await ok(`/business/contracts/${contract.id}`,'GET',undefined,admin);
    await status('contracts',contract,'SUBMITTED');contract=await ok(`/business/contracts/${contract.id}`,'GET',undefined,admin);
    assert.equal((await call(`/business/contracts/${contract.id}/status`,'POST',{revision:contract.revision,status:'APPROVED',note:'自审'},admin)).status,403);
    await status('contracts',contract,'APPROVED',boss);contract=await ok(`/business/contracts/${contract.id}`,'GET',undefined,admin);
    assert.equal((await call(`/business/contracts/${contract.id}/attachments`,'POST',body,admin)).status,409);
    assert.equal((await call(`/business/contracts/${contract.id}/attachments/${file.id}`,'GET',undefined,emp)).status,403);
    assert.equal((await call(`/business/contracts/${contract.id}/attachments/${file.id}`,'GET',undefined,boss)).status,200);
    const next=await ok(`/business/contracts/${contract.id}`,'PATCH',{...common,orderId:order.id,version:'V2',terms:'虚构修订条款',revision:contract.revision},admin);assert.equal(next.status,'DRAFT');
    const versions=(await ok(`/business/contracts/${contract.id}`,'GET',undefined,admin)).versions;assert.equal(versions.length,2);assert.equal(versions.find(v=>v.version==='V1').attachments.length,1);
  });
  await t.test('合同非创建人编辑新版本后也不能自审',async()=>{
    const role=await db.role.findUnique({where:{code:'BOSS'}});
    await db.rolePermission.create({data:{roleId:role.id,permissionCode:'contract.write',scopeOverride:'ALL'}});
    let current=await ok(`/business/contracts/${contract.id}`,'GET',undefined,boss);
    current=await ok(`/business/contracts/${contract.id}`,'PATCH',{...common,orderId:order.id,version:'V3',terms:'老板修订的虚构条款',revision:current.revision},boss);
    const png=await sharp({create:{width:8,height:8,channels:3,background:'#136b61'}}).png().toBuffer();
    const body=new FormData();body.append('file',new Blob([png],{type:'image/png'}),'contract.png');body.append('revision',String(current.revision));
    await ok(`/business/contracts/${current.id}/attachments`,'POST',body,boss);
    current=await ok(`/business/contracts/${current.id}`,'GET',undefined,boss);current=await status('contracts',current,'SUBMITTED',boss);
    assert.equal((await call(`/business/contracts/${current.id}/status`,'POST',{revision:current.revision,status:'APPROVED',note:'编辑人自审'},boss)).status,403);
  });
  await t.test('主管派工给本部门员工，工单必须下达且分配不得超量',async()=>{
    const input={title:'虚构生产任务',instructions:'按图加工并反馈异常',kind:'PRODUCTION',assigneeId:employee.employeeId,dueDate:'2026-01-01',workOrderId:work.id,plannedQuantity:'6'};
    assert.equal((await call('/workplace/tasks','POST',input,sup)).status,409);
    work=await status('works',work,'RELEASED',sup);
    task=await ok('/workplace/tasks','POST',input,sup);
    assert.equal((await call('/workplace/tasks','POST',{...input,plannedQuantity:'1'},sup)).status,409);
    assert.equal((await call('/workplace/tasks','POST',{title:'异部门',kind:'GENERAL',assigneeId:otherUser.employeeId,dueDate:'2026-12-31'},sup)).status,404);
    assert.equal((await call('/workplace/tasks','POST',input,emp)).status,403);
    assert.equal((await ok('/workplace/tasks?overdue=true','GET',undefined,emp)).items[0].id,task.id);
  });
  await t.test('我的任务、主管评论与跨部门权限',async()=>{
    assert.equal((await ok('/workplace/tasks','GET',undefined,emp)).total,1);
    assert.equal((await call(`/workplace/tasks/${task.id}`,'GET',undefined,other)).status,404);
    assert.equal((await call('/workplace/tasks?view=team','GET',undefined,emp)).status,403);
    await ok(`/workplace/tasks/${task.id}/comments`,'POST',{content:'请检查尺寸并拍照'},sup);
    assert.equal((await ok(`/workplace/tasks/${task.id}/comments`,'GET',undefined,emp)).items[0].content,'请检查尺寸并拍照');
    assert.equal((await call(`/workplace/tasks/${task.id}/comments`,'POST',{content:'越权'},emp)).status,403);
  });
  const production={kind:'PRODUCTION',taskId:()=>task.id,workDate:'2026-01-01',startMinute:480,endMinute:540,content:'虚构加工完成，待审核',exception:'一个不良，已隔离',completedQuantity:'3',goodQuantity:'2',badQuantity:'1'};
  const prod=()=>({...production,taskId:task.id});
  await t.test('生产报工草稿只属于本人，完成数量必须等于合格加不良',async()=>{
    assert.equal((await call('/workplace/reports','POST',{...prod(),goodQuantity:'3'},emp)).status,409);
    assert.equal((await call('/workplace/reports','POST',{kind:'DAILY',taskId:task.id,workDate:'2026-01-01',startMinute:480,endMinute:540,content:'试图日报报生产',progress:100},emp)).status,409);
    report=await ok('/workplace/reports','POST',prod(),emp);
    assert.equal((await call(`/workplace/reports/${report.id}`,'GET',undefined,sup)).status,404);
    assert.equal((await call(`/workplace/reports/${report.id}`,'PATCH',{...prod(),revision:1},other)).status,404);
    assert.equal((await db.employeeTask.findUnique({where:{id:task.id}})).approvedGood.toString(),'0');
  });
  await t.test('安全照片上传，拒绝伪装类型及无权限下载',async()=>{
    const png=await sharp({create:{width:8,height:8,channels:3,background:'#136b61'}}).png().toBuffer();
    const body=new FormData();body.append('file',new Blob([png],{type:'image/png'}),'work.png');body.append('revision',String(report.revision));
    const photo=await ok(`/workplace/reports/${report.id}/photos`,'POST',body,emp);photoId=photo.id;
    const bad=new FormData();bad.append('file',new Blob(['<script/>'],{type:'image/png'}),'bad.png');bad.append('revision','2');assert.equal((await call(`/workplace/reports/${report.id}/photos`,'POST',bad,emp)).status,400);
    assert.equal((await call(`/workplace/reports/${report.id}/photos/${photoId}`,'GET',undefined,other)).status,404);
    const downloaded=await call(`/workplace/reports/${report.id}/photos/${photoId}`,'GET',undefined,emp);assert.equal(downloaded.status,200);assert.deepEqual(downloaded.data,png);assert.match(downloaded.headers.get('content-disposition'),/^attachment/);
    report=await ok(`/workplace/reports/${report.id}`,'GET',undefined,emp);
  });
  await t.test('提交幂等、CSRF、提交后冻结且尚未更新进度',async()=>{
    const body={revision:report.revision,requestKey:randomUUID()};
    assert.equal((await call(`/workplace/reports/${report.id}/submit`,'POST',body,emp,{'x-csrf-token':'wrong'})).status,403);
    report=await ok(`/workplace/reports/${report.id}/submit`,'POST',body,emp);
    const retry=await ok(`/workplace/reports/${report.id}/submit`,'POST',body,emp);assert.equal(retry.duplicate,true);
    assert.equal((await call(`/workplace/reports/${report.id}/submit`,'POST',{revision:report.revision,requestKey:randomUUID()},emp)).status,409);
    assert.equal((await call(`/workplace/reports/${report.id}`,'PATCH',{...prod(),revision:report.revision},emp)).status,409);
    assert.equal((await db.businessDocument.findUnique({where:{id:work.id}})).approvedMinutes,0);
    assert.equal((await ok('/workplace/reports?view=team&status=SUBMITTED','GET',undefined,sup)).items[0].id,report.id);
  });
  await t.test('普通日报与生产报工重叠时段不能重复计工时',async()=>{
    ordinary=await ok('/workplace/reports','POST',{kind:'DAILY',workDate:'2026-01-01',startMinute:500,endMinute:560,content:'普通工作记录',progress:0},emp);
    assert.equal((await call(`/workplace/reports/${ordinary.id}/submit`,'POST',{revision:1,requestKey:randomUUID()},emp)).status,409);
  });
  await t.test('主管退回、员工修改再次提交，保存两次快照',async()=>{
    assert.equal((await call(`/workplace/reports/${report.id}/review`,'POST',{revision:report.revision,decision:'RETURNED',note:'越权'},emp)).status,403);
    assert.equal((await call(`/workplace/reports/${report.id}/review`,'POST',{revision:report.revision,decision:'RETURNED',note:'跨部门'},other)).status,404);
    report=await ok(`/workplace/reports/${report.id}/review`,'POST',{revision:report.revision,decision:'RETURNED',note:'请补充不良原因'},sup);
    report=await ok(`/workplace/reports/${report.id}`,'PATCH',{...prod(),exception:'尺寸超差，已隔离待处理',revision:report.revision},emp);
    report=await ok(`/workplace/reports/${report.id}/submit`,'POST',{revision:report.revision,requestKey:randomUUID()},emp);
    const history=await ok(`/workplace/reports/${report.id}/history`,'GET',undefined,emp);assert.equal(history.submissions.length,2);assert.equal(history.submissions[1].snapshot.exception,'一个不良，已隔离');
    assert.equal((await call(`/workplace/reports/${report.id}/photos/${photoId}`,'GET',undefined,sup)).status,200);
  });
  await t.test('并发审核只成功一次，原子更新任务和工单正式进度',async()=>{
    const body={revision:report.revision,decision:'APPROVED',note:'核实通过'};
    const results=await Promise.all([call(`/workplace/reports/${report.id}/review`,'POST',body,sup),call(`/workplace/reports/${report.id}/review`,'POST',body,sup)]);assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const currentTask=await db.employeeTask.findUnique({where:{id:task.id}}), currentWork=await db.businessDocument.findUnique({where:{id:work.id}});
    assert.equal(currentTask.progress,50);assert.equal(currentTask.approvedMinutes,60);assert.equal(currentWork.approvedGood.toString(),'2');assert.equal(currentWork.approvedBad.toString(),'1');assert.equal(currentWork.approvedMinutes,60);assert.equal(currentWork.status,'IN_PROGRESS');
    report=await ok(`/workplace/reports/${report.id}`,'GET',undefined,emp);assert.equal(report.status,'APPROVED');
  });
  await t.test('批准记录不可改写；超量审核不更新产量，仍可退回',async()=>{
    assert.equal((await call(`/workplace/reports/${report.id}`,'PATCH',{...prod(),revision:report.revision},emp)).status,409);
    let excess=await ok('/workplace/reports','POST',{...prod(),startMinute:660,endMinute:720,completedQuantity:'4',goodQuantity:'4',badQuantity:'0'},emp);
    excess=await ok(`/workplace/reports/${excess.id}/submit`,'POST',{revision:excess.revision,requestKey:randomUUID()},emp);
    assert.equal((await call(`/workplace/reports/${excess.id}/review`,'POST',{revision:excess.revision,decision:'APPROVED',note:'超量'},sup)).status,409);
    assert.equal((await db.businessDocument.findUnique({where:{id:work.id}})).approvedMinutes,60);
    await ok(`/workplace/reports/${excess.id}/review`,'POST',{revision:excess.revision,decision:'RETURNED',note:'超过剩余数量'},sup);
  });
  await t.test('第二次报工审核达到计划数量后任务与工单完成',async()=>{
    let next=await ok('/workplace/reports','POST',{...prod(),startMinute:540,endMinute:600,goodQuantity:'3',badQuantity:'0'},emp);
    next=await ok(`/workplace/reports/${next.id}/submit`,'POST',{revision:next.revision,requestKey:randomUUID()},emp);
    await ok(`/workplace/reports/${next.id}/review`,'POST',{revision:next.revision,decision:'APPROVED',note:'数量核实通过'},sup);
    const current=await db.businessDocument.findUnique({where:{id:work.id}});assert.equal(current.status,'COMPLETED');assert.equal(current.approvedGood.toString(),'5');assert.equal(current.approvedBad.toString(),'1');assert.equal(current.approvedMinutes,120);
    assert.equal((await db.employeeTask.findUnique({where:{id:task.id}})).progress,100);
  });
  await t.test('普通任务日报审核只更新普通进度，不增加工单产量',async()=>{
    const general=await ok('/workplace/tasks','POST',{title:'整理现场',kind:'GENERAL',assigneeId:employee.employeeId,dueDate:'2026-01-01'},sup);
    let daily=await ok('/workplace/reports','POST',{kind:'DAILY',taskId:general.id,workDate:'2026-01-01',startMinute:600,endMinute:660,content:'现场整理完成',progress:100},emp);
    daily=await ok(`/workplace/reports/${daily.id}/submit`,'POST',{revision:daily.revision,requestKey:randomUUID()},emp);
    await ok(`/workplace/reports/${daily.id}/review`,'POST',{revision:daily.revision,decision:'APPROVED',note:'现场核实'},sup);
    assert.equal((await db.employeeTask.findUnique({where:{id:general.id}})).status,'COMPLETED');
    const summary=await ok('/workplace/summary?from=2026-01-01&to=2026-01-01','GET',undefined,emp);
    assert.equal(summary.items.find(s=>s.kind==='DAILY')._sum.minutes,60);assert.equal(summary.items.find(s=>s.kind==='DAILY')._sum.completedQuantity,'0');assert.equal(summary.items.find(s=>s.kind==='PRODUCTION')._sum.minutes,120);assert.equal(summary.items.find(s=>s.kind==='PRODUCTION')._sum.completedQuantity,'6');
  });
  await t.test('主管不能自审自己的日报',async()=>{
    let daily=await ok('/workplace/reports','POST',{kind:'DAILY',workDate:'2026-01-01',startMinute:480,endMinute:540,content:'主管普通工作'},sup);
    daily=await ok(`/workplace/reports/${daily.id}/submit`,'POST',{revision:daily.revision,requestKey:randomUUID()},sup);
    assert.equal((await call(`/workplace/reports/${daily.id}/review`,'POST',{revision:daily.revision,decision:'APPROVED',note:'自审'},sup)).status,403);
    await ok(`/workplace/reports/${daily.id}/review`,'POST',{revision:daily.revision,decision:'APPROVED',note:'老板复核'},boss);
  });
  await t.test('独立连接确认持久化、审计与不可变提交快照',async()=>{
    const db2=new PrismaClient();try{const row=await db2.workReport.findUnique({where:{id:report.id}});assert.equal(row.status,'APPROVED');assert.equal(await db2.auditLog.count({where:{targetId:report.id,action:'workplace.report.approved'}}),1);const snapshot=await db2.reportSubmission.findFirst({where:{reportId:report.id}});await assert.rejects(()=>db2.reportSubmission.update({where:{id:snapshot.id},data:{snapshot:{tampered:true}}}));}finally{await db2.$disconnect();}
  });
  await t.test('禁用账号后工作平台会话立即失效',async()=>{await db.user.update({where:{id:employee.id},data:{enabled:false}});assert.equal((await call('/workplace/tasks','GET',undefined,emp)).status,401);});
});
