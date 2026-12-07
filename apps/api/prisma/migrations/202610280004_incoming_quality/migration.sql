-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "customerId" TEXT,
    "departmentId" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "periodId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "inventoryId" TEXT,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "purchaseArrivalId" TEXT,
    "lotId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "specId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "ReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionSpec" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "effectiveOn" DATE NOT NULL,
    "checks" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InspectionSpec_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inspection" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "specId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "acceptedQuantity" DECIMAL(20,6) NOT NULL,
    "rejectedQuantity" DECIMAL(20,6) NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InspectionResult" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "checkCode" TEXT NOT NULL,
    "observation" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,

    CONSTRAINT "InspectionResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityDisposition" (
    "id" TEXT NOT NULL,
    "inspectionId" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "inventoryId" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityDisposition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "businessDate" DATE NOT NULL,
    "periodId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "inventoryId" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptTolerance" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "maximumQuantity" DECIMAL(20,6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceiptTolerance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayableSource" (
    "id" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "returnId" TEXT,
    "factKey" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "taxRate" DECIMAL(9,6) NOT NULL,
    "taxMode" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "currencyScale" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayableSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncomingMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncomingMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncomingEvent" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "receiptId" TEXT,
    "inspectionId" TEXT,
    "returnId" TEXT,
    "actorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncomingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_code_key" ON "Receipt"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_inventoryId_key" ON "Receipt"("inventoryId");

-- CreateIndex
CREATE INDEX "Receipt_departmentId_status_businessDate_idx" ON "Receipt"("departmentId", "status", "businessDate");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_departmentId_kind_externalReference_key" ON "Receipt"("departmentId", "kind", "externalReference");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptLine_purchaseArrivalId_key" ON "ReceiptLine"("purchaseArrivalId");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptLine_lotId_key" ON "ReceiptLine"("lotId");

-- CreateIndex
CREATE INDEX "ReceiptLine_receiptId_idx" ON "ReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "InspectionSpec_productVersionId_status_idx" ON "InspectionSpec"("productVersionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionSpec_code_version_key" ON "InspectionSpec"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Inspection_code_key" ON "Inspection"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Inspection_receiptLineId_key" ON "Inspection"("receiptLineId");

-- CreateIndex
CREATE INDEX "Inspection_departmentId_status_idx" ON "Inspection"("departmentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "InspectionResult_inspectionId_checkCode_key" ON "InspectionResult"("inspectionId", "checkCode");

-- CreateIndex
CREATE UNIQUE INDEX "QualityDisposition_inspectionId_key" ON "QualityDisposition"("inspectionId");

-- CreateIndex
CREATE UNIQUE INDEX "QualityDisposition_inventoryId_key" ON "QualityDisposition"("inventoryId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_code_key" ON "PurchaseReturn"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_inventoryId_key" ON "PurchaseReturn"("inventoryId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_departmentId_status_idx" ON "PurchaseReturn"("departmentId", "status");

-- CreateIndex
CREATE INDEX "PurchaseReturn_receiptLineId_idx" ON "PurchaseReturn"("receiptLineId");

-- CreateIndex
CREATE INDEX "ReceiptTolerance_orderLineId_status_idx" ON "ReceiptTolerance"("orderLineId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PayableSource_returnId_key" ON "PayableSource"("returnId");

-- CreateIndex
CREATE UNIQUE INDEX "PayableSource_factKey_key" ON "PayableSource"("factKey");

-- CreateIndex
CREATE INDEX "PayableSource_receiptLineId_idx" ON "PayableSource"("receiptLineId");

-- CreateIndex
CREATE UNIQUE INDEX "IncomingMutation_actorId_requestKey_key" ON "IncomingMutation"("actorId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "IncomingEvent_eventKey_key" ON "IncomingEvent"("eventKey");

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_purchaseArrivalId_fkey" FOREIGN KEY ("purchaseArrivalId") REFERENCES "PurchaseReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptLine" ADD CONSTRAINT "ReceiptLine_specId_fkey" FOREIGN KEY ("specId") REFERENCES "InspectionSpec"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSpec" ADD CONSTRAINT "InspectionSpec_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSpec" ADD CONSTRAINT "InspectionSpec_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSpec" ADD CONSTRAINT "InspectionSpec_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionSpec" ADD CONSTRAINT "InspectionSpec_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_specId_fkey" FOREIGN KEY ("specId") REFERENCES "InspectionSpec"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inspection" ADD CONSTRAINT "Inspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InspectionResult" ADD CONSTRAINT "InspectionResult_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDisposition" ADD CONSTRAINT "QualityDisposition_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDisposition" ADD CONSTRAINT "QualityDisposition_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityDisposition" ADD CONSTRAINT "QualityDisposition_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptTolerance" ADD CONSTRAINT "ReceiptTolerance_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptTolerance" ADD CONSTRAINT "ReceiptTolerance_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptTolerance" ADD CONSTRAINT "ReceiptTolerance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptTolerance" ADD CONSTRAINT "ReceiptTolerance_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSource" ADD CONSTRAINT "PayableSource_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSource" ADD CONSTRAINT "PayableSource_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "PurchaseReturn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSource" ADD CONSTRAINT "PayableSource_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSource" ADD CONSTRAINT "PayableSource_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingMutation" ADD CONSTRAINT "IncomingMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingEvent" ADD CONSTRAINT "IncomingEvent_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingEvent" ADD CONSTRAINT "IncomingEvent_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "Inspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingEvent" ADD CONSTRAINT "IncomingEvent_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "PurchaseReturn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncomingEvent" ADD CONSTRAINT "IncomingEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Every physical fact retains its typed source; historical arrivals remain unstocked.
ALTER TABLE "Receipt" ADD CHECK(kind IN ('PURCHASE','CUSTOMER') AND (kind='CUSTOMER')=("customerId" IS NOT NULL) AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND length(trim(note))>=3 AND (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "inventoryId" IS NOT NULL)));
ALTER TABLE "ReceiptLine" ADD CHECK(quantity>0);
ALTER TABLE "InspectionSpec" ADD CHECK(version>0 AND revision>0 AND status IN ('DRAFT','APPROVED') AND jsonb_typeof(checks)='array' AND jsonb_array_length(checks) BETWEEN 1 AND 30 AND (status<>'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById")));
ALTER TABLE "Inspection" ADD CHECK(status IN ('SUBMITTED','POSTED') AND revision>0 AND "acceptedQuantity">=0 AND "rejectedQuantity">=0 AND "acceptedQuantity"+"rejectedQuantity">0);
ALTER TABLE "PurchaseReturn" ADD CHECK(quantity>0 AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "inventoryId" IS NOT NULL)));
ALTER TABLE "ReceiptTolerance" ADD CHECK("maximumQuantity">0 AND revision>0 AND status IN ('SUBMITTED','APPROVED') AND (status<>'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById")));
ALTER TABLE "PayableSource" ADD CHECK(quantity>0 AND "unitPrice">=0 AND "taxRate" BETWEEN 0 AND 1 AND kind IN ('ACCEPTED','RETURN_REVIEW') AND (kind='RETURN_REVIEW')=("returnId" IS NOT NULL) AND "taxMode" IN ('EXCLUSIVE','INCLUSIVE') AND "currencyScale" BETWEEN 0 AND 4);

CREATE FUNCTION incoming_header_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE initial TEXT;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Incoming records cannot be deleted'; END IF;
 initial:=CASE WHEN TG_TABLE_NAME IN ('Inspection','ReceiptTolerance') THEN 'SUBMITTED' ELSE 'DRAFT' END;
 IF TG_OP='INSERT' THEN IF NEW.status<>initial OR NEW.revision<>1 THEN RAISE EXCEPTION 'Incoming starts at revision 1 initial state'; END IF; RETURN NEW; END IF;
 IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['revision','status','approvedById','inventoryId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revision','status','approvedById','inventoryId']) THEN RAISE EXCEPTION 'Incoming submitted content is immutable'; END IF;
 IF TG_TABLE_NAME='InspectionSpec' THEN IF NOT(OLD.status='DRAFT' AND NEW.status='APPROVED') THEN RAISE EXCEPTION 'Spec version is frozen'; END IF;
 ELSIF TG_TABLE_NAME='Inspection' THEN IF NOT(OLD.status='SUBMITTED' AND NEW.status='POSTED') THEN RAISE EXCEPTION 'Inspection result is immutable'; END IF;
 ELSIF TG_TABLE_NAME='ReceiptTolerance' THEN IF NOT(OLD.status='SUBMITTED' AND NEW.status='APPROVED') THEN RAISE EXCEPTION 'Tolerance decision immutable'; END IF;
 ELSE
  IF NOT((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='POSTED')) THEN RAISE EXCEPTION 'Illegal incoming transition'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER incoming_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "Receipt" FOR EACH ROW EXECUTE FUNCTION incoming_header_guard();
CREATE TRIGGER incoming_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "InspectionSpec" FOR EACH ROW EXECUTE FUNCTION incoming_header_guard();
CREATE TRIGGER incoming_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "Inspection" FOR EACH ROW EXECUTE FUNCTION incoming_header_guard();
CREATE TRIGGER incoming_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseReturn" FOR EACH ROW EXECUTE FUNCTION incoming_header_guard();
CREATE TRIGGER incoming_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "ReceiptTolerance" FOR EACH ROW EXECUTE FUNCTION incoming_header_guard();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "ReceiptLine" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "InspectionResult" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "QualityDisposition" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "PayableSource" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "IncomingMutation" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER incoming_fact_immutable BEFORE UPDATE OR DELETE ON "IncomingEvent" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();

CREATE FUNCTION incoming_detail_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_TABLE_NAME='ReceiptLine' AND NOT EXISTS(SELECT 1 FROM "Receipt" WHERE id=NEW."receiptId" AND status='DRAFT') THEN RAISE EXCEPTION 'Receipt lines frozen after submission'; END IF;
 IF TG_TABLE_NAME='InspectionResult' AND NOT EXISTS(SELECT 1 FROM "Inspection" WHERE id=NEW."inspectionId" AND status='SUBMITTED') THEN RAISE EXCEPTION 'Inspection results frozen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER incoming_detail_guard BEFORE INSERT ON "ReceiptLine" FOR EACH ROW EXECUTE FUNCTION incoming_detail_guard();
CREATE TRIGGER incoming_detail_guard BEFORE INSERT ON "InspectionResult" FOR EACH ROW EXECUTE FUNCTION incoming_detail_guard();

CREATE FUNCTION incoming_receipt_cap(line_id TEXT) RETURNS DECIMAL LANGUAGE SQL STABLE AS $$ SELECT greatest(l."receiptLimit",coalesce((SELECT max(t."maximumQuantity") FROM "ReceiptTolerance" t WHERE t."orderLineId"=l.id AND t.status='APPROVED'),0)) FROM "PurchaseOrderLine" l WHERE l.id=line_id $$;
CREATE OR REPLACE FUNCTION procurement_quantity_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "PurchaseDemand" d WHERE (SELECT COALESCE(sum(l.quantity),0) FROM "RequestLine" l JOIN "PurchaseRequest" r ON r.id=l."requestId" WHERE l."demandId"=d.id AND r.status<>'CANCELLED')>d.quantity) THEN RAISE EXCEPTION 'Demand requested quantity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "RequestLine" l JOIN "PurchaseDemand" d ON d.id=l."demandId" JOIN "PurchaseRequest" r ON r.id=l."requestId" WHERE round(l.quantity,d."quantityScale")<>l.quantity OR r."departmentId"<>d."departmentId") THEN RAISE EXCEPTION 'Request scope or unit precision mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "RequestLine" r WHERE (SELECT COALESCE(sum(a.quantity-a."releasedQuantity"),0) FROM "PurchaseAllocation" a JOIN "PurchaseOrderLine" l ON l.id=a."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE a."requestLineId"=r.id AND v.version=p."currentVersion")>r.quantity) THEN RAISE EXCEPTION 'Request order allocation exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" WHERE COALESCE((SELECT sum(a.quantity) FROM "PurchaseAllocation" a WHERE a."orderLineId"=l.id),0)<>l.quantity OR (SELECT COALESCE(sum(r.quantity),0) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id)>incoming_receipt_cap(l.id) OR l."netAmount"<>CASE WHEN l."taxMode"='EXCLUSIVE' THEN round(l.quantity*l."unitPrice",v."currencyScale") ELSE round(l.quantity*l."unitPrice"/(1+l."taxRate"),v."currencyScale") END OR l."taxAmount"<>CASE WHEN l."taxMode"='EXCLUSIVE' THEN round(l."netAmount"*l."taxRate",v."currencyScale") ELSE round(l.quantity*l."unitPrice",v."currencyScale")-l."netAmount" END) THEN RAISE EXCEPTION 'Order quantity or monetary calculation mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseAllocation" a JOIN "RequestLine" r ON r.id=a."requestLineId" JOIN "PurchaseRequest" pr ON pr.id=r."requestId" JOIN "PurchaseDemand" d ON d.id=r."demandId" JOIN "PurchaseOrderLine" l ON l.id=a."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE pr.status<>'APPROVED' OR d."productVersionId"<>l."productVersionId" OR d."unitSnapshot"<>l."unitSnapshot" OR d."quantityScale"<>l."quantityScale" OR pr."departmentId"<>p."departmentId" OR round(a.quantity,l."quantityScale")<>a.quantity) THEN RAISE EXCEPTION 'Order source must be approved and preserve product, unit and scope'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderVersion" v WHERE v."netAmount"<>COALESCE((SELECT sum(l."netAmount") FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id),0) OR v."taxAmount"<>COALESCE((SELECT sum(l."taxAmount") FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id),0) OR (v.status<>'DRAFT' AND NOT EXISTS(SELECT 1 FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id))) THEN RAISE EXCEPTION 'Order totals mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" WHERE v.status IN ('CLOSED','CANCELLED') AND COALESCE((SELECT sum(a."releasedQuantity") FROM "PurchaseAllocation" a WHERE a."orderLineId"=l.id),0)<>greatest(0,l.quantity-COALESCE((SELECT sum(r.quantity) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id),0))) THEN RAISE EXCEPTION 'Closed order must release only unreceived allocation'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderVersion" v JOIN "PurchaseOrderLine" l ON l."versionId"=v.id WHERE (v.status='COMPLETED' AND (SELECT COALESCE(sum(r.quantity),0) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id)<>incoming_receipt_cap(l.id)) OR (v.status='ISSUED' AND EXISTS(SELECT 1 FROM "PurchaseReceipt" r WHERE r."orderVersionId"=v.id))) THEN RAISE EXCEPTION 'Receipt facts must drive fulfillment state'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION incoming_integrity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "Receipt" r WHERE NOT EXISTS(SELECT 1 FROM "ReceiptLine" l WHERE l."receiptId"=r.id)) THEN RAISE EXCEPTION 'Empty receipt'; END IF;
 IF EXISTS(SELECT 1 FROM "ReceiptLine" l JOIN "Receipt" r ON r.id=l."receiptId" JOIN "Lot" lot ON lot.id=l."lotId" JOIN "StockOwner" o ON o.id=lot."ownerId" JOIN "Location" loc ON loc.id=l."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" JOIN "InspectionSpec" s ON s.id=l."specId" LEFT JOIN "PurchaseReceiptLine" p ON p.id=l."purchaseArrivalId" LEFT JOIN "PurchaseOrderLine" ol ON ol.id=p."orderLineId" LEFT JOIN "PurchaseOrderVersion" ov ON ov.id=ol."versionId" LEFT JOIN "PurchaseOrder" po ON po.id=ov."orderId" LEFT JOIN "PurchaseReceipt" ar ON ar.id=p."receiptId" WHERE
  round(l.quantity,lot."quantityScale")<>l.quantity OR w."departmentId"<>r."departmentId" OR s.status<>'APPROVED' OR s."departmentId"<>r."departmentId" OR s."productVersionId"<>lot."productVersionId" OR s."effectiveOn">r."businessDate" OR
  (r.kind='CUSTOMER' AND (l."purchaseArrivalId" IS NOT NULL OR o.kind<>'CUSTOMER' OR o."customerId"<>r."customerId")) OR
  (r.kind='PURCHASE' AND (p.id IS NULL OR o.kind<>'COMPANY' OR p.quantity<>l.quantity OR ol."productVersionId"<>lot."productVersionId" OR ol."unitSnapshot"<>lot."baseUnitCode" OR ol."quantityScale"<>lot."quantityScale" OR po."departmentId"<>r."departmentId" OR ar."receivedOn">r."businessDate"))) THEN RAISE EXCEPTION 'Receipt source, unit, ownership, spec or scope mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "ReceiptTolerance" t JOIN "PurchaseOrderLine" l ON l.id=t."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE t."departmentId"<>p."departmentId" OR t."maximumQuantity"<=l.quantity OR round(t."maximumQuantity",l."quantityScale")<>t."maximumQuantity") THEN RAISE EXCEPTION 'Invalid authorized tolerance'; END IF;
 IF EXISTS(SELECT 1 FROM "Inspection" i JOIN "ReceiptLine" l ON l.id=i."receiptLineId" JOIN "Receipt" r ON r.id=l."receiptId" JOIN "Lot" lot ON lot.id=l."lotId" JOIN "InspectionSpec" s ON s.id=i."specId" WHERE r.status<>'POSTED' OR i."specId"<>l."specId" OR i."departmentId"<>r."departmentId" OR i."acceptedQuantity"+i."rejectedQuantity"<>l.quantity OR round(i."acceptedQuantity",lot."quantityScale")<>i."acceptedQuantity" OR round(i."rejectedQuantity",lot."quantityScale")<>i."rejectedQuantity" OR
  (SELECT count(*) FROM "InspectionResult" ir WHERE ir."inspectionId"=i.id)<>jsonb_array_length(s.checks) OR EXISTS(SELECT 1 FROM "InspectionResult" ir WHERE ir."inspectionId"=i.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.checks) c WHERE c->>'code'=ir."checkCode")) OR (i."rejectedQuantity"=0 AND EXISTS(SELECT 1 FROM "InspectionResult" ir WHERE ir."inspectionId"=i.id AND NOT ir.passed))) THEN RAISE EXCEPTION 'Inspection results must match spec and conserve receipt quantity'; END IF;
 IF EXISTS(SELECT 1 FROM "QualityDisposition" q JOIN "Inspection" i ON i.id=q."inspectionId" WHERE q."approvedById"=i."createdById") THEN RAISE EXCEPTION 'Inspector cannot review own result'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseReturn" t JOIN "ReceiptLine" l ON l.id=t."receiptLineId" JOIN "Receipt" r ON r.id=l."receiptId" JOIN "StockBalance" b ON b.id=t."balanceId" JOIN "Location" loc ON loc.id=b."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" JOIN "Lot" lot ON lot.id=b."lotId" WHERE r.status<>'POSTED' OR b."lotId"<>l."lotId" OR b.quality NOT IN ('REJECTED','BLOCKED') OR t."businessDate"<r."businessDate" OR t."departmentId"<>r."departmentId" OR w."departmentId"<>t."departmentId" OR round(t.quantity,lot."quantityScale")<>t.quantity) THEN RAISE EXCEPTION 'Invalid return source, quality or scope'; END IF;
 IF EXISTS(SELECT 1 FROM "ReceiptLine" l WHERE (SELECT coalesce(sum(t.quantity),0) FROM "PurchaseReturn" t WHERE t."receiptLineId"=l.id AND t.status='POSTED')>l.quantity) THEN RAISE EXCEPTION 'Return total exceeded original receipt'; END IF;
 IF EXISTS(SELECT 1 FROM "Receipt" r JOIN "InventoryDocument" d ON d.id=r."inventoryId" WHERE d.kind<>'RECEIPT' OR d."sourceFactKey"<>'incoming:receipt:'||r.id OR d."departmentId"<>r."departmentId" OR (d.status='POSTED')<>(r.status='POSTED') OR EXISTS(SELECT 1 FROM "ReceiptLine" l WHERE l."receiptId"=r.id AND NOT EXISTS(SELECT 1 FROM "InventoryLine" il JOIN "StockBalance" b ON b.id=il."toBalanceId" WHERE il."documentId"=d.id AND il."fromBalanceId" IS NULL AND b."lotId"=l."lotId" AND b."locationId"=l."locationId" AND b.quality='PENDING' AND il.quantity=l.quantity)) OR (SELECT count(*) FROM "InventoryLine" il WHERE il."documentId"=d.id)<>(SELECT count(*) FROM "ReceiptLine" l WHERE l."receiptId"=r.id)) THEN RAISE EXCEPTION 'Receipt and inventory posting must be atomic and exact'; END IF;
 IF EXISTS(SELECT 1 FROM "QualityDisposition" q JOIN "Inspection" i ON i.id=q."inspectionId" JOIN "ReceiptLine" l ON l.id=i."receiptLineId" JOIN "InventoryDocument" d ON d.id=q."inventoryId" WHERE i.status<>'POSTED' OR d.status<>'POSTED' OR d.kind<>'QUALITY' OR d."sourceFactKey"<>'incoming:inspection:'||i.id OR q."businessDate"<>(d."businessDate") OR q."businessDate"<(SELECT "businessDate" FROM "Receipt" WHERE id=l."receiptId") OR
  EXISTS(SELECT 1 FROM "InventoryLine" il LEFT JOIN "StockBalance" f ON f.id=il."fromBalanceId" LEFT JOIN "StockBalance" b ON b.id=il."toBalanceId" WHERE il."documentId"=d.id AND (f.id IS NULL OR b.id IS NULL OR f."lotId"<>l."lotId" OR f."locationId"<>l."locationId" OR f.quality<>'PENDING' OR b.quality NOT IN ('RELEASED','REJECTED'))) OR
  coalesce((SELECT sum(il.quantity) FROM "InventoryLine" il JOIN "StockBalance" b ON b.id=il."toBalanceId" WHERE il."documentId"=d.id AND b.quality='RELEASED'),0)<>i."acceptedQuantity" OR coalesce((SELECT sum(il.quantity) FROM "InventoryLine" il JOIN "StockBalance" b ON b.id=il."toBalanceId" WHERE il."documentId"=d.id AND b.quality='REJECTED'),0)<>i."rejectedQuantity") THEN RAISE EXCEPTION 'Quality disposition must conserve quantity and post atomically'; END IF;
 IF EXISTS(SELECT 1 FROM "Inspection" i WHERE i.status='POSTED' AND NOT EXISTS(SELECT 1 FROM "QualityDisposition" q WHERE q."inspectionId"=i.id)) THEN RAISE EXCEPTION 'Missing quality disposition'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseReturn" r JOIN "InventoryDocument" d ON d.id=r."inventoryId" WHERE d.kind<>'RETURN' OR d."sourceFactKey"<>'incoming:return:'||r.id OR (d.status='POSTED')<>(r.status='POSTED') OR (SELECT count(*) FROM "InventoryLine" il WHERE il."documentId"=d.id)<>1 OR NOT EXISTS(SELECT 1 FROM "InventoryLine" il WHERE il."documentId"=d.id AND il."fromBalanceId"=r."balanceId" AND il."toBalanceId" IS NULL AND il.quantity=r.quantity)) THEN RAISE EXCEPTION 'Return inventory must be atomic and exact'; END IF;
 IF EXISTS(SELECT 1 FROM "PayableSource" p JOIN "ReceiptLine" l ON l.id=p."receiptLineId" LEFT JOIN "PurchaseReceiptLine" a ON a.id=l."purchaseArrivalId" LEFT JOIN "PurchaseOrderLine" ol ON ol.id=a."orderLineId" LEFT JOIN "PurchaseOrderVersion" ov ON ov.id=ol."versionId" WHERE a.id IS NULL OR p."orderLineId"<>ol.id OR p."supplierId"<>ov."supplierId" OR p.currency<>ov.currency OR p."unitPrice"<>ol."unitPrice" OR p."taxMode"<>ol."taxMode" OR p."taxRate"<>ol."taxRate" OR p."currencyScale"<>ov."currencyScale" OR (p.kind='ACCEPTED' AND NOT EXISTS(SELECT 1 FROM "Inspection" i WHERE i."receiptLineId"=l.id AND i.status='POSTED' AND i."acceptedQuantity"=p.quantity AND p."factKey"='accepted:'||i.id)) OR (p.kind='RETURN_REVIEW' AND NOT EXISTS(SELECT 1 FROM "PurchaseReturn" r WHERE r.id=p."returnId" AND r."receiptLineId"=l.id AND r.status='POSTED' AND r.quantity=p.quantity))) THEN RAISE EXCEPTION 'Payable matching candidate must reference genuine company-owned accepted or return fact'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "Receipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "ReceiptLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "InspectionSpec" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "Inspection" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "InspectionResult" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "QualityDisposition" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "PurchaseReturn" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "ReceiptTolerance" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "PayableSource" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();
CREATE CONSTRAINT TRIGGER incoming_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION incoming_integrity();

CREATE FUNCTION incoming_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; f "StockBalance"; b "StockBalance"; line "InventoryLine";
BEGIN
 SELECT * INTO line FROM "InventoryLine" WHERE id=NEW."lineId"; SELECT * INTO d FROM "InventoryDocument" WHERE id=line."documentId";
 SELECT * INTO f FROM "StockBalance" WHERE id=line."fromBalanceId"; SELECT * INTO b FROM "StockBalance" WHERE id=line."toBalanceId";
 IF d.kind='QUALITY' AND f.quality='PENDING' AND b.quality='RELEASED' AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=f."lotId") AND NOT EXISTS(SELECT 1 FROM "QualityDisposition" WHERE "inventoryId"=d.id) THEN RAISE EXCEPTION 'Incoming pending material requires approved inspection'; END IF;
 IF d.kind='RECEIPT' AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "Receipt" WHERE "inventoryId"=d.id) THEN RAISE EXCEPTION 'Cannot receive incoming fact twice'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER incoming_movement_gate BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION incoming_movement_gate();
CREATE FUNCTION incoming_reversal_gate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."reversalOfId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InventoryDocument" WHERE id=NEW."reversalOfId" AND "sourceFactKey" LIKE 'incoming:%') THEN RAISE EXCEPTION 'Use typed return or quality correction, not generic reversal'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER incoming_reversal_gate BEFORE INSERT ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION incoming_reversal_gate();
INSERT INTO "Permission"(code,name) VALUES ('incoming.read','查看收货、质检和批次追溯（不含采购价格）') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.write','登记及提交收货与退货') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.approve','审核收货与退货') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.post','收货与退货过账') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.inspect','提交来料检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.quality.approve','复核来料检验并放行或隔离') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.spec.write','创建来料检验规范版本') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.spec.approve','审核来料检验规范版本') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.tolerance.request','申请采购超收上限') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('incoming.tolerance.approve','审核采购超收上限') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.post','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.inspect','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.quality.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.spec.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.spec.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.tolerance.request','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.tolerance.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.write','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.post','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.inspect','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.quality.approve','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.spec.write','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.spec.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.tolerance.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','DEPARTMENT' FROM "Role" WHERE code='PURCHASE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.tolerance.request','DEPARTMENT' FROM "Role" WHERE code='PURCHASE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'incoming.read','ALL' FROM "Role" WHERE code='BOSS' ON CONFLICT DO NOTHING;
