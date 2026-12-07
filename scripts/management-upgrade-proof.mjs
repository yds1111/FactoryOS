import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { projectBaselineProjection } from './project-upgrade-projection.mjs';

const schema = 'apps/api/prisma';
const baselines = {
  recruitment: { label: 'R6', cutoff: '202611040005_planning_shortage_and_mto', migrationCount: 62, tableCount: 183 },
  oa: { label: 'R7-E', cutoff: '202611140003_assets', migrationCount: 68, tableCount: 218 },
  assets: { label: 'R7-D', cutoff: '202611140002_equipment', migrationCount: 67, tableCount: 213 },
  equipment: { label: 'R7-C', cutoff: '202611140001_training', migrationCount: 66, tableCount: 208 },
  training: { label: 'R7-B', cutoff: '202611120003_performance', migrationCount: 65, tableCount: 200 },
  performance: { label: 'R7-A', cutoff: '202611120002_recruitment_hire_trigger', migrationCount: 64, tableCount: 192 },
};
const hash = data => createHash('sha256').update(data).digest('hex');

export async function proveManagementUpgrade({ db, command, envFor, directory, dump, port, user, password, proveRollback }, pack) {
  const { label, cutoff, migrationCount, tableCount } = baselines[pack];
  const baseline = 'factoryos_' + pack + '_baseline_test';
  const target = 'factoryos_' + pack + '_restore_test';
  const bin = resolve(process.env.R0_PG_BIN ?? 'work/r0-tools/pgsql/bin');
  const connection = ['-h', '127.0.0.1', '-p', String(port), '-U', user];
  const env = { ...process.env, PGPASSWORD: password };
  const restore = (name, file) => command(join(bin, 'pg_restore.exe'), [
    ...connection, '-d', name, '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', file,
  ], env, process.cwd(), true);
  const migrate = (name, file) => command(process.execPath, [
    'node_modules/prisma/build/index.js', 'migrate', 'deploy', '--schema', file,
  ], envFor(name), resolve('apps/api'));

  const folder = join(directory, pack + '-baseline-schema');
  await mkdir(join(folder, 'migrations'), { recursive: true });
  await cp(join(schema, 'schema.prisma'), join(folder, 'schema.prisma'));
  await cp(join(schema, 'migrations', 'migration_lock.toml'), join(folder, 'migrations', 'migration_lock.toml'));
  const migrations = (await readdir(join(schema, 'migrations'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && entry.name <= cutoff).map(entry => entry.name).sort();
  if (migrations.length !== migrationCount || migrations.at(-1) !== cutoff) throw new Error(label + ' 基线迁移身份不符');
  for (const name of migrations) await cp(join(schema, 'migrations', name), join(folder, 'migrations', name), { recursive: true });
  await db.createDatabase(baseline);
  await db.createDatabase(target);
  await restore(baseline, dump);
  await migrate(baseline, join(folder, 'schema.prisma'));

  const source = db.getPgClient(baseline);
  const restored = db.getPgClient(target);
  await source.connect();
  let connected = false;
  try {
    if (pack === 'performance') {
      const owner = (await source.query('SELECT u.id,e."departmentId",e."positionId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" WHERE e."positionId" IS NOT NULL LIMIT 1')).rows[0];
      if (!owner) throw new Error('缺少招聘升级虚构数据');
      await source.query('INSERT INTO "HeadcountPlan" (id,code,"departmentId","positionId",seats,rationale,"createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,5,$4,$5)',
        ['R7B-UPGRADE-FICTIONAL', owner.departmentId, owner.positionId, '虚构招聘历史', owner.id]);
    }
    if (pack === 'training') {
      const owner = (await source.query('SELECT u.id,e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" LIMIT 1')).rows[0];
      if (!owner) throw new Error('缺少绩效升级虚构数据');
      await source.query('INSERT INTO "KpiVersion"(id,code,"departmentId",title,version,"createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,1,$4)',
        ['R7C-UPGRADE-FICTIONAL',owner.departmentId,'虚构绩效历史',owner.id]);
    }
    if (pack === 'equipment') {
      const owner = (await source.query('SELECT u.id,e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" LIMIT 1')).rows[0];
      if (!owner) throw new Error('缺少培训升级虚构数据');
      await source.query('INSERT INTO "TrainingQualification"(id,code,"departmentId",name,"validityDays","createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,90,$4)',
        ['R7D-UPGRADE-FICTIONAL',owner.departmentId,'虚构培训资质历史',owner.id]);
    }
    if (pack === 'assets') {
      const owner = (await source.query('SELECT u.id,e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" LIMIT 1')).rows[0];
      if (!owner) throw new Error('缺少设备升级虚构数据');
      await source.query('INSERT INTO "WorkCenter"(id,code,name,"departmentId","dailyMinutes","createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,420,$4)',
        ['R7E-UPGRADE-FICTIONAL','虚构工作中心历史',owner.departmentId,owner.id]);
    }
    if(pack==='oa'){
      const owner=(await source.query('SELECT u.id,e.id AS "employeeId",e."departmentId" FROM "User" u JOIN "Employee" e ON e.id=u."employeeId" LIMIT 1')).rows[0];
      if(!owner)throw new Error('缺少资产升级虚构数据');
      const {id}=(await source.query('INSERT INTO "AccountingBook"(id,code,name,"entityName","departmentId","startsOn","createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6) RETURNING id',
        ['R7F-SIM-BOOK','虚构旧账套','虚构主体',owner.departmentId,'2026-01-01',owner.id])).rows[0];
      await source.query('INSERT INTO "AssetRule"(id,"bookId",code,title,months,"residualRate","effectiveOn","createdById") VALUES (gen_random_uuid()::text,$1,$2,$3,12,0,$4,$5)',
        [id,'R7F-SIM-DEP','虚构旧折旧规则','2026-01-01',owner.id]);
      await source.query('INSERT INTO "EngineeringProject"(id,code,name,"departmentId","createdById",active) VALUES(gen_random_uuid()::text,$1,$2,$3,$4,false)',
        ['LEGACY-ENG-INACTIVE','虚构旧停用工程项目',owner.departmentId,owner.id]);
      await source.query(`INSERT INTO "RdProject"(id,code,name,"businessType",status,"departmentId","responsibleId","createdById","dueDate")
        VALUES(gen_random_uuid()::text,$1,$2,'OWN_PRODUCT','COMPLETED',$3,$4,$5,'2026-01-01')`,
        ['LEGACY-RD-COMPLETE','虚构旧已完成研发',owner.departmentId,owner.employeeId,owner.id]);
    }
    const tables = (await source.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(row => row.tablename);
    if (tables.length !== tableCount) throw new Error(label + ' 基线表数量不符');
    const projection = (client, table, upgraded = false) => client.query(
      'SELECT (' + (upgraded ? projectBaselineProjection(table) : 'to_jsonb(t)') + ')::text row FROM "' + table + '" t ORDER BY 1',
    ).then(result => result.rows);
    const snapshots = {};
    for (const table of tables) snapshots[table] = await projection(source, table);
    const file = join(directory, 'before-' + pack + '.dump');
    await command(join(bin, 'pg_dump.exe'), [...connection, '-d', baseline, '-Fc', '--no-owner', '--no-privileges', '-f', file], env, process.cwd(), true);
    const sha256 = hash(await readFile(file));
    await restore(target, file);
    await restored.connect();
    connected = true;
    for (const table of tables) {
      if (JSON.stringify(snapshots[table]) !== JSON.stringify(await projection(restored, table))) throw new Error(label + ' 恢复记录不符：' + table);
    }
    await migrate(target, resolve(schema, 'schema.prisma'));
    if (pack === 'oa') {
      const engineering = (await restored.query('SELECT active,"completedAt","deletedAt" FROM "EngineeringProject" WHERE code=$1',['LEGACY-ENG-INACTIVE'])).rows[0];
      const research = (await restored.query('SELECT status,"deletedAt" FROM "RdProject" WHERE code=$1',['LEGACY-RD-COMPLETE'])).rows[0];
      if (!engineering || engineering.active || engineering.completedAt || engineering.deletedAt || research?.status !== 'COMPLETED' || research.deletedAt)
        throw new Error('旧项目状态被改写或伪造完成／删除日期');
    }
    for (const table of tables) {
      const actual = await projection(restored, table, true);
      if (table === '_prisma_migrations' || table === 'Permission') {
        const known = new Set(actual.map(row => row.row));
        if (!snapshots[table].every(row => known.has(row.row))) throw new Error('历史迁移记录变化');
      } else if (JSON.stringify(snapshots[table]) !== JSON.stringify(actual)) throw new Error(label + ' 历史记录变化：' + table);
    }
    const applied = (await restored.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"')).rows;
    for (const migration of applied) {
      if (!migration.finished_at || migration.rolled_back_at || migration.checksum !== hash(await readFile(join(schema, 'migrations', migration.migration_name, 'migration.sql'))))
        throw new Error('迁移状态或摘要不一致');
    }
    let attachments = 0;
    for (const table of ['Attachment', 'PlmFile']) {
      for (const row of (await restored.query('SELECT content,size,sha256 FROM "' + table + '"')).rows) {
        if (row.content.length !== row.size || hash(row.content) !== row.sha256) throw new Error('附件字节摘要不符');
        attachments++;
      }
    }
    let rollback;
    if (proveRollback && pack === 'oa') {
      const name = 'factoryos_oa_rollback_test';
      const start = performance.now();
      await db.createDatabase(name);
      await restore(name, file);
      const fallback = db.getPgClient(name);
      await fallback.connect();
      try {
        await fallback.query('BEGIN READ ONLY');
        const actual = (await fallback.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(row => row.tablename);
        if (JSON.stringify(actual) !== JSON.stringify(tables)) throw new Error('回退结构不一致');
        for (const table of tables) {
          if (JSON.stringify(snapshots[table]) !== JSON.stringify(await projection(fallback, table))) throw new Error('回退历史不一致：' + table);
        }
        await fallback.query('COMMIT');
        rollback = { restoredDatabase: name, tables: tables.length, migrations: snapshots._prisma_migrations.length,
          elapsedMs: Math.round(performance.now() - start), strategy: 'separate database from pre-upgrade dump', result: 'PASS' };
      } finally {
        await fallback.end();
      }
    }
    const summary = { baselineMigrations: migrations.length, applied: applied.length, oldTables: tables.length,
      oldRows: Object.values(snapshots).reduce((sum, rows) => sum + rows.length, 0), attachments, sha256, sourceDatabaseAccessed: false, rollback, result: 'PASS' };
    await writeFile(join(directory, pack + '-upgrade-proof.json'), JSON.stringify(summary, null, 2));
    console.log(label + ' 基线备份、独立恢复、' + pack + ' 升级和历史/附件核对通过。');
  } finally {
    if (connected) await restored.end();
    await source.end();
  }
}
