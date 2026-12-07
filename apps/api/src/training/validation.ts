import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const action = { ...key, revision: z.number().int().min(1) };
const title = z.string().trim().min(1).max(100);
const note = z.string().trim().min(2).max(600);
const score = z.number().int().min(0).max(100);
export const qualification = z.object({ ...key, departmentId: z.uuid(), name: title, validityDays: z.number().int().min(1).max(3650) }).strict();
export const course = z.object({ ...key, departmentId: z.uuid(), title, description: note, qualificationId: z.uuid().optional(), passScore: score }).strict();
export const session = z.object({ ...key, courseId: z.uuid(), trainerId: z.uuid(), title, sessionOn: date }).strict();
export const enroll = z.object({ ...key, employeeId: z.uuid() }).strict();
export const attendance = z.object({ ...action, attended: z.boolean() }).strict();
export const assess = z.object({ ...action, score }).strict();
export const close = z.object(action).strict();
export const revoke = z.object({ ...action, note }).strict();
export const list = z.object({ view: z.enum(['mine','department']).default('mine'), q: z.string().max(80).default(''),
  page: z.coerce.number().int().min(1).max(10000).default(1) }).strict();
export const options = z.object({ departmentId: z.uuid().optional() }).strict();
