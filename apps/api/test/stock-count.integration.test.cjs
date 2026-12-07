require('reflect-metadata');
const {test}=require('node:test'),assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto');
const {Test}=require('@nestjs/testing'),{AppModule,DatabaseService}=require('../src/app.module');
const {seedTestAccounts,assertTestDatabase}=require('../src/cli/seed-test'),{seedMasterFixtures}=require('../src/cli/seed-master'),{seedWorkflowFixtures}=require('../src/cli/seed-workflow');
test('R1-C盘点、调整、台账、提醒、待办和数量守恒',{skip:process.env.STOCK_COUNT_INTEGRATION!=='1'},async t=>{
 assertTestDatabase();const m=await Test.createTestingModule({imports:[AppModule]}).compile(),app=m.createNestApplication();await app.listen(0,'127.0.0.1');t.after(()=>app.close());const db=app.get(DatabaseService),url=await app.getUrl(),accounts=await seedTestAccounts(db);await seedMasterFixtures(db);await seedWorkflowFixtures(db);
 const key=()=>randomUUID(),base='/inventory/control',wf='/inventory/workflow';
 async function req(path,method='GET',body,auth,extra={}){const r=await fetch(url+path,{method,headers:{origin:process.env.APP_ORIGIN,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{}),...extra},body:body?JSON.stringify(body):undefined});return{status:r.status,data:await r.json(),cookie:r.headers.getSetCookie().map(x=>x.split(';')[0]).find(x=>x.startsWith('factoryos_sid='))};}
 async function login(n){const pre=await fetch(url+'/auth/csrf'),s=await pre.json(),r=await req('/auth/login','POST',{username:n,password:accounts.find(x=>x.username===n).password},{cookie:pre.headers.getSetCookie()[0].split(';')[0],csrfToken:s.csrfToken});assert.equal(r.status,201);return{cookie:r.cookie,csrfToken:r.data.csrfToken};}
 async function first(n){const s=await login(n),a=accounts.find(x=>x.username===n),pw=randomBytes(24).toString('hex');assert.equal((await req('/auth/password','POST',{currentPassword:a.password,newPassword:pw},s)).status,201);a.password=pw;return login(n);}
 const admin=await first('demo.admin'),worker=await first('demo.warehouse'),supervisor=await first('demo.supervisor'),quality=await first('demo.quality'),employee=await first('demo.employee');let period,warehouse,loc,dest,lot,customerLot,source,count;
 const team=(await db.user.findUnique({where:{username:'demo.warehouse'},include:{employee:true}})).employee.departmentId;
 async function ok(path,method,body,who=worker){const r=await req(path,method,body,who);assert.ok([200,201].includes(r.status),JSON.stringify(r.data));return r.data;}
 async function action(d,a,who=worker,k=key()){return req(`${wf}/documents/${d.id}/actions/${a}`,'POST',{requestKey:k,revision:d.revision,note:'虚构隔离核验操作'},who);}
 async function make(kind,quantity,extras={}){return ok(`${wf}/documents`,'POST',{requestKey:key(),sourceFactKey:key(),kind,periodId:period.id,businessDate:'2026-12-01',reason:'虚构库存验收单据',lines:[{lotId:lot.id,quantity,...(kind==='RECEIPT'?{toLocationId:loc.id,toQuality:'PENDING'}:{fromLocationId:loc.id,fromQuality:'RELEASED'}),...extras}]});}
 async function post(d,approver=supervisor,poster=worker){assert.equal((await action(d,'submit')).status,201);assert.equal((await action(d,'approve',approver)).status,201);const r=await action(d,'post',poster);assert.equal(r.status,201,JSON.stringify(r.data));return r.data;}
 async function newCount(extra={}){return ok(`${base}/counts`,'POST',{requestKey:key(),warehouseId:warehouse.id,locationId:loc.id,lotId:lot.id,periodId:period.id,businessDate:'2026-12-02',reason:'虚构实物盘点验收',...extra});}
 async function ca(c,a,who=worker,k=key()){return req(`${base}/counts/${c.id}/${a}`,'POST',{requestKey:k,revision:c.revision,note:'虚构盘点验收操作'},who);}
 async function enter(c,amount){const d=await ok(`${base}/counts/${c.id}`,'GET');const lines=d.lines.map(x=>({id:x.id,countedQuantity:x.quality==='RELEASED'?amount:x.snapshotQuantity,note:'虚构实盘记录'}));return ok(`${base}/counts/${c.id}`,'PATCH',{requestKey:key(),revision:c.revision,lines});}
 async function b(l=lot,x=loc,q='RELEASED'){return db.stockBalance.findUniqueOrThrow({where:{lotId_locationId_quality:{lotId:l.id,locationId:x.id,quality:q}}});}
 await t.test('隔离准备、身份、CSRF及公司料收10发3余7',async()=>{
  assert.equal((await req(`${base}/counts`)).status,401);assert.equal((await req(`${base}/counts`,'GET',undefined,employee)).status,403);
  period=await ok(`${wf}/periods`,'POST',{requestKey:key(),month:'2026-12'},admin);
  warehouse=await ok('/inventory/warehouses','POST',{requestKey:key(),code:'CNT-WH',name:'虚构盘点仓',kind:'RAW',departmentId:team,active:true});
  const w2=await ok('/inventory/warehouses','POST',{requestKey:key(),code:'CNT-WH2',name:'虚构调拨仓',kind:'RAW',departmentId:team,active:true});
  loc=await ok('/inventory/locations','POST',{requestKey:key(),warehouseId:warehouse.id,code:'A-01',name:'虚构盘点库位',active:true});dest=await ok('/inventory/locations','POST',{requestKey:key(),warehouseId:w2.id,code:'B-01',name:'虚构调拨库位',active:true});
  const pv=await db.productVersion.findFirst({where:{product:{sku:'DEMO-P003'}}});lot=await ok(`${wf}/lots`,'POST',{requestKey:key(),code:'COUNT-LOT',productVersionId:pv.id,quantityScale:0});
  const cust=await db.customer.findUnique({where:{code:'DEMO-C001'}});customerLot=await ok(`${wf}/lots`,'POST',{requestKey:key(),code:'COUNT-CUSTOMER',productVersionId:pv.id,customerId:cust.id,quantityScale:0});source=await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}});
  assert.equal((await req(`${base}/counts`,'POST',{},worker,{'x-csrf-token':'wrong'})).status,403);
  await post(await make('RECEIPT','10'));await post(await make('QUALITY','10',{fromQuality:'PENDING',toLocationId:loc.id,toQuality:'RELEASED'}),quality,quality);await post(await make('CONSUME','3'));assert.equal((await b()).onHand.toString(),'7');
 });
 await t.test('快照、范围锁、重叠禁止、并发领料阻止及取消解锁',async()=>{
  count=await newCount();const detail=await ok(`${base}/counts/${count.id}`,'GET');assert.equal(detail.lines.find(x=>x.quality==='RELEASED').snapshotQuantity,'7.000000');
  const entry=detail.lines.find(x=>x.quality==='RELEASED');assert.equal((await req(`${base}/counts/${count.id}`,'PATCH',{requestKey:key(),revision:1,lines:[{id:entry.id,countedQuantity:'1.5',note:'整数单位拒绝小数'}]},worker)).status,409);assert.equal((await req(`${base}/counts/${count.id}`,'PATCH',{requestKey:key(),revision:1,lines:[{id:entry.id,countedQuantity:'-1',note:'负实盘量拒绝'}]},worker)).status,400);
  const outside=await make('RECEIPT','1',{toLocationId:dest.id});await post(outside);const reversed=await ok(`${wf}/documents/${outside.id}/reverse`,'POST',{requestKey:key(),businessDate:'2026-12-02',periodId:period.id,reason:'范围外虚构入库回退'});await post(reversed);
  assert.equal((await req(`${base}/counts`,'POST',{requestKey:key(),warehouseId:warehouse.id,periodId:period.id,businessDate:'2026-12-02',reason:'虚构重叠任务'},worker)).status,409);
  const issue=await make('CONSUME','1');await action(issue,'submit');await action(issue,'approve',supervisor);assert.equal((await action(issue,'post')).status,409);assert.equal((await b()).onHand.toString(),'7');
  assert.equal((await req(`${wf}/reservations`,'POST',{requestKey:key(),balanceId:(await b()).id,sourceDocumentId:source.id,quantity:'1',note:'盘点冻结时预留'},worker)).status,409);
  await assert.rejects(()=>db.$executeRaw`UPDATE "InventoryCountLine" SET "snapshotQuantity"=99 WHERE "countId"=${count.id}`);assert.equal((await ca(count,'submit')).status,409);assert.equal((await ca(count,'cancel')).status,201);
 });
 await t.test('盘盈、审批分离、待办通知、同键幂等、调整流水',async()=>{
  count=await enter(await newCount(),'9');const k=key();assert.equal((await ca(count,'submit',worker,k)).status,201);assert.equal((await ca(count,'submit',worker,k)).status,201);
  assert.equal((await ca(count,'approve',worker)).status,403);const inbox=await ok(`${base}/inbox`,'GET',undefined,supervisor);assert.ok(inbox.counts.some(x=>x.id===count.id));assert.ok(inbox.notices.some(x=>x.countId===count.id));
  const notice=inbox.notices.find(x=>x.countId===count.id);assert.equal((await req(`${base}/notices/${notice.id}/read`,'POST',{requestKey:key()},worker)).status,404);await ok(`${base}/notices/${notice.id}/read`,'POST',{requestKey:key()},supervisor);
  const approved=(await ca(count,'approve',supervisor));assert.equal(approved.status,201,JSON.stringify(approved.data));count=approved.data;assert.equal((await b()).onHand.toString(),'7');
  assert.equal((await req(`${wf}/documents/${count.adjustmentId}/actions/post`,'POST',{requestKey:key(),revision:1,note:'不得绕开盘点入口'},worker)).status,409);
  const pk=key();assert.equal((await ca(count,'post',worker,pk)).status,201);assert.equal((await ca(count,'post',worker,pk)).status,201);assert.equal((await ca(count,'post')).status,201);assert.equal((await b()).onHand.toString(),'9');assert.equal(await db.stockMovement.count({where:{line:{documentId:count.adjustmentId}}}),1);
  await assert.rejects(()=>db.$executeRaw`UPDATE "InventoryCountLine" SET "countedQuantity"=20 WHERE "countId"=${count.id}`);assert.equal((await ca(count,'cancel')).status,409);
 });
 await t.test('盘亏、退回修改保留提交快照、再提交',async()=>{
  let c=await enter(await newCount(),'8');await ca(c,'submit');const r=await ca(c,'return',supervisor);assert.equal(r.status,201);c=await enter(r.data,'6');await ca(c,'submit');assert.equal((await ok(`${base}/counts/${c.id}`,'GET')).submissions.length,2);assert.equal((await ca(c,'approve',supervisor)).status,201);assert.equal((await ca(c,'post')).status,201);assert.equal((await b()).onHand.toString(),'6');
 });
 await t.test('客户来料盘盈权属不变，两仓调拨守恒',async()=>{
  const d=await make('RECEIPT','4',{lotId:customerLot.id});await post(d);await post(await make('QUALITY','4',{lotId:customerLot.id,fromQuality:'PENDING',toLocationId:loc.id,toQuality:'RELEASED'}),quality,quality);
  let c=await enter(await newCount({lotId:customerLot.id}),'5');await ca(c,'submit');await ca(c,'approve',supervisor);assert.equal((await ca(c,'post')).status,201);assert.equal((await b(customerLot)).onHand.toString(),'5');assert.equal((await db.lot.findUnique({where:{id:customerLot.id}})).ownerId,customerLot.ownerId);
  const move=await make('MOVE','2',{toLocationId:dest.id,toQuality:'RELEASED'});await post(move);assert.equal((await b()).onHand.toString(),'4');assert.equal((await b(lot,dest)).onHand.toString(),'2');assert.equal(await db.stockMovement.count({where:{line:{documentId:move.id}}}),2);
 });
 await t.test('并发争抢只成功一次且重复过账不重复扣减',async()=>{
  const a=await make('CONSUME','3'),bdoc=await make('CONSUME','3');for(const d of[a,bdoc]){await action(d,'submit');await action(d,'approve',supervisor);}const result=await Promise.all([action(a,'post'),action(bdoc,'post')]);assert.deepEqual(result.map(x=>x.status).sort(),[201,409]);assert.equal((await b()).onHand.toString(),'1');const winner=result[0].status===201?a:bdoc;assert.equal((await action(winner,'post')).status,201);assert.equal((await b()).onHand.toString(),'1');
 });
 await t.test('冻结、预留量不足阻止差异提交且可取消重盘',async()=>{
  const hold=await ok(`${wf}/reservations`,'POST',{requestKey:key(),balanceId:(await b()).id,sourceDocumentId:source.id,quantity:'1',note:'虚构盘亏预留保护'});let c=await enter(await newCount(),'0');assert.equal((await ca(c,'submit')).status,409);assert.equal((await ca(c,'cancel')).status,201);await ok(`${wf}/reservations/${hold.id}/release`,'POST',{requestKey:key(),revision:1,quantity:'1',note:'虚构释放盘点占用'});
  await post(await make('QUALITY','1',{toLocationId:loc.id,toQuality:'BLOCKED'}));assert.equal((await b(lot,loc,'BLOCKED')).onHand.toString(),'1');const bad=await make('CONSUME','1');await action(bad,'submit');await action(bad,'approve',supervisor);assert.equal((await action(bad,'post')).status,409);
 });
 await t.test('安全库存按权属独立，台账分页、导出、流水来源',async()=>{
  await ok(`${base}/safety`,'POST',{requestKey:key(),balanceId:(await b()).id,minimum:'2',revision:0});const rules=await ok(`${base}/safety`,'GET');assert.ok(rules.some(x=>x.alert&&x.available==='0.000000'));const ledger=await ok(`${base}/ledger?lotId=${lot.id}&pageSize=2`,'GET');assert.equal(ledger.items.length,2);assert.ok(ledger.items[0].line.document.businessDate);const exported=await ok(`${base}/export?lotId=${lot.id}`,'GET');assert.ok(exported.total>2);assert.equal((await req(`${base}/export`,'GET',undefined,supervisor)).status,403);
 });
 await t.test('跨部门查询、导出、审核及禁用账号拒绝',async()=>{
  const u=await db.user.findUnique({where:{username:'demo.other'}}),role=await db.role.findUnique({where:{code:'WAREHOUSE'}});await db.userRole.create({data:{userId:u.id,roleId:role.id}});const other=await first('demo.other');assert.equal((await req(`${base}/counts/${count.id}`,'GET',undefined,other)).status,404);assert.equal((await ok(`${base}/export`,'GET',undefined,other)).items.length,0);assert.equal((await req(`${base}/counts/${count.id}/approve`,'POST',{requestKey:key(),revision:count.revision,note:'虚构跨部门审批'},other)).status,403);
  const row=await db.user.findUnique({where:{username:'demo.warehouse'}});await db.user.update({where:{id:row.id},data:{enabled:false}});assert.equal((await req(`${base}/ledger`,'GET',undefined,worker)).status,401);await db.user.update({where:{id:row.id},data:{enabled:true}});
 });
 await t.test('全桶流水重建与余额、预留一致；旧工单和产品历史保留',async()=>{
  const r=await ok(`${base}/reconcile`,'GET');assert.equal(r.consistent,true);assert.equal(r.mode,'READ_ONLY_REBUILD');assert.ok(r.checked>=5);assert.equal((await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}})).approvedGood.toString(),'0');assert.ok(await db.auditLog.count({where:{action:'inventory.count.post'}})>0);await assert.rejects(()=>db.$executeRaw`DELETE FROM "InventoryCountSubmission"`);
 });
 await t.test('零差异盘点不伪造流水、Outbox失败整体回滚',async()=>{
  let c=await newCount();const d=await ok(`${base}/counts/${c.id}`,'GET');c=await ok(`${base}/counts/${c.id}`,'PATCH',{requestKey:key(),revision:c.revision,lines:d.lines.map(x=>({id:x.id,countedQuantity:x.snapshotQuantity.split('.')[0],note:'零差异实盘'}))});await ca(c,'submit');await ca(c,'approve',supervisor);const before=await db.stockMovement.count();assert.equal((await ca(c,'post')).status,201);assert.equal(await db.stockMovement.count(),before);
  c=await enter(await newCount(),'2');await ca(c,'submit');await ca(c,'approve',supervisor);
  await db.$executeRawUnsafe(`CREATE FUNCTION count_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."eventType"='inventory.count.posted' THEN RAISE EXCEPTION 'test rollback'; END IF; RETURN NEW; END $$`);await db.$executeRawUnsafe(`CREATE TRIGGER count_test_failure BEFORE INSERT ON "InventoryOutbox" FOR EACH ROW EXECUTE FUNCTION count_test_failure()`);
  const prev=(await b()).onHand.toString();try{assert.equal((await ca(c,'post')).status,409);assert.equal((await b()).onHand.toString(),prev);assert.equal((await ok(`${base}/counts/${c.id}`,'GET')).status,'APPROVED');}finally{await db.$executeRawUnsafe(`DROP TRIGGER count_test_failure ON "InventoryOutbox"`);await db.$executeRawUnsafe(`DROP FUNCTION count_test_failure()`);}assert.equal((await ca(c,'post')).status,201);
 });
 await t.test('实盘录入人不可兼审核；撤销部门范围后通知与台账不泄漏',async()=>{
  let c=await newCount();const d=await ok(`${base}/counts/${c.id}`,'GET');c=await ok(`${base}/counts/${c.id}`,'PATCH',{requestKey:key(),revision:c.revision,lines:d.lines.map(x=>({id:x.id,countedQuantity:x.snapshotQuantity.split('.')[0],note:'管理员作为实盘录入人'}))},admin);await ca(c,'submit');assert.equal((await ca(c,'approve',admin)).status,403);assert.equal((await ca(c,'approve',supervisor)).status,201);assert.equal((await ca(c,'post')).status,201);
  const u=await db.user.findUnique({where:{username:'demo.supervisor'}}),other=await db.user.findUnique({where:{username:'demo.other'},include:{employee:true}}),inbox=await ok(`${base}/inbox`,'GET',undefined,supervisor),notice=inbox.notices.find(x=>x.countId===c.id);assert.ok(notice);
  await db.employee.update({where:{id:u.employeeId},data:{departmentId:other.employee.departmentId}});try{assert.equal((await ok(`${base}/inbox`,'GET',undefined,supervisor)).notices.length,0);assert.equal((await req(`${base}/notices/${notice.id}/read`,'POST',{requestKey:key()},supervisor)).status,404);assert.equal((await req(`${base}/counts/${c.id}`,'GET',undefined,supervisor)).status,404);}finally{await db.employee.update({where:{id:u.employeeId},data:{departmentId:team}});}
  let ownScope=await ok(`${base}/counts`,'POST',{requestKey:key(),warehouseId:warehouse.id,locationId:loc.id,lotId:lot.id,periodId:period.id,businessDate:'2026-12-02',reason:'管理员发起用于本人范围核验'},admin);ownScope=await enter(ownScope,'2');await ca(ownScope,'submit');await ca(ownScope,'approve',supervisor);await ca(ownScope,'post');const role=await db.role.findUnique({where:{code:'WAREHOUSE'}}),grant={roleId_permissionCode:{roleId:role.id,permissionCode:'inventory.read'}};await db.rolePermission.update({where:grant,data:{scopeOverride:'SELF'}});try{assert.equal((await req(`${base}/counts/${ownScope.id}`,'GET',undefined,worker)).status,404);assert.equal((await ok(`${base}/counts`,'GET')).items.some(x=>x.id===ownScope.id),false);assert.equal((await ok(`${base}/inbox`,'GET')).notices.some(x=>x.countId===ownScope.id),false);}finally{await db.rolePermission.update({where:grant,data:{scopeOverride:'DEPARTMENT'}});}
  const totals=await db.$queryRaw`SELECT o.kind,sum(b."onHand")::text n FROM "StockBalance" b JOIN "Lot" l ON l.id=b."lotId" JOIN "StockOwner" o ON o.id=l."ownerId" GROUP BY o.kind`;assert.equal(totals.find(x=>x.kind==='COMPANY').n,'5.000000');assert.equal(totals.find(x=>x.kind==='CUSTOMER').n,'5.000000');
  const bucket=await b();await assert.rejects(()=>db.stockBalance.update({where:{id:bucket.id},data:{onHand:99}}));assert.equal((await ok(`${base}/reconcile`,'GET')).consistent,true);
 });
});
