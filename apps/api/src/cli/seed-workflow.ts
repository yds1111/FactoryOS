import type { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from './seed-test';
export async function seedWorkflowFixtures(db: PrismaClient) {
  assertTestDatabase();
  const supervisor = await db.user.findUniqueOrThrow({ where: { username: 'demo.supervisor' }, include: { employee: true } });
  const employee = await db.user.findUniqueOrThrow({ where: { username: 'demo.employee' } });
  const admin = await db.user.findUniqueOrThrow({ where: { username: 'demo.admin' } });
  const product = await db.product.findUniqueOrThrow({ where: { sku: 'DEMO-P003' }, include: { versions: true } });
  const customer = await db.customer.findUniqueOrThrow({ where: { code: 'DEMO-C001' } });
  const dueDate = new Date('2026-12-31T00:00:00Z');
  await db.$transaction(async tx => {
    if (await tx.employeeTask.findUnique({ where: { code: 'DEMO-TASK-001' } })) return;
    await tx.businessDocument.create({ data: { code: 'DEMO-SO-001', kind: 'SALES_ORDER', title: '虚构自主产品销售订单', departmentId: supervisor.employee.departmentId, createdById: admin.id, responsibleId: supervisor.employeeId, dueDate, customerId: customer.id, productionMode: 'MTS', totalAmount: '1250.50', notes: '仅演示，不代表真实交易', lines: { create: { position: 1, productVersionId: product.versions[0].id, quantity: '10', unitPrice: '125.05', amount: '1250.50' } } } });
    const work = await tx.businessDocument.create({ data: { code: 'DEMO-WO-001', kind: 'WORK_ORDER', title: '虚构自主备货工单', departmentId: supervisor.employee.departmentId, createdById: supervisor.id, responsibleId: supervisor.employeeId, dueDate, startDate: new Date('2026-10-01T00:00:00Z'), productionMode: 'MTS', productVersionId: product.versions[0].id, plannedQuantity: '10', status: 'RELEASED', notes: '虚构演示，请勿用于真实生产' } });
    await tx.employeeTask.create({ data: { code: 'DEMO-TASK-001', title: '虚构自主装配件加工', instructions: '完成后记录合格、不良数量；有异常请拍照说明。演示数据不能用于实际生产。', kind: 'PRODUCTION', departmentId: supervisor.employee.departmentId, assignedById: supervisor.id, assigneeId: employee.employeeId, workOrderId: work.id, dueDate, plannedQuantity: '10' } });
    await tx.employeeTask.create({ data: { code: 'DEMO-TASK-002', title: '虚构现场整理与交接', instructions: '通过普通日报记录非生产工作，与生产报工分开计时。', kind: 'GENERAL', departmentId: supervisor.employee.departmentId, assignedById: supervisor.id, assigneeId: employee.employeeId, dueDate } });
    await tx.auditLog.create({ data: { actorId: admin.id, action: 'test.workflow.fixtures.created', outcome: 'SUCCESS' } });
  });
}
