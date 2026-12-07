import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';

export const qualificationFields = {
  select: { qualification: { select: { id: true, code: true, name: true } } },
} as const;

export function findValidCertificate(tx: Prisma.TransactionClient, qualificationId: string, employeeId: string, date: Date) {
  return tx.trainingCertificate.findFirst({
    where: { qualificationId, employeeId, revokedOn: null, issuedOn: { lte: date }, validThrough: { gte: date } },
    select: { id: true }, orderBy: [{ validThrough: 'desc' }, { id: 'asc' }],
  });
}

export async function qualifiedForOperation(tx: Prisma.TransactionClient, routingStepId: string, employeeId: string, departmentId: string) {
  const required = await tx.routingTrainingRequirement.findUnique({ where: { routingStepId }, ...qualificationFields });
  if (!required) return null;
  const today = new Date(businessDate());
  const employee = await tx.employee.findFirst({ where: { id: employeeId, departmentId, active: true, user: { enabled: true } }, select: { id: true } });
  const certificate = employee && await findValidCertificate(tx, required.qualification.id, employeeId, today);
  if (!certificate) throw new ConflictException('工序要求有效资质：' + required.qualification.name);
  return { certificateId: certificate.id, businessDate: today };
}
