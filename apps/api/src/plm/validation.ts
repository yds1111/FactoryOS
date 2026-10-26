import { z } from 'zod';
import { quantity } from '../business/validation';
const date = z.iso.date().transform(v => new Date(`${v}T00:00:00Z`));
export const projectInput = z.object({ name: z.string().trim().min(1).max(120), businessType: z.enum(['CUSTOM_PROCESSING','OWN_PRODUCT']), responsibleId: z.uuid(), dueDate: date, description: z.string().max(4000).default(''), status: z.enum(['ACTIVE','COMPLETED','CANCELLED']).default('ACTIVE') }).strict();
export const taskInput = z.object({ title: z.string().trim().min(1).max(120), description: z.string().max(4000).default(''), assignedToId: z.uuid(), dueDate: date, progress: z.number().int().min(0).max(100).default(0) }).strict();
const substitute = z.object({ componentVersionId: z.uuid(), ratio: quantity, reason: z.string().trim().min(1).max(500) }).strict();
export const designInput = z.object({ productVersionId: z.uuid(), version: z.string().trim().min(1).max(40), notes: z.string().max(4000).default(''), effectiveFrom: date, effectiveTo: date.nullable().default(null), lines: z.array(z.object({ componentVersionId: z.uuid(), quantity, notes: z.string().max(500).default(''), substitutes: z.array(substitute).max(20).default([]) }).strict()).min(1).max(100) }).strict().refine(v => !v.effectiveTo || v.effectiveTo > v.effectiveFrom, '失效日期必须晚于生效日期（区间右端不含）');
export const listInput = z.object({ q: z.string().max(120).default(''), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict();
export const transitionInput = z.object({ revision: z.number().int().positive(), status: z.enum(['SUBMITTED','APPROVED','REJECTED']), note: z.string().trim().min(1).max(1000) }).strict();
