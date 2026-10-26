import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

// Intentional dedicated local demo cluster. No caller DATABASE_URL is used.
const directory = resolve('work', `iam-demo-${Date.now()}`);
await mkdir(directory, { recursive: true });
const password = randomBytes(32).toString('hex');
const port = 55432;
const url = `postgresql://factoryos_demo:${password}@127.0.0.1:${port}/factoryos_demo_test`;
const env = { ...process.env, DATABASE_URL: url, APP_ENV: 'test', NODE_ENV: 'development', APP_ORIGIN: 'http://localhost:3000' };
const db = new EmbeddedPostgres({
  databaseDir: resolve(directory, 'pgdata'), user: 'factoryos_demo', password, port,
  authMethod: 'scram-sha-256', persistent: true, createPostgresUser: false,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: () => {},
});
function run(args) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, args, { cwd: resolve('apps/api'), env, stdio: 'inherit', windowsHide: true });
    child.on('error', fail);
    child.on('exit', code => code === 0 ? ok() : fail(new Error('演示初始化失败')));
  });
}
let started = false;
try {
  await db.initialise();
  await db.start();
  started = true;
  await db.createDatabase('factoryos_demo_test');
  await run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
  await run(['--require', 'ts-node/register', 'src/cli/seed-demo.ts']);
  await writeFile(resolve('.env.demo'), `DATABASE_URL=${url}\nAPP_ENV=test\nNODE_ENV=development\nAPP_ORIGIN=http://localhost:3000\nAPI_PORT=3001\nDEMO_DATA_DIRECTORY=${resolve(directory, 'pgdata').replaceAll('\\', '/')}\n`, { mode: 0o600 });
  console.log('演示数据库已就绪（仅127.0.0.1:55432）。另开终端运行 pnpm demo:api 和 pnpm --filter @factoryos/web dev。按Ctrl+C停止数据库。');
  await new Promise(ok => { process.once('SIGINT', ok); process.once('SIGTERM', ok); });
} catch {
  console.error('演示数据库无法启动或初始化，请检查55432端口及本地运行条件。');
  process.exitCode = 1;
} finally {
  if (started) await db.stop();
}
