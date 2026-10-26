import EmbeddedPostgres from 'embedded-postgres';
import { readdir, access } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';

const url = new URL(process.env.DATABASE_URL ?? '');
if (process.env.APP_ENV !== 'test' || url.hostname !== '127.0.0.1' || url.pathname !== '/factoryos_demo_test' || url.port !== '55432') throw new Error('仅允许恢复本机固定端口的虚构演示库');
const root = resolve('work');
let directory = process.env.DEMO_DATA_DIRECTORY;
if (!directory) {
  const candidates = (await readdir(root, { withFileTypes: true })).filter(v => v.isDirectory() && /^iam-demo-\d+$/.test(v.name));
  if (candidates.length !== 1) throw new Error('存在多个演示目录，请在.env.demo设置DEMO_DATA_DIRECTORY为正确的work目录下pgdata路径');
  directory = resolve(root, candidates[0].name, 'pgdata');
}
directory = resolve(directory);
const rel = relative(root, directory);
if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('演示数据目录必须位于本工程work内');
await access(resolve(directory, 'PG_VERSION'));
const db = new EmbeddedPostgres({ databaseDir: directory, user: decodeURIComponent(url.username), password: decodeURIComponent(url.password), port: 55432, persistent: true, createPostgresUser: false, postgresFlags: ['-c', 'listen_addresses=127.0.0.1'], onLog: () => {}, onError: () => {} });
let started = false;
try {
  await db.start(); started = true;
  console.log('已有虚构演示库已恢复，仅监听127.0.0.1:55432；按Ctrl+C停止，不删除数据。');
  await new Promise(ok => { process.once('SIGINT', ok); process.once('SIGTERM', ok); });
} finally { if (started) await db.stop(); }
