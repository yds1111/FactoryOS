import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const revision = { ...key, revision: z.number().int().positive() };
const text = z.string().trim().min(1).max(100);
const note = z.string().trim().min(2).max(1000);
const score = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/).refine(value => Number(value) <= 100);

export const template = z.object({ ...key, departmentId: z.uuid(), title: text,
  metrics: z.array(z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{1,24}$/), label: text, description: note, weight: score,
  }).strict()).min(1).max(20),
}).strict();
export const cycle = z.object({ ...key, kpiVersionId: z.uuid(), title: text, startsOn: date, endsOn: date, appealBy: date }).strict();
export const review = z.object({ ...key, cycleId: z.uuid(), employeeId: z.uuid(), evaluatorId: z.uuid() }).strict();
export const action = z.object(revision).strict();
export const extend = z.object({ ...revision, appealBy: date }).strict();
export const submission = z.object({ ...revision, comment: note,
  scores: z.array(z.object({ metricId: z.uuid(), value: score }).strict()).min(1).max(20),
}).strict();
export const evidence = z.object({ ...revision, role: z.enum(['SELF','SUPERVISOR']), kind: z.enum(['NOTE', 'WORK_REPORT', 'QUALITY']),
  sourceCode: text.optional(), note,
}).strict().refine(i => i.kind === 'NOTE' ? !i.sourceCode : !!i.sourceCode, { message: '来源类型和业务单号不匹配' });
export const appeal = z.object({ ...revision, reason: note }).strict();
export const resolve = z.object({ ...revision, conclusion: note }).strict();
export const scoped = z.object({ departmentId: z.uuid().optional() }).strict();
export const list = z.object({ view: z.enum(['self','team','manage','appeals']).default('self'),
  page: z.coerce.number().int().min(1).max(10000).default(1), q: z.string().trim().max(80).default(''),
}).strict();
