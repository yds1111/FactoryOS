import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const revision = { ...key, revision: z.number().int().positive() };
const name = z.string().trim().min(1).max(100);
const note = z.string().trim().min(2).max(600);
const percent = z.string().regex(/^\d{1,3}(\.\d{1,2})?$/).refine(value => Number(value)<100);
const value = z.string().regex(/^\d{1,14}(\.\d{1,2})?$/).refine(value => Number(value)>0);
export const rule = z.object({ ...key, bookId: z.uuid(), title: name, effectiveOn: date, months: z.number().int().min(1).max(600), residualRate: percent }).strict();
export const card = z.object({ ...key, bookId:z.uuid(), ruleId:z.uuid(), departmentId:z.uuid(), custodianId:z.uuid(), equipmentId:z.uuid().optional(), name, originalValue:value }).strict();
export const action = z.object({ ...revision, businessDate:date, note, departmentId:z.uuid().optional(), custodianId:z.uuid().optional() }).strict();
export const calculate = z.object({ ...key, periodId:z.uuid() }).strict();
export const review = z.object(revision).strict();
export const list = z.object({ bookId:z.uuid(), q:z.string().trim().max(80).default(''), page:z.coerce.number().int().min(1).max(10000).default(1) }).strict();
