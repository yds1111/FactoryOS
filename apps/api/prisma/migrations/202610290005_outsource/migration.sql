-- CreateTable
CREATE TABLE "OutsourceOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "operationId" TEXT,
    "supplierId" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "externalLocationId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "kind" TEXT NOT NULL,
    "plannedQuantity" DECIMAL(18,4) NOT NULL,
    "unitFee" DECIMAL(18,6) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "dueDate" DATE NOT NULL,
    "instructions" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceIssue" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "businessDate" DATE NOT NULL,
    "periodId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "inventoryId" TEXT,
    "freezeInventoryId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceReceipt" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "goodQuantity" DECIMAL(20,6) NOT NULL,
    "badQuantity" DECIMAL(20,6) NOT NULL,
    "reworkQuantity" DECIMAL(20,6) NOT NULL,
    "scrapQuantity" DECIMAL(20,6) NOT NULL,
    "lossQuantity" DECIMAL(20,6) NOT NULL,
    "destinationId" TEXT,
    "mode" TEXT NOT NULL,
    "specificationVersion" TEXT NOT NULL,
    "inspectionReference" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "periodId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "inventoryId" TEXT,
    "returnInventoryId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceReport" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "kind" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "externalReference" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceFeeSource" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitFee" DECIMAL(18,6) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CANDIDATE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceFeeSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceDeliveryLink" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "deliveryLineId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceDeliveryLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutsourceEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutsourceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceOrder_code_key" ON "OutsourceOrder"("code");

-- CreateIndex
CREATE INDEX "OutsourceOrder_departmentId_status_dueDate_idx" ON "OutsourceOrder"("departmentId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceIssue_inventoryId_key" ON "OutsourceIssue"("inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceIssue_freezeInventoryId_key" ON "OutsourceIssue"("freezeInventoryId");

-- CreateIndex
CREATE INDEX "OutsourceIssue_orderId_status_idx" ON "OutsourceIssue"("orderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceReceipt_inventoryId_key" ON "OutsourceReceipt"("inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceReceipt_returnInventoryId_key" ON "OutsourceReceipt"("returnInventoryId");

-- CreateIndex
CREATE INDEX "OutsourceReceipt_issueId_status_idx" ON "OutsourceReceipt"("issueId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceReport_orderId_externalReference_key" ON "OutsourceReport"("orderId", "externalReference");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceFeeSource_receiptId_key" ON "OutsourceFeeSource"("receiptId");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceDeliveryLink_deliveryLineId_key" ON "OutsourceDeliveryLink"("deliveryLineId");

-- CreateIndex
CREATE INDEX "OutsourceDeliveryLink_receiptId_idx" ON "OutsourceDeliveryLink"("receiptId");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceMutation_actorId_requestKey_key" ON "OutsourceMutation"("actorId", "requestKey");

-- CreateIndex
CREATE INDEX "OutsourceEvent_orderId_createdAt_idx" ON "OutsourceEvent"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutsourceEvent_sourceId_eventType_revision_key" ON "OutsourceEvent"("sourceId", "eventType", "revision");

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_externalLocationId_fkey" FOREIGN KEY ("externalLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "WorkOrderOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_freezeInventoryId_fkey" FOREIGN KEY ("freezeInventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OutsourceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_returnInventoryId_fkey" FOREIGN KEY ("returnInventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "OutsourceIssue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReport" ADD CONSTRAINT "OutsourceReport_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReport" ADD CONSTRAINT "OutsourceReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceReport" ADD CONSTRAINT "OutsourceReport_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OutsourceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceFeeSource" ADD CONSTRAINT "OutsourceFeeSource_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceFeeSource" ADD CONSTRAINT "OutsourceFeeSource_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "OutsourceReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceDeliveryLink" ADD CONSTRAINT "OutsourceDeliveryLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceDeliveryLink" ADD CONSTRAINT "OutsourceDeliveryLink_deliveryLineId_fkey" FOREIGN KEY ("deliveryLineId") REFERENCES "DeliveryLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceDeliveryLink" ADD CONSTRAINT "OutsourceDeliveryLink_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "OutsourceReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceMutation" ADD CONSTRAINT "OutsourceMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceEvent" ADD CONSTRAINT "OutsourceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutsourceEvent" ADD CONSTRAINT "OutsourceEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OutsourceOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
