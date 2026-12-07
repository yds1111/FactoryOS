import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const rev = { ...key, revision: z.number().int().positive() };
const name = z.string().trim().min(1).max(100);
const note = z.string().trim().min(2).max(500);
const utc = z.iso.datetime({ precision: 3 });
export const center = z.object({ ...key, departmentId: z.uuid(), name, dailyMinutes: z.number().int().min(1).max(1440) }).strict();
export const machine = z.object({ ...key, workCenterId: z.uuid(), name, model: name,
  commissionedOn: date, checkEveryDays: z.number().int().min(1).max(365) }).strict();
export const change = z.object({ ...rev, name, model: name, checkEveryDays: z.number().int().min(1).max(365) }).strict();
export const retire = z.object(rev).strict();
export const inspection = z.object({ ...key, result: z.enum(['PASS','FAIL']), note }).strict();
export const fault = z.object({ ...key, occurredAt: utc, note }).strict();
export const transition = z.object({ ...rev, at: utc, note }).strict();
export const list = z.object({ q: z.string().trim().max(80).default(''), page: z.coerce.number().int().min(1).max(10000).default(1) }).strict();
export const window = z.object({ from: date, through: date }).strict();
