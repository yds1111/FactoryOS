-- CreateEnum
CREATE TYPE "TaskKind" AS ENUM ('GENERAL', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('OPEN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ReportKind" AS ENUM ('DAILY', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'RETURNED', 'APPROVED');

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "reportId" TEXT;

-- AlterTable
ALTER TABLE "BusinessDocument" ADD COLUMN     "approvedBad" DECIMAL(18,4) NOT NULL DEFAULT 0,
ADD COLUMN     "approvedGood" DECIMAL(18,4) NOT NULL DEFAULT 0,
ADD COLUMN     "approvedMinutes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "EmployeeTask" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "kind" "TaskKind" NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'OPEN',
    "departmentId" TEXT NOT NULL,
    "assigneeId" TEXT NOT NULL,
    "assignedById" TEXT NOT NULL,
    "workOrderId" TEXT,
    "dueDate" DATE NOT NULL,
    "plannedQuantity" DECIMAL(18,4),
    "approvedGood" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "approvedBad" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "approvedMinutes" INTEGER NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkReport" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "ReportKind" NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "authorId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "taskId" TEXT,
    "workDate" DATE NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "exception" TEXT NOT NULL DEFAULT '',
    "completedQuantity" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "goodQuantity" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "badQuantity" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSubmission" (
    "id" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskComment" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeTask_code_key" ON "EmployeeTask"("code");

-- CreateIndex
CREATE INDEX "EmployeeTask_departmentId_status_dueDate_idx" ON "EmployeeTask"("departmentId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "EmployeeTask_assigneeId_status_idx" ON "EmployeeTask"("assigneeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReport_code_key" ON "WorkReport"("code");

-- CreateIndex
CREATE INDEX "WorkReport_authorId_workDate_status_idx" ON "WorkReport"("authorId", "workDate", "status");

-- CreateIndex
CREATE INDEX "WorkReport_departmentId_status_workDate_idx" ON "WorkReport"("departmentId", "status", "workDate");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSubmission_requestKey_key" ON "ReportSubmission"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSubmission_reportId_revision_key" ON "ReportSubmission"("reportId", "revision");

-- CreateIndex
CREATE INDEX "TaskComment_taskId_createdAt_idx" ON "TaskComment"("taskId", "createdAt");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "WorkReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "EmployeeTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportSubmission" ADD CONSTRAINT "ReportSubmission_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "WorkReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "EmployeeTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK (num_nonnulls("customerId","supplierId","productVersionId","contractVersionId","reportId") = 1);
CREATE TRIGGER report_submission_immutable BEFORE UPDATE OR DELETE ON "ReportSubmission" FOR EACH ROW EXECUTE FUNCTION factoryos_immutable_record();
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_values_check" CHECK ("startMinute">=0 AND "endMinute"<=1440 AND "endMinute">"startMinute" AND "minutes"="endMinute"-"startMinute" AND "progress" BETWEEN 0 AND 100 AND "goodQuantity">=0 AND "badQuantity">=0 AND "completedQuantity"="goodQuantity"+"badQuantity" AND (("kind"='DAILY' AND "completedQuantity"=0) OR ("kind"='PRODUCTION' AND "taskId" IS NOT NULL AND "completedQuantity">0 AND "progress"=0)));
ALTER TABLE "EmployeeTask" ADD CONSTRAINT "EmployeeTask_values_check" CHECK ("progress" BETWEEN 0 AND 100 AND "approvedMinutes">=0 AND "approvedGood">=0 AND "approvedBad">=0 AND (("kind"='GENERAL' AND "workOrderId" IS NULL AND "plannedQuantity" IS NULL AND "approvedGood"=0 AND "approvedBad"=0) OR ("kind"='PRODUCTION' AND "workOrderId" IS NOT NULL AND "plannedQuantity">0 AND "approvedGood"+"approvedBad"<="plannedQuantity")));
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_progress_check" CHECK ("approvedGood">=0 AND "approvedBad">=0 AND "approvedMinutes">=0 AND ("kind"!='WORK_ORDER' OR "approvedGood"+"approvedBad"<="plannedQuantity"));

INSERT INTO "Permission" ("code","name") VALUES
('task.read','查看任务与评论'),
('task.assign','主管派工及评论'),
('report.write','填写及提交自己的日报报工'),
('report.read','查看日报报工'),
('report.review','审核团队日报报工')
ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.assign','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.review','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.review','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.assign','ALL'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.assign','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.review','DEPARTMENT'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='PURCHASE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='PURCHASE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='PURCHASE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='FINANCE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='FINANCE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='FINANCE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'task.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.write','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT "id",'report.read','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND "code"='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "AuditLog" ("id","action","outcome","details") SELECT gen_random_uuid()::text,'permission.catalog.extended','SUCCESS','{"module":"workplace"}'::jsonb WHERE EXISTS (SELECT 1 FROM "Role");
