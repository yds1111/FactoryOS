-- CreateEnum
CREATE TYPE "SupplierCategory" AS ENUM ('MATERIAL', 'OUTSOURCE', 'SERVICE');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProductionMode" AS ENUM ('MTO', 'MTS');

-- CreateEnum
CREATE TYPE "ProductBusinessType" AS ENUM ('CUSTOM_PROCESSING', 'CUSTOMER_MATERIAL', 'OWN_PRODUCT');

-- AlterTable
ALTER TABLE "RolePermission" ADD COLUMN     "scopeOverride" "DataScope";

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "paymentTerms" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Supplier" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "SupplierCategory" NOT NULL,
    "contact" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "qualifications" TEXT NOT NULL,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "specification" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "productionMode" "ProductionMode" NOT NULL,
    "businessType" "ProductBusinessType" NOT NULL,
    "version" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVersion" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "specification" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "productionMode" "ProductionMode" NOT NULL,
    "businessType" "ProductBusinessType" NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomRevision" (
    "id" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BomRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "supplierId" TEXT,
    "productVersionId" TEXT,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_code_key" ON "Customer"("code");

-- CreateIndex
CREATE INDEX "Customer_departmentId_active_createdAt_idx" ON "Customer"("departmentId", "active", "createdAt");

-- CreateIndex
CREATE INDEX "Customer_createdById_idx" ON "Customer"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Supplier_code_key" ON "Supplier"("code");

-- CreateIndex
CREATE INDEX "Supplier_departmentId_active_reviewStatus_idx" ON "Supplier"("departmentId", "active", "reviewStatus");

-- CreateIndex
CREATE INDEX "Supplier_createdById_idx" ON "Supplier"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- CreateIndex
CREATE INDEX "Product_departmentId_active_category_idx" ON "Product"("departmentId", "active", "category");

-- CreateIndex
CREATE INDEX "Product_createdById_idx" ON "Product"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVersion_productId_version_key" ON "ProductVersion"("productId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "BomRevision_productVersionId_version_key" ON "BomRevision"("productVersionId", "version");

-- CreateIndex
CREATE INDEX "Attachment_customerId_createdAt_idx" ON "Attachment"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Attachment_supplierId_createdAt_idx" ON "Attachment"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "Attachment_productVersionId_createdAt_idx" ON "Attachment"("productVersionId", "createdAt");

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVersion" ADD CONSTRAINT "ProductVersion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVersion" ADD CONSTRAINT "ProductVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One and only one owner; persisted payload size is bounded as well as multipart input.
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check"
  CHECK (num_nonnulls("customerId", "supplierId", "productVersionId") = 1);
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_size_check"
  CHECK ("size" > 0 AND "size" <= 5242880 AND octet_length("content") = "size");

CREATE FUNCTION factoryos_immutable_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Historical version or attachment cannot be overwritten or deleted' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER product_version_immutable BEFORE UPDATE OR DELETE ON "ProductVersion"
FOR EACH ROW EXECUTE FUNCTION factoryos_immutable_record();
CREATE TRIGGER attachment_immutable BEFORE UPDATE OR DELETE ON "Attachment"
FOR EACH ROW EXECUTE FUNCTION factoryos_immutable_record();

INSERT INTO "Permission" ("code", "name") VALUES
 ('customer.read','查看客户档案及附件'), ('customer.write','维护客户档案及附件'),
 ('supplier.read','查看供应商档案及附件'), ('supplier.write','维护供应商档案及附件'),
 ('supplier.review','审核供应商'), ('product.read','查看产品版本及图纸'), ('product.write','维护产品版本及图纸')
ON CONFLICT ("code") DO NOTHING;

-- Add only the new module's default grants; never overwrite existing organization permissions.
INSERT INTO "RolePermission" ("roleId", "permissionCode", "scopeOverride")
SELECT r."id", p."code", 'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."builtIn" AND r."code" = 'ADMIN' AND p."code" IN
 ('customer.read','customer.write','supplier.read','supplier.write','supplier.review','product.read','product.write')
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId", "permissionCode", "scopeOverride")
SELECT r."id", p."code", 'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."builtIn" AND r."code" IN ('BOSS','FINANCE') AND p."code" IN ('customer.read','supplier.read','product.read')
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId", "permissionCode", "scopeOverride")
SELECT r."id", p."code", 'DEPARTMENT'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p
WHERE r."builtIn" AND (
 (r."code" = 'SUPERVISOR' AND p."code" IN ('customer.read','product.read','product.write')) OR
 (r."code" = 'PURCHASE' AND p."code" IN ('supplier.read','supplier.write','product.read')) OR
 (r."code" = 'QUALITY' AND p."code" IN ('supplier.read','supplier.review','product.read')) OR
 (r."code" IN ('WAREHOUSE','EMPLOYEE') AND p."code" = 'product.read'))
ON CONFLICT DO NOTHING;
INSERT INTO "AuditLog" ("id", "action", "outcome", "details")
SELECT gen_random_uuid()::text, 'permission.catalog.extended', 'SUCCESS', '{"module":"master-data"}'::jsonb
WHERE EXISTS (SELECT 1 FROM "Role");

