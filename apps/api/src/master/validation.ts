import { z } from 'zod';
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_.-]{1,39}$/, '编号需为2–40位英文、数字或._-');
const name = z.string().trim().min(1).max(120);
const text = (max: number) => z.string().trim().max(max);
export const revisionSchema = z.number().int().min(1);
const ownership = { departmentId: z.string().uuid().optional() };
export const customerFields = z.object({ code, name, contact: text(80), phone: text(40), address: text(500), paymentTerms: text(300) }).strict();
export const supplierFields = z.object({ code, name, category: z.enum(['MATERIAL', 'OUTSOURCE', 'SERVICE']), contact: text(80), phone: text(40), qualifications: text(2000) }).strict();
export const productFields = z.object({
  sku: code, name, specification: text(2000), unit: z.string().trim().min(1).max(30), category: z.string().trim().min(1).max(60),
  productionMode: z.enum(['MTO', 'MTS']), businessType: z.enum(['CUSTOM_PROCESSING', 'CUSTOMER_MATERIAL', 'OWN_PRODUCT']),
  version: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,29}$/),
}).strict();
export const customerCreate = customerFields.extend(ownership);
export const supplierCreate = supplierFields.extend(ownership);
export const productCreate = productFields.extend(ownership);
export const customerUpdate = customerFields.extend({ revision: revisionSchema });
export const supplierUpdate = supplierFields.extend({ revision: revisionSchema });
export const productUpdate = productFields.extend({ revision: revisionSchema });
export const statusSchema = z.object({ active: z.boolean(), revision: revisionSchema }).strict();
export const reviewSchema = z.object({ reviewStatus: z.enum(['APPROVED', 'REJECTED']), reviewNote: z.string().trim().min(1).max(1000), revision: revisionSchema }).strict();
export const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: text(120).optional(), active: z.enum(['true', 'false']).optional(), category: text(60).optional(),
  reviewStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  businessType: z.enum(['CUSTOM_PROCESSING', 'CUSTOMER_MATERIAL', 'OWN_PRODUCT']).optional(), productionMode: z.enum(['MTO', 'MTS']).optional(),
}).strict();
export const kindSchema = z.enum(['customers', 'suppliers', 'products']);
export type Kind = z.infer<typeof kindSchema>;
export const permissionPrefix = { customers: 'customer', suppliers: 'supplier', products: 'product' } as const;
