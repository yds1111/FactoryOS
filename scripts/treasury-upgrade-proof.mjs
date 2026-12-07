import { projectBaselineProjection } from './project-upgrade-projection.mjs';
import{cp,mkdir,readdir,readFile,writeFile}from'node:fs/promises';
import{join,resolve}from'node:path';
import{randomUUID,createHash}from'node:crypto';
export async function proveTreasuryUpgrade({db,command,envFor,directory,dump,port,user,password}){
 const baseline='factoryos_treasury_baseline_test',target='factoryos_treasury_restore_test',bin=resolve(process.env.R0_PG_BIN??'work/r0-tools/pgsql/bin');
 await db.createDatabase(baseline);await db.createDatabase(target);
 const restore=(name,file)=>command(join(bin,'pg_restore.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',name,'--no-owner','--no-privileges','--single-transaction','--exit-on-error',file],{...process.env,PGPASSWORD:password},process.cwd(),true);
 await restore(baseline,dump);const folder=join(directory,'treasury-baseline-schema');await mkdir(join(folder,'migrations'),{recursive:true});await cp('apps/api/prisma/schema.prisma',join(folder,'schema.prisma'));
 const names=(await readdir('apps/api/prisma/migrations',{withFileTypes:true})).filter(d=>d.isDirectory()&&d.name<='202610310001_accounting_history_hardening').map(d=>d.name).sort();if(names.length!==49)throw new Error('R4b基线身份不符');
 for(const n of names)await cp(join('apps/api/prisma/migrations',n),join(folder,'migrations',n),{recursive:true});await cp('apps/api/prisma/migrations/migration_lock.toml',join(folder,'migrations/migration_lock.toml'));
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy','--schema',join(folder,'schema.prisma')],envFor(baseline),resolve('apps/api'));
 const a=db.getPgClient(baseline);await a.connect();let b;
 try{const u=(await a.query('SELECT u.id,u."employeeId",e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" WHERE u.username=\'demo.admin\'')).rows[0];
 await a.query('INSERT INTO "EmployeePrivateProfile"(id,"employeeId","documentType","documentNumber","homeAddress","familyContact","familyPhone","bankName","bankAccount","updatedById","updatedAt") VALUES($1,$2,\'虚构证件\',\'FICTIONAL-NOT-REAL\',\'虚构地址\',\'虚构联系人\',\'FICTIONAL\',\'虚构银行\',\'FICTIONAL-NOT-BANK\',$3,now())',[randomUUID(),u.employeeId,u.id]);
 await a.query('INSERT INTO "LaborContract"(id,code,"employeeId","departmentId","createdById","startsOn","signedOn",kind,note) VALUES($1,\'PAYROLL-UPGRADE-CONTRACT\',$2,$3,$4,\'2026-01-01\',\'2026-01-01\',\'OPEN_ENDED\',\'虚构升级核对\')',[randomUUID(),u.employeeId,u.departmentId,u.id]);
 const people=(await a.query('SELECT id FROM "User" ORDER BY id LIMIT 3')).rows;if(people.length!==3)throw new Error('历史会计三人职责夹具不足');
 const book=randomUUID(),period=randomUUID(),dr=randomUUID(),cr=randomUUID(),journal=randomUUID();
 await a.query('BEGIN');
 await a.query(`INSERT INTO "AccountingBook"(id,code,name,"entityName","departmentId","startsOn","createdById") VALUES($1,'TREASURY-UPGRADE-BOOK','虚构历史会计账套','虚构恢复核验主体',$2,'2026-01-01',$3)`,[book,u.departmentId,people[0].id]);
 await a.query(`INSERT INTO "AccountingPeriod"(id,"bookId",code,"startsOn","endsOn","createdById") VALUES($1,$2,'2026-01','2026-01-01','2026-01-31',$3)`,[period,book,people[0].id]);
 await a.query(`INSERT INTO "Account"(id,"bookId",code,name,kind,"normalSide","createdById") VALUES($1,$2,'SIM-ASSET','虚构资产','ASSET','DEBIT',$3),($4,$2,'SIM-EQUITY','虚构权益','EQUITY','CREDIT',$3)`,[dr,book,people[0].id,cr]);
 await a.query(`INSERT INTO "Journal"(id,"bookId","periodId",code,kind,"businessDate",description,"evidenceReference","createdById") VALUES($1,$2,$3,'TREASURY-UPGRADE-JOURNAL','OPENING','2026-01-01','虚构已过账历史期初','FICTIONAL-TRIAL',$4)`,[journal,book,period,people[0].id]);
 await a.query(`INSERT INTO "JournalLine"(id,"journalId","accountId",position,"accountCodeSnapshot","accountNameSnapshot",summary,debit,credit) VALUES($1,$2,$3,1,'SIM-ASSET','虚构资产','虚构历史',100,0),($4,$2,$5,2,'SIM-EQUITY','虚构权益','虚构历史',0,100)`,[randomUUID(),journal,dr,randomUUID(),cr]);
 await a.query(`UPDATE "Journal" SET status='SUBMITTED',revision=2,"contentHash"='FICTIONAL-HASH' WHERE id=$1`,[journal]);
 await a.query(`INSERT INTO "JournalApprovalHistory"(id,"journalId","actorId",action,revision,"contentHash") VALUES($1,$2,$3,'SIMULATION_SUBMIT',2,'FICTIONAL-HASH')`,[randomUUID(),journal,people[0].id]);
 await a.query(`UPDATE "Journal" SET status='REVIEWED',revision=3,"reviewedById"=$2 WHERE id=$1`,[journal,people[1].id]);
 await a.query(`INSERT INTO "JournalApprovalHistory"(id,"journalId","actorId",action,revision,"contentHash") VALUES($1,$2,$3,'SIMULATION_REVIEW',3,'FICTIONAL-HASH')`,[randomUUID(),journal,people[1].id]);
 await a.query(`UPDATE "Journal" SET status='POSTED',revision=4,"postedById"=$2,"postedAt"=now() WHERE id=$1`,[journal,people[2].id]);
 await a.query(`INSERT INTO "JournalApprovalHistory"(id,"journalId","actorId",action,revision,"contentHash") VALUES($1,$2,$3,'SIMULATION_POST',4,'FICTIONAL-HASH')`,[randomUUID(),journal,people[2].id]);
 await a.query('COMMIT');
 const tables=(await a.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename),snapshot={};if(tables.length!==143)throw new Error('R4a表数量不符');
 for(const t of tables)snapshot[t]=(await a.query(`SELECT (to_jsonb(t)-'planningOrderId')::text row FROM "${t}" t ORDER BY (to_jsonb(t)-'planningOrderId')::text`)).rows;
 const file=join(directory,'r5-before-treasury.dump');await command(join(bin,'pg_dump.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',baseline,'-Fc','--no-owner','--no-privileges','-f',file],{...process.env,PGPASSWORD:password},process.cwd(),true);const sha256=createHash('sha256').update(await readFile(file)).digest('hex');await restore(target,file);b=db.getPgClient(target);await b.connect();
 for(const t of tables)if(JSON.stringify(snapshot[t])!==JSON.stringify((await b.query(`SELECT (to_jsonb(t)-'planningOrderId')::text row FROM "${t}" t ORDER BY (to_jsonb(t)-'planningOrderId')::text`)).rows))throw new Error('R4a独立恢复记录不一致');
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor(target),resolve('apps/api'));
 if((await b.query('SELECT count(*)::int n FROM "BusinessDocument" WHERE "planningOrderId" IS NOT NULL')).rows[0].n)throw new Error('历史工单不得伪造计划来源');
 for(const t of tables){const projection=projectBaselineProjection(t,"to_jsonb(t)-'planningOrderId'");const rows=(await b.query(`SELECT (${projection})::text row FROM "${t}" t ORDER BY (${projection})::text`)).rows;if(['Permission','RolePermission','AuditLog','_prisma_migrations'].includes(t)){const all=new Set(rows.map(r=>r.row));if(snapshot[t].some(r=>!all.has(r.row)))throw new Error('旧目录被覆盖');}else if(JSON.stringify(snapshot[t])!==JSON.stringify(rows))throw new Error('R4a旧记录变化：'+t);}
 for(const t of ['Attachment','PlmFile'])for(const r of(await b.query(`SELECT content,size,sha256 FROM "${t}"`)).rows)if(r.content.length!==r.size||createHash('sha256').update(r.content).digest('hex')!==r.sha256)throw new Error('附件完整性失败');
 await writeFile(join(directory,'treasury-upgrade-proof.json'),JSON.stringify({baselineMigrations:49,tables:tables.length,backupSha256:sha256,restore:'PASS',oldRows:'PASS',attachments:'PASS',sourceDatabaseAccessed:false},null,2));console.log('R5核心143表、虚构私密侧表/合同：备份→独立恢复→资金模拟升级→旧记录与附件核对 PASS');
 }finally{await b?.end();await a.end();}
}
