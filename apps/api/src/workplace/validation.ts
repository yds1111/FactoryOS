import { z } from 'zod';
import { quantity, price, revision } from '../business/validation';
export const taskInput = z.object({ title: z.string().trim().min(1).max(120), instructions: z.string().max(4000).default(''), kind: z.enum(['GENERAL','PRODUCTION']), assigneeId: z.uuid(), dueDate: z.iso.date(), workOrderId: z.uuid().optional(), plannedQuantity: quantity.optional() }).strict().refine(v => v.kind === 'PRODUCTION' ? !!v.workOrderId && !!v.plannedQuantity : !v.workOrderId && !v.plannedQuantity, '生产任务需要工单及计划数量，普通任务不能关联产量');
const common = { taskId: z.uuid().optional(), workDate: z.iso.date(), startMinute: z.number().int().min(0).max(1439), endMinute: z.number().int().min(1).max(1440), content: z.string().trim().min(1).max(8000), exception: z.string().max(4000).default('') };
export const reportInput = z.discriminatedUnion('kind', [
  z.object({ ...common, kind: z.literal('DAILY'), progress: z.number().int().min(0).max(100).default(0) }).strict(),
  z.object({ ...common, taskId: z.uuid(), kind: z.literal('PRODUCTION'), completedQuantity: quantity, goodQuantity: price, badQuantity: price }).strict(),
]).refine(v => v.endMinute > v.startMinute, '结束时间须晚于开始时间，跨日请分开记录');
export const submitInput = z.object({ revision, requestKey: z.uuid() }).strict();
export const reviewInput = z.object({ revision, decision: z.enum(['APPROVED','RETURNED']), note: z.string().trim().min(1).max(2000) }).strict();
export const pageInput = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).strict();
export const taskQuery = pageInput.extend({ view: z.enum(['mine','team']).default('mine'), overdue: z.enum(['true','false']).optional(), status: z.enum(['OPEN','COMPLETED']).optional() }).strict();
export const reportQuery = pageInput.extend({ view: z.enum(['mine','team']).default('mine'), kind: z.enum(['DAILY','PRODUCTION']).optional(), status: z.enum(['DRAFT','SUBMITTED','RETURNED','APPROVED']).optional() }).strict();
