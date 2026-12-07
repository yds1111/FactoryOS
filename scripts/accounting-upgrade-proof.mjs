import { projectBaselineProjection } from './project-upgrade-projection.mjs';
import{cp,mkdir,readdir,readFile,writeFile}from'node:fs/promises';
import{join,resolve}from'node:path';
import{randomUUID,createHash}from'node:crypto';
export async function proveAccountingUpgrade({db,command,envFor,directory,dump,port,user,password}){
 const baseline='factoryos_accounting_baseline_test',target='factoryos_accounting_restore_test',bin=resolve(process.env.R0_PG_BIN??'work/r0-tools/pgsql/bin');
 await db.createDatabase(baseline);await db.createDatabase(target);
 const restore=(name,file)=>command(join(bin,'pg_restore.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',name,'--no-owner','--no-privileges','--single-transaction','--exit-on-error',file],{...process.env,PGPASSWORD:password},process.cwd(),true);
 await restore(baseline,dump);const folder=join(directory,'accounting-baseline-schema');await mkdir(join(folder,'migrations'),{recursive:true});await cp('apps/api/prisma/schema.prisma',join(folder,'schema.prisma'));
 const names=(await readdir('apps/api/prisma/migrations',{withFileTypes:true})).filter(d=>d.isDirectory()&&d.name<='202610300004_payroll_trigger_record_scope').map(d=>d.name).sort();if(names.length!==46)throw new Error('R4b基线身份不符');
 for(const n of names)await cp(join('apps/api/prisma/migrations',n),join(folder,'migrations',n),{recursive:true});await cp('apps/api/prisma/migrations/migration_lock.toml',join(folder,'migrations/migration_lock.toml'));
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy','--schema',join(folder,'schema.prisma')],envFor(baseline),resolve('apps/api'));
 const a=db.getPgClient(baseline);await a.connect();let b;
 try{const u=(await a.query('SELECT u.id,u."employeeId",e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" WHERE u.username=\'demo.admin\'')).rows[0];
 await a.query('INSERT INTO "EmployeePrivateProfile"(id,"employeeId","documentType","documentNumber","homeAddress","familyContact","familyPhone","bankName","bankAccount","updatedById","updatedAt") VALUES($1,$2,\'虚构证件\',\'FICTIONAL-NOT-REAL\',\'虚构地址\',\'虚构联系人\',\'FICTIONAL\',\'虚构银行\',\'FICTIONAL-NOT-BANK\',$3,now())',[randomUUID(),u.employeeId,u.id]);
 await a.query('INSERT INTO "LaborContract"(id,code,"employeeId","departmentId","createdById","startsOn","signedOn",kind,note) VALUES($1,\'PAYROLL-UPGRADE-CONTRACT\',$2,$3,$4,\'2026-01-01\',\'2026-01-01\',\'OPEN_ENDED\',\'虚构升级核对\')',[randomUUID(),u.employeeId,u.departmentId,u.id]);
 const tables=(await a.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>r.tablename),snapshot={};if(tables.length!==133)throw new Error('R4a表数量不符');
 for(const t of tables)snapshot[t]=(await a.query(`SELECT (to_jsonb(t)-'planningOrderId')::text row FROM "${t}" t ORDER BY (to_jsonb(t)-'planningOrderId')::text`)).rows;
 const file=join(directory,'r4b-before-accounting.dump');await command(join(bin,'pg_dump.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d',baseline,'-Fc','--no-owner','--no-privileges','-f',file],{...process.env,PGPASSWORD:password},process.cwd(),true);const sha256=createHash('sha256').update(await readFile(file)).digest('hex');await restore(target,file);b=db.getPgClient(target);await b.connect();
 for(const t of tables)if(JSON.stringify(snapshot[t])!==JSON.stringify((await b.query(`SELECT (to_jsonb(t)-'planningOrderId')::text row FROM "${t}" t ORDER BY (to_jsonb(t)-'planningOrderId')::text`)).rows))throw new Error('R4a独立恢复记录不一致');
 await command(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],envFor(target),resolve('apps/api'));
 if((await b.query('SELECT count(*)::int n FROM "BusinessDocument" WHERE "planningOrderId" IS NOT NULL')).rows[0].n)throw new Error('历史工单不得伪造计划来源');
 for(const t of tables){const projection=projectBaselineProjection(t,"to_jsonb(t)-'planningOrderId'");const rows=(await b.query(`SELECT (${projection})::text row FROM "${t}" t ORDER BY (${projection})::text`)).rows;if(['Permission','RolePermission','AuditLog','_prisma_migrations'].includes(t)){const all=new Set(rows.map(r=>r.row));if(snapshot[t].some(r=>!all.has(r.row)))throw new Error('旧目录被覆盖');}else if(JSON.stringify(snapshot[t])!==JSON.stringify(rows))throw new Error('R4a旧记录变化：'+t);}
 for(const t of ['Attachment','PlmFile'])for(const r of(await b.query(`SELECT content,size,sha256 FROM "${t}"`)).rows)if(r.content.length!==r.size||createHash('sha256').update(r.content).digest('hex')!==r.sha256)throw new Error('附件完整性失败');
 await writeFile(join(directory,'accounting-upgrade-proof.json'),JSON.stringify({baselineMigrations:46,tables:tables.length,backupSha256:sha256,restore:'PASS',oldRows:'PASS',attachments:'PASS',sourceDatabaseAccessed:false},null,2));console.log('R4b 133表、虚构私密侧表/合同：备份→独立恢复→会计模拟升级→旧记录与附件核对 PASS');
 }finally{await b?.end();await a.end();}
}
