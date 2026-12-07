-- AlterTable
ALTER TABLE "BusinessDocument" ADD COLUMN     "planningOrderId" TEXT;

-- CreateTable
CREATE TABLE "PlanningRuleVersion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "engineVersion" TEXT NOT NULL DEFAULT 'MRP-1',
    "notes" TEXT NOT NULL,

    CONSTRAINT "PlanningRuleVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanningItemPolicy" (
    "ownership" TEXT NOT NULL DEFAULT 'COMPANY',
    "id" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantityScale" INTEGER NOT NULL,
    "unitSnapshot" TEXT NOT NULL,
    "leadDays" INTEGER NOT NULL,
    "minimum" DECIMAL(20,6) NOT NULL,
    "multiple" DECIMAL(20,6) NOT NULL,
    "scrapRate" DECIMAL(9,6) NOT NULL,
    "safetyStock" DECIMAL(20,6) NOT NULL,
    "bomRevisionId" TEXT,
    "routingVersionId" TEXT,
    "capacityPerDay" DECIMAL(20,6),

    CONSTRAINT "PlanningItemPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MpsVersion" (
    "conversionRunId" TEXT,
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "ruleId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "bucket" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "submittedById" TEXT,
    "approvedById" TEXT,

    CONSTRAINT "MpsVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MpsLine" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "dueDate" DATE NOT NULL,
    "sourceLineId" TEXT,
    "customerId" TEXT,
    "useCustomerMaterial" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "MpsLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MrpRun" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "versionId" TEXT NOT NULL,
    "engineVersion" TEXT NOT NULL,
    "inputSnapshot" JSONB NOT NULL,
    "inputHash" TEXT NOT NULL,
    "outputHash" TEXT NOT NULL,
    "outputSnapshot" JSONB NOT NULL,
    "replayOfId" TEXT,

    CONSTRAINT "MrpRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MrpDemand" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "parentId" TEXT,
    "mpsLineId" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "customerId" TEXT,
    "useCustomerMaterial" BOOLEAN NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "netQuantity" DECIMAL(20,6) NOT NULL,
    "fulfilledQuantity" DECIMAL(20,6) NOT NULL,
    "forecastConsumed" DECIMAL(20,6) NOT NULL,
    "dueDate" DATE NOT NULL,
    "depth" INTEGER NOT NULL,

    CONSTRAINT "MrpDemand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlannedOrder" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "demandId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "startOn" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "bomRevisionId" TEXT,
    "routingVersionId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approvedById" TEXT,
    "convertedRequestId" TEXT,

    CONSTRAINT "PlannedOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pegging" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "demandId" TEXT NOT NULL,
    "supplyKey" TEXT NOT NULL,
    "supplyProductVersionId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "supplyQuantity" DECIMAL(20,6) NOT NULL,
    "ratio" DECIMAL(18,6) NOT NULL,
    "kind" TEXT NOT NULL,
    "balanceId" TEXT,
    "reservationId" TEXT,
    "purchaseLineId" TEXT,
    "workOrderId" TEXT,
    "plannedOrderId" TEXT,

    CONSTRAINT "Pegging_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanningApproval" (
    "id" TEXT NOT NULL,
    "versionId" TEXT,
    "plannedOrderId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanningApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanningMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanningMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanningRuleVersion_code_key" ON "PlanningRuleVersion"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PlanningItemPolicy_ruleId_productVersionId_key" ON "PlanningItemPolicy"("ruleId", "productVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "MpsVersion_conversionRunId_key" ON "MpsVersion"("conversionRunId");

-- CreateIndex
CREATE UNIQUE INDEX "MpsVersion_code_key" ON "MpsVersion"("code");

-- CreateIndex
CREATE INDEX "MpsVersion_departmentId_status_createdAt_idx" ON "MpsVersion"("departmentId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MpsLine_versionId_position_key" ON "MpsLine"("versionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MrpRun_code_key" ON "MrpRun"("code");

-- CreateIndex
CREATE INDEX "MrpRun_versionId_createdAt_idx" ON "MrpRun"("versionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MrpDemand_runId_key_key" ON "MrpDemand"("runId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "PlannedOrder_demandId_key" ON "PlannedOrder"("demandId");

-- CreateIndex
CREATE UNIQUE INDEX "PlannedOrder_convertedRequestId_key" ON "PlannedOrder"("convertedRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "PlannedOrder_runId_key_key" ON "PlannedOrder"("runId", "key");

-- CreateIndex
CREATE INDEX "Pegging_demandId_idx" ON "Pegging"("demandId");

-- CreateIndex
CREATE UNIQUE INDEX "PlanningMutation_actorId_requestKey_key" ON "PlanningMutation"("actorId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessDocument_planningOrderId_key" ON "BusinessDocument"("planningOrderId");

-- AddForeignKey
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_planningOrderId_fkey" FOREIGN KEY ("planningOrderId") REFERENCES "PlannedOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningRuleVersion" ADD CONSTRAINT "PlanningRuleVersion_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningRuleVersion" ADD CONSTRAINT "PlanningRuleVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningItemPolicy" ADD CONSTRAINT "PlanningItemPolicy_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PlanningRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningItemPolicy" ADD CONSTRAINT "PlanningItemPolicy_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningItemPolicy" ADD CONSTRAINT "PlanningItemPolicy_bomRevisionId_fkey" FOREIGN KEY ("bomRevisionId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningItemPolicy" ADD CONSTRAINT "PlanningItemPolicy_routingVersionId_fkey" FOREIGN KEY ("routingVersionId") REFERENCES "RoutingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_conversionRunId_fkey" FOREIGN KEY ("conversionRunId") REFERENCES "MrpRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "PlanningRuleVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsVersion" ADD CONSTRAINT "MpsVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsLine" ADD CONSTRAINT "MpsLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "MpsVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsLine" ADD CONSTRAINT "MpsLine_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsLine" ADD CONSTRAINT "MpsLine_sourceLineId_fkey" FOREIGN KEY ("sourceLineId") REFERENCES "DocumentLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MpsLine" ADD CONSTRAINT "MpsLine_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpRun" ADD CONSTRAINT "MrpRun_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpRun" ADD CONSTRAINT "MrpRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpRun" ADD CONSTRAINT "MrpRun_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "MpsVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpRun" ADD CONSTRAINT "MrpRun_replayOfId_fkey" FOREIGN KEY ("replayOfId") REFERENCES "MrpRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpDemand" ADD CONSTRAINT "MrpDemand_runId_fkey" FOREIGN KEY ("runId") REFERENCES "MrpRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpDemand" ADD CONSTRAINT "MrpDemand_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "MrpDemand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpDemand" ADD CONSTRAINT "MrpDemand_mpsLineId_fkey" FOREIGN KEY ("mpsLineId") REFERENCES "MpsLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpDemand" ADD CONSTRAINT "MrpDemand_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MrpDemand" ADD CONSTRAINT "MrpDemand_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_runId_fkey" FOREIGN KEY ("runId") REFERENCES "MrpRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_demandId_fkey" FOREIGN KEY ("demandId") REFERENCES "MrpDemand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_bomRevisionId_fkey" FOREIGN KEY ("bomRevisionId") REFERENCES "BomRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_routingVersionId_fkey" FOREIGN KEY ("routingVersionId") REFERENCES "RoutingVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannedOrder" ADD CONSTRAINT "PlannedOrder_convertedRequestId_fkey" FOREIGN KEY ("convertedRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_runId_fkey" FOREIGN KEY ("runId") REFERENCES "MrpRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_demandId_fkey" FOREIGN KEY ("demandId") REFERENCES "MrpDemand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_supplyProductVersionId_fkey" FOREIGN KEY ("supplyProductVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_purchaseLineId_fkey" FOREIGN KEY ("purchaseLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pegging" ADD CONSTRAINT "Pegging_plannedOrderId_fkey" FOREIGN KEY ("plannedOrderId") REFERENCES "PlannedOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningApproval" ADD CONSTRAINT "PlanningApproval_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "MpsVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningApproval" ADD CONSTRAINT "PlanningApproval_plannedOrderId_fkey" FOREIGN KEY ("plannedOrderId") REFERENCES "PlannedOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningApproval" ADD CONSTRAINT "PlanningApproval_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanningMutation" ADD CONSTRAINT "PlanningMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

