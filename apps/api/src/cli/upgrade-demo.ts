import { DatabaseService } from '../database.service';
import { assertTestDatabase } from './seed-test';
import { seedMasterFixtures } from './seed-master';
import { seedWorkflowFixtures } from './seed-workflow';
import { seedPlmFixtures } from './seed-plm';
const db = new DatabaseService();
async function run() {
  assertTestDatabase();
  if (!await db.customer.findUnique({ where: { code: 'DEMO-C001' } })) await seedMasterFixtures(db);
  await seedWorkflowFixtures(db);
  await seedPlmFixtures(db);
  console.log('已有虚构演示账号已保留，档案示例数据已就绪。');
}
void run().catch(() => { console.error('演示数据升级失败，未覆盖已有账号。'); process.exitCode = 1; }).finally(() => db.$disconnect());
