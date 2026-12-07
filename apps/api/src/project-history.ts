import type { Prisma } from '@prisma/client';
import { z } from 'zod';

export const projectHistoryInput = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
}).strict();

// Callers must check access to the project before using its audit trail.
export async function readProjectHistory(
  tx: Prisma.TransactionClient, id: string, actions: string[], { page, pageSize }: z.infer<typeof projectHistoryInput>,
) {
  const where = { targetId: id, outcome: 'SUCCESS', action: { in: actions } };
  const rows = await tx.auditLog.findMany({
    where, select: { id: true, action: true, actorId: true, details: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize,
  });
  const actorIds = [...new Set(rows.flatMap(row => row.actorId ? [row.actorId] : []))];
  const actors = await tx.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, employee: { select: { name: true } } } });
  const names = new Map(actors.map(actor => [actor.id, actor.employee.name]));
  return {
    items: rows.map(row => {
      const info = row.details && typeof row.details === 'object' && !Array.isArray(row.details) ? row.details : {};
      return {
        id: row.id, action: row.action, createdAt: row.createdAt, actorName: row.actorId ? names.get(row.actorId) ?? null : null,
        revision: typeof info.revision === 'number' ? info.revision : null,
        progress: typeof info.progress === 'number' ? info.progress : null,
        note: typeof info.note === 'string' ? info.note : null,
      };
    }),
    total: await tx.auditLog.count({ where }),
  };
}
