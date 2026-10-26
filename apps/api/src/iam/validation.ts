import { z } from 'zod';
export const passwordSchema = z.string().min(12, '密码至少12个字符').max(128);
const id = z.string().uuid();
const name = z.string().trim().min(1).max(80);
export const loginSchema = z.object({ username: z.string().trim().toLowerCase().min(3).max(50), password: z.string().min(1).max(128) }).strict();
export const accountSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_.-]{2,49}$/),
  password: passwordSchema, employeeId: id, roleIds: z.array(id).min(1).max(20),
}).strict();
export const departmentSchema = z.object({ name, parentId: id.nullable().optional(), active: z.boolean().optional() }).strict();
export const positionSchema = z.object({ name, active: z.boolean().optional() }).strict();
export const employeeSchema = z.object({
  employeeNo: z.string().trim().min(1).max(40), name, departmentId: id, positionId: id.nullable().optional(), active: z.boolean().optional(),
}).strict();
export const roleSchema = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{2,39}$/), name,
  scope: z.enum(['ALL', 'DEPARTMENT', 'SELF']), permissionCodes: z.array(z.string().max(80)).max(100),
  permissionScopes: z.record(z.string(), z.enum(['ALL', 'DEPARTMENT', 'SELF'])).optional(),
}).strict();
export const accountUpdateSchema = z.object({ enabled: z.boolean().optional(), roleIds: z.array(id).min(1).max(20).optional() }).strict().refine(v => Object.keys(v).length > 0);
export const passwordChangeSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }).strict();
