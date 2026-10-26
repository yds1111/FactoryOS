import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
const url = new URL(process.env.DATABASE_URL ?? '');
if (process.env.APP_ENV !== 'test' || url.hostname !== '127.0.0.1' || !url.pathname.endsWith('_test')) throw new Error('只允许升级本机隔离演示库');
function run(args) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, args, { cwd: resolve('apps/api'), env: process.env, stdio: 'inherit', windowsHide: true });
    child.on('error', fail);
    child.on('exit', code => code === 0 ? ok() : fail(new Error('演示升级失败')));
  });
}
await run(['node_modules/prisma/build/index.js', 'migrate', 'deploy']);
await run(['dist/cli/upgrade-demo.js']);
