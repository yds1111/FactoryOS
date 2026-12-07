require('reflect-metadata');
const { test }=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {Test}=require('@nestjs/testing');
const {AppModule,DatabaseService}=require('../src/app.module');
const {InventoryService}=require('../src/inventory/inventory.service');
const {seedTestAccounts,assertTestDatabase}=require('../src/cli/seed-test');
const {seedMasterFixtures}=require('../src/cli/seed-master');
const {seedWorkflowFixtures}=require('../src/cli/seed-workflow');
const {digest}=require('../src/iam/password');
const {userInclude}=require('../src/iam/policy');
const {positiveQuantity}=require('../src/inventory/validation');

test('R1-A库存核心真实PostgreSQL与权限', {skip:process.env.INVENTORY_INTEGRATION!=='1'}, async t=>{
 assertTestDatabase();
 const module=await Test.createTestingModule({imports:[AppModule]}).compile(),app=module.createNestApplication();
 await app.listen(0,'127.0.0.1'); t.after(()=>app.close());
 const db=app.get(DatabaseService),inventory=app.get(InventoryService),url=await app.getUrl();
 const accounts=await seedTestAccounts(db);await seedMasterFixtures(db);await seedWorkflowFixtures(db);
 const info=name=>accounts.find(a=>a.username===name);
 async function request(path,method='GET',body,auth,headers={}){
   const r=await fetch(url+path,{method,headers:{origin:process.env.APP_ORIGIN,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{}),...headers},body:body?JSON.stringify(body):undefined});
   return {status:r.status,data:await r.json(),cookie:r.headers.getSetCookie().map(v=>v.split(';')[0]).find(v=>v.startsWith('factoryos_sid='))};
 }
 async function login(name){const p=await fetch(url+'/auth/csrf'),d=await p.json();const r=await request('/auth/login','POST',{username:name,password:info(name).password},{cookie:p.headers.getSetCookie()[0].split(';')[0],csrfToken:d.csrfToken});assert.equal(r.status,201);return {cookie:r.cookie,csrfToken:r.data.csrfToken};}
 async function first(name){const a=await login(name),password=randomBytes(24).toString('hex');assert.equal((await request('/auth/password','POST',{currentPassword:info(name).password,newPassword:password},a)).status,201);info(name).password=password;return login(name);}
 const admin=await first('demo.admin'),warehouseUser=await first('demo.warehouse'),employee=await first('demo.employee'),other=await first('demo.other');
 const adminRow=await db.user.findUnique({where:{username:'demo.admin'},include:userInclude}),employeeRow=await db.user.findUnique({where:{username:'demo.employee'},include:userInclude});
 const session=await db.session.findUnique({where:{tokenHash:digest(admin.cookie.split('=')[1])}});
 const req={principal:adminRow,sessionId:session.id,ip:'127.0.0.1'};
 const departmentId=employeeRow.employee.departmentId, otherDepartment=(await db.user.findUnique({where:{username:'demo.other'},include:userInclude})).employee.departmentId;
 const createWarehouse=async(code,dept=departmentId)=>{const r=await request('/inventory/warehouses','POST',{requestKey:randomUUID(),code,name:'虚构测试仓库'+code,kind:'RAW',departmentId:dept,active:true},admin);assert.equal(r.status,201,JSON.stringify(r.data));return r.data;};
 let warehouse,location,foreignWarehouse;
 await t.test('未登录、普通员工、CSRF、跨部门维护及分页',async()=>{
   assert.equal((await request('/inventory/warehouses')).status,401);
   assert.equal((await request('/inventory/warehouses','GET',undefined,employee)).status,403);
   assert.equal((await request('/inventory/warehouses','POST',{},admin,{'x-csrf-token':'incorrect'})).status,403);
   warehouse=await createWarehouse('R1-RAW');foreignWarehouse=await createWarehouse('R1-OTHER',otherDepartment);
   const mine=await request('/inventory/warehouses?pageSize=1','GET',undefined,warehouseUser);assert.equal(mine.status,200);assert.equal(mine.data.items.length,1);assert.equal(mine.data.total,1);
   assert.equal((await request(`/inventory/warehouses/${foreignWarehouse.id}`,'GET',undefined,warehouseUser)).status,404);
   assert.equal((await request('/inventory/warehouses','POST',{requestKey:randomUUID(),code:'BAD-DEP',name:'越权仓库',kind:'RAW',departmentId:otherDepartment,active:true},warehouseUser)).status,403);
   assert.equal((await request('/inventory/warehouses','GET',undefined,other)).status,403);
 });
 await t.test('新建幂等、同键异内容、编辑revision、库位详情与筛选',async()=>{
   const body={requestKey:randomUUID(),warehouseId:warehouse.id,code:'A-01',name:'虚构A区一号位',active:true};
   const results=await Promise.all([request('/inventory/locations','POST',body,warehouseUser),request('/inventory/locations','POST',body,warehouseUser)]);
   assert.ok(results.every(r=>r.status===201));assert.equal(results[0].data.id,results[1].data.id);location=results[0].data;
   assert.equal((await request('/inventory/locations','POST',{...body,name:'另一内容'},warehouseUser)).status,409);
   const edit={...body,requestKey:randomUUID(),revision:location.revision,name:'虚构更新库位'};
   const saved=await request(`/inventory/locations/${location.id}`,'PATCH',edit,warehouseUser);assert.equal(saved.status,200);location=saved.data;
   assert.equal((await request(`/inventory/locations/${location.id}`,'PATCH',{...edit,requestKey:randomUUID()},warehouseUser)).status,409);
   assert.equal((await request(`/inventory/locations/${location.id}`,'GET',undefined,warehouseUser)).data.name,'虚构更新库位');
   assert.equal((await request(`/inventory/locations?warehouseId=${warehouse.id}&q=A-01&active=true`,'GET',undefined,warehouseUser)).data.total,1);
   assert.equal((await request(`/inventory/locations?warehouseId=${foreignWarehouse.id}`,'GET',undefined,warehouseUser)).status,404);
 });
 const pv=await db.productVersion.findFirst({where:{product:{sku:'DEMO-P003'}}});
 const company=await db.stockOwner.create({data:{kind:'COMPANY'}}), customer=await db.customer.findUnique({where:{code:'DEMO-C001'}});
 const customerOwner=await db.stockOwner.create({data:{kind:'CUSTOMER',customerId:customer.id}});
 const lot=await db.lot.create({data:{code:'LOT-OWN',productVersionId:pv.id,ownerId:company.id,baseUnitCode:'EA',quantityScale:0}});
 const customerLot=await db.lot.create({data:{code:'LOT-CUSTOMER',productVersionId:pv.id,ownerId:customerOwner.id,baseUnitCode:'EA',quantityScale:0}});
 const balance=await db.stockBalance.create({data:{lotId:lot.id,locationId:location.id,quality:'RELEASED'}});
 const pending=await db.stockBalance.create({data:{lotId:lot.id,locationId:location.id,quality:'PENDING'}});
 const rejected=await db.stockBalance.create({data:{lotId:lot.id,locationId:location.id,quality:'REJECTED'}});
 const customerBalance=await db.stockBalance.create({data:{lotId:customerLot.id,locationId:location.id,quality:'RELEASED'}});
 const period=await db.inventoryPeriod.create({data:{code:'2026-11',startsOn:new Date('2026-11-01'),endsOn:new Date('2026-11-30')}});
 const source=await db.businessDocument.findUnique({where:{code:'DEMO-SO-001'}}),work=await db.businessDocument.findUnique({where:{code:'DEMO-WO-001'}});
 async function document(kind,from,to,quantity='1',extra={}){
   positiveQuantity.parse(quantity);
   const doc=await db.inventoryDocument.create({data:{code:'INV-'+randomUUID(),kind,departmentId,businessDate:new Date('2026-11-01'),sourceFactKey:randomUUID(),periodId:period.id,createdById:employeeRow.id,reason:'虚构隔离测试，不是正式期初',...extra}});
   await db.inventoryLine.create({data:{documentId:doc.id,lineNo:1,fromBalanceId:from,toBalanceId:to,quantity,transactionQuantity:quantity,unitCode:'EA',conversionVersion:'TEST-V1',factorNumerator:'1',factorDenominator:'1'}});
   return db.inventoryDocument.update({where:{id:doc.id},data:{status:'APPROVED',approvedById:adminRow.id,approvedRevision:1}});
 }
 const post=doc=>inventory.postApprovedDocument(req,doc.id,doc.revision);
 const amount=async b=>(await db.stockBalance.findUnique({where:{id:b.id}})).onHand.toString();
 await t.test('权属FK、单公司唯一、批次和余额唯一、不可改版本/所有者',async()=>{
   await assert.rejects(()=>db.stockOwner.create({data:{kind:'COMPANY'}}));
   await assert.rejects(()=>db.stockOwner.create({data:{kind:'CUSTOMER'}}));
   await assert.rejects(()=>db.stockOwner.create({data:{kind:'CUSTOMER',customerId:randomUUID()}}));
   await assert.rejects(()=>db.stockBalance.create({data:{lotId:lot.id,locationId:location.id,quality:'RELEASED'}}));
   await assert.rejects(()=>db.lot.update({where:{id:lot.id},data:{ownerId:customerOwner.id}}));
   await assert.rejects(()=>db.stockBalance.update({where:{id:balance.id},data:{quality:'REJECTED'}}));
   assert.notEqual(balance.id,customerBalance.id);
 });
 let received;
 await t.test('实收10发3余额7，来源幂等及流水可重建',async()=>{
   received=await document('RECEIPT',null,balance.id,'10');
   await Promise.all([post(received),post(received)]);assert.equal(await amount(balance),'10');
   await post(await document('CONSUME',balance.id,null,'3',{sourceDocumentId:work.id}));assert.equal(await amount(balance),'7');
   const sum=await db.$queryRaw`SELECT sum(CASE direction WHEN 'IN' THEN quantity ELSE -quantity END)::text n FROM "StockMovement" WHERE "balanceId"=${balance.id}`;
   assert.equal(Number(sum[0].n),7);
   await assert.rejects(()=>db.inventoryDocument.create({data:{code:'DUP-'+randomUUID(),kind:'RECEIPT',departmentId,businessDate:new Date('2026-11-01'),sourceFactKey:received.sourceFactKey,periodId:period.id,createdById:employeeRow.id,reason:'重复事实'}}));
 });
 await t.test('已过账流水、单头、行内容不可覆盖或删除',async()=>{
   const line=await db.inventoryLine.findFirst({where:{documentId:received.id}}),movement=await db.stockMovement.findFirst({where:{lineId:line.id}});
   await assert.rejects(()=>db.stockMovement.update({where:{id:movement.id},data:{quantity:'20'}}));
   await assert.rejects(()=>db.stockMovement.delete({where:{id:movement.id}}));
   await assert.rejects(()=>db.inventoryLine.update({where:{id:line.id},data:{quantity:'20',transactionQuantity:'20'}}));
   await assert.rejects(()=>db.inventoryDocument.update({where:{id:received.id},data:{reason:'覆盖历史'}}));
   await assert.rejects(()=>db.stockBalance.update({where:{id:balance.id},data:{onHand:'999'}}));
   assert.equal(await amount(balance),'7');
 });
 await t.test('并发发料不负库存、异常回滚状态和流水',async()=>{
   const docs=await Promise.all([document('CONSUME',balance.id,null,'5'),document('CONSUME',balance.id,null,'5')]);
   const results=await Promise.allSettled(docs.map(post));assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(await amount(balance),'2');
   assert.equal(await db.inventoryDocument.count({where:{id:{in:docs.map(d=>d.id)},status:'APPROVED'}}),1);
 });
 await t.test('待检转合格不重复入库，不良不可领用',async()=>{
   await post(await document('RECEIPT',null,pending.id,'4'));await post(await document('QUALITY',pending.id,balance.id,'4'));
   assert.equal(await amount(pending),'0');assert.equal(await amount(balance),'6');
   await post(await document('RECEIPT',null,rejected.id,'2'));
   const bad=await document('CONSUME',rejected.id,null,'1');await assert.rejects(()=>post(bad));assert.equal(await amount(rejected),'2');
 });
 await t.test('客户来料不能无来源或跨客户使用；合法领用允许，交付须关联专用单据',async()=>{
   await post(await document('RECEIPT',null,customerBalance.id,'5'));
   await assert.rejects(()=>document('CONSUME',customerBalance.id,null,'1'));
   await assert.rejects(()=>document('CONSUME',customerBalance.id,null,'1',{sourceDocumentId:work.id}));
   const customerB=await db.customer.create({data:{code:'R1-CUSTOMER-B',name:'虚构客户乙',contact:'虚构联系人',phone:'TEST-NOT-A-PHONE',address:'虚构地址',paymentTerms:'测试条款',departmentId,createdById:adminRow.id}});
   const orderB=await db.businessDocument.create({data:{code:'R1-SO-B',kind:'SALES_ORDER',title:'虚构客户乙订单',departmentId,createdById:adminRow.id,responsibleId:employeeRow.employeeId,dueDate:new Date('2026-12-31'),customerId:customerB.id,productionMode:'MTO'}});
   await assert.rejects(()=>document('DELIVERY',customerBalance.id,null,'1',{sourceDocumentId:orderB.id}));
   // R2-C adds a typed delivery gate. The original core ownership invariant remains
   // exercised by a legitimate source-bound consumption, and delivery's positive
   // customer-owned case is covered by delivery.integration.test.cjs.
   await assert.rejects(()=>postDocumentWithoutDelivery());
   async function postDocumentWithoutDelivery(){return post(await document('DELIVERY',customerBalance.id,null,'1',{sourceDocumentId:source.id}));}
   await post(await document('CONSUME',customerBalance.id,null,'1',{sourceDocumentId:source.id}));assert.equal(await amount(customerBalance),'4');
 });
 await t.test('跨仓调拨保持批次权属；禁止跨Lot假调拨',async()=>{
   const loc=await db.location.create({data:{warehouseId:foreignWarehouse.id,code:'B-01',name:'虚构异地库位'}});
   const dest=await db.stockBalance.create({data:{lotId:lot.id,locationId:loc.id,quality:'RELEASED'}});
   await post(await document('MOVE',balance.id,dest.id,'1'));assert.equal(await amount(balance),'5');assert.equal(await amount(dest),'1');
   await assert.rejects(()=>document('MOVE',balance.id,customerBalance.id,'1'));
 });
 await t.test('预留不超可用，阻止不合格/客户错配及侵占预留',async()=>{
   await assert.rejects(()=>db.stockReservation.create({data:{businessKey:randomUUID(),balanceId:rejected.id,sourceDocumentId:source.id,quantity:'1'}}));
   await assert.rejects(()=>db.stockReservation.create({data:{businessKey:randomUUID(),balanceId:customerBalance.id,sourceDocumentId:work.id,quantity:'1'}}));
   const r=await db.stockReservation.create({data:{businessKey:randomUUID(),balanceId:balance.id,sourceDocumentId:work.id,quantity:'4'}});
   await assert.rejects(()=>db.stockReservation.create({data:{businessKey:randomUUID(),balanceId:balance.id,sourceDocumentId:work.id,quantity:'0.5'}}));
   await assert.rejects(()=>db.stockReservation.create({data:{businessKey:randomUUID(),balanceId:balance.id,sourceDocumentId:work.id,quantity:'2'}}));
   await assert.rejects(()=>postDocument());
   async function postDocument(){await post(await document('CONSUME',balance.id,null,'2'));}
   await db.stockReservation.update({where:{id:r.id},data:{releasedQuantity:'4',revision:{increment:1}}});
   assert.equal((await db.stockBalance.findUnique({where:{id:balance.id}})).reserved.toString(),'0');
   await assert.rejects(()=>db.stockReservation.update({where:{id:r.id},data:{releasedQuantity:'0'}}));
 });
 await t.test('单位换算快照精确校验、整数单位及输入精度',async()=>{
   assert.equal(positiveQuantity.safeParse('0').success,false);assert.equal(positiveQuantity.safeParse('1.0000001').success,false);
   assert.equal(positiveQuantity.safeParse('NaN').success,false);
   await assert.rejects(()=>document('RECEIPT',null,balance.id,'1.5'));
   const d=await db.inventoryDocument.create({data:{code:'UNIT-'+randomUUID(),kind:'RECEIPT',departmentId,businessDate:new Date('2026-11-02'),sourceFactKey:randomUUID(),periodId:period.id,createdById:employeeRow.id,reason:'虚构换算测试'}});
   await db.inventoryLine.create({data:{documentId:d.id,lineNo:1,toBalanceId:balance.id,quantity:'12',transactionQuantity:'1',unitCode:'BOX',conversionVersion:'BOX-V1',factorNumerator:'12',factorDenominator:'1'}});
   await assert.rejects(()=>db.inventoryLine.create({data:{documentId:d.id,lineNo:2,toBalanceId:balance.id,quantity:'11',transactionQuantity:'1',unitCode:'BOX',conversionVersion:'BOX-V1',factorNumerator:'12',factorDenominator:'1'}}));
   await post(await db.inventoryDocument.update({where:{id:d.id},data:{status:'APPROVED',approvedById:adminRow.id,approvedRevision:1}}));
 });
 await t.test('期间锁与过账完整性、禁用账号及停用安全',async()=>{
   const d=await document('RECEIPT',null,balance.id,'1');await db.inventoryPeriod.update({where:{id:period.id},data:{closed:true}});await assert.rejects(()=>post(d));await db.inventoryPeriod.update({where:{id:period.id},data:{closed:false}});
   await assert.rejects(()=>db.inventoryDocument.update({where:{id:d.id},data:{status:'POSTED',postedById:adminRow.id,postedAt:new Date()}}));
   assert.equal((await request(`/inventory/locations/${location.id}`,'PATCH',{requestKey:randomUUID(),revision:location.revision,warehouseId:warehouse.id,code:location.code,name:location.name,active:false},admin)).status,409);
   await db.user.update({where:{id:adminRow.id},data:{enabled:false}});await assert.rejects(()=>post(d));assert.equal((await request('/inventory/warehouses','GET',undefined,admin)).status,401);await db.user.update({where:{id:adminRow.id},data:{enabled:true}});
 });
 await t.test('旧业务没有被自动转库存，审计与余额逐桶对账',async()=>{
   assert.equal((await db.businessDocument.findUnique({where:{id:work.id}})).bomRevisionId,null);
   assert.equal(await db.stockMovement.count({where:{line:{document:{sourceFactKey:{startsWith:'DEMO'}}}}}),0);
   const differences=await db.$queryRaw`SELECT b.id FROM "StockBalance" b WHERE b."onHand"<>COALESCE((SELECT sum(CASE m.direction WHEN 'IN' THEN m.quantity ELSE -m.quantity END) FROM "StockMovement" m WHERE m."balanceId"=b.id),0)`;
   assert.equal(differences.length,0);
   assert.ok(await db.auditLog.count({where:{action:'inventory.posted'}})>0);
   assert.equal(await db.auditLog.count({where:{action:'inventory.locations.created'}}),1);
 });
});
