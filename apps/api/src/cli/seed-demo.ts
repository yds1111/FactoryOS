import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseService } from '../database.service';
import { seedTestAccounts } from './seed-test';
import { seedMasterFixtures } from './seed-master';
import { seedWorkflowFixtures } from './seed-workflow';
const db = new DatabaseService();
async function run() {
  const accounts = await seedTestAccounts(db);
  await seedMasterFixtures(db);
  await seedWorkflowFixtures(db);
  const directory = resolve(__dirname, '../../../../work');
  await mkdir(directory, { recursive: true });
  await writeFile(resolve(directory, 'demo-credentials.json'), JSON.stringify(accounts, null, 2), { mode: 0o600 });
  console.log('虚构账号已创建，随机初始密码仅保存在被Git忽略的work/demo-credentials.json。');
}
void run().catch(() => {
  console.error('虚构账号初始化失败；仅允许空白本机_test数据库及APP_ENV=test。');
  process.exitCode = 1;
}).finally(() => db.$disconnect());
