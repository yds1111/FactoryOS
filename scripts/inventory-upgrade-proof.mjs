import { projectBaselineProjection } from './project-upgrade-projection.mjs';
import { cp, mkdir, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
// This receives only a newly created cluster from test-inventory, never a caller URL.
export async function proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase='A'}) {
 const baseline=`factoryos_r1${phase.toLowerCase()}_baseline_test`,target=phase==='I'?'factoryos_personnel_upgrade_test':phase==='H'?'factoryos_quality_upgrade_test':phase==='G'?'factoryos_r3b_upgrade_test':['F','G','H','I'].includes(phase)?'factoryos_r3_upgrade_test':phase==='E'?'factoryos_r2c_upgrade_test':phase==='D'?'factoryos_r2b_upgrade_test':phase==='C'?'factoryos_r2a_upgrade_test':`factoryos_r1${phase==='A'?'b':'c'}_upgrade_test`,pgBin=resolve(process.env.R0_PG_BIN??'work/r0-tools/pgsql/bin');
 await db.createDatabase(baseline);await db.createDatabase(target);
 const restore=(name,file)=>command(join(pgBin,'pg_restore.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',name,'--no-owner','--no-privileges','--single-transaction','--exit-on-error',file],{...process.env,PGPASSWORD:password},process.cwd(),true);
 await restore(baseline,dump);
 const schemaDir=join(directory,`r1${phase.toLowerCase()}-schema`);await mkdir(join(schemaDir,'migrations'),{recursive:true});
 await cp('apps/api/prisma/schema.prisma',join(schemaDir,'schema.prisma'));
 const names=(await readdir('apps/api/prisma/migrations',{withFileTypes:true})).filter(d=>d.isDirectory()&&d.name<=(phase==='A'?'202610270002_inventory_quantity_guards':phase==='B'?'202610270005_inventory_cancellation':phase==='I'?'202610290016_quality_external_atomic_release':phase==='H'?'202610290009_outsource_editor_separation':phase==='G'?'202610290004_production_business_dates':['F','G','H','I'].includes(phase)?'202610280010_delivery_reservation_guard':phase==='E'?'202610280007_incoming_review_separation':phase==='D'?'202610280003_procurement':'202610280002_count_review_guards')).map(d=>d.name).sort();
 if(names.length!==(phase==='A'?8:phase==='B'?11:phase==='I'?39:phase==='H'?32:phase==='G'?27:['F','G','H','I'].includes(phase)?21:phase==='E'?18:phase==='D'?14:13))throw new Error('升级基线迁移身份不符');
 for(const name of names)await cp(join('apps/api/prisma/migrations',name),join(schemaDir,'migrations',name),{recursive:true});
 await cp('apps/api/prisma/migrations/migration_lock.toml',join(schemaDir,'migrations/migration_lock.toml'));
 // migrate deploy installs SQL only; never db push the copied datamodel.
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy','--schema',join(schemaDir,'schema.prisma')],envFor(baseline),resolve('apps/api'));
 const a=db.getPgClient(baseline);await a.connect();let b;
 try {
  const admin=(await a.query(`SELECT u.id,e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" WHERE u.username='demo.admin'`)).rows[0],creator=(await a.query(`SELECT id FROM "User" WHERE username='demo.employee'`)).rows[0].id,product=(await a.query(`SELECT id,unit FROM "ProductVersion" ORDER BY id LIMIT 1`)).rows[0];
  const owner=randomUUID(),warehouse=randomUUID(),location=randomUUID(),lot=randomUUID(),balance=randomUUID(),period=randomUUID(),document=randomUUID(),line=randomUUID();
  await a.query('BEGIN');
  await a.query(`INSERT INTO "StockOwner" (id,kind) VALUES ($1,'COMPANY')`,[owner]);
  await a.query(`INSERT INTO "Warehouse" (id,code,name,kind,"departmentId","createdById") VALUES ($1,'UPGRADE-WH','虚构升级核对仓','RAW',$2,$3)`,[warehouse,admin.departmentId,admin.id]);
  await a.query(`INSERT INTO "Location" (id,"warehouseId",code,name) VALUES ($1,$2,'UPGRADE-LOC','虚构升级核对库位')`,[location,warehouse]);
  await a.query(`INSERT INTO "Lot" (id,code,"productVersionId","ownerId","baseUnitCode","quantityScale") VALUES ($1,'UPGRADE-LOT',$2,$3,$4,0)`,[lot,product.id,owner,product.unit]);
  await a.query(`INSERT INTO "StockBalance" (id,"lotId","locationId",quality) VALUES ($1,$2,$3,'RELEASED')`,[balance,lot,location]);
  await a.query(`INSERT INTO "InventoryPeriod" (id,code,"startsOn","endsOn") VALUES ($1,'2026-12','2026-12-01','2026-12-31')`,[period]);
  await a.query(`INSERT INTO "InventoryDocument" (id,code,kind,"departmentId","businessDate","sourceFactKey","periodId","createdById",reason) VALUES ($1,'UPGRADE-DOC','RECEIPT',$2,'2026-12-01','UPGRADE-FICTIONAL-FACT',$3,$4,'仅隔离测试旧库存升级，非真实期初')`,[document,admin.departmentId,period,creator]);
  await a.query(`INSERT INTO "InventoryLine" (id,"documentId","lineNo","toBalanceId",quantity,"transactionQuantity","unitCode","conversionVersion","factorNumerator","factorDenominator") VALUES ($1,$2,1,$3,7,7,$4,'BASE-1',1,1)`,[line,document,balance,product.unit]);
  await a.query(`UPDATE "InventoryDocument" SET status='APPROVED',"approvedById"=$2,"approvedRevision"=1 WHERE id=$1`,[document,admin.id]);
  await a.query(`UPDATE "InventoryDocument" SET status='POSTED',"postedById"=$2,"postedAt"=now() WHERE id=$1`,[document,admin.id]);
  await a.query(`INSERT INTO "StockMovement" (id,"lineId","balanceId",direction,quantity) VALUES ($1,$2,$3,'IN',7)`,[randomUUID(),line,balance]);if(phase!=='A')await a.query(`INSERT INTO "InventoryOutbox"(id,"eventKey","eventType","documentId",payload) VALUES ($1,$2,'inventory.posted',$3,'{}')`,[randomUUID(),'inventory.posted:'+document,document]);await a.query('COMMIT');
  if(['E','F','G','H','I'].includes(phase)){
   const spec=randomUUID(),receipt=randomUUID(),owner2=randomUUID(),lot2=randomUUID(),customer=(await a.query('SELECT id FROM "Customer" ORDER BY id LIMIT 1')).rows[0].id;
   await a.query('BEGIN');
   await a.query('INSERT INTO "InspectionSpec"(id,code,version,"productVersionId","departmentId","createdById","effectiveOn",checks) VALUES($1,\'UPGRADE-QC\',1,$2,$3,$4,\'2026-12-01\',\'[{"code":"SIZE","name":"虚构尺寸","requirement":"旧规范"}]\')',[spec,product.id,admin.departmentId,creator]);
   await a.query('UPDATE "InspectionSpec" SET status=\'APPROVED\',revision=2,"approvedById"=$2 WHERE id=$1',[spec,admin.id]);
   await a.query('INSERT INTO "StockOwner"(id,kind,"customerId") VALUES($1,\'CUSTOMER\',$2)',[owner2,customer]);
   await a.query('INSERT INTO "Lot"(id,code,"productVersionId","ownerId","baseUnitCode","quantityScale") VALUES($1,\'UPGRADE-CUST-LOT\',$2,$3,$4,0)',[lot2,product.id,owner2,product.unit]);
   await a.query('INSERT INTO "Receipt"(id,code,kind,"customerId","departmentId","externalReference","businessDate","periodId","createdById",note) VALUES($1,\'UPGRADE-RECEIPT\',\'CUSTOMER\',$2,$3,\'UPGRADE-CUST-REF\',\'2026-12-01\',$4,$5,\'虚构旧收货升级\')',[receipt,customer,admin.departmentId,period,creator]);
   await a.query('INSERT INTO "ReceiptLine"(id,"receiptId","lotId","locationId","specId",quantity) VALUES($1,$2,$3,$4,$5,3)',[randomUUID(),receipt,lot2,location,spec]);
   const file=(await a.query('SELECT "originalName","mimeType",size,sha256,content FROM "PlmFile" ORDER BY id LIMIT 1')).rows[0];
   if(file)await a.query('INSERT INTO "Attachment"(id,"customerId","originalName","mimeType",size,sha256,content,"uploadedById") VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),customer,file.originalName,file.mimeType,file.size,file.sha256,file.content,creator]);
   await a.query('COMMIT');
  }
  if(phase==='F'){
   const sales=randomUUID(),salesLine=randomUUID(),delivery=randomUUID(),customer=(await a.query('SELECT id FROM "Customer" ORDER BY id LIMIT 1')).rows[0].id,employee=(await a.query('SELECT "employeeId" FROM "User" WHERE id=$1',[admin.id])).rows[0].employeeId;
   await a.query('BEGIN');
   await a.query('INSERT INTO "BusinessDocument"(id,code,kind,title,status,"departmentId","createdById","responsibleId","dueDate","customerId","productionMode","updatedAt") VALUES($1,\'UPGRADE-DELIVERY-SO\',\'SALES_ORDER\',\'虚构旧交付来源\',\'CONFIRMED\',$2,$3,$4,\'2026-12-31\',$5,\'MTS\',now())',[sales,admin.departmentId,admin.id,employee,customer]);
   await a.query('INSERT INTO "DocumentLine"(id,"documentId",position,"productVersionId",quantity,"unitPrice",amount) VALUES($1,$2,1,$3,1,0,0)',[salesLine,sales,product.id]);
   await a.query('INSERT INTO "Delivery"(id,code,"orderId","customerId","orderRevision","customerNameSnapshot","departmentId","createdById","businessDate","periodId",note) VALUES($1,\'UPGRADE-DELIVERY\',$2,$3,1,\'虚构旧交付客户\',$4,$5,\'2026-12-01\',$6,\'虚构旧交付升级核对\')',[delivery,sales,customer,admin.departmentId,creator,period]);
   await a.query('INSERT INTO "DeliveryLine"(id,"deliveryId",position,"salesLineId","balanceId",quantity,"unitSnapshot","quantityScale") VALUES($1,$2,1,$3,$4,1,$5,0)',[randomUUID(),delivery,salesLine,balance,product.unit]);
   await a.query('COMMIT');
  }
  if(phase==='D'){
   const demand=randomUUID(),request=randomUUID();
   await a.query('BEGIN');
   await a.query(`INSERT INTO "PurchaseDemand"(id,code,"sourceKind","productVersionId",quantity,"quantityScale","unitSnapshot",reason,"departmentId","createdById") VALUES($1,'UPGRADE-DEMAND','MANUAL',$2,5,0,$3,'虚构旧采购需求',$4,$5)`,[demand,product.id,product.unit,admin.departmentId,admin.id]);
   await a.query(`INSERT INTO "PurchaseRequest"(id,code,title,"needBy",reason,"departmentId","createdById","editedById") VALUES($1,'UPGRADE-PR','虚构旧采购申请','2026-12-10','虚构采购升级核对',$2,$3,$3)`,[request,admin.departmentId,admin.id]);
   await a.query(`INSERT INTO "RequestLine"(id,"requestId",position,"demandId",quantity) VALUES($1,$2,1,$3,5)`,[randomUUID(),request,demand]);
   await a.query('COMMIT');
  }
  const tables=(await a.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename`)).rows.map(r=>r.tablename),snapshot={};
  for(const t of tables)snapshot[t]=(await a.query(`SELECT to_jsonb(t)::text row FROM "${t}" t ORDER BY to_jsonb(t)::text`)).rows;
  const savedDump=join(directory,`r1${phase.toLowerCase()}-before-upgrade.dump`);
  await command(join(pgBin,'pg_dump.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',baseline,'-Fc','--no-owner','--no-privileges','-f',savedDump],{...process.env,PGPASSWORD:password},process.cwd(),true);
  const sha=createHash('sha256').update(await readFile(savedDump)).digest('hex');await restore(target,savedDump);
  b=db.getPgClient(target);await b.connect();
  for(const t of tables)if(JSON.stringify(snapshot[t])!==JSON.stringify((await b.query(`SELECT to_jsonb(t)::text row FROM "${t}" t ORDER BY to_jsonb(t)::text`)).rows))throw new Error('R1-A备份恢复比对失败');
  await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor(target),resolve('apps/api'));
  if((await b.query('SELECT count(*)::int n FROM "BusinessDocument" WHERE "planningOrderId" IS NOT NULL')).rows[0].n)throw new Error('历史工单计划来源必须为空');
  for(const t of tables){const projection=t==='RdProject'||t==='EngineeringProject'?projectBaselineProjection(t):t==='BusinessDocument'?"to_jsonb(t)-'planningOrderId'":t==='Attachment'&&['F','G','H','I'].includes(phase)?'to_jsonb(t)':t==='Attachment'&&['D','E'].includes(phase)?"to_jsonb(t)-ARRAY['deliveryId','salesReturnId']":t==='Attachment'?`to_jsonb(t)-ARRAY['purchaseRequestId','purchaseOrderVersionId','purchaseQuoteId','deliveryId','salesReturnId']`:phase==='A'&&t==='InventoryDocument'?`to_jsonb(t)-'reversalOfId'`:phase==='A'&&t==='InventoryLine'?`to_jsonb(t)-'reservationId'`:t==='WorkReport'&&!['G','H','I'].includes(phase)?"to_jsonb(t)-ARRAY['operationId','measurementSource','scrapQuantity']":'to_jsonb(t)',rows=(await b.query(`SELECT (${t==='Attachment'?`(${projection})-ARRAY['laborContractId'${phase==='I'?'':",'qualityRecordId'"}]`:projection})::text row FROM "${t}" t ORDER BY (${t==='Attachment'?`(${projection})-'qualityRecordId'`:projection})::text`)).rows;
   if(['Permission','RolePermission','AuditLog','_prisma_migrations'].includes(t)){const all=new Set(rows.map(r=>r.row));if(snapshot[t].some(r=>!all.has(r.row)))throw new Error('R1-A旧目录被覆盖');}
   else if(JSON.stringify(snapshot[t])!==JSON.stringify(rows))throw new Error('旧业务或库存行被修改：'+t);
  }
  if((await b.query(`SELECT count(*)::int n FROM "InventoryOutbox" WHERE "documentId"=$1`,[document])).rows[0].n!==(phase==='A'?0:1))throw new Error('不得伪造旧过账事件');
  await writeFile(join(directory,`r1${phase.toLowerCase()}-upgrade-result.json`),JSON.stringify({baselineTables:tables.length,backupSha256:sha,restore:'PASS',upgrade:'PASS',legacyPostedQuantity:'7',legacyOutboxNotFabricated:true},null,2));await unlink(savedDump);console.log(`R1-${phase} ${tables.length}表及含7件库存的已过账单据：备份→独立恢复→升级→逐行核对 PASS`);
 }finally{await a.end();if(b)await b.end();}
}
