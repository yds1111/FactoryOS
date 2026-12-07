-- AlterTable
ALTER TABLE "InventoryDocument" ADD COLUMN     "reversalOfId" TEXT;

-- AlterTable
ALTER TABLE "InventoryLine" ADD COLUMN     "reservationId" TEXT;

-- CreateTable
CREATE TABLE "InventorySubmission" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "submittedById" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventorySubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryOutbox" (
    "id" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "documentId" TEXT,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReservationEvent" (
    "id" TEXT NOT NULL,
    "reservationId" TEXT NOT NULL,
    "lineId" TEXT,
    "kind" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "actorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReservationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InventorySubmission_documentId_revision_key" ON "InventorySubmission"("documentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryOutbox_eventKey_key" ON "InventoryOutbox"("eventKey");

-- CreateIndex
CREATE INDEX "ReservationEvent_reservationId_createdAt_idx" ON "ReservationEvent"("reservationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReservationEvent_lineId_kind_key" ON "ReservationEvent"("lineId", "kind");

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventorySubmission" ADD CONSTRAINT "InventorySubmission_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventorySubmission" ADD CONSTRAINT "InventorySubmission_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryOutbox" ADD CONSTRAINT "InventoryOutbox_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "StockReservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "InventoryLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryDocument" DROP CONSTRAINT "InventoryDocument_values_check";
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_values_check" CHECK (
  kind IN ('RECEIPT','MOVE','QUALITY','CONSUME','PRODUCE','DELIVERY','RETURN','SCRAP','OPENING','COUNT_ADJUST','REVERSAL') AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND length(trim("sourceFactKey"))>0 AND length(trim(reason))>0 AND "timeZoneSnapshot"='Asia/Shanghai'
  AND (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedRevision" IS NOT NULL AND "approvedRevision"=revision))
  AND ((status='POSTED' AND "postedAt" IS NOT NULL AND "postedById" IS NOT NULL) OR (status<>'POSTED' AND "postedAt" IS NULL AND "postedById" IS NULL)));

CREATE OR REPLACE FUNCTION inventory_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "InventoryPeriod";
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Start inventory documents as draft'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.status IN ('POSTED','CANCELLED') THEN RAISE EXCEPTION 'Final inventory document is immutable'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cancel instead of deleting inventory documents'; END IF;
 IF OLD.status='SUBMITTED' AND (NEW.status NOT IN ('APPROVED','DRAFT','CANCELLED') OR (to_jsonb(OLD)-ARRAY['status','revision','approvedById','approvedRevision']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','revision','approvedById','approvedRevision'])) THEN RAISE EXCEPTION 'Submitted content cannot change'; END IF;
 IF OLD.status='APPROVED' AND (NEW.status<>'POSTED' OR (to_jsonb(OLD)-ARRAY['status','postedAt','postedById']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','postedAt','postedById'])) THEN RAISE EXCEPTION 'Approved content cannot change'; END IF;
 IF OLD.status='DRAFT' AND NEW.status NOT IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') THEN RAISE EXCEPTION 'Invalid inventory transition'; END IF;
 IF NEW.status='APPROVED' AND NOT EXISTS(SELECT 1 FROM "InventoryLine" WHERE "documentId"=NEW.id) THEN RAISE EXCEPTION 'Empty inventory document'; END IF;
 IF NEW.status='POSTED' THEN
   SELECT * INTO p FROM "InventoryPeriod" WHERE id=NEW."periodId" FOR UPDATE;
   IF p.closed OR NEW."businessDate"<p."startsOn" OR NEW."businessDate">p."endsOn" THEN RAISE EXCEPTION 'Inventory period closed or date outside period'; END IF;
 END IF;
 RETURN NEW;
END $$;
ALTER TABLE "StockReservation" DROP CONSTRAINT "StockReservation_consumption_not_enabled";
CREATE UNIQUE INDEX "InventoryDocument_active_reversal" ON "InventoryDocument"("reversalOfId") WHERE "reversalOfId" IS NOT NULL AND status<>'CANCELLED';
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_reversal_check" CHECK ((kind='REVERSAL')=("reversalOfId" IS NOT NULL) AND "reversalOfId" IS DISTINCT FROM id);
ALTER TABLE "ReservationEvent" ADD CONSTRAINT "ReservationEvent_values_check" CHECK (kind IN ('RESERVE','RELEASE','CONSUME') AND quantity>0 AND quantity<100000000000000 AND (kind<>'CONSUME' OR "lineId" IS NOT NULL));
CREATE TRIGGER inventory_submission_immutable BEFORE UPDATE OR DELETE ON "InventorySubmission" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER inventory_outbox_immutable BEFORE UPDATE OR DELETE ON "InventoryOutbox" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER reservation_event_immutable BEFORE UPDATE OR DELETE ON "ReservationEvent" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE FUNCTION inventory_reversal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original "InventoryDocument";
BEGIN
 IF NEW."reversalOfId" IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO original FROM "InventoryDocument" WHERE id=NEW."reversalOfId" FOR UPDATE;
 IF original.status<>'POSTED' OR original.kind='REVERSAL' THEN RAISE EXCEPTION 'Only reverse an original posted document once'; END IF;
 IF TG_OP='UPDATE' AND NEW."reversalOfId" IS DISTINCT FROM OLD."reversalOfId" THEN RAISE EXCEPTION 'Cannot change reversal source'; END IF;
 IF NEW.status='POSTED' AND (
 (SELECT count(*) FROM "InventoryLine" WHERE "documentId"=NEW.id)<>(SELECT count(*) FROM "InventoryLine" WHERE "documentId"=original.id) OR EXISTS(
 SELECT 1 FROM "InventoryLine" n WHERE n."documentId"=NEW.id AND NOT EXISTS(SELECT 1 FROM "InventoryLine" o WHERE o."documentId"=original.id AND o."lineNo"=n."lineNo" AND o."fromBalanceId" IS NOT DISTINCT FROM n."toBalanceId" AND o."toBalanceId" IS NOT DISTINCT FROM n."fromBalanceId" AND o.quantity=n.quantity AND o."transactionQuantity"=n."transactionQuantity" AND o."unitCode"=n."unitCode" AND o."conversionVersion"=n."conversionVersion" AND o."factorNumerator"=n."factorNumerator" AND o."factorDenominator"=n."factorDenominator" AND n."reservationId" IS NULL))) THEN RAISE EXCEPTION 'Reversal must exactly mirror original lines'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_reversal_guard BEFORE INSERT OR UPDATE ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION inventory_reversal_guard();
CREATE FUNCTION inventory_reservation_consume_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "StockReservation"; l "InventoryLine";
BEGIN
 IF TG_OP='UPDATE' AND (NEW."consumedQuantity"<>OLD."consumedQuantity") THEN
  IF NEW."consumedQuantity"<OLD."consumedQuantity" THEN RAISE EXCEPTION 'Cannot rewrite consumed reservation'; END IF;
 END IF;
 RETURN NEW;
END $$;
-- Reservation totals and consumption must reconcile against append-only events.
CREATE FUNCTION inventory_reservation_event_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "StockReservation"; used NUMERIC;
BEGIN
 SELECT * INTO r FROM "StockReservation" WHERE id=NEW.id;
 SELECT COALESCE(sum(quantity),0) INTO used FROM "ReservationEvent" WHERE "reservationId"=r.id AND kind='CONSUME';
 IF r."consumedQuantity"<>used THEN RAISE EXCEPTION 'Reservation consumption needs immutable allocation events'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_reservation_event_check AFTER INSERT OR UPDATE ON "StockReservation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_reservation_event_check();
CREATE FUNCTION inventory_reservation_allocation_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "InventoryLine"; r "StockReservation";
BEGIN
 IF NEW.kind='CONSUME' THEN
  SELECT * INTO l FROM "InventoryLine" WHERE id=NEW."lineId";
  SELECT * INTO r FROM "StockReservation" WHERE id=NEW."reservationId";
  IF l."reservationId" IS DISTINCT FROM r.id OR l."fromBalanceId" IS DISTINCT FROM r."balanceId" OR l.quantity<>NEW.quantity OR NOT EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=l."documentId" AND d.status='POSTED' AND d."sourceDocumentId"=r."sourceDocumentId") THEN RAISE EXCEPTION 'Reservation event source mismatch'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_reservation_allocation_check AFTER INSERT ON "ReservationEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_reservation_allocation_check();
INSERT INTO "Permission" (code,name) VALUES ('inventory.document.write','维护及提交库存单据'),('inventory.approve','审核库存单据'),('inventory.reserve','预留和释放库存'),('inventory.freeze','冻结库存'),('inventory.release','质量放行库存'),('inventory.reverse','创建反向调整') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r.code='ADMIN' AND p.code IN ('inventory.document.write','inventory.approve','inventory.reserve','inventory.freeze','inventory.release','inventory.reverse') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,'DEPARTMENT'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND ((r.code='WAREHOUSE' AND p.code IN ('inventory.document.write','inventory.post','inventory.reserve','inventory.freeze','inventory.reverse')) OR (r.code='SUPERVISOR' AND p.code IN ('inventory.approve','inventory.freeze')) OR (r.code='QUALITY' AND p.code IN ('inventory.read','inventory.approve','inventory.release','inventory.post'))) ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,'customer.read','DEPARTMENT'::"DataScope" FROM "Role" r WHERE r."builtIn" AND r.code='WAREHOUSE' ON CONFLICT DO NOTHING;
