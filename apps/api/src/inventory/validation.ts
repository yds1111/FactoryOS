import { z } from 'zod';
export const warehouseKinds = ['RAW','WIP','FINISHED','QUARANTINE','LINE_SIDE','OUTSOURCE','TRANSIT'] as const;
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,39}$/);
const name = z.string().trim().min(1).max(100);
const common = { requestKey: z.uuid(), revision: z.number().int().positive().optional() };
export const warehouseInput = z.object({ ...common, code, name, kind: z.enum(warehouseKinds), departmentId: z.uuid(), supplierId: z.uuid().nullable().optional(), active: z.boolean().default(true) }).strict();
export const locationInput = z.object({ ...common, code, name, warehouseId: z.uuid(), active: z.boolean().default(true) }).strict();
export const inventoryQuery = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(15), q: z.string().trim().max(100).optional(), active: z.enum(['true','false']).optional(), warehouseId: z.uuid().optional() }).strict();
export const positiveQuantity = z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/).refine(s => /[1-9]/.test(s), '数量必须大于零，最多6位小数');
