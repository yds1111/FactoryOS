-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('SALES_ORDER', 'CONTRACT', 'STOCK_PLAN', 'WORK_ORDER');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "contractVersionId" TEXT;

-- CreateTable
CREATE TABLE "BusinessDocument" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "title" TEXT NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "responsibleId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "startDate" DATE,
    "customerId" TEXT,
    "productionMode" "ProductionMode",
    "totalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "sourceLineId" TEXT,
    "productVersionId" TEXT,
    "plannedQuantity" DECIMAL(18,4),
    "orderId" TEXT,
    "currentVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentLine" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,4) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "DocumentLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractVersion" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "terms" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BusinessDocument_code_key" ON "BusinessDocument"("code");

-- CreateIndex
CREATE INDEX "BusinessDocument_kind_departmentId_status_createdAt_idx" ON "BusinessDocument"("kind", "departmentId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessDocument_sourceLineId_status_idx" ON "BusinessDocument"("sourceLineId", "status");

-- CreateIndex
CREATE INDEX "BusinessDocument_createdById_idx" ON "BusinessDocument"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentLine_documentId_position_key" ON "DocumentLine"("documentId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ContractVersion_documentId_version_key" ON "ContractVersion"("documentId", "version");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_contractVersionId_fkey" FOREIGN KEY ("contractVersionId") REFERENCES "ContractVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_sourceLineId_fkey" FOREIGN KEY ("sourceLineId") REFERENCES "DocumentLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractVersion" ADD CONSTRAINT "ContractVersion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK (num_nonnulls("customerId","supplierId","productVersionId","contractVersionId") = 1);
CREATE TRIGGER contract_version_immutable BEFORE UPDATE OR DELETE ON "ContractVersion" FOR EACH ROW EXECUTE FUNCTION factoryos_immutable_record();
ALTER TABLE "DocumentLine" ADD CONSTRAINT "DocumentLine_values_check" CHECK ("quantity">0 AND "unitPrice">=0 AND "amount"=round("quantity"*"unitPrice",2));
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_values_check" CHECK ("totalAmount">=0 AND "revision">0 AND ("startDate" IS NULL OR "startDate"<="dueDate"));
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_kind_check" CHECK (
 ("kind"='SALES_ORDER' AND "customerId" IS NOT NULL AND "productionMode" IS NOT NULL AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NULL) OR
 ("kind"='STOCK_PLAN' AND "customerId" IS NULL AND "productionMode"='MTS' AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NULL AND "totalAmount"=0) OR
 ("kind"='CONTRACT' AND "customerId" IS NULL AND "productionMode" IS NULL AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NOT NULL AND "currentVersion" IS NOT NULL AND "totalAmount"=0) OR
 ("kind"='WORK_ORDER' AND "customerId" IS NULL AND "orderId" IS NULL AND "productVersionId" IS NOT NULL AND "plannedQuantity">0 AND "startDate" IS NOT NULL AND "totalAmount"=0 AND ("productionMode"='MTS' OR ("productionMode"='MTO' AND "sourceLineId" IS NOT NULL)))
);

INSERT INTO "Permission" ("code","name") VALUES
('sales.read','查看销售订单'),
('sales.write','维护及确认销售订单'),
('contract.read','查看合同及附件'),
('contract.write','维护及提交合同'),
('contract.approve','审批合同'),
('plan.read','查看自主备货计划'),
('plan.write','维护备货计划'),
('work.read','查看及跟踪生产工单'),
('work.write','维护及执行生产工单')
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'sales.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'sales.write','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.write','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.approve','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.write','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.write','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'sales.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.approve','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'sales.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='FINANCE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'contract.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='FINANCE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'sales.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'plan.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'work.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "AuditLog" ("id","action","outcome","details") SELECT gen_random_uuid()::text,'permission.catalog.extended','SUCCESS','{"module":"business"}'::jsonb WHERE EXISTS (SELECT 1 FROM "Role");
