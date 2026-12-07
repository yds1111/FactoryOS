require('reflect-metadata');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {Test}=require('@nestjs/testing');
const {AppModule,DatabaseService}=require('../src/app.module');
const {seedTestAccounts,assertTestDatabase}=require('../src/cli/seed-test');
const {seedMasterFixtures}=require('../src/cli/seed-master');
const {seedWorkflowFixtures}=require('../src/cli/seed-workflow');
test('R1-B库存单据、过账和占用完整流程',{skip:process.env.STOCK_WORKFLOW_INTEGRATION!=='1'},async t=>{
 assertTestDatabase();const module=await Test.createTestingModule({imports:[AppModule]}).compile(),app=module.createNestApplication();await app.listen(0,'127.0.0.1');t.after(()=>app.close());
 const db=app.get(DatabaseService),url=await app.getUrl(),accounts=await seedTestAccounts(db);await seedMasterFixtures(db);await seedWorkflowFixtures(db);
 const info=n=>accounts.find(a=>a.username===n);
 async function request(path,method='GET',body,auth,extra={}){const r=await fetch(url+path,{method,headers:{origin:process.env.APP_ORIGIN,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{}),...extra},body:body?JSON.stringify(body):undefined});return{status:r.status,data:await r.json(),cookie:r.headers.getSetCookie().map(c=>c.split(';')[0]).find(c=>c.startsWith('factoryos_sid='))};}
 async function login(n){const pre=await fetch(url+'/auth/csrf'),data=await pre.json();const r=await request('/auth/login','POST',{username:n,password:info(n).password},{cookie:pre.headers.getSetCookie()[0].split(';')[0],csrfToken:data.csrfToken});assert.equal(r.status,201);return{cookie:r.cookie,csrfToken:r.data.csrfToken};}
 async function first(n){const s=await login(n),password=randomBytes(24).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:info(n).password,newPassword:password},s)).status,201);info(n).password=password;return login(n);}
 const admin=await first('demo.admin'),worker=await first('demo.warehouse'),supervisor=await first('demo.supervisor'),quality=await first('demo.quality'),employee=await first('demo.employee');
 const team=(await db.user.findUnique({where:{username:'demo.warehouse'},include:{employee:true}})).employee.departmentId;
 const base='/inventory/workflow';let period,lot,loc,dest,receipt,issue,freezeDoc;
 const key=()=>randomUUID();
 async function action(d,a,who=worker,requestKey=key()){return request(`${base}/documents/${d.id}/actions/${a}`,'POST',{requestKey,revision:d.revision,note:'虚构隔离流程核验'},who);}
 async function make(kind,qty,extras={},who=worker){const r=await request(`${base}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind,businessDate:'2026-11-01',periodId:period.id,reason:'虚构隔离测试单据',lines:[{lotId:lot.id,quantity:qty,...(kind==='RECEIPT'?{toLocationId:loc.id,toQuality:'PENDING'}:{fromLocationId:loc.id,fromQuality:'RELEASED'}),...extras}]},who);assert.equal(r.status,201,JSON.stringify(r.data));return r.data;}
 async function post(d,approver=supervisor,poster=worker){assert.equal((await action(d,'submit',worker)).status,201);assert.equal((await action(d,'approve',approver)).status,201);const r=await action(d,'post',poster);assert.equal(r.status,201,JSON.stringify(r.data));return r.data;}
 async function balance(qualityName='RELEASED',location=loc){return db.stockBalance.findUnique({where:{lotId_locationId_quality:{lotId:lot.id,locationId:location.id,quality:qualityName}}});}
 await t.test('基础准备、未登录、越权、来源和CSRF',async()=>{
  assert.equal((await request(`${base}/documents`)).status,401);assert.equal((await request(`${base}/documents`,'GET',undefined,employee)).status,403);
  let r=await request(`${base}/periods`,'POST',{requestKey:key(),month:'2026-11'},admin);assert.equal(r.status,201);period=r.data;
  r=await request('/inventory/warehouses','POST',{requestKey:key(),code:'WF-WH',name:'虚构单据仓',kind:'RAW',departmentId:team,active:true},worker);assert.equal(r.status,201);
  const warehouse=r.data;for(const code of ['A-01','B-01']){r=await request('/inventory/locations','POST',{requestKey:key(),code,name:'虚构库位'+code,warehouseId:warehouse.id,active:true},worker);assert.equal(r.status,201);if(!loc)loc=r.data;else dest=r.data;}
  const pv=await db.productVersion.findFirst({where:{product:{sku:'DEMO-P003'}}});r=await request(`${base}/lots`,'POST',{requestKey:key(),code:'WF-LOT',productVersionId:pv.id,quantityScale:0},worker);assert.equal(r.status,201);lot=r.data;
  assert.equal((await request(`${base}/documents`,'POST',{},worker,{'x-csrf-token':'invalid'})).status,403);
 });
 await t.test('收10待检→审批放行，流水与Outbox同事务且幂等',async()=>{
  receipt=await make('RECEIPT','10');assert.equal((await action(receipt,'post')).status,409);await post(receipt);
  let r=await request(`${base}/stock`,'GET',undefined,worker);assert.equal(r.status,200);assert.equal(r.data.items[0].available,'0');
  const release=await make('QUALITY','10',{fromQuality:'PENDING',toLocationId:loc.id,toQuality:'RELEASED'});await post(release,quality,quality);
  assert.equal((await balance()).onHand.toString(),'10');const token=key();assert.equal((await action(release,'post',quality,token)).status,201);assert.equal((await action(release,'post',quality,token)).status,201);
  assert.equal(await db.inventoryOutbox.count({where:{documentId:release.id}}),1);
 });
 await t.test('出3余7，重复提交及历史快照不可改',async()=>{
  issue=await make('CONSUME','3');const token=key();const results=await Promise.all([action(issue,'submit',worker,token),action(issue,'submit',worker,token)]);assert.ok(results.every(r=>r.status===201));assert.equal(await db.inventorySubmission.count({where:{documentId:issue.id}}),1);
  assert.equal((await action(issue,'approve',supervisor)).status,201);const pkey=key();await Promise.all([action(issue,'post',worker,pkey),action(issue,'post',worker,pkey)]);assert.equal((await balance()).onHand.toString(),'7');
  assert.equal((await request(`${base}/documents/${issue.id}/actions/post`,'POST',{requestKey:pkey,revision:issue.revision,note:'同键故意更换内容'},worker)).status,409);
  const d=await request(`${base}/documents/${issue.id}`,'GET',undefined,worker);assert.equal(d.data.submissions.length,1);assert.ok(d.data.history.length>=3);
  assert.equal((await request(`${base}/documents/${issue.id}`,'PATCH',{requestKey:key(),revision:1},worker)).status,400);
 });
 await t.test('制单不可自审、退回修改再提交及取消',async()=>{
  const d=await make('RECEIPT','1',{},admin);assert.equal((await action(d,'submit',admin)).status,201);assert.equal((await action(d,'approve',admin)).status,403);assert.equal((await action(d,'return',supervisor)).status,201);
  const updated=(await request(`${base}/documents/${d.id}`,'GET',undefined,admin)).data;assert.equal(updated.status,'DRAFT');assert.equal(updated.revision,2);
  const edited=await request(`${base}/documents/${d.id}`,'PATCH',{requestKey:key(),revision:2,sourceFactKey:updated.sourceFactKey,kind:'RECEIPT',businessDate:'2026-11-01',periodId:period.id,reason:'虚构退回后修改数量',lines:[{lotId:lot.id,toLocationId:loc.id,toQuality:'PENDING',quantity:'2'}]},admin);assert.equal(edited.status,200);assert.equal(edited.data.revision,3);assert.equal((await action(edited.data,'submit',admin)).status,201);assert.equal(await db.inventorySubmission.count({where:{documentId:d.id}}),2);assert.equal((await action(edited.data,'approve',supervisor)).status,201);assert.equal((await action(edited.data,'cancel',admin)).status,201);assert.equal((await action(edited.data,'submit',admin)).status,409);
 });
 await t.test('并发争抢仅一笔成功，失败无流水和Outbox',async()=>{
  const a=await make('CONSUME','5'),b=await make('CONSUME','5');for(const d of[a,b]){await action(d,'submit');await action(d,'approve',supervisor);}
  const results=await Promise.all([action(a,'post'),action(b,'post')]);assert.equal(results.filter(r=>r.status===201).length,1);assert.equal(results.filter(r=>r.status===409).length,1);assert.equal((await balance()).onHand.toString(),'2');
  const failed=results[0].status===409?a:b;assert.equal(await db.stockMovement.count({where:{line:{documentId:failed.id}}}),0);assert.equal(await db.inventoryOutbox.count({where:{documentId:failed.id}}),0);
 });
 await t.test('预留、释放、预留耗用及重复释放不超扣',async()=>{
  const b=await balance(),source=await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}});
  const reserve=await request(`${base}/reservations`,'POST',{requestKey:key(),balanceId:b.id,sourceDocumentId:source.id,quantity:'2',note:'虚构需求预留'},worker);assert.equal(reserve.status,201,JSON.stringify(reserve.data));const r=reserve.data;
  const k=key(),body={requestKey:k,revision:1,quantity:'1',note:'虚构需求部分释放'};assert.equal((await request(`${base}/reservations/${r.id}/release`,'POST',body,worker)).status,201);assert.equal((await request(`${base}/reservations/${r.id}/release`,'POST',body,worker)).status,201);assert.equal((await balance()).reserved.toString(),'1');
  const d=await request(`${base}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind:'CONSUME',businessDate:'2026-11-01',periodId:period.id,sourceDocumentId:source.id,reason:'虚构预留耗用',lines:[{lotId:lot.id,fromLocationId:loc.id,fromQuality:'RELEASED',quantity:'1',reservationId:r.id}]},worker);assert.equal(d.status,201);await post(d.data);assert.equal((await balance()).onHand.toString(),'1');assert.equal((await balance()).reserved.toString(),'0');assert.equal((await db.stockReservation.findUnique({where:{id:r.id}})).consumedQuantity.toString(),'1');
 });
 await t.test('冻结同时释放剩余占用，普通出库禁止未放行',async()=>{
  const b=await balance(),source=await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}});assert.equal((await request(`${base}/reservations`,'POST',{requestKey:key(),balanceId:b.id,sourceDocumentId:source.id,quantity:'1',note:'冻结前虚构预留'},worker)).status,201);
  const freeze=await make('QUALITY','1',{toLocationId:loc.id,toQuality:'BLOCKED'});freezeDoc=freeze;await post(freeze);assert.equal((await balance()).reserved.toString(),'0');assert.equal((await balance('BLOCKED')).onHand.toString(),'1');
  const bad=await request(`${base}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind:'CONSUME',businessDate:'2026-11-01',periodId:period.id,reason:'尝试冻结库存普通出库',lines:[{lotId:lot.id,fromLocationId:loc.id,fromQuality:'BLOCKED',quantity:'1'}]},worker);assert.equal(bad.status,409);
 });
 await t.test('反向调整保留历史；已耗库存原入库冲销失败',async()=>{
  let r=await request(`${base}/documents/${issue.id}/reverse`,'POST',{requestKey:key(),businessDate:'2026-11-02',periodId:period.id,reason:'虚构整单反向更正'},worker);assert.equal(r.status,201);await post(r.data);assert.equal((await balance()).onHand.toString(),'3');assert.equal((await request(`${base}/documents/${issue.id}`,'GET',undefined,worker)).data.status,'POSTED');
  r=await request(`${base}/documents/${receipt.id}/reverse`,'POST',{requestKey:key(),businessDate:'2026-11-02',periodId:period.id,reason:'虚构不足量冲销测试'},worker);assert.equal(r.status,201);await action(r.data,'submit');await action(r.data,'approve',supervisor);assert.equal((await action(r.data,'post')).status,409);
 });
 await t.test('调拨成对守恒、跨部门越权及禁用账号',async()=>{
  const d=await make('MOVE','2',{toLocationId:dest.id,toQuality:'RELEASED'});await post(d);assert.equal((await balance()).onHand.toString(),'1');assert.equal((await balance('RELEASED',dest)).onHand.toString(),'2');assert.equal(await db.stockMovement.count({where:{line:{documentId:d.id}}}),2);
  const u=await db.user.findUnique({where:{username:'demo.other'}}),role=await db.role.findUnique({where:{code:'WAREHOUSE'}});await db.userRole.create({data:{userId:u.id,roleId:role.id}});const other=await first('demo.other');assert.equal((await request(`${base}/documents/${d.id}`,'GET',undefined,other)).status,404);
  const workerRow=await db.user.findUnique({where:{username:'demo.warehouse'}});await db.user.update({where:{id:workerRow.id},data:{enabled:false}});assert.equal((await request(`${base}/stock`,'GET',undefined,worker)).status,401);assert.equal((await action(d,'post')).status,401);await db.user.update({where:{id:workerRow.id},data:{enabled:true}});
 });
 await t.test('核对不可变流水、预留事件、Outbox及旧工单不变',async()=>{
  const diffs=await db.$queryRaw`SELECT b.id FROM "StockBalance" b WHERE b."onHand"<>COALESCE((SELECT sum(CASE m.direction WHEN 'IN' THEN m.quantity ELSE -m.quantity END) FROM "StockMovement" m WHERE m."balanceId"=b.id),0)`;assert.equal(diffs.length,0);
  const event=await db.inventoryOutbox.findFirst();await assert.rejects(()=>db.inventoryOutbox.delete({where:{id:event.id}}));assert.equal((await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}})).approvedGood.toString(),'0');
 });
 await t.test('客户来料接口禁止跨客户关联；来源选择不含金额',async()=>{
  const a=await db.customer.findUnique({where:{code:'DEMO-C001'}}),adminUser=await db.user.findUnique({where:{username:'demo.admin'}}),u=await db.user.findUnique({where:{username:'demo.warehouse'}});
  const b=await db.customer.create({data:{code:'WF-CUSTOMER-B',name:'虚构客户乙',contact:'虚构联系人',phone:'TEST-NOT-A-PHONE',address:'虚构地址',paymentTerms:'虚构条件',departmentId:team,createdById:adminUser.id}});
  const order=await db.businessDocument.create({data:{code:'WF-ORDER-B',kind:'SALES_ORDER',title:'虚构客户乙订单',customerId:b.id,productionMode:'MTO',departmentId:team,createdById:adminUser.id,responsibleId:u.employeeId,dueDate:new Date('2026-12-31')}});
  const v=await db.productVersion.findFirst({where:{product:{sku:'DEMO-P003'}}});const l=await request(`${base}/lots`,'POST',{requestKey:key(),code:'WF-CUSTOMER-A-LOT',productVersionId:v.id,customerId:a.id,quantityScale:0},worker);assert.equal(l.status,201);
  const bad=await request(`${base}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind:'CONSUME',businessDate:'2026-11-01',periodId:period.id,sourceDocumentId:order.id,reason:'跨客户来料隔离测试',lines:[{lotId:l.data.id,fromLocationId:loc.id,fromQuality:'RELEASED',quantity:'1'}]},worker);assert.equal(bad.status,409);
  const opts=await request(`${base}/options`,'GET',undefined,worker);assert.ok(opts.data.sources.some(s=>s.id===order.id));assert.equal(JSON.stringify(opts.data.sources).includes('totalAmount'),false);
 });
 await t.test('Outbox写入失败时流水、余额、状态及成功审计全部回滚',async()=>{
  const b=await balance(),source=await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}});const hold=await request(`${base}/reservations`,'POST',{requestKey:key(),balanceId:b.id,sourceDocumentId:source.id,quantity:'1',note:'失败回滚的虚构预留'},worker);assert.equal(hold.status,201);
  const made=await request(`${base}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind:'CONSUME',businessDate:'2026-11-01',periodId:period.id,sourceDocumentId:source.id,reason:'预留耗用与事件失败整体回滚',lines:[{lotId:lot.id,fromLocationId:loc.id,fromQuality:'RELEASED',quantity:'1',reservationId:hold.data.id}]},worker);assert.equal(made.status,201);const d=made.data;await action(d,'submit');await action(d,'approve',supervisor);const before=(await balance()).onHand.toString();
  await db.$executeRawUnsafe(`CREATE FUNCTION test_reject_inventory_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated test failure'; END $$`);
  await db.$executeRawUnsafe(`CREATE TRIGGER test_reject_inventory_outbox BEFORE INSERT ON "InventoryOutbox" FOR EACH ROW EXECUTE FUNCTION test_reject_inventory_outbox()`);
  try{assert.equal((await action(d,'post')).status,409);assert.equal((await balance()).onHand.toString(),before);assert.equal((await balance()).reserved.toString(),'1');assert.equal((await db.stockReservation.findUnique({where:{id:hold.data.id}})).consumedQuantity.toString(),'0');assert.equal(await db.reservationEvent.count({where:{reservationId:hold.data.id,kind:'CONSUME'}}),0);assert.equal((await db.inventoryDocument.findUnique({where:{id:d.id}})).status,'APPROVED');assert.equal(await db.stockMovement.count({where:{line:{documentId:d.id}}}),0);assert.equal(await db.auditLog.count({where:{targetId:d.id,action:'inventory.posted'}}),0);}finally{await db.$executeRawUnsafe(`DROP TRIGGER test_reject_inventory_outbox ON "InventoryOutbox"`);await db.$executeRawUnsafe(`DROP FUNCTION test_reject_inventory_outbox()`);}
 });
 await t.test('取消未过账批准单需审核权；冻结不能被反向单绕过',async()=>{
  const d=await make('RECEIPT','1');await action(d,'submit');await action(d,'approve',supervisor);assert.equal((await action(d,'cancel',worker)).status,403);assert.equal((await action(d,'cancel',admin)).status,201);assert.equal((await action(d,'post')).status,409);
  const r=await request(`${base}/documents/${freezeDoc.id}/reverse`,'POST',{requestKey:key(),businessDate:'2026-11-02',periodId:period.id,reason:'冻结反向放行权限检查'},worker);assert.equal(r.status,201);await action(r.data,'submit');assert.equal((await action(r.data,'approve',supervisor)).status,403);assert.equal((await action(r.data,'approve',quality)).status,201);assert.equal((await action(r.data,'post',worker)).status,403);assert.equal((await action(r.data,'post',admin)).status,201);
 });
 await t.test('原来源事实键兼容、同事实不同请求防重和非法日期拒绝',async()=>{
  const body={requestKey:key(),sourceFactKey:'LEGACY:CONTROLLED-RECEIPT',kind:'RECEIPT',businessDate:'2026-11-01',periodId:period.id,reason:'兼容旧事实键虚构草稿',lines:[{lotId:lot.id,toLocationId:loc.id,toQuality:'PENDING',quantity:'1'}]};
  const r=await request(`${base}/documents`,'POST',body,worker);assert.equal(r.status,201);assert.equal((await request(`${base}/documents`,'POST',{...body,requestKey:key()},worker)).status,409);
  assert.equal((await request(`${base}/documents/${issue.id}/reverse`,'POST',{requestKey:key(),businessDate:'2026-02-31',periodId:period.id,reason:'拒绝非法公历日期'},worker)).status,400);
 });
});
