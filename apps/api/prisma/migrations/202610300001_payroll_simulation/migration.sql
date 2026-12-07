-- CreateTable
CREATE TABLE "PayrollPeriod" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'SIMULATION',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollRuleVersion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "city" TEXT NOT NULL,
    "socialLocality" TEXT NOT NULL,
    "fundLocality" TEXT NOT NULL,
    "employmentSystem" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "rounding" TEXT NOT NULL DEFAULT 'HALF_UP_2',
    "confirmationStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
    "exampleReference" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollRuleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollStatutoryConfig" (
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "employeeRate" DECIMAL(12,8) NOT NULL,
    "employerRate" DECIMAL(12,8) NOT NULL,
    "minimumBase" DECIMAL(20,2) NOT NULL,
    "maximumBase" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "PayrollStatutoryConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "approvedById" TEXT,
    "sealedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "mode" TEXT NOT NULL DEFAULT 'SIMULATION',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "calculationHash" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollLine" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "assignmentId" TEXT,
    "employeeNoSnapshot" TEXT NOT NULL,
    "employeeNameSnapshot" TEXT NOT NULL,
    "departmentNameSnapshot" TEXT NOT NULL,
    "socialBase" DECIMAL(20,2),
    "fundBase" DECIMAL(20,2),
    "taxInput" DECIMAL(20,2),
    "taxExampleReference" TEXT NOT NULL,
    "gross" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "socialEmployee" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "socialEmployer" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "fundEmployee" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "fundEmployer" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "tax" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "net" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "warnings" JSONB NOT NULL,

    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollComponent" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitAmount" DECIMAL(20,6) NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "unit" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "adjustmentOfId" TEXT,

    CONSTRAINT "PayrollComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollSource" (
    "id" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "sourceFactKey" TEXT NOT NULL,
    "workReportId" TEXT,
    "qualityRecordId" TEXT,
    "confirmationStatus" TEXT NOT NULL DEFAULT 'SIMULATION_ONLY',
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollApprovalHistory" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "calculationHash" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollApprovalHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "runId" TEXT,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPeriod_code_key" ON "PayrollPeriod"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRuleVersion_code_version_key" ON "PayrollRuleVersion"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollStatutoryConfig_ruleId_kind_key" ON "PayrollStatutoryConfig"("ruleId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_code_key" ON "PayrollRun"("code");

-- CreateIndex
CREATE INDEX "PayrollRun_departmentId_status_idx" ON "PayrollRun"("departmentId", "status");

-- CreateIndex
CREATE INDEX "PayrollLine_employeeId_runId_idx" ON "PayrollLine"("employeeId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollLine_runId_employeeId_key" ON "PayrollLine"("runId", "employeeId");

-- CreateIndex
CREATE INDEX "PayrollComponent_lineId_idx" ON "PayrollComponent"("lineId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSource_componentId_key" ON "PayrollSource"("componentId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSource_sourceFactKey_key" ON "PayrollSource"("sourceFactKey");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollApprovalHistory_runId_revision_key" ON "PayrollApprovalHistory"("runId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollMutation_actorId_requestKey_key" ON "PayrollMutation"("actorId", "requestKey");

-- AddForeignKey
ALTER TABLE "PayrollPeriod" ADD CONSTRAINT "PayrollPeriod_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRuleVersion" ADD CONSTRAINT "PayrollRuleVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollStatutoryConfig" ADD CONSTRAINT "PayrollStatutoryConfig_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PayrollRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "PayrollPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PayrollRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_sealedById_fkey" FOREIGN KEY ("sealedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "EmploymentAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollComponent" ADD CONSTRAINT "PayrollComponent_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "PayrollLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollComponent" ADD CONSTRAINT "PayrollComponent_adjustmentOfId_fkey" FOREIGN KEY ("adjustmentOfId") REFERENCES "PayrollComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSource" ADD CONSTRAINT "PayrollSource_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "PayrollComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSource" ADD CONSTRAINT "PayrollSource_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "WorkReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSource" ADD CONSTRAINT "PayrollSource_qualityRecordId_fkey" FOREIGN KEY ("qualityRecordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollApprovalHistory" ADD CONSTRAINT "PayrollApprovalHistory_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollApprovalHistory" ADD CONSTRAINT "PayrollApprovalHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollMutation" ADD CONSTRAINT "PayrollMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollMutation" ADD CONSTRAINT "PayrollMutation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
