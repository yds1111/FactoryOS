-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "purchaseOrderVersionId" TEXT,
ADD COLUMN     "purchaseQuoteId" TEXT,
ADD COLUMN     "purchaseRequestId" TEXT;

-- CreateTable
CREATE TABLE "EngineeringProject" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EngineeringProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseDemand" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "workOrderId" TEXT,
    "projectId" TEXT,
    "productVersionId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "quantityScale" INTEGER NOT NULL,
    "unitSnapshot" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseDemand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "needBy" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "editedById" TEXT NOT NULL,
    "submittedById" TEXT,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestLine" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "demandId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "RequestLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderVersion" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "supplierId" TEXT NOT NULL,
    "supplierSnapshot" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "currencyScale" INTEGER NOT NULL DEFAULT 2,
    "dueDate" DATE NOT NULL,
    "businessDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "selectionReason" TEXT NOT NULL,
    "netAmount" DECIMAL(24,4) NOT NULL,
    "taxAmount" DECIMAL(24,4) NOT NULL,
    "totalAmount" DECIMAL(24,4) NOT NULL,
    "createdById" TEXT NOT NULL,
    "editedById" TEXT NOT NULL,
    "submittedById" TEXT,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOrderVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrderLine" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "unitSnapshot" TEXT NOT NULL,
    "quantityScale" INTEGER NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "receiptLimit" DECIMAL(20,6) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "taxRate" DECIMAL(9,6) NOT NULL,
    "taxMode" TEXT NOT NULL,
    "netAmount" DECIMAL(24,4) NOT NULL,
    "taxAmount" DECIMAL(24,4) NOT NULL,
    "totalAmount" DECIMAL(24,4) NOT NULL,
    "quoteLineId" TEXT,

    CONSTRAINT "PurchaseOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseAllocation" (
    "id" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "requestLineId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "releasedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,

    CONSTRAINT "PurchaseAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseQuote" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "supplierSnapshot" JSONB NOT NULL,
    "currency" TEXT NOT NULL,
    "currencyScale" INTEGER NOT NULL,
    "validUntil" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseQuoteLine" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "requestLineId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitPrice" DECIMAL(20,6) NOT NULL,
    "taxRate" DECIMAL(9,6) NOT NULL,
    "taxMode" TEXT NOT NULL,

    CONSTRAINT "PurchaseQuoteLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseApproval" (
    "id" TEXT NOT NULL,
    "requestId" TEXT,
    "orderVersionId" TEXT,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReceipt" (
    "id" TEXT NOT NULL,
    "orderVersionId" TEXT NOT NULL,
    "deliveryReference" TEXT NOT NULL,
    "receivedOn" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,

    CONSTRAINT "PurchaseReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOutbox" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "orderId" TEXT,
    "requestId" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EngineeringProject_code_key" ON "EngineeringProject"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseDemand_code_key" ON "PurchaseDemand"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseRequest_code_key" ON "PurchaseRequest"("code");

-- CreateIndex
CREATE INDEX "PurchaseRequest_departmentId_status_createdAt_idx" ON "PurchaseRequest"("departmentId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RequestLine_requestId_position_key" ON "RequestLine"("requestId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_code_key" ON "PurchaseOrder"("code");

-- CreateIndex
CREATE INDEX "PurchaseOrder_departmentId_createdAt_idx" ON "PurchaseOrder"("departmentId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseOrderVersion_status_dueDate_idx" ON "PurchaseOrderVersion"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderVersion_orderId_version_key" ON "PurchaseOrderVersion"("orderId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderLine_versionId_position_key" ON "PurchaseOrderLine"("versionId", "position");

-- CreateIndex
CREATE INDEX "PurchaseAllocation_requestLineId_idx" ON "PurchaseAllocation"("requestLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseAllocation_orderLineId_requestLineId_key" ON "PurchaseAllocation"("orderLineId", "requestLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseQuote_code_key" ON "PurchaseQuote"("code");

-- CreateIndex
CREATE INDEX "PurchaseQuote_requestId_createdAt_idx" ON "PurchaseQuote"("requestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseQuoteLine_quoteId_requestLineId_key" ON "PurchaseQuoteLine"("quoteId", "requestLineId");

-- CreateIndex
CREATE INDEX "PurchaseApproval_requestId_createdAt_idx" ON "PurchaseApproval"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "PurchaseApproval_orderVersionId_createdAt_idx" ON "PurchaseApproval"("orderVersionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReceipt_orderVersionId_deliveryReference_key" ON "PurchaseReceipt"("orderVersionId", "deliveryReference");

-- CreateIndex
CREATE INDEX "PurchaseReceiptLine_orderLineId_idx" ON "PurchaseReceiptLine"("orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReceiptLine_receiptId_orderLineId_key" ON "PurchaseReceiptLine"("receiptId", "orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseMutation_actorId_requestKey_key" ON "PurchaseMutation"("actorId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOutbox_eventKey_key" ON "PurchaseOutbox"("eventKey");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_purchaseRequestId_fkey" FOREIGN KEY ("purchaseRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_purchaseOrderVersionId_fkey" FOREIGN KEY ("purchaseOrderVersionId") REFERENCES "PurchaseOrderVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_purchaseQuoteId_fkey" FOREIGN KEY ("purchaseQuoteId") REFERENCES "PurchaseQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngineeringProject" ADD CONSTRAINT "EngineeringProject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngineeringProject" ADD CONSTRAINT "EngineeringProject_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDemand" ADD CONSTRAINT "PurchaseDemand_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDemand" ADD CONSTRAINT "PurchaseDemand_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "EngineeringProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDemand" ADD CONSTRAINT "PurchaseDemand_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDemand" ADD CONSTRAINT "PurchaseDemand_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDemand" ADD CONSTRAINT "PurchaseDemand_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestLine" ADD CONSTRAINT "RequestLine_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestLine" ADD CONSTRAINT "RequestLine_demandId_fkey" FOREIGN KEY ("demandId") REFERENCES "PurchaseDemand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderVersion" ADD CONSTRAINT "PurchaseOrderVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PurchaseOrderVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderLine" ADD CONSTRAINT "PurchaseOrderLine_quoteLineId_fkey" FOREIGN KEY ("quoteLineId") REFERENCES "PurchaseQuoteLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseAllocation" ADD CONSTRAINT "PurchaseAllocation_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseAllocation" ADD CONSTRAINT "PurchaseAllocation_requestLineId_fkey" FOREIGN KEY ("requestLineId") REFERENCES "RequestLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuote" ADD CONSTRAINT "PurchaseQuote_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuote" ADD CONSTRAINT "PurchaseQuote_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuote" ADD CONSTRAINT "PurchaseQuote_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuote" ADD CONSTRAINT "PurchaseQuote_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuoteLine" ADD CONSTRAINT "PurchaseQuoteLine_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "PurchaseQuote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseQuoteLine" ADD CONSTRAINT "PurchaseQuoteLine_requestLineId_fkey" FOREIGN KEY ("requestLineId") REFERENCES "RequestLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseApproval" ADD CONSTRAINT "PurchaseApproval_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseApproval" ADD CONSTRAINT "PurchaseApproval_orderVersionId_fkey" FOREIGN KEY ("orderVersionId") REFERENCES "PurchaseOrderVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseApproval" ADD CONSTRAINT "PurchaseApproval_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_orderVersionId_fkey" FOREIGN KEY ("orderVersionId") REFERENCES "PurchaseOrderVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceipt" ADD CONSTRAINT "PurchaseReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceiptLine" ADD CONSTRAINT "PurchaseReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "PurchaseReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReceiptLine" ADD CONSTRAINT "PurchaseReceiptLine_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseMutation" ADD CONSTRAINT "PurchaseMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOutbox" ADD CONSTRAINT "PurchaseOutbox_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOutbox" ADD CONSTRAINT "PurchaseOutbox_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "PurchaseRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- R2-A invariants. Default receipt ceiling is the exact approved order quantity.
ALTER TABLE "PurchaseDemand" ADD CHECK (quantity>0 AND "quantityScale" BETWEEN 0 AND 6 AND round(quantity,"quantityScale")=quantity AND length(trim("unitSnapshot"))>0 AND (("sourceKind"='MANUAL' AND "workOrderId" IS NULL AND "projectId" IS NULL) OR ("sourceKind"='PRODUCTION' AND "workOrderId" IS NOT NULL AND "projectId" IS NULL) OR ("sourceKind"='ENGINEERING' AND "projectId" IS NOT NULL AND "workOrderId" IS NULL)));
ALTER TABLE "PurchaseRequest" ADD CHECK (revision>0 AND status IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') AND (status<>'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById"<>"editedById" AND "approvedById"<>"submittedById")));
ALTER TABLE "RequestLine" ADD CHECK (quantity>0 AND position>0);
ALTER TABLE "PurchaseOrder" ADD CHECK ("currentVersion">0);
ALTER TABLE "PurchaseOrderVersion" ADD CHECK (version>0 AND revision>0 AND "currencyScale" BETWEEN 0 AND 4 AND currency IN ('CNY','USD','EUR','JPY','HKD','GBP') AND (currency<>'CNY' OR "currencyScale"=2) AND "businessDate"<="dueDate" AND "netAmount">=0 AND "taxAmount">=0 AND "totalAmount"="netAmount"+"taxAmount" AND status IN ('DRAFT','SUBMITTED','APPROVED','ISSUED','PARTIALLY_RECEIVED','COMPLETED','CLOSED','CANCELLED','SUPERSEDED') AND (status NOT IN ('APPROVED','ISSUED','PARTIALLY_RECEIVED','COMPLETED','CLOSED','SUPERSEDED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById"<>"editedById" AND "approvedById"<>"submittedById")));
ALTER TABLE "PurchaseOrderLine" ADD CHECK (quantity>0 AND "receiptLimit"=quantity AND "quantityScale" BETWEEN 0 AND 6 AND round(quantity,"quantityScale")=quantity AND "unitPrice">=0 AND "taxRate" BETWEEN 0 AND 1 AND "taxMode" IN ('EXCLUSIVE','INCLUSIVE') AND "netAmount">=0 AND "taxAmount">=0 AND "totalAmount"="netAmount"+"taxAmount" AND position>0);
ALTER TABLE "PurchaseAllocation" ADD CHECK (quantity>0 AND "releasedQuantity" BETWEEN 0 AND quantity);
ALTER TABLE "PurchaseQuote" ADD CHECK ("currencyScale" BETWEEN 0 AND 4 AND currency IN ('CNY','USD','EUR','JPY','HKD','GBP') AND (currency<>'CNY' OR "currencyScale"=2));
ALTER TABLE "PurchaseQuoteLine" ADD CHECK (quantity>0 AND "unitPrice">=0 AND "taxRate" BETWEEN 0 AND 1 AND "taxMode" IN ('EXCLUSIVE','INCLUSIVE'));
ALTER TABLE "PurchaseReceiptLine" ADD CHECK (quantity>0);
ALTER TABLE "PurchaseApproval" ADD CHECK (num_nonnulls("requestId","orderVersionId")=1 AND revision>0);
ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK(num_nonnulls("customerId","supplierId","productVersionId","contractVersionId","reportId","purchaseRequestId","purchaseOrderVersionId","purchaseQuoteId")=1);

CREATE FUNCTION procurement_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Procurement historical fact is immutable'; END $$;
CREATE TRIGGER procurement_demand_immutable BEFORE UPDATE OR DELETE ON "PurchaseDemand" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_quote_immutable BEFORE UPDATE OR DELETE ON "PurchaseQuote" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_quote_line_immutable BEFORE UPDATE OR DELETE ON "PurchaseQuoteLine" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_approval_immutable BEFORE UPDATE OR DELETE ON "PurchaseApproval" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_receipt_immutable BEFORE UPDATE OR DELETE ON "PurchaseReceipt" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_receipt_line_immutable BEFORE UPDATE OR DELETE ON "PurchaseReceiptLine" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_mutation_immutable BEFORE UPDATE OR DELETE ON "PurchaseMutation" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER procurement_outbox_immutable BEFORE UPDATE OR DELETE ON "PurchaseOutbox" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();

CREATE FUNCTION procurement_header_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE root_creator TEXT;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cancel instead of deleting procurement'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Procurement starts as draft'; END IF; RETURN NEW; END IF;
 IF OLD.status IN ('CANCELLED','CLOSED','SUPERSEDED') OR (TG_TABLE_NAME='PurchaseRequest' AND OLD.status='APPROVED') THEN RAISE EXCEPTION 'Historical procurement frozen'; END IF;
 IF (NEW.id,NEW."createdById",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."createdById",OLD."createdAt") OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Identity frozen and revision required'; END IF;
 IF OLD.status<>'DRAFT' AND (to_jsonb(NEW)-ARRAY['status','revision','submittedById','approvedById']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','submittedById','approvedById']) THEN RAISE EXCEPTION 'Submitted contents frozen'; END IF;
 IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('DRAFT','APPROVED','CANCELLED')) OR (TG_TABLE_NAME='PurchaseOrderVersion' AND ((OLD.status='APPROVED' AND NEW.status IN ('ISSUED','SUPERSEDED','CLOSED')) OR (OLD.status IN ('ISSUED','PARTIALLY_RECEIVED') AND NEW.status IN ('PARTIALLY_RECEIVED','COMPLETED','CLOSED','SUPERSEDED')) OR (OLD.status='COMPLETED' AND NEW.status='CLOSED')))) THEN RAISE EXCEPTION 'Illegal procurement transition'; END IF;
 IF TG_TABLE_NAME='PurchaseOrderVersion' THEN
  SELECT "createdById" INTO root_creator FROM "PurchaseOrder" WHERE id=NEW."orderId";
  IF NEW.status='APPROVED' AND NEW."approvedById"=root_creator THEN RAISE EXCEPTION 'Order creator cannot approve'; END IF;
  IF NEW.status IN ('APPROVED','ISSUED') AND NOT EXISTS(SELECT 1 FROM "Supplier" WHERE id=NEW."supplierId" AND active AND "reviewStatus"='APPROVED') THEN RAISE EXCEPTION 'Supplier must be active and approved'; END IF;
  IF NEW.status='SUPERSEDED' AND EXISTS(SELECT 1 FROM "PurchaseReceipt" WHERE "orderVersionId"=NEW.id) THEN RAISE EXCEPTION 'Cannot revise received order'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER procurement_request_guard BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseRequest" FOR EACH ROW EXECUTE FUNCTION procurement_header_guard();
CREATE TRIGGER procurement_version_guard BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseOrderVersion" FOR EACH ROW EXECUTE FUNCTION procurement_header_guard();
CREATE FUNCTION procurement_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state TEXT; parent TEXT;
BEGIN
 IF TG_TABLE_NAME='RequestLine' THEN parent:=CASE WHEN TG_OP='DELETE' THEN OLD."requestId" ELSE NEW."requestId" END; SELECT status INTO state FROM "PurchaseRequest" WHERE id=parent FOR UPDATE;
 ELSIF TG_TABLE_NAME='PurchaseOrderLine' THEN parent:=CASE WHEN TG_OP='DELETE' THEN OLD."versionId" ELSE NEW."versionId" END; SELECT status INTO state FROM "PurchaseOrderVersion" WHERE id=parent FOR UPDATE;
 ELSE parent:=CASE WHEN TG_OP='DELETE' THEN OLD."orderLineId" ELSE NEW."orderLineId" END; SELECT v.status INTO state FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" WHERE l.id=parent FOR UPDATE OF v;
  IF TG_OP='UPDATE' AND state IN ('CLOSED','CANCELLED') AND (to_jsonb(NEW)-'releasedQuantity')=(to_jsonb(OLD)-'releasedQuantity') AND NEW."releasedQuantity">=OLD."releasedQuantity" THEN RETURN NEW; END IF;
 END IF;
 IF state<>'DRAFT' THEN RAISE EXCEPTION 'Procurement submitted lines immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER procurement_request_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "RequestLine" FOR EACH ROW EXECUTE FUNCTION procurement_line_guard();
CREATE TRIGGER procurement_order_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseOrderLine" FOR EACH ROW EXECUTE FUNCTION procurement_line_guard();
CREATE TRIGGER procurement_allocation_guard BEFORE INSERT OR UPDATE OR DELETE ON "PurchaseAllocation" FOR EACH ROW EXECUTE FUNCTION procurement_line_guard();
CREATE FUNCTION procurement_attachment_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."purchaseRequestId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "PurchaseRequest" WHERE id=NEW."purchaseRequestId" AND status='DRAFT') THEN RAISE EXCEPTION 'Request files frozen'; END IF;
 IF NEW."purchaseOrderVersionId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "PurchaseOrderVersion" WHERE id=NEW."purchaseOrderVersionId" AND status='DRAFT') THEN RAISE EXCEPTION 'Order files frozen'; END IF;
 IF NEW."purchaseQuoteId" IS NOT NULL AND EXISTS(SELECT 1 FROM "PurchaseQuoteLine" q JOIN "PurchaseOrderLine" l ON l."quoteLineId"=q.id WHERE q."quoteId"=NEW."purchaseQuoteId") THEN RAISE EXCEPTION 'Used quotation files frozen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER procurement_attachment_guard BEFORE INSERT ON "Attachment" FOR EACH ROW EXECUTE FUNCTION procurement_attachment_guard();
CREATE FUNCTION procurement_receipt_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "PurchaseReceipt" r JOIN "PurchaseOrderLine" l ON l.id=NEW."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE r.id=NEW."receiptId" AND r."orderVersionId"=v.id AND v.version=p."currentVersion" AND v.status IN ('ISSUED','PARTIALLY_RECEIVED')) THEN RAISE EXCEPTION 'Receipt requires current issued order'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER procurement_receipt_guard BEFORE INSERT ON "PurchaseReceiptLine" FOR EACH ROW EXECUTE FUNCTION procurement_receipt_guard();
CREATE FUNCTION procurement_quantity_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "PurchaseDemand" d WHERE (SELECT COALESCE(sum(l.quantity),0) FROM "RequestLine" l JOIN "PurchaseRequest" r ON r.id=l."requestId" WHERE l."demandId"=d.id AND r.status<>'CANCELLED')>d.quantity) THEN RAISE EXCEPTION 'Demand requested quantity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "RequestLine" l JOIN "PurchaseDemand" d ON d.id=l."demandId" JOIN "PurchaseRequest" r ON r.id=l."requestId" WHERE round(l.quantity,d."quantityScale")<>l.quantity OR r."departmentId"<>d."departmentId") THEN RAISE EXCEPTION 'Request scope or unit precision mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "RequestLine" r WHERE (SELECT COALESCE(sum(a.quantity-a."releasedQuantity"),0) FROM "PurchaseAllocation" a JOIN "PurchaseOrderLine" l ON l.id=a."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE a."requestLineId"=r.id AND v.version=p."currentVersion")>r.quantity) THEN RAISE EXCEPTION 'Request order allocation exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" WHERE COALESCE((SELECT sum(a.quantity) FROM "PurchaseAllocation" a WHERE a."orderLineId"=l.id),0)<>l.quantity OR (SELECT COALESCE(sum(r.quantity),0) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id)>l."receiptLimit" OR l."netAmount"<>CASE WHEN l."taxMode"='EXCLUSIVE' THEN round(l.quantity*l."unitPrice",v."currencyScale") ELSE round(l.quantity*l."unitPrice"/(1+l."taxRate"),v."currencyScale") END OR l."taxAmount"<>CASE WHEN l."taxMode"='EXCLUSIVE' THEN round(l."netAmount"*l."taxRate",v."currencyScale") ELSE round(l.quantity*l."unitPrice",v."currencyScale")-l."netAmount" END) THEN RAISE EXCEPTION 'Order quantity or monetary calculation mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseAllocation" a JOIN "RequestLine" r ON r.id=a."requestLineId" JOIN "PurchaseRequest" pr ON pr.id=r."requestId" JOIN "PurchaseDemand" d ON d.id=r."demandId" JOIN "PurchaseOrderLine" l ON l.id=a."orderLineId" JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseOrder" p ON p.id=v."orderId" WHERE pr.status<>'APPROVED' OR d."productVersionId"<>l."productVersionId" OR d."unitSnapshot"<>l."unitSnapshot" OR d."quantityScale"<>l."quantityScale" OR pr."departmentId"<>p."departmentId" OR round(a.quantity,l."quantityScale")<>a.quantity) THEN RAISE EXCEPTION 'Order source must be approved and preserve product, unit and scope'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderVersion" v WHERE v."netAmount"<>COALESCE((SELECT sum(l."netAmount") FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id),0) OR v."taxAmount"<>COALESCE((SELECT sum(l."taxAmount") FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id),0) OR (v.status<>'DRAFT' AND NOT EXISTS(SELECT 1 FROM "PurchaseOrderLine" l WHERE l."versionId"=v.id))) THEN RAISE EXCEPTION 'Order totals mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" WHERE v.status IN ('CLOSED','CANCELLED') AND COALESCE((SELECT sum(a."releasedQuantity") FROM "PurchaseAllocation" a WHERE a."orderLineId"=l.id),0)<>l.quantity-COALESCE((SELECT sum(r.quantity) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id),0)) THEN RAISE EXCEPTION 'Closed order must release only unreceived allocation'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderVersion" v JOIN "PurchaseOrderLine" l ON l."versionId"=v.id WHERE (v.status='COMPLETED' AND (SELECT COALESCE(sum(r.quantity),0) FROM "PurchaseReceiptLine" r WHERE r."orderLineId"=l.id)<>l.quantity) OR (v.status='ISSUED' AND EXISTS(SELECT 1 FROM "PurchaseReceipt" r WHERE r."orderVersionId"=v.id))) THEN RAISE EXCEPTION 'Receipt facts must drive fulfillment state'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER procurement_quantity_request AFTER INSERT OR UPDATE OR DELETE ON "RequestLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_quantity_check();
CREATE CONSTRAINT TRIGGER procurement_quantity_allocation AFTER INSERT OR UPDATE OR DELETE ON "PurchaseAllocation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_quantity_check();
CREATE CONSTRAINT TRIGGER procurement_quantity_version AFTER INSERT OR UPDATE ON "PurchaseOrderVersion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_quantity_check();
CREATE CONSTRAINT TRIGGER procurement_quantity_receipt AFTER INSERT ON "PurchaseReceiptLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_quantity_check();

INSERT INTO "Permission"(code,name) VALUES ('purchase.read','查看授权采购及价格'),('purchase.request.write','维护需求及采购申请'),('purchase.request.approve','审核采购申请'),('purchase.order.write','维护采购订单及修订'),('purchase.order.approve','审核采购订单'),('purchase.issue','正式下单及关闭'),('purchase.quote','记录采购询价比价'),('purchase.receive','登记采购到货（未入库）'),('purchase.project.write','维护工程采购项目基础档案'),('purchase.source.read','选择采购生产来源（不含销售金额）') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,CASE WHEN r.code IN ('ADMIN','BOSS','FINANCE') THEN 'ALL'::"DataScope" WHEN r.code='EMPLOYEE' THEN 'SELF'::"DataScope" ELSE 'DEPARTMENT'::"DataScope" END FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND ((r.code='ADMIN' AND p.code LIKE 'purchase.%') OR (r.code IN ('BOSS','FINANCE') AND p.code='purchase.read') OR (r.code='PURCHASE' AND p.code IN ('purchase.read','purchase.request.write','purchase.order.write','purchase.issue','purchase.quote','purchase.project.write','purchase.source.read')) OR (r.code='SUPERVISOR' AND p.code IN ('purchase.read','purchase.request.write','purchase.request.approve','purchase.order.approve','purchase.source.read','purchase.project.write')) OR (r.code='EMPLOYEE' AND p.code IN ('purchase.read','purchase.request.write','purchase.source.read')) OR (r.code='WAREHOUSE' AND p.code='purchase.receive')) ON CONFLICT DO NOTHING;

CREATE FUNCTION procurement_order_root_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'currentVersion') IS DISTINCT FROM (to_jsonb(OLD)-'currentVersion') OR NEW."currentVersion"<>OLD."currentVersion"+1 THEN RAISE EXCEPTION 'Order identity frozen and revision sequence required'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER procurement_order_root_guard BEFORE UPDATE OR DELETE ON "PurchaseOrder" FOR EACH ROW EXECUTE FUNCTION procurement_order_root_guard();
CREATE FUNCTION procurement_source_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."sourceKind"='PRODUCTION' AND NOT EXISTS(SELECT 1 FROM "BusinessDocument" WHERE id=NEW."workOrderId" AND kind='WORK_ORDER' AND status IN ('RELEASED','IN_PROGRESS') AND "departmentId"=NEW."departmentId") THEN RAISE EXCEPTION 'Production demand needs released source'; END IF;
 IF NEW."sourceKind"='ENGINEERING' AND NOT EXISTS(SELECT 1 FROM "EngineeringProject" WHERE id=NEW."projectId" AND active AND "departmentId"=NEW."departmentId") THEN RAISE EXCEPTION 'Engineering source mismatch'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER procurement_source_guard BEFORE INSERT ON "PurchaseDemand" FOR EACH ROW EXECUTE FUNCTION procurement_source_guard();
CREATE FUNCTION procurement_reference_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "PurchaseOrder" p WHERE NOT EXISTS(SELECT 1 FROM "PurchaseOrderVersion" v WHERE v."orderId"=p.id AND v.version=p."currentVersion")) THEN RAISE EXCEPTION 'Current purchase version missing'; END IF;
 IF EXISTS(SELECT 1 FROM "PurchaseOrderLine" l JOIN "PurchaseOrderVersion" v ON v.id=l."versionId" JOIN "PurchaseQuoteLine" q ON q.id=l."quoteLineId" JOIN "PurchaseQuote" quote ON quote.id=q."quoteId" JOIN "RequestLine" r ON r.id=q."requestLineId" JOIN "PurchaseDemand" d ON d.id=r."demandId" WHERE quote."supplierId"<>v."supplierId" OR quote.currency<>v.currency OR quote."currencyScale"<>v."currencyScale" OR d."productVersionId"<>l."productVersionId" OR q."unitPrice"<>l."unitPrice" OR q."taxRate"<>l."taxRate" OR q."taxMode"<>l."taxMode" OR l.quantity>q.quantity OR v."businessDate">quote."validUntil") THEN RAISE EXCEPTION 'Quotation price snapshot mismatch'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER procurement_reference_version AFTER INSERT OR UPDATE ON "PurchaseOrderVersion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_reference_check();
CREATE CONSTRAINT TRIGGER procurement_reference_line AFTER INSERT OR UPDATE ON "PurchaseOrderLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_reference_check();
CREATE CONSTRAINT TRIGGER procurement_reference_root AFTER INSERT OR UPDATE ON "PurchaseOrder" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION procurement_reference_check();
