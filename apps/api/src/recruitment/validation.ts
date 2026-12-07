import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const revision = { ...key, revision: z.number().int().positive() };
const short = z.string().trim().min(1).max(100);
const note = z.string().trim().min(2).max(500);
export const plan = z.object({
  ...key, departmentId: z.uuid(), positionId: z.uuid(), seats: z.number().int().min(1).max(500), rationale: note,
}).strict();
export const request = z.object({ ...key, planId: z.uuid(), title: short, openings: z.number().int().min(1).max(500), rationale: note }).strict();
export const action = z.object(revision).strict();
export const candidate = z.object({ ...key, requestId: z.uuid(), displayName: short, channel: short }).strict();
export const contact = z.object({
  ...key, revision: z.number().int().nonnegative(), email: z.email().max(160).nullable(), phone: z.string().regex(/^\+?[0-9 ()-]{5,30}$/).nullable(),
}).strict();
export const interview = z.object({
  ...revision, interviewerId: z.uuid(), interviewOn: date, outcome: z.enum(['PASS', 'HOLD', 'FAIL']), notes: note,
}).strict();
export const offer = z.object({
  ...revision, startsOn: date, expiresOn: date, grade: short, grossMonthly: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
}).strict();
export const hire = z.object({ ...revision, employeeNo: z.string().trim().regex(/^[A-Za-z0-9-]{2,32}$/).toUpperCase() }).strict();
export const list = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  q: z.string().trim().max(80).default(''),
  status: z.string().trim().regex(/^[A-Z_]{0,30}$/).default(''),
}).strict();
