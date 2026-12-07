import { proveManagementUpgrade } from './management-upgrade-proof.mjs';
import {provePlanningUpgrade} from './planning-upgrade-proof.mjs';
import EmbeddedPostgres from 'embedded-postgres';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash, createDecipheriv, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { proveCostingUpgrade } from './costing-upgrade-proof.mjs';
import { proveTreasuryUpgrade } from './treasury-upgrade-proof.mjs';
import { proveAccountingUpgrade } from './accounting-upgrade-proof.mjs';
import { provePayrollUpgrade } from './payroll-upgrade-proof.mjs';
import { proveInventoryUpgrade } from './inventory-upgrade-proof.mjs';
import { projectBaselineProjection } from './project-upgrade-projection.mjs';
const root=process.cwd(), directory=resolve('work',`inventory-test-${Date.now()}`);
const management=['recruitment','performance','training','equipment','assets','oa'].filter(pack=>process.argv.includes('--'+pack));
const planning=process.argv.includes('--planning'),planningOnly=process.argv.includes('--planning-only');
const costing=planning||process.argv.includes('--costing'),costingOnly=planningOnly||process.argv.includes('--costing-only');
const treasury=costing||process.argv.includes('--treasury');
const accounting=treasury||process.argv.includes('--accounting');
const payroll=accounting||process.argv.includes('--payroll');
const personnel=payroll||process.argv.includes('--personnel');
const quality=personnel||process.argv.includes('--quality'),qualityFocused=process.argv.includes('--focused-quality')||process.argv.includes('--focused-personnel');
const outsource=quality||process.argv.includes('--outsource');
const production=outsource||process.argv.includes('--production'),focusedProduction=process.argv.includes('--focused-personnel')||process.argv.includes('--focused-quality')||process.argv.includes('--focused-production')||process.argv.includes('--focused-outsource');
const delivery=process.argv.includes('--delivery')||production,focusedDelivery=process.argv.includes('--focused-delivery');
const onlyIncoming=process.argv.includes('--focused-incoming'),incoming=process.argv.includes('--incoming')||delivery,procurement=process.argv.includes('--procurement')||incoming,focusedPurchase=process.argv.includes('--focused-procurement')||onlyIncoming||focusedDelivery||focusedProduction;
if(focusedPurchase&&!procurement)throw new Error('定向采购测试必须明确--procurement');
const preview = process.argv.includes('--serve'), counts=process.argv.includes('--counts')||(procurement&&!focusedPurchase), workflow = process.argv.includes('--workflow')||counts, previewProcesses=[];
const focusedCounts=process.argv.includes('--focused-counts');
if(focusedCounts&&(!counts||preview))throw new Error('定向盘点验证必须使用--counts，不能启动预览');
const manifest=JSON.parse(await readFile('work/r0-backup-latest.json','utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
// Only consume the previously verified demo backup; never use caller DATABASE_URL.
if(manifest.source.name!=='factoryos_demo_test'||!manifest.migrationStructureVerified||manifest.migrations.length!==6)throw new Error('R0证据不完整');
for(const m of manifest.migrations)if(hash(await readFile(join('apps/api/prisma/migrations',m.name,'migration.sql')))!==m.checksum)throw new Error('历史迁移被修改');
const encrypted=await readFile(join(manifest.backupDirectory,'demo.dump.aesgcm'));
if(hash(encrypted)!==manifest.encryptedBackupSha256)throw new Error('R0备份摘要不符');
const decoder=createDecipheriv('aes-256-gcm',Buffer.from(await readFile(join(manifest.privateKeyDirectory,'backup-key.hex'),'utf8'),'hex'),encrypted.subarray(0,12));decoder.setAuthTag(encrypted.subarray(-16));
const plain=Buffer.concat([decoder.update(encrypted.subarray(12,-16)),decoder.final()]);
if(hash(plain)!==manifest.plaintextDumpSha256)throw new Error('备份解密验证失败');
await mkdir(directory,{recursive:true});
function command(exe,args,env=process.env,cwd=root,quiet=false){return new Promise((ok,fail)=>{const p=spawn(exe,args,{env,cwd,windowsHide:true,stdio:quiet?['ignore','pipe','pipe']:'inherit'});let out='';if(quiet){p.stdout.on('data',d=>out+=d);p.stderr.on('data',()=>{});}p.on('error',()=>fail(new Error('验证进程无法启动')));p.on('exit',code=>code===0?ok(out):fail(new Error(`验证进程失败：${code}`)));});}
if(process.platform==='win32'){const identity=(await command('whoami.exe',[],process.env,root,true)).trim();await command('icacls.exe',[directory,'/inheritance:r','/grant:r',`${identity}:(OI)(CI)F`],process.env,root,true);}
const dump=join(directory,'r0.dump'); await writeFile(dump,plain,{flag:'wx',mode:0o600});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const user='factoryos_inventory_test',password=randomBytes(32).toString('hex');
const db=new EmbeddedPostgres({databaseDir:join(directory,'pgdata'),user,password,port,persistent:true,authMethod:'scram-sha-256',createPostgresUser:false,postgresFlags:['-c','listen_addresses=127.0.0.1'],onLog:()=>{},onError:()=>{}});
const envFor=name=>({...process.env,DATABASE_URL:`postgresql://${user}:${password}@127.0.0.1:${port}/${name}`,APP_ENV:'test',NODE_ENV:'test',APP_ORIGIN:'http://factoryos.test',INVENTORY_INTEGRATION:'1'});
let started=false,upgraded;
try{
 console.log('R0备份密文/明文摘要及六迁移校验通过；仅创建独立本机集群。');
 await db.initialise();await db.start();started=true;
 await db.createDatabase('factoryos_inventory_upgrade_test');await db.createDatabase('factoryos_inventory_test');
 await command(resolve(process.env.R0_PG_BIN??'work/r0-tools/pgsql/bin','pg_restore.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d','factoryos_inventory_upgrade_test','--no-owner','--no-privileges','--exit-on-error','--single-transaction',dump],{...process.env,PGPASSWORD:password},root,true);
 upgraded=db.getPgClient('factoryos_inventory_upgrade_test');await upgraded.connect();
 const tables=(await upgraded.query("select tablename from pg_tables where schemaname='public' order by tablename")).rows;
 const before={};for(const {tablename}of tables)before[tablename]=(await upgraded.query(`select to_jsonb(t)::text row from "${tablename}" t order by to_jsonb(t)::text`)).rows;
 for(const table of Object.keys(before))if(hash(JSON.stringify(before[table]))!==manifest.tables[table].sha256)throw new Error('R0恢复记录不一致');
 if(procurement&&!onlyIncoming&&!focusedDelivery&&!focusedProduction)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'C'});
 if(incoming&&!focusedDelivery&&!focusedProduction)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'D'});
 if(delivery&&!focusedProduction)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'E'});
 for(const pack of management)await proveManagementUpgrade({db,command,envFor,directory,dump,port,user,password,proveRollback:process.argv.includes('--prove-rollback')},pack);
 if(planning)await provePlanningUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(costing&&!planningOnly)await proveCostingUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(treasury&&!costingOnly)await proveTreasuryUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(accounting&&!process.argv.includes('--treasury-only')&&!costingOnly)await proveAccountingUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(payroll&&!process.argv.includes('--treasury-only')&&!costingOnly)await provePayrollUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(personnel&&!process.argv.includes('--treasury-only')&&!costingOnly)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'I'});
 if(quality&&!personnel)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'H'});
 if(outsource&&!qualityFocused)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'G'});
 if(production&&!qualityFocused)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'F'});
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_inventory_upgrade_test'),resolve('apps/api'));
 const applied=(await upgraded.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations" ORDER BY migration_name')).rows;
 for(const m of applied)if(!m.finished_at||m.rolled_back_at||hash(await readFile(join('apps/api/prisma/migrations',m.migration_name,'migration.sql')))!==m.checksum)throw new Error('部署迁移checksum或状态不符');
 for(const table of ['Attachment','PlmFile'])for(const row of (await upgraded.query(`SELECT content,size,sha256 FROM "${table}"`)).rows)if(row.content.length!==row.size||hash(row.content)!==row.sha256)throw new Error('恢复附件字节或摘要不一致');
 if((await upgraded.query('SELECT count(*)::int n FROM "BusinessDocument" WHERE "planningOrderId" IS NOT NULL')).rows[0].n)throw new Error('历史工单计划来源不能伪造');
 for(const table of Object.keys(before)){
   const projection=projectBaselineProjection(table,table==='BusinessDocument'?"to_jsonb(t)-'planningOrderId'":table==='Attachment'?"to_jsonb(t)-ARRAY['purchaseRequestId','purchaseOrderVersionId','purchaseQuoteId','deliveryId','salesReturnId','qualityRecordId','laborContractId']":table==='WorkReport'?"to_jsonb(t)-ARRAY['operationId','measurementSource','scrapQuantity']":'to_jsonb(t)');const after=(await upgraded.query(`select (${projection})::text row from "${table}" t order by (${projection})::text`)).rows;
   if(['Permission','RolePermission','AuditLog','_prisma_migrations'].includes(table)){
     const values=new Set(after.map(r=>r.row));if(before[table].some(r=>!values.has(r.row)))throw new Error('旧权限/审计/迁移被重写');
   }else if(JSON.stringify(before[table])!==JSON.stringify(after))throw new Error(`旧表被改变：${table}`);
 }
 if((await upgraded.query('SELECT EXISTS(SELECT 1 FROM "RdProject" WHERE "deletedAt" IS NOT NULL) OR EXISTS(SELECT 1 FROM "EngineeringProject" WHERE "completedAt" IS NOT NULL OR "deletedAt" IS NOT NULL) AS found')).rows[0].found)throw new Error('迁移伪造旧项目完成或删除记录');
 for(const table of ['Warehouse','Location','Lot','InventoryDocument','StockMovement','StockBalance','StockReservation'])if((await upgraded.query(`select count(*)::int n from "${table}"`)).rows[0].n!==0)throw new Error('迁移伪造期初');
 console.log('旧库升级 PASS：33张旧表原记录保留，仅追加权限目录/审计/迁移；无库存期初。');
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_inventory_test'),resolve('apps/api'));
 if(!focusedCounts&&!focusedPurchase)await command(process.execPath,['--require','ts-node/register','--test','test/inventory.integration.test.cjs'],envFor('factoryos_inventory_test'),resolve('apps/api'));
 if(workflow&&!focusedCounts&&!focusedPurchase){await db.createDatabase('factoryos_stock_workflow_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_stock_workflow_test'),resolve('apps/api'));await command(process.execPath,['--require','ts-node/register','--test','test/stock-workflow.integration.test.cjs'],{...envFor('factoryos_stock_workflow_test'),STOCK_WORKFLOW_INTEGRATION:'1'},resolve('apps/api'));}
 if(workflow&&!focusedCounts)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password});
 if(counts){await db.createDatabase('factoryos_stock_count_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_stock_count_test'),resolve('apps/api'));const testHash=hash(await readFile('apps/api/test/stock-count.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/stock-count.integration.test.cjs'],{...envFor('factoryos_stock_count_test'),STOCK_COUNT_INTEGRATION:'1'},resolve('apps/api'));if(testHash!==hash(await readFile('apps/api/test/stock-count.integration.test.cjs')))throw new Error('验证期间测试文件变化，请重跑');if(!focusedCounts)await proveInventoryUpgrade({db,command,envFor,directory,dump,port,user,password,phase:'B'});}
 if(procurement&&!onlyIncoming&&!focusedDelivery&&!focusedProduction){await db.createDatabase('factoryos_procurement_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_procurement_test'),resolve('apps/api'));const testHash=hash(await readFile('apps/api/test/procurement.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/procurement.integration.test.cjs'],{...envFor('factoryos_procurement_test'),PROCUREMENT_INTEGRATION:'1'},resolve('apps/api'));if(testHash!==hash(await readFile('apps/api/test/procurement.integration.test.cjs')))throw new Error('采购测试文件在运行期间变化，请重跑');}
 if(incoming&&!focusedDelivery&&!focusedProduction){await db.createDatabase('factoryos_incoming_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_incoming_test'),resolve('apps/api'));const testHash=hash(await readFile('apps/api/test/incoming.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/incoming.integration.test.cjs'],{...envFor('factoryos_incoming_test'),INCOMING_INTEGRATION:'1'},resolve('apps/api'));if(testHash!==hash(await readFile('apps/api/test/incoming.integration.test.cjs')))throw new Error('收货测试运行期间变化');}
 if(delivery&&!focusedProduction){await db.createDatabase('factoryos_delivery_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_delivery_test'),resolve('apps/api'));const testHash=hash(await readFile('apps/api/test/delivery.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/delivery.integration.test.cjs'],{...envFor('factoryos_delivery_test'),DELIVERY_INTEGRATION:'1'},resolve('apps/api'));if(testHash!==hash(await readFile('apps/api/test/delivery.integration.test.cjs')))throw new Error('交付测试运行期间变化');}
 if(production&&!qualityFocused){await db.createDatabase('factoryos_production_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_production_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/production.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/production.integration.test.cjs'],{...envFor('factoryos_production_test'),PRODUCTION_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/production.integration.test.cjs')))throw new Error('生产测试执行期间变化');}
 if(outsource&&!qualityFocused){await db.createDatabase('factoryos_outsource_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_outsource_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/outsource.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/outsource.integration.test.cjs'],{...envFor('factoryos_outsource_test'),OUTSOURCE_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/outsource.integration.test.cjs')))throw new Error('外协测试运行期间变化');}
 if(quality&&!(personnel&&qualityFocused)){await db.createDatabase('factoryos_quality_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_quality_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/quality.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/quality.integration.test.cjs'],{...envFor('factoryos_quality_test'),QUALITY_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/quality.integration.test.cjs')))throw new Error('质量测试运行期间变化');}
 if(personnel&&!process.argv.includes('--treasury-only')&&!costingOnly){await db.createDatabase('factoryos_personnel_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_personnel_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/personnel.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/personnel.integration.test.cjs'],{...envFor('factoryos_personnel_test'),PERSONNEL_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/personnel.integration.test.cjs')))throw new Error('人事测试运行期间变化');}
 if(payroll&&!process.argv.includes('--treasury-only')&&!costingOnly){await db.createDatabase('factoryos_payroll_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_payroll_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/payroll.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/payroll.integration.test.cjs'],{...envFor('factoryos_payroll_test'),PAYROLL_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/payroll.integration.test.cjs')))throw new Error('薪资测试运行期间变化');}
 if(accounting&&!process.argv.includes('--treasury-only')&&!costingOnly){await db.createDatabase('factoryos_accounting_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_accounting_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/accounting.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/accounting.integration.test.cjs'],{...envFor('factoryos_accounting_test'),ACCOUNTING_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/accounting.integration.test.cjs')))throw new Error('会计测试运行期间变化');}
 if(treasury&&!costingOnly){await db.createDatabase('factoryos_treasury_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_treasury_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/treasury.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/treasury.integration.test.cjs'],{...envFor('factoryos_treasury_test'),TREASURY_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/treasury.integration.test.cjs')))throw new Error('资金测试运行期间变化');}
 if(costing&&!planningOnly){await db.createDatabase('factoryos_costing_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_costing_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/costing.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/costing.integration.test.cjs'],{...envFor('factoryos_costing_test'),COSTING_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/costing.integration.test.cjs')))throw new Error('成本报表测试运行期间变化');}
 if(planning){await db.createDatabase('factoryos_planning_test');await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor('factoryos_planning_test'),resolve('apps/api'));const before=hash(await readFile('apps/api/test/planning.integration.test.cjs'));await command(process.execPath,['--require','ts-node/register','--test','test/planning.integration.test.cjs'],{...envFor('factoryos_planning_test'),PLANNING_INTEGRATION:'1'},resolve('apps/api'));if(before!==hash(await readFile('apps/api/test/planning.integration.test.cjs')))throw new Error('计划测试运行期间变化');}
 for(const pack of management){
   const database='factoryos_'+pack+'_test';
   await db.createDatabase(database);
   await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor(database),resolve('apps/api'));
   await command(process.execPath,['--require','ts-node/register','--test','test/'+pack+'.integration.test.cjs'],
     {...envFor(database),[pack.toUpperCase()+'_INTEGRATION']:'1'},resolve('apps/api'));
   await writeFile('work/'+pack+'-latest-proof-path.txt',join(directory,pack+'-upgrade-proof.json'));
 }
 await writeFile(join(directory,'result.json'),JSON.stringify({management:Object.fromEntries(management.map(pack=>[pack,'PASS'])),planning:planning?'PASS':'NOT_RUN',costing:costing&&!planningOnly?'PASS':'NOT_RUN',treasury:treasury&&!costingOnly?'PASS':'NOT_RUN',accounting:accounting&&!process.argv.includes('--treasury-only')&&!costingOnly?'PASS':'NOT_RUN',payroll:payroll&&!process.argv.includes('--treasury-only')&&!costingOnly?'PASS':'NOT_RUN',personnel:personnel&&!process.argv.includes('--treasury-only')&&!costingOnly?'PASS':'NOT_RUN',quality:quality&&!(personnel&&qualityFocused)?'PASS':'NOT_RUN',outsource:outsource&&!qualityFocused?'PASS':'NOT_RUN',r0BackupHash:manifest.encryptedBackupSha256,sourceBackupTables:tables.length,appliedMigrations:applied.length,checksums:'PASS',attachments:'PASS',counts:counts?'PASS':'NOT_RUN',procurement:procurement&&!onlyIncoming&&!focusedDelivery&&!focusedProduction?'PASS':'NOT_RUN',production:production&&!qualityFocused?'PASS':'NOT_RUN',delivery:delivery&&!focusedProduction?'PASS':'NOT_RUN',incoming:incoming&&!focusedDelivery&&!focusedProduction?'PASS':'NOT_RUN',upgrade:'PASS',emptyInstall:'PASS',integration:'PASS',databaseVersion:'18.4',sourceDatabaseAccessed:false,port},null,2));
 if(planning)await writeFile('work/planning-latest-result-path.txt',join(directory,'result.json'));
 if(costing&&!planningOnly)await writeFile('work/costing-latest-result-path.txt',join(directory,'result.json'));
 if(treasury)await writeFile('work/treasury-latest-result-path.txt',join(directory,'result.json'));
 if(accounting)await writeFile('work/accounting-latest-result-path.txt',join(directory,'result.json'));
 if(payroll)await writeFile('work/payroll-latest-result-path.txt',join(directory,'result.json'));
 if(personnel)await writeFile('work/personnel-latest-result-path.txt',join(directory,'result.json'));
 if(personnel&&!focusedPurchase)await writeFile('work/personnel-full-result-path.txt',join(directory,'result.json'));
 if(quality)await writeFile('work/quality-latest-result-path.txt',join(directory,'result.json'));
 if(quality&&!focusedPurchase)await writeFile('work/quality-full-result-path.txt',join(directory,'result.json'));
 if(outsource)await writeFile('work/r3b-latest-result-path.txt',join(directory,'result.json'));
 if(outsource&&!focusedPurchase)await writeFile('work/r3b-full-result-path.txt',join(directory,'result.json'));
 if(production)await writeFile('work/r3-latest-result-path.txt',join(directory,'result.json'));
 if(production&&!focusedPurchase)await writeFile('work/r3-full-result-path.txt',join(directory,'result.json'));
 if(delivery)await writeFile('work/r2c-latest-result-path.txt',join(directory,'result.json'));
 if(delivery&&!focusedPurchase)await writeFile('work/r2c-full-result-path.txt',join(directory,'result.json'));
 if(incoming)await writeFile('work/r2b-latest-result-path.txt',join(directory,'result.json'));
 if(incoming&&!focusedPurchase)await writeFile('work/r2b-full-result-path.txt',join(directory,'result.json'));
 if(procurement&&!focusedPurchase)await writeFile('work/r2-full-result-path.txt',join(directory,'result.json'));
 await writeFile(procurement?'work/r2-latest-result-path.txt':focusedCounts?'work/r1-count-latest-result-path.txt':'work/r1-latest-result-path.txt',join(directory,'result.json'));
 if(preview) {
   const webPort=Number(process.env.FACTORYOS_PREVIEW_WEB_PORT??3311);
   const apiPort=Number(process.env.FACTORYOS_PREVIEW_API_PORT??3313);
   if([webPort,apiPort].some(port=>!Number.isInteger(port)||port<1024||port>65535)||webPort===apiPort)throw new Error('预览前后端须使用不同的本机端口');
   const webOrigin='http://127.0.0.1:'+webPort;
   const apiOrigin='http://127.0.0.1:'+apiPort;
   const credentials=join(directory,'preview-credentials.json');
   const previewDatabase=planning?'factoryos_planning_test':costing?'factoryos_costing_test':treasury?'factoryos_treasury_test':accounting?'factoryos_accounting_test':payroll?'factoryos_payroll_test':personnel?'factoryos_personnel_test':quality?'factoryos_quality_test':outsource?'factoryos_outsource_test':production?'factoryos_production_test':delivery?'factoryos_delivery_test':incoming?'factoryos_incoming_test':procurement?'factoryos_procurement_test':counts?'factoryos_stock_count_test':workflow?'factoryos_stock_workflow_test':'factoryos_inventory_test';
   await command(process.execPath,['--require','ts-node/register','src/cli/prepare-inventory-preview.ts'],{...envFor(previewDatabase),INVENTORY_PREVIEW_CONFIRM:'ISOLATED_FIXTURES_ONLY',INVENTORY_PREVIEW_CREDENTIALS:credentials},resolve('apps/api'));
   const api=spawn(process.execPath,['apps/api/dist/main.js'],{cwd:root,env:{...envFor(previewDatabase),NODE_ENV:'development',APP_ORIGIN:webOrigin,API_PORT:String(apiPort)},windowsHide:true,stdio:'ignore'});
   const webRequire=createRequire(resolve('apps/web/package.json'));
   const web=spawn(process.execPath,[webRequire.resolve('next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(webPort)],{cwd:resolve('apps/web'),env:{...process.env,NODE_ENV:'production',FACTORYOS_VALIDATION_BUILD:process.env.FACTORYOS_VALIDATION_BUILD??'1',FACTORYOS_API_INTERNAL_ORIGIN:apiOrigin},windowsHide:true,stdio:'ignore'});
   previewProcesses.push(api,web);
   let ready=false;
   for(let attempt=0;attempt<30;attempt++) {
     if(api.exitCode!==null||web.exitCode!==null)throw new Error('预览服务退出，请检查 '+webPort+'/'+apiPort+' 端口及构建配置');
     try {const response=await fetch(webOrigin+'/api/health/ready');if(response.ok){ready=true;break;}}catch{ /* Wait for the owned API process to finish starting. */ }
     await new Promise(ok=>setTimeout(ok,500));
   }
   if(!ready)throw new Error('预览未就绪；请先按README构建专用代理地址');
   console.log(`库存虚构隔离预览 ${webOrigin}/${planning?'planning':costing?'costing':treasury?'treasury':accounting?'accounting':payroll?'payroll':personnel?'personnel':quality?'quality':outsource?'outsource':production?'production':delivery?'delivery':incoming?'incoming':procurement?'procurement':counts?'stock-control':workflow?'stock':'inventory'}；凭据只保存在 ${credentials}；Ctrl+C停止，不删除数据。`);
   await new Promise(ok=>{process.once('SIGINT',ok);process.once('SIGTERM',ok);api.once('exit',ok);web.once('exit',ok);});
 }
}catch(error){console.error(error.message);process.exitCode=1;}finally{
 for(const child of previewProcesses)if(child.exitCode===null)child.kill();
 if(upgraded)await upgraded.end();
 if(started){const req=createRequire(import.meta.resolve('embedded-postgres'));const {pg_ctl}=await import(pathToFileURL(req.resolve('@embedded-postgres/windows-x64')).href);try{await command(pg_ctl,['-D',join(directory,'pgdata'),'stop','-m','fast','-w','-t','60']);db.process=undefined;}catch{console.error('隔离集群停机失败');process.exitCode=1;}}
 await unlink(dump);
}
process.exit(process.exitCode??0);
