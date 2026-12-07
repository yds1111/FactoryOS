-- CreateTable
CREATE TABLE "ValuationPolicyVersion" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE NOT NULL,
    "confirmationStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
    "variancePolicy" TEXT NOT NULL,
    "wipPolicy" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,

    CONSTRAINT "ValuationPolicyVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationRun" (
    "inputSnapshot" JSONB NOT NULL,
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "policyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SIMULATED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reviewedById" TEXT,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "inputHash" TEXT NOT NULL,

    CONSTRAINT "ValuationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryValueEntry" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "movementId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ownerKindSnapshot" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "basis" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,

    CONSTRAINT "InventoryValueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationLayer" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "originLayerId" TEXT,
    "position" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "basis" TEXT NOT NULL,
    "priorityAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ValuationLayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ValuationConsumption" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "layerId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "ValuationConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostObject" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "orderId" TEXT,
    "workOrderId" TEXT,
    "productVersionId" TEXT,
    "milestoneId" TEXT,
    "stage" TEXT NOT NULL,

    CONSTRAINT "CostObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostEntry" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceKey" TEXT NOT NULL,
    "economicKey" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "businessDate" DATE NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "valueEntryId" TEXT,
    "outsourceFeeId" TEXT,
    "journalLineId" TEXT,
    "replacesEstimateId" TEXT,
    "adjustmentOfId" TEXT,

    CONSTRAINT "CostEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostRun" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inputHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SIMULATED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reviewedById" TEXT,

    CONSTRAINT "CostRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostRunEntry" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,

    CONSTRAINT "CostRunEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostAllocation" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "objectId" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,

    CONSTRAINT "CostAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialReportMappingVersion" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE NOT NULL,
    "includeUnclosedProfit" BOOLEAN NOT NULL,
    "confirmationStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
    "evidenceReference" TEXT NOT NULL,

    CONSTRAINT "FinancialReportMappingVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialReportAccountMap" (
    "id" TEXT NOT NULL,
    "mappingId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "isCash" BOOLEAN NOT NULL,

    CONSTRAINT "FinancialReportAccountMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialCashFlowTag" (
    "id" TEXT NOT NULL,
    "mappingId" TEXT NOT NULL,
    "journalLineId" TEXT NOT NULL,
    "activity" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialCashFlowTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostingMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CostingMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ValuationPolicyVersion_code_key" ON "ValuationPolicyVersion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationPolicyVersion_bookId_version_key" ON "ValuationPolicyVersion"("bookId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationRun_code_key" ON "ValuationRun"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryValueEntry_bookId_movementId_key" ON "InventoryValueEntry"("bookId", "movementId");

-- CreateIndex
CREATE INDEX "ValuationLayer_bookId_balanceId_priorityAt_idx" ON "ValuationLayer"("bookId", "balanceId", "priorityAt");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationLayer_entryId_position_key" ON "ValuationLayer"("entryId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ValuationConsumption_entryId_layerId_key" ON "ValuationConsumption"("entryId", "layerId");

-- CreateIndex
CREATE UNIQUE INDEX "CostObject_code_key" ON "CostObject"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_code_key" ON "CostEntry"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_valueEntryId_key" ON "CostEntry"("valueEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_outsourceFeeId_key" ON "CostEntry"("outsourceFeeId");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_journalLineId_key" ON "CostEntry"("journalLineId");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_replacesEstimateId_key" ON "CostEntry"("replacesEstimateId");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_bookId_sourceKey_key" ON "CostEntry"("bookId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "CostEntry_bookId_economicKey_basis_key" ON "CostEntry"("bookId", "economicKey", "basis");

-- CreateIndex
CREATE UNIQUE INDEX "CostRun_code_key" ON "CostRun"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CostRunEntry_entryId_key" ON "CostRunEntry"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "CostAllocation_entryId_objectId_key" ON "CostAllocation"("entryId", "objectId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialReportMappingVersion_code_key" ON "FinancialReportMappingVersion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialReportMappingVersion_bookId_version_key" ON "FinancialReportMappingVersion"("bookId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialReportAccountMap_mappingId_accountId_key" ON "FinancialReportAccountMap"("mappingId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialCashFlowTag_mappingId_journalLineId_key" ON "FinancialCashFlowTag"("mappingId", "journalLineId");

-- CreateIndex
CREATE UNIQUE INDEX "CostingMutation_actorId_requestKey_key" ON "CostingMutation"("actorId", "requestKey");

-- AddForeignKey
ALTER TABLE "ValuationPolicyVersion" ADD CONSTRAINT "ValuationPolicyVersion_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationPolicyVersion" ADD CONSTRAINT "ValuationPolicyVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationRun" ADD CONSTRAINT "ValuationRun_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationRun" ADD CONSTRAINT "ValuationRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationRun" ADD CONSTRAINT "ValuationRun_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "ValuationPolicyVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationRun" ADD CONSTRAINT "ValuationRun_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryValueEntry" ADD CONSTRAINT "InventoryValueEntry_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryValueEntry" ADD CONSTRAINT "InventoryValueEntry_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ValuationRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryValueEntry" ADD CONSTRAINT "InventoryValueEntry_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "StockMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationLayer" ADD CONSTRAINT "ValuationLayer_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationLayer" ADD CONSTRAINT "ValuationLayer_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "InventoryValueEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationLayer" ADD CONSTRAINT "ValuationLayer_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationLayer" ADD CONSTRAINT "ValuationLayer_originLayerId_fkey" FOREIGN KEY ("originLayerId") REFERENCES "ValuationLayer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationConsumption" ADD CONSTRAINT "ValuationConsumption_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "InventoryValueEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ValuationConsumption" ADD CONSTRAINT "ValuationConsumption_layerId_fkey" FOREIGN KEY ("layerId") REFERENCES "ValuationLayer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostObject" ADD CONSTRAINT "CostObject_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ProjectMilestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_valueEntryId_fkey" FOREIGN KEY ("valueEntryId") REFERENCES "InventoryValueEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_outsourceFeeId_fkey" FOREIGN KEY ("outsourceFeeId") REFERENCES "OutsourceFeeSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_journalLineId_fkey" FOREIGN KEY ("journalLineId") REFERENCES "JournalLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_replacesEstimateId_fkey" FOREIGN KEY ("replacesEstimateId") REFERENCES "CostEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostEntry" ADD CONSTRAINT "CostEntry_adjustmentOfId_fkey" FOREIGN KEY ("adjustmentOfId") REFERENCES "CostEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRun" ADD CONSTRAINT "CostRun_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRun" ADD CONSTRAINT "CostRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRun" ADD CONSTRAINT "CostRun_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRunEntry" ADD CONSTRAINT "CostRunEntry_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CostRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostRunEntry" ADD CONSTRAINT "CostRunEntry_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "CostEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostAllocation" ADD CONSTRAINT "CostAllocation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CostRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostAllocation" ADD CONSTRAINT "CostAllocation_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "CostEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostAllocation" ADD CONSTRAINT "CostAllocation_objectId_fkey" FOREIGN KEY ("objectId") REFERENCES "CostObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialReportMappingVersion" ADD CONSTRAINT "FinancialReportMappingVersion_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialReportMappingVersion" ADD CONSTRAINT "FinancialReportMappingVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialReportAccountMap" ADD CONSTRAINT "FinancialReportAccountMap_mappingId_fkey" FOREIGN KEY ("mappingId") REFERENCES "FinancialReportMappingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialReportAccountMap" ADD CONSTRAINT "FinancialReportAccountMap_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialCashFlowTag" ADD CONSTRAINT "FinancialCashFlowTag_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialCashFlowTag" ADD CONSTRAINT "FinancialCashFlowTag_mappingId_fkey" FOREIGN KEY ("mappingId") REFERENCES "FinancialReportMappingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialCashFlowTag" ADD CONSTRAINT "FinancialCashFlowTag_journalLineId_fkey" FOREIGN KEY ("journalLineId") REFERENCES "JournalLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostingMutation" ADD CONSTRAINT "CostingMutation_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostingMutation" ADD CONSTRAINT "CostingMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
