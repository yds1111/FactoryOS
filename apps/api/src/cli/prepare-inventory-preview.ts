import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from './seed-test';
import { recoverAdministrator } from '../iam/admin-recovery';
import { hashPassword } from '../iam/password';
import { securityLock } from '../iam/auth.service';
async function main() {
  assertTestDatabase();
  const url = new URL(process.env.DATABASE_URL!);
  if (!['/factoryos_inventory_test','/factoryos_stock_workflow_test','/factoryos_stock_count_test','/factoryos_procurement_test','/factoryos_incoming_test','/factoryos_delivery_test','/factoryos_production_test','/factoryos_outsource_test','/factoryos_quality_test','/factoryos_personnel_test','/factoryos_payroll_test','/factoryos_accounting_test','/factoryos_treasury_test','/factoryos_costing_test','/factoryos_planning_test'].includes(url.pathname) || process.env.INVENTORY_PREVIEW_CONFIRM !== 'ISOLATED_FIXTURES_ONLY') throw new Error('仅供库存隔离预览');
  const file = resolve(process.env.INVENTORY_PREVIEW_CREDENTIALS ?? '');
  const rel = relative(resolve(__dirname, '../../../../work'), file);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('凭据只能写入本项目work私有目录');
  const db = new PrismaClient();
  try {
    const password = randomBytes(32).toString('hex');
    await recoverAdministrator(db, 'demo.admin', password);
    const accounts=[{username:'demo.admin',password}];
    for(const username of [...(['/factoryos_payroll_test','/factoryos_accounting_test','/factoryos_treasury_test','/factoryos_costing_test','/factoryos_planning_test'].includes(url.pathname)?['demo.finance']:[]),'demo.supervisor','demo.warehouse','demo.quality',...(['/factoryos_production_test','/factoryos_outsource_test','/factoryos_quality_test','/factoryos_personnel_test','/factoryos_payroll_test','/factoryos_accounting_test','/factoryos_treasury_test','/factoryos_costing_test','/factoryos_planning_test'].includes(url.pathname)?['demo.employee']:[]),...(['/factoryos_procurement_test','/factoryos_incoming_test','/factoryos_delivery_test','/factoryos_production_test','/factoryos_outsource_test','/factoryos_quality_test','/factoryos_personnel_test','/factoryos_payroll_test','/factoryos_accounting_test','/factoryos_treasury_test','/factoryos_costing_test','/factoryos_planning_test'].includes(url.pathname)?['demo.purchase']:[])]){
      const next=randomBytes(32).toString('hex');const passwordHash=await hashPassword(next);
      await db.$transaction(async tx=>{await securityLock(tx);const u=await tx.user.findUniqueOrThrow({where:{username}});await tx.user.update({where:{id:u.id},data:{passwordHash,mustChangePassword:true}});await tx.session.deleteMany({where:{userId:u.id}});});accounts.push({username,password:next});
    }
    // This allowlisted, newly created fictional preview database just ran login tests.
    // Start its interactive demonstration with a fresh limit window; runtime limits stay unchanged.
    await db.$transaction(async tx=>{await securityLock(tx);await tx.loginRateLimit.deleteMany();await tx.auditLog.create({data:{action:'preview.login-window.initialized',outcome:'SUCCESS',details:{fictionalFixturesOnly:true}}});});
    await writeFile(file, JSON.stringify({ username: 'demo.admin', password, accounts, purpose: '虚构隔离预览；首次登录必须改密' }, null, 2), { flag: 'wx', mode: 0o600 });
  } finally { await db.$disconnect(); }
}
void main().catch(() => { console.error('隔离预览账号准备失败，不输出凭据。'); process.exitCode = 1; });
