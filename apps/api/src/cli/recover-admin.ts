import { config } from 'dotenv';
import { resolve } from 'node:path';
import { DatabaseService } from '../database.service';
import { recoverAdministrator } from '../iam/admin-recovery';
config({ path: resolve(__dirname, '../../../../.env'), quiet: true });
const db = new DatabaseService();
async function run() {
  if (process.env.FACTORYOS_ADMIN_RECOVERY_CONFIRM !== 'I_HAVE_VERIFIED_IDENTITY') throw new Error('服务器负责人必须先核实管理员身份并明确设置恢复确认变量');
  const username = process.env.RECOVERY_ADMIN_USERNAME ?? '', password = process.env.RECOVERY_ADMIN_PASSWORD ?? '';
  delete process.env.RECOVERY_ADMIN_PASSWORD;
  await recoverAdministrator(db, username, password);
  console.log('已有管理员已恢复：旧会话和重置链接已失效，下次登录必须修改临时密码。');
}
void run().catch(() => { console.error('管理员恢复失败。请核实确认变量、已有启用管理员账号和12–128字符的新临时密码；不会创建新账号或启用停用账号。'); process.exitCode = 1; }).finally(() => db.$disconnect());
