import type { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from './seed-test';

export async function seedMasterFixtures(db: PrismaClient) {
  assertTestDatabase();
  const admin = await db.user.findUniqueOrThrow({ where: { username: 'demo.admin' }, include: { employee: true } });
  const supervisor = await db.user.findUniqueOrThrow({ where: { username: 'demo.supervisor' }, include: { employee: true } });
  const purchase = await db.user.findUniqueOrThrow({ where: { username: 'demo.purchase' }, include: { employee: true } });
  await db.$transaction(async tx => {
    await tx.customer.create({ data: { code: 'DEMO-C001', name: '虚构星桥制造客户', contact: '测试联系人甲', phone: 'TEST-NOT-A-PHONE', address: '虚构测试区示例路1号', paymentTerms: '示例：验收后30天', departmentId: supervisor.employee.departmentId, createdById: admin.id } });
    await tx.supplier.create({ data: { code: 'DEMO-S001', name: '虚构云杉外协厂', category: 'OUTSOURCE', contact: '测试联系人乙', phone: 'TEST-NOT-A-PHONE', qualifications: '虚构资质说明，仅用于测试，不代表认证', departmentId: purchase.employee.departmentId, createdById: purchase.id } });
    for (const [index, businessType] of (['CUSTOM_PROCESSING', 'CUSTOMER_MATERIAL', 'OWN_PRODUCT'] as const).entries()) {
      const snapshot = { name: ['虚构定制轴套', '虚构来料支架', '虚构自主装配件'][index], specification: '测试规格，不可用于真实生产', unit: '件', category: '测试成品', businessType, productionMode: index === 2 ? 'MTS' as const : 'MTO' as const, version: 'V1', createdById: supervisor.id };
      await tx.product.create({ data: { sku: `DEMO-P00${index + 1}`, ...snapshot, departmentId: supervisor.employee.departmentId, versions: { create: snapshot } } });
    }
    await tx.auditLog.create({ data: { actorId: admin.id, action: 'test.master.fixtures.created', outcome: 'SUCCESS' } });
  });
}
