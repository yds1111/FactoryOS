// Explicit demo-only, read-only source; restore into a newly created private cluster.
import EmbeddedPostgres from 'embedded-postgres';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { pathToFileURL } from 'node:url';
const requirePg = createRequire(import.meta.resolve('embedded-postgres'));
const { Client } = requirePg('pg');
const requireApi = createRequire(resolve('apps/api/package.json'));
const config = requireApi('dotenv').parse(await readFile('.env.demo'));
const sourceUrl = new URL(config.DATABASE_URL);
if (config.APP_ENV !== 'test' || config.NODE_ENV !== 'development' || sourceUrl.hostname !== '127.0.0.1' || sourceUrl.port !== '55432' || sourceUrl.pathname !== '/factoryos_demo_test') throw new Error('演示源身份不符，停止');
const runId = Date.now(), directory = resolve('work', `r0-restore-${runId}`), backupDirectory = resolve('backups', `r0-${runId}`);
await mkdir(directory, { recursive: true }); await mkdir(backupDirectory, { recursive: true });
function run(exe, args, env=process.env, cwd=process.cwd()) {
  return new Promise((ok, fail) => {
    const c=spawn(exe,args,{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']}); let output='';
    c.stdout.on('data',d=>{output+=d;}); c.stderr.on('data',()=>{});
    c.on('error',()=>fail(new Error('子进程启动失败，不输出连接信息')));
    c.on('exit',code=>code===0?ok(output):fail(new Error(`子进程退出 ${code}；停止恢复验收`)));
  });
}
if(process.platform==='win32') {
  const identity=(await run('whoami.exe',[])).trim();
  for(const dir of [directory,backupDirectory]) await run('icacls.exe',[dir,'/inheritance:r','/grant:r',`${identity}:(OI)(CI)F`]);
}
const source=new Client({connectionString:config.DATABASE_URL,connectionTimeoutMillis:5000});
const probe=createServer(); await new Promise(ok=>probe.listen(0,'127.0.0.1',ok)); const port=probe.address().port; await new Promise(ok=>probe.close(ok));
const password=randomBytes(32).toString('hex'), user='factoryos_r0_restore';
const cluster=new EmbeddedPostgres({databaseDir:resolve(directory,'pgdata'),user,password,port,persistent:true,createPostgresUser:false,authMethod:'scram-sha-256',postgresFlags:['-c','listen_addresses=127.0.0.1'],onLog:()=>{},onError:()=>{}});
const binaries=resolve(process.env.R0_PG_BIN ?? 'work/r0-tools/pgsql/bin');
const digest=value=>createHash('sha256').update(value).digest('hex');
async function structure(client) {
  const queries=[
    `select table_name,column_name,data_type,udt_name,is_nullable,column_default,numeric_precision,numeric_scale,datetime_precision from information_schema.columns where table_schema='public' order by table_name,ordinal_position`,
    `select c.relname,con.conname,pg_get_constraintdef(con.oid) definition from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' order by c.relname,con.conname`,
    `select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by tablename,indexname`,
    `select c.relname,t.tgname,pg_get_triggerdef(t.oid) definition from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and not t.tgisinternal order by c.relname,t.tgname`,
    `select p.proname,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by p.proname`,
    `select t.typname,e.enumlabel,e.enumsortorder from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' order by t.typname,e.enumsortorder`,
  ];
  const sections=[];
  for (const query of queries) {
    const rows=(await client.query(query)).rows;
    // pg_dump/restore flattens this associative AND group. Normalize only this
    // exact known expression, never discard arbitrary parentheses/constraints.
    for (const row of rows) if(row.conname==='EmployeeTask_values_check') row.definition=row.definition.replace('CHECK ((((progress >= 0) AND (progress <= 100)) AND ', 'CHECK (((progress >= 0) AND (progress <= 100) AND ');
    sections.push(rows);
  }
  return sections;
}
async function records(client) {
  const tables=(await client.query(`select tablename from pg_tables where schemaname='public' order by tablename`)).rows;
  const result={};
  for(const {tablename} of tables) {
    const quoted='"'+tablename.replaceAll('"','""')+'"';
    const rows=(await client.query(`select to_jsonb(t)::text row from ${quoted} t order by to_jsonb(t)::text`)).rows;
    result[tablename]={count:rows.length,sha256:digest(JSON.stringify(rows))};
  }
  for(const table of ['Attachment','PlmFile']) {
    const rows=(await client.query(`select content,size,sha256 from "${table}"`)).rows;
    for(const row of rows) if(row.size!==row.content.length || digest(row.content)!==row.sha256) throw new Error('附件长度或摘要不一致');
  }
  return result;
}
let started=false, target, expected;
try {
  await source.connect();
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const identity=(await source.query(`select current_database() name,host(inet_server_addr()) host,inet_server_port() port,current_setting('listen_addresses') listen,current_setting('server_version') version`)).rows[0];
  if(identity.name!=='factoryos_demo_test'||identity.host!=='127.0.0.1'||identity.port!==55432||identity.listen!=='127.0.0.1') throw new Error('实际源身份不符');
  const fixture=(await source.query(`select count(*)::int count,bool_and(username like 'demo.%') fictional from "User"`)).rows[0];
  if(!fixture.count||!fixture.fictional||!(await source.query(`select 1 from "AuditLog" where action='test.fixtures.created'`)).rowCount) throw new Error('非虚构演示源，停止');
  const migrations=(await source.query('select migration_name,checksum,finished_at,rolled_back_at from "_prisma_migrations" order by migration_name')).rows;
  const folders=(await readdir('apps/api/prisma/migrations',{withFileTypes:true})).filter(d=>d.isDirectory()).map(d=>d.name).sort();
  if(migrations.length!==folders.length||folders.length!==6) throw new Error('迁移数量不符');
  for(const [index,m] of migrations.entries()) if(m.migration_name!==folders[index]||!m.finished_at||m.rolled_back_at||digest(await readFile(resolve('apps/api/prisma/migrations',m.migration_name,'migration.sql')))!==m.checksum) throw new Error('迁移checksum或状态不符');
  const original=await records(source), sourceStructure=await structure(source), schema=digest(JSON.stringify(sourceStructure));
  const snapshot=(await source.query('select pg_export_snapshot() snapshot')).rows[0].snapshot;
  const dump=resolve(directory,'demo.dump');
  const sourceEnv={...process.env,PGPASSWORD:decodeURIComponent(sourceUrl.password),PGOPTIONS:'-c default_transaction_read_only=on'};
  await run(resolve(binaries,'pg_dump.exe'),['-h','127.0.0.1','-p','55432','-U',decodeURIComponent(sourceUrl.username),'-d','factoryos_demo_test','-Fc','--no-owner','--no-privileges',`--snapshot=${snapshot}`,'-f',dump],sourceEnv);
  const bytes=await readFile(dump), key=randomBytes(32), iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
  await writeFile(resolve(backupDirectory,'demo.dump.aesgcm'),encrypted,{flag:'wx'});
  await writeFile(resolve(directory,'backup-key.hex'),key.toString('hex'),{flag:'wx',mode:0o600});
  await unlink(dump);
  // Restore from the encrypted backup, not from the in-memory source dump.
  const saved=await readFile(resolve(backupDirectory,'demo.dump.aesgcm'));
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from((await readFile(resolve(directory,'backup-key.hex'))).toString(),'hex'),saved.subarray(0,12));
  decipher.setAuthTag(saved.subarray(-16));
  const plain=Buffer.concat([decipher.update(saved.subarray(12,-16)),decipher.final()]);
  if(digest(plain)!==digest(bytes)) throw new Error('备份解密校验失败');
  await writeFile(dump,plain,{flag:'wx',mode:0o600});
  await cluster.initialise(); await cluster.start(); started=true;
  await cluster.createDatabase('factoryos_r0_restore_test');
  await cluster.createDatabase('factoryos_r0_schema_test');
  const targetEnv={...process.env,PGPASSWORD:password};
  await run(resolve(binaries,'pg_restore.exe'),['-h','127.0.0.1','-p',String(port),'-U',user,'-d','factoryos_r0_restore_test','--no-owner','--no-privileges','--exit-on-error','--single-transaction',dump],targetEnv);
  target=cluster.getPgClient('factoryos_r0_restore_test'); await target.connect();
  const restored=await records(target);
  const restoredStructure=await structure(target);
  if(JSON.stringify(original)!==JSON.stringify(restored)||schema!==digest(JSON.stringify(restoredStructure))) {
    console.log(JSON.stringify({tableDifferences:Object.keys(original).filter(k=>JSON.stringify(original[k])!==JSON.stringify(restored[k])),structureSections:sourceStructure.map((s,i)=>JSON.stringify(s)===JSON.stringify(restoredStructure[i])?null:i).filter(i=>i!==null)}));
    await writeFile(resolve(directory,'structure-diff.json'),JSON.stringify({source:sourceStructure,target:restoredStructure},null,2));
    throw new Error('恢复结构或逐表内容不一致');
  }
  await run(process.execPath,['node_modules/prisma/build/index.js','migrate','deploy'],{...process.env,APP_ENV:'test',DATABASE_URL:`postgresql://${user}:${password}@127.0.0.1:${port}/factoryos_r0_schema_test`},resolve('apps/api'));
  expected=cluster.getPgClient('factoryos_r0_schema_test'); await expected.connect();
  if(schema!==digest(JSON.stringify(await structure(expected)))) throw new Error('实际数据库结构与六迁移重建结构不一致');
  await source.query('COMMIT');
  const result={source:identity,migrations:migrations.map(m=>({name:m.migration_name,checksum:m.checksum})),tables:original,tableCount:Object.keys(original).length,schemaHash:schema,encryptedBackupSha256:digest(encrypted),plaintextDumpSha256:digest(bytes),backupDirectory,privateKeyDirectory:directory,restoreDatabase:'factoryos_r0_restore_test',restorePort:port,attachmentsVerified:true,migrationStructureVerified:true};
  await writeFile(resolve(directory,'result.json'),JSON.stringify(result,null,2));
  await writeFile(resolve('work','r0-backup-latest.json'),JSON.stringify(result,null,2));
  await unlink(dump);
  console.log(JSON.stringify({result:resolve(directory,'result.json'),tableCount:result.tableCount,migrations:migrations.length,attachments:original.Attachment.count,designFiles:original.PlmFile.count,restore:'PASS',schema:'PASS'}));
} catch(error) { console.error(error.message.replace(/postgresql:\/\/\S+/g,'[redacted]')); process.exitCode=1; }
finally {
  await source.end(); if(target)await target.end(); if(expected)await expected.end();
  if(started) {
    const {pg_ctl}=await import(pathToFileURL(requirePg.resolve('@embedded-postgres/windows-x64')).href);
    try {await run(pg_ctl,['-D',resolve(directory,'pgdata'),'stop','-m','fast','-w','-t','15']); cluster.process=undefined;} catch {process.exitCode=1; console.error('独立恢复集群关闭失败');}
  }
}
process.exit(process.exitCode??0);
