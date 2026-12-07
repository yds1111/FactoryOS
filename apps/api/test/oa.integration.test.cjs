const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PDFDocument } = require('pdf-lib');
const { businessDate } = require('@factoryos/shared');
const { managementFixture } = require('./support/management.cjs');
const { seedMasterFixtures } = require('../src/cli/seed-master');
const { seedWorkflowFixtures } = require('../src/cli/seed-workflow');

test('R7-F OA 文件、跟进、分阶段会签、代理和提醒', { skip: process.env.OA_INTEGRATION !== '1' }, async t => {
  const { db,url,login,admin,send,ok,input,action }=await managementFixture(t);
  await seedMasterFixtures(db);
  await seedWorkflowFixtures(db);
  const today=businessDate();
  const day=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
  const names=['supervisor','quality','warehouse','purchase','finance','employee','other'];
  const users={};
  for(const name of names)users[name]=await db.user.findUniqueOrThrow({where:{username:'demo.'+name},include:{employee:true}});
  const so=await db.businessDocument.findUniqueOrThrow({where:{code:'DEMO-SO-001'}});
  const work=await db.businessDocument.findUniqueOrThrow({where:{code:'DEMO-WO-001'}});
  const task=await db.employeeTask.findUniqueOrThrow({where:{code:'DEMO-TASK-001'}});
  const auth={};
  const roles={};
  let follow,approval;
  const base='/oa/';

  async function roleFor(name,permissions){
    const role=await ok('/org/roles',admin,{code:'OA_TEST_'+name.toUpperCase(),name:'虚构OA岗位 '+name,
      scope:'DEPARTMENT',permissionCodes:permissions});
    await db.userRole.create({data:{userId:users[name].id,roleId:role.id}});
    roles[name]=role;
    auth[name]=await login('demo.'+name);
  }

  await t.test('原生附件权限在统一入口和下载均验证，撤权后立即失效',async()=>{
    assert.equal((await send(base+'follow-ups')).status,401);
    assert.equal((await send(base+'follow-ups',admin)).status,403);
    await roleFor('supervisor',['oa.read','oa.manage','oa.review']);
    await roleFor('quality',['oa.read','oa.review','sales.read']);
    await roleFor('warehouse',['oa.read','oa.review','sales.read']);
    await roleFor('purchase',['oa.read','oa.review','sales.read']);
    await roleFor('finance',['oa.read','oa.review','sales.read']);
    await roleFor('employee',['oa.read','oa.review','sales.read','product.read']);
    await roleFor('other',['oa.read','oa.manage','oa.review','sales.read']);
    const product=await db.product.findFirstOrThrow({where:{departmentId:so.departmentId}});
    const version=await db.productVersion.findFirstOrThrow({where:{productId:product.id}});
    const doc=await PDFDocument.create();doc.addPage();
    const form=new FormData();form.append('versionId',version.id);
    form.append('file',new Blob([await doc.save()],{type:'application/pdf'}),'fictional-oa.pdf');
    const uploaded=await fetch(url+'/master/products/'+product.id+'/attachments',{method:'POST',body:form,
      headers:{cookie:auth.supervisor.cookie,'x-csrf-token':auth.supervisor.csrfToken,origin:process.env.APP_ORIGIN}});
    assert.equal(uploaded.status,201);
    const file=await uploaded.json();
    const path=base+'files?kind=products&sourceId='+product.id+'&versionId='+version.id;
    const found=(await ok(path,auth.employee)).find(row=>row.id===file.id);
    assert.equal(found.originalName,'fictional-oa.pdf');
    assert.deepEqual(await ok(base+'files?kind=products&sourceId='+encodeURIComponent(product.sku),auth.employee),[found]);
    assert.ok(!Object.hasOwn(found,'content'));
    const download=await fetch(url+found.href.slice(4),{headers:{cookie:auth.employee.cookie}});
    assert.equal(download.status,200);
    assert.equal((await download.arrayBuffer()).byteLength,file.size);
    const denied=await send(base+'files?kind=labor&sourceId='+file.id,auth.finance);
    assert.equal(denied.status,403);
    const before=await send(path,auth.other);
    assert.ok([403,404].includes(before.status));
    const employeeRole=await db.role.findUniqueOrThrow({where:{code:'EMPLOYEE'},include:{permissions:true}});
    const baseEdit=await fetch(url+'/org/roles/'+employeeRole.id,{method:'PATCH',
      headers:{cookie:admin.cookie,'x-csrf-token':admin.csrfToken,origin:process.env.APP_ORIGIN,'Content-Type':'application/json'},
      body:JSON.stringify({code:employeeRole.code,name:employeeRole.name,scope:employeeRole.scope,
        permissionCodes:employeeRole.permissions.map(p=>p.permissionCode).filter(p=>p!=='product.read')})});
    assert.equal(baseEdit.status,200);
    const remove=await fetch(url+'/org/roles/'+roles.employee.id,{method:'PATCH',
      headers:{cookie:admin.cookie,'x-csrf-token':admin.csrfToken,origin:process.env.APP_ORIGIN,'Content-Type':'application/json'},
      body:JSON.stringify({code:roles.employee.code,name:roles.employee.name,scope:'DEPARTMENT',permissionCodes:['oa.read','oa.review','sales.read']})});
    assert.equal(remove.status,200);
    assert.equal((await send(path,auth.employee)).status,401);
    auth.employee=await login('demo.employee');
    auth.other=await login('demo.other');
    assert.equal((await fetch(url+found.href.slice(4),{headers:{cookie:auth.employee.cookie}})).status,403);
    assert.equal((await send(path,auth.employee)).status,403);
  });

  await t.test('跟进以真实来源和部门授权建立，不能将源单权限转给负责人',async()=>{
    for(const [kind,id] of [['sales',so.id],['works',work.id],['tasks',task.id]])
      assert.ok((await ok(base+'sources?kind='+kind,auth.supervisor)).some(row=>row.id===id));
    const data=input({kind:'sales',sourceId:so.id,title:'虚构跨部门工作跟进',dueOn:day(6),ownerId:users.supervisor.id});
    assert.equal((await send(base+'follow-ups',auth.other,data)).status,404);
    assert.equal((await send(base+'follow-ups',auth.supervisor,{...data,ownerId:users.other.id})).status,403);
    assert.equal((await send(base+'follow-ups',auth.supervisor,data,{'x-csrf-token':'invalid'})).status,403);
    follow=await ok(base+'follow-ups',auth.supervisor,data);
    assert.deepEqual(await ok(base+'follow-ups',auth.supervisor,data),follow);
    assert.equal((await ok(base+'follow-ups',auth.other)).total,0);
    const detail=await ok(base+'follow-ups/'+follow.id,auth.supervisor);
    assert.equal(detail.document.id,so.id);
    assert.equal((await send(base+'follow-ups/'+follow.id,auth.other)).status,404);
  });

  await t.test('顺序会签、逾期提醒防重、代理未生效及撤销均被拦截',async()=>{
    const start=base+'follow-ups/'+follow.id+'/submit';
    const plan=input({revision:follow.revision,note:'虚构两阶段确认',stages:[
      {reviewerIds:[users.quality.id,users.warehouse.id],dueOn:day(-1)},{reviewerIds:[users.purchase.id],dueOn:day(1)},
    ]});
    assert.equal((await send(start,auth.supervisor,{...plan,stages:[{reviewerIds:[users.supervisor.id],dueOn:today}]})).status,409);
    approval=await ok(start,auth.supervisor,plan);
    assert.deepEqual(await ok(start,auth.supervisor,plan),approval);
    const row=(await ok(base+'follow-ups/'+follow.id,auth.supervisor)).requests[0];
    const step=name=>row.steps.find(item=>item.reviewerId===users[name].id);
    const path=base+'approvals/'+approval.id;
    const decide=(name,who)=>send(path+'/decide',auth[who],input({revision:approval.revision,stepId:step(name).id,approve:true,note:'虚构确认结论'}));
    assert.equal((await decide('purchase','purchase')).status,409);
    assert.equal((await decide('quality','supervisor')).status,403);
    await ok(path+'/remind',auth.supervisor,action(approval));
    await ok(path+'/remind',auth.supervisor,action(approval));
    const notices=await ok(base+'inbox',auth.supervisor);
    assert.equal(notices.length,2);
    await ok(base+'inbox/'+notices[0].id+'/read',auth.supervisor,input({}));
    assert.equal((await ok(base+'inbox',auth.supervisor)).filter(n=>n.readAt).length,1);
    assert.equal((await ok(base+'inbox',auth.other)).length,0);

    const delegation=fields=>input({revision:approval.revision,stepId:step('quality').id,delegateId:users.finance.id,startsOn:today,endsOn:today,...fields});
    assert.equal((await send(path+'/delegate',auth.quality,delegation({delegateId:users.warehouse.id}))).status,403);
    assert.equal((await send(path+'/delegate',auth.quality,delegation({startsOn:day(-2),endsOn:day(-1)}))).status,409);
    const future=await ok(path+'/delegate',auth.quality,delegation({startsOn:day(1),endsOn:day(2)}));
    assert.equal((await decide('quality','finance')).status,403);
    assert.equal((await send(base+'delegations/'+future.id+'/revoke',auth.finance,action(future))).status,403);
    const active=await ok(path+'/delegate',auth.quality,delegation({}));
    await ok(base+'delegations/'+active.id+'/revoke',auth.quality,action(active));
    assert.equal((await decide('quality','finance')).status,403);
    await ok(path+'/delegate',auth.quality,delegation({}));
    const votes=await Promise.all([decide('quality','finance'),decide('quality','finance')]);
    assert.deepEqual(votes.map(x=>x.status).sort(),[201,409]);
    approval=votes.find(x=>x.status===201).data;
    assert.equal((await decide('purchase','purchase')).status,409);
    approval=(await decide('warehouse','warehouse')).data;
    assert.equal(approval.status,'PENDING');
    approval=(await decide('purchase','purchase')).data;
    assert.equal(approval.status,'APPROVED');
    const final=await ok(base+'follow-ups/'+follow.id,auth.supervisor);
    const actual=final.requests[0].steps.find(item=>item.reviewerId===users.quality.id);
    assert.equal(actual.actedById,users.finance.id);
    assert.ok(actual.delegationId);
    assert.equal(final.status,'APPROVED');
    assert.equal((await db.businessDocument.findUniqueOrThrow({where:{id:so.id}})).status,so.status);
    await assert.rejects(db.oaApprovalStep.update({where:{id:actual.id},data:{note:'覆盖历史'}}));
  });
});
