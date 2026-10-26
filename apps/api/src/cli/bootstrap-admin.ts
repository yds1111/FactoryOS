import { config } from 'dotenv';
import { resolve } from 'node:path';
import { DatabaseService } from '../database.service';
import { initializeAdministrator } from '../iam/bootstrap';
config({ path: resolve(__dirname, '../../../../.env'), quiet: true });
const db = new DatabaseService();
async function run() {
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
  delete process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!password) throw new Error('必须通过临时环境变量提供初始化密码');
  const result = await initializeAdministrator(db, username, password);
  console.log(`管理员 ${result.username} 已创建，首次登录必须改密；初始化入口已永久关闭。`);
}
void run().catch(() => {
  console.error('初始化失败：请检查数据库连接、账号格式、密码长度（12–128）及是否已初始化。');
  process.exitCode = 1;
}).finally(() => db.$disconnect());
