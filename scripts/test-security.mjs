import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Each run uses a new private cluster. Never use DATABASE_URL from the caller.
const suite = process.argv.includes('--r0') ? 'r0' : process.argv.includes('--plm') ? 'plm' : process.argv.includes('--recovery') ? 'recovery' : process.argv.includes('--workflow') ? 'workflow' : process.argv.includes('--master') ? 'master' : 'security';
const database = `factoryos_${suite}_test`;
const directory = resolve('work', `${suite}-test-${Date.now()}`);
await mkdir(directory, { recursive: true });
const probe = createServer();
await new Promise((ok, fail) => { probe.once('error', fail); probe.listen(0, '127.0.0.1', ok); });
const port = probe.address().port;
await new Promise(ok => probe.close(ok));
const password = randomBytes(32).toString('hex');
const db = new EmbeddedPostgres({
  databaseDir: resolve(directory, 'pgdata'), user: 'factoryos_test', password, port,
  authMethod: 'scram-sha-256', persistent: true, createPostgresUser: false,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: () => {},
});
const env = { ...process.env, DATABASE_URL: `postgresql://factoryos_test:${password}@127.0.0.1:${port}/${database}`,
  APP_ENV: 'test', APP_ORIGIN: 'http://factoryos.test', NODE_ENV: 'test', R0_INTEGRATION: suite === 'r0' ? '1' : '0', PLM_INTEGRATION: suite === 'plm' ? '1' : '0', IAM_INTEGRATION: suite === 'security' ? '1' : '0', MASTER_INTEGRATION: suite === 'master' ? '1' : '0', WORKFLOW_INTEGRATION: suite === 'workflow' ? '1' : '0', RECOVERY_INTEGRATION: suite === 'recovery' ? '1' : '0' };
function run(args) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, args, { cwd: resolve('apps/api'), env, stdio: 'inherit', windowsHide: true });
    child.on('error', fail);
    child.on('exit', code => code === 0 ? ok() : fail(new Error(`验证进程退出码 ${code}`)));
  });
}
let started = false;
try {
  await db.initialise();
  await db.start();
  started = true;
  await db.createDatabase(database);
  await run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  if (process.argv.includes('--verify-failure-exit')) throw new Error('预期失败：验证测试工具正确返回非零退出码');
  console.log('隔离的真实PostgreSQL已启动，开始权限与会话集成测试。');
  await run(['--require', 'ts-node/register', '--test', `test/${suite}.integration.test.cjs`]);
  await writeFile(resolve(directory, 'result.txt'), `真实PostgreSQL ${suite} 集成测试通过。\n`);
} catch (error) {
  console.error(error instanceof Error ? error.message : '测试失败');
  process.exitCode = 1;
} finally {
  if (started && process.platform === 'win32') {
    // The pinned embedded-postgres Windows stop uses taskkill without checking
    // its exit status. Use PostgreSQL's bounded graceful stop instead.
    const requireFromPg = createRequire(import.meta.resolve('embedded-postgres'));
    const { pg_ctl } = await import(pathToFileURL(requireFromPg.resolve('@embedded-postgres/windows-x64')).href);
    try {
      await new Promise((ok, fail) => {
        const child = spawn(pg_ctl, ['-D', resolve(directory, 'pgdata'), 'stop', '-m', 'fast', '-w', '-t', '15'], { stdio: 'inherit', windowsHide: true, timeout: 20000 });
        child.on('error', fail);
        child.on('exit', code => code === 0 ? ok() : fail(new Error('测试数据库未能正常停止，请检查本轮work目录中的postmaster.pid')));
      });
      // Adapter for pinned embedded-postgres 18.4.0-beta.17: the process has
      // already exited; prevent its exit hook from waiting for a second exit.
      db.process = undefined;
      console.log('本轮独立测试数据库已正常关闭，文件保留。');
    } catch (error) {
      console.error(error.message); process.exitCode = 1;
      await db.stop();
    }
  } else if (started) await db.stop();
}
// async-exit-hook's beforeExit path may replace process.exitCode with zero.
// Preserve the actual test/migration result after database shutdown completes.
process.exit(process.exitCode ?? 0);
