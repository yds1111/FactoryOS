-- CreateEnum
CREATE TYPE "PlmStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "BomRevision" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "effectiveFrom" DATE,
ADD COLUMN     "effectiveTo" DATE,
ADD COLUMN     "notes" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "projectId" TEXT,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "status" "PlmStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "BusinessDocument" ADD COLUMN     "bomRevisionId" TEXT;

-- CreateTable
CREATE TABLE "RdProject" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "businessType" "ProductBusinessType" NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "responsibleId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RdProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RdTask" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "assignedToId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RdTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomLine" (
    "id" TEXT NOT NULL,
    "bomRevisionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "componentVersionId" TEXT NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "BomLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomSubstitute" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "componentVersionId" TEXT NOT NULL,
    "ratio" DECIMAL(18,4) NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "BomSubstitute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlmFile" (
    "id" TEXT NOT NULL,
    "bomRevisionId" TEXT NOT NULL,
    "documentCode" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlmFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RdProject_code_key" ON "RdProject"("code");

-- CreateIndex
CREATE INDEX "RdProject_departmentId_status_createdAt_idx" ON "RdProject"("departmentId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BomLine_bomRevisionId_position_key" ON "BomLine"("bomRevisionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BomLine_bomRevisionId_componentVersionId_key" ON "BomLine"("bomRevisionId", "componentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "BomSubstitute_lineId_componentVersionId_key" ON "BomSubstitute"("lineId", "componentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "PlmFile_bomRevisionId_documentCode_version_key" ON "PlmFile"("bomRevisionId", "documentCode", "version");

-- AddForeignKey
ALTER TABLE "BomRevision" ADD CONSTRAINT "BomRevision_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "RdProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_bomRevisionId_fkey" FOREIGN KEY ("bomRevisionId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RdProject" ADD CONSTRAINT "RdProject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RdProject" ADD CONSTRAINT "RdProject_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RdProject" ADD CONSTRAINT "RdProject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RdTask" ADD CONSTRAINT "RdTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "RdProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RdTask" ADD CONSTRAINT "RdTask_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomLine" ADD CONSTRAINT "BomLine_bomRevisionId_fkey" FOREIGN KEY ("bomRevisionId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomLine" ADD CONSTRAINT "BomLine_componentVersionId_fkey" FOREIGN KEY ("componentVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomSubstitute" ADD CONSTRAINT "BomSubstitute_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "BomLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomSubstitute" ADD CONSTRAINT "BomSubstitute_componentVersionId_fkey" FOREIGN KEY ("componentVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlmFile" ADD CONSTRAINT "PlmFile_bomRevisionId_fkey" FOREIGN KEY ("bomRevisionId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlmFile" ADD CONSTRAINT "PlmFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PLM invariants, independent of HTTP validation.
ALTER TABLE "BomLine" ADD CONSTRAINT "bom_positive_quantity" CHECK ("quantity" > 0);
ALTER TABLE "BomSubstitute" ADD CONSTRAINT "bom_positive_ratio" CHECK ("ratio" > 0);
ALTER TABLE "RdTask" ADD CONSTRAINT "rd_progress_range" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "RdProject" ADD CONSTRAINT "rd_project_status" CHECK ("status" IN ('ACTIVE','COMPLETED','CANCELLED'));
ALTER TABLE "BomRevision" ADD CONSTRAINT "bom_effective_range" CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom");
ALTER TABLE "BomRevision" ADD CONSTRAINT "bom_approved_dates" CHECK ("status" <> 'APPROVED' OR ("effectiveFrom" IS NOT NULL AND "approvedAt" IS NOT NULL));
ALTER TABLE "BomRevision" ADD CONSTRAINT "bom_id_product_unique" UNIQUE ("id", "productVersionId");
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "work_bom_product_match" FOREIGN KEY ("bomRevisionId", "productVersionId") REFERENCES "BomRevision"("id", "productVersionId") ON DELETE RESTRICT;

CREATE FUNCTION plm_frozen_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."status" = 'APPROVED' THEN RAISE EXCEPTION 'Approved BOM is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plm_frozen_version BEFORE UPDATE OR DELETE ON "BomRevision" FOR EACH ROW EXECUTE FUNCTION plm_frozen_version();

CREATE FUNCTION plm_frozen_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_bom text; new_bom text;
BEGIN
 IF TG_TABLE_NAME = 'BomLine' THEN
  IF TG_OP <> 'INSERT' THEN old_bom := OLD."bomRevisionId"; END IF;
  IF TG_OP <> 'DELETE' THEN new_bom := NEW."bomRevisionId"; END IF;
 ELSE
  IF TG_OP <> 'INSERT' THEN SELECT "bomRevisionId" INTO old_bom FROM "BomLine" WHERE "id"=OLD."lineId"; END IF;
  IF TG_OP <> 'DELETE' THEN SELECT "bomRevisionId" INTO new_bom FROM "BomLine" WHERE "id"=NEW."lineId"; END IF;
 END IF;
 IF EXISTS (SELECT 1 FROM "BomRevision" WHERE "id" IN (old_bom,new_bom) AND "status" IN ('SUBMITTED','APPROVED')) THEN RAISE EXCEPTION 'Frozen BOM content'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER plm_frozen_lines BEFORE INSERT OR UPDATE OR DELETE ON "BomLine" FOR EACH ROW EXECUTE FUNCTION plm_frozen_lines();
CREATE TRIGGER plm_frozen_substitutes BEFORE INSERT OR UPDATE OR DELETE ON "BomSubstitute" FOR EACH ROW EXECUTE FUNCTION plm_frozen_lines();

CREATE FUNCTION plm_immutable_file() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Design file versions are append only'; END IF;
 IF EXISTS (SELECT 1 FROM "BomRevision" WHERE "id"=NEW."bomRevisionId" AND "status" IN ('SUBMITTED','APPROVED')) THEN RAISE EXCEPTION 'Design files are frozen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plm_immutable_file BEFORE INSERT OR UPDATE OR DELETE ON "PlmFile" FOR EACH ROW EXECUTE FUNCTION plm_immutable_file();

CREATE FUNCTION plm_work_trace() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."kind"='WORK_ORDER' AND OLD."status" <> 'DRAFT' AND (NEW."productVersionId" IS DISTINCT FROM OLD."productVersionId" OR NEW."bomRevisionId" IS DISTINCT FROM OLD."bomRevisionId" OR NEW."startDate" IS DISTINCT FROM OLD."startDate") THEN RAISE EXCEPTION 'Released work version references are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER plm_work_trace BEFORE UPDATE ON "BusinessDocument" FOR EACH ROW EXECUTE FUNCTION plm_work_trace();

INSERT INTO "Permission" ("code","name") VALUES ('plm.read','查看研发项目、设计与图纸'),('plm.write','维护研发项目、任务与BOM'),('plm.approve','审批设计与BOM版本') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r."id",p."code",'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r."code"='ADMIN' AND p."code" LIKE 'plm.%' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r."id",p."code",'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r."code"='BOSS' AND p."code" IN ('plm.read','plm.approve') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r."id",p."code",'DEPARTMENT'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r."code"='SUPERVISOR' AND p."code" IN ('plm.read','plm.write') ON CONFLICT DO NOTHING;
INSERT INTO "AuditLog" ("id","action","outcome","details") SELECT gen_random_uuid()::text,'permission.catalog.extended','SUCCESS','{"module":"plm","legacyWorkOrdersUnchanged":true}'::jsonb WHERE EXISTS (SELECT 1 FROM "Role");

ALTER TABLE "PlmFile" ADD CONSTRAINT "plm_file_size" CHECK ("size" > 0 AND "size" <= 5242880 AND octet_length("content") = "size");
ALTER TABLE "PlmFile" ADD CONSTRAINT "plm_file_mime" CHECK ("mimeType" IN ('application/pdf','image/png','image/jpeg'));
