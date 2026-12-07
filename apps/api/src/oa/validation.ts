import { z } from 'zod';
import { date } from '../inventory/workflow.validation';

const key = { requestKey: z.uuid() };
const revision = { ...key, revision: z.number().int().positive() };
const note = z.string().trim().min(2).max(600);
export const sources = z.enum(['sales','works','tasks']);
export const files = z.object({ kind:z.enum(['customers','suppliers','products','contracts','reports','designs','deliveries','returns','quality','labor','purchaseRequests','purchaseOrders','purchaseQuotes']), sourceId:z.string().trim().min(1).max(100),
  versionId:z.uuid().optional(), version:z.coerce.number().int().positive().optional() }).strict();
export const follow = z.object({ ...key, kind:sources, sourceId:z.uuid(), title:z.string().trim().min(1).max(120), dueOn:date, ownerId:z.uuid() }).strict();
export const submit = z.object({ ...revision, note, stages:z.array(z.object({ reviewerIds:z.array(z.uuid()).min(1).max(5), dueOn:date }).strict()).min(1).max(5) }).strict();
export const decide = z.object({ ...revision, stepId:z.uuid(), approve:z.boolean(), note }).strict();
export const delegate = z.object({ ...revision, stepId:z.uuid(), delegateId:z.uuid(), startsOn:date, endsOn:date }).strict();
export const revoke = z.object(revision).strict();
export const remind = z.object(revision).strict();
export const acknowledge = z.object(key).strict();
export const list = z.object({ q:z.string().trim().max(80).default(''), page:z.coerce.number().int().min(1).max(10000).default(1) }).strict();
export const querySources = z.object({ kind:sources, q:z.string().trim().max(80).default('') }).strict();
