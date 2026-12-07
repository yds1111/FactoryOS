-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "qualityRecordId" TEXT;

-- CreateTable
CREATE TABLE "QualityStandardProfile" (
    "id" TEXT NOT NULL,
    "specId" TEXT NOT NULL,
    "stages" TEXT[],
    "method" TEXT NOT NULL,
    "sampleSize" DECIMAL(20,6) NOT NULL,
    "acceptanceNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityStandardProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DefectCategory" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DefectCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityRecord" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "specId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "incomingInspectionId" TEXT,
    "productionInspectionId" TEXT,
    "outsourceReceiptId" TEXT,
    "operationId" TEXT,
    "sourceRevision" INTEGER NOT NULL DEFAULT 1,
    "originActionId" TEXT,
    "lotId" TEXT,
    "productVersionId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "lastEditedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "businessDate" DATE NOT NULL,
    "method" TEXT NOT NULL,
    "inspectedQuantity" DECIMAL(20,6) NOT NULL,
    "sampleQuantity" DECIMAL(20,6) NOT NULL,
    "acceptedQuantity" DECIMAL(20,6) NOT NULL,
    "rejectedQuantity" DECIMAL(20,6) NOT NULL,
    "verdict" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "note" TEXT NOT NULL,
    "reviewNote" TEXT,
    "approvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityCheckResult" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "checkCode" TEXT NOT NULL,
    "observation" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,

    CONSTRAINT "QualityCheckResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityFinding" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "occurrences" INTEGER NOT NULL,
    "observation" TEXT NOT NULL,

    CONSTRAINT "QualityFinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityDispositionAction" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "businessDate" DATE NOT NULL,
    "periodId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "inventoryId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL,
    "consentReference" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityDispositionAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectiveAction" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "assigneeId" TEXT NOT NULL,
    "verifiedById" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "dueDate" DATE NOT NULL,
    "rootCause" TEXT NOT NULL,
    "actionPlan" TEXT NOT NULL,
    "verification" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectiveAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualitySubmission" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "submittedById" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualitySubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityEvent" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QualityStandardProfile_specId_key" ON "QualityStandardProfile"("specId");

-- CreateIndex
CREATE UNIQUE INDEX "DefectCategory_departmentId_code_key" ON "DefectCategory"("departmentId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_code_key" ON "QualityRecord"("code");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_incomingInspectionId_key" ON "QualityRecord"("incomingInspectionId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_productionInspectionId_key" ON "QualityRecord"("productionInspectionId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_outsourceReceiptId_key" ON "QualityRecord"("outsourceReceiptId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_originActionId_key" ON "QualityRecord"("originActionId");

-- CreateIndex
CREATE INDEX "QualityRecord_departmentId_stage_status_businessDate_idx" ON "QualityRecord"("departmentId", "stage", "status", "businessDate");

-- CreateIndex
CREATE INDEX "QualityRecord_lotId_idx" ON "QualityRecord"("lotId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityRecord_operationId_sourceRevision_key" ON "QualityRecord"("operationId", "sourceRevision");

-- CreateIndex
CREATE UNIQUE INDEX "QualityCheckResult_recordId_checkCode_key" ON "QualityCheckResult"("recordId", "checkCode");

-- CreateIndex
CREATE UNIQUE INDEX "QualityFinding_recordId_categoryId_key" ON "QualityFinding"("recordId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityDispositionAction_inventoryId_key" ON "QualityDispositionAction"("inventoryId");

-- CreateIndex
CREATE INDEX "QualityDispositionAction_recordId_status_idx" ON "QualityDispositionAction"("recordId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CorrectiveAction_code_key" ON "CorrectiveAction"("code");

-- CreateIndex
CREATE INDEX "CorrectiveAction_departmentId_status_dueDate_idx" ON "CorrectiveAction"("departmentId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "QualitySubmission_recordId_revision_key" ON "QualitySubmission"("recordId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "QualityMutation_actorId_requestKey_key" ON "QualityMutation"("actorId", "requestKey");

-- CreateIndex
CREATE INDEX "QualityEvent_recordId_createdAt_idx" ON "QualityEvent"("recordId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QualityEvent_eventType_sourceId_revision_key" ON "QualityEvent"("eventType", "sourceId", "revision");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_qualityRecordId_fkey" FOREIGN KEY ("qualityRecordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityStandardProfile" ADD CONSTRAINT "QualityStandardProfile_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityStandardProfile" ADD CONSTRAINT "QualityStandardProfile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityStandardProfile" ADD CONSTRAINT "QualityStandardProfile_specId_fkey" FOREIGN KEY ("specId") REFERENCES "InspectionSpec"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefectCategory" ADD CONSTRAINT "DefectCategory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefectCategory" ADD CONSTRAINT "DefectCategory_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_lastEditedById_fkey" FOREIGN KEY ("lastEditedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_originActionId_fkey" FOREIGN KEY ("originActionId") REFERENCES "QualityDispositionAction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "WorkOrderOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_outsourceReceiptId_fkey" FOREIGN KEY ("outsourceReceiptId") REFERENCES "OutsourceReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_productionInspectionId_fkey" FOREIGN KEY ("productionInspectionId") REFERENCES "ProductionInspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_incomingInspectionId_fkey" FOREIGN KEY ("incomingInspectionId") REFERENCES "Inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRecord" ADD CONSTRAINT "QualityRecord_specId_fkey" FOREIGN KEY ("specId") REFERENCES "InspectionSpec"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityCheckResult" ADD CONSTRAINT "QualityCheckResult_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityFinding" ADD CONSTRAINT "QualityFinding_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "DefectCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityFinding" ADD CONSTRAINT "QualityFinding_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDispositionAction" ADD CONSTRAINT "QualityDispositionAction_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectiveAction" ADD CONSTRAINT "CorrectiveAction_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectiveAction" ADD CONSTRAINT "CorrectiveAction_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectiveAction" ADD CONSTRAINT "CorrectiveAction_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectiveAction" ADD CONSTRAINT "CorrectiveAction_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectiveAction" ADD CONSTRAINT "CorrectiveAction_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualitySubmission" ADD CONSTRAINT "QualitySubmission_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualitySubmission" ADD CONSTRAINT "QualitySubmission_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityMutation" ADD CONSTRAINT "QualityMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityEvent" ADD CONSTRAINT "QualityEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityEvent" ADD CONSTRAINT "QualityEvent_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
