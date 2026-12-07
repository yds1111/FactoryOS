-- CreateTable
CREATE TABLE "StockOwner" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "customerId" TEXT,

    CONSTRAINT "StockOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "supplierId" TEXT,
    "createdById" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lot" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "productVersionId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "baseUnitCode" TEXT NOT NULL,
    "quantityScale" INTEGER NOT NULL,
    "externalLotCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Lot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryPeriod" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "InventoryPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryDocument" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "departmentId" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "timeZoneSnapshot" TEXT NOT NULL DEFAULT 'Asia/Shanghai',
    "sourceFactKey" TEXT NOT NULL,
    "sourceDocumentId" TEXT,
    "periodId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedRevision" INTEGER,
    "postedById" TEXT,
    "postedAt" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryLine" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "fromBalanceId" TEXT,
    "toBalanceId" TEXT,
    "quantity" DECIMAL(20,6) NOT NULL,
    "transactionQuantity" DECIMAL(20,6) NOT NULL,
    "unitCode" TEXT NOT NULL,
    "conversionVersion" TEXT NOT NULL,
    "factorNumerator" DECIMAL(24,0) NOT NULL,
    "factorDenominator" DECIMAL(24,0) NOT NULL,

    CONSTRAINT "InventoryLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockBalance" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "quality" TEXT NOT NULL,
    "onHand" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "StockBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockReservation" (
    "id" TEXT NOT NULL,
    "businessKey" TEXT NOT NULL,
    "balanceId" TEXT NOT NULL,
    "sourceDocumentId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "consumedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "releasedQuantity" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "StockReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMutation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockOwner_customerId_key" ON "StockOwner"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");

-- CreateIndex
CREATE INDEX "Warehouse_departmentId_active_code_idx" ON "Warehouse"("departmentId", "active", "code");

-- CreateIndex
CREATE INDEX "Location_warehouseId_active_idx" ON "Location"("warehouseId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Location_warehouseId_code_key" ON "Location"("warehouseId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Lot_code_key" ON "Lot"("code");

-- CreateIndex
CREATE INDEX "Lot_productVersionId_ownerId_idx" ON "Lot"("productVersionId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryPeriod_code_key" ON "InventoryPeriod"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryDocument_code_key" ON "InventoryDocument"("code");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryDocument_sourceFactKey_key" ON "InventoryDocument"("sourceFactKey");

-- CreateIndex
CREATE INDEX "InventoryDocument_departmentId_status_businessDate_idx" ON "InventoryDocument"("departmentId", "status", "businessDate");

-- CreateIndex
CREATE INDEX "InventoryDocument_sourceDocumentId_idx" ON "InventoryDocument"("sourceDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryLine_documentId_lineNo_key" ON "InventoryLine"("documentId", "lineNo");

-- CreateIndex
CREATE INDEX "StockMovement_balanceId_postedAt_idx" ON "StockMovement"("balanceId", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_lineId_direction_key" ON "StockMovement"("lineId", "direction");

-- CreateIndex
CREATE INDEX "StockBalance_locationId_quality_idx" ON "StockBalance"("locationId", "quality");

-- CreateIndex
CREATE UNIQUE INDEX "StockBalance_lotId_locationId_quality_key" ON "StockBalance"("lotId", "locationId", "quality");

-- CreateIndex
CREATE UNIQUE INDEX "StockReservation_businessKey_key" ON "StockReservation"("businessKey");

-- CreateIndex
CREATE INDEX "StockReservation_balanceId_idx" ON "StockReservation"("balanceId");

-- CreateIndex
CREATE INDEX "StockReservation_sourceDocumentId_idx" ON "StockReservation"("sourceDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryMutation_actorId_requestKey_key" ON "InventoryMutation"("actorId", "requestKey");

-- AddForeignKey
ALTER TABLE "StockOwner" ADD CONSTRAINT "StockOwner_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lot" ADD CONSTRAINT "Lot_productVersionId_fkey" FOREIGN KEY ("productVersionId") REFERENCES "ProductVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lot" ADD CONSTRAINT "Lot_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "StockOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_sourceDocumentId_fkey" FOREIGN KEY ("sourceDocumentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "InventoryPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "InventoryDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_fromBalanceId_fkey" FOREIGN KEY ("fromBalanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_toBalanceId_fkey" FOREIGN KEY ("toBalanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "InventoryLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "Lot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "StockBalance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_sourceDocumentId_fkey" FOREIGN KEY ("sourceDocumentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMutation" ADD CONSTRAINT "InventoryMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- R1-A: hard database invariants. No historical stock or business rows are fabricated.
ALTER TABLE "StockOwner" ADD CONSTRAINT "StockOwner_kind_check" CHECK ((kind='COMPANY' AND "customerId" IS NULL) OR (kind='CUSTOMER' AND "customerId" IS NOT NULL));
CREATE UNIQUE INDEX "StockOwner_company_singleton" ON "StockOwner"(kind) WHERE kind='COMPANY';
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_values_check" CHECK (length(trim(code))>0 AND length(trim(name))>0 AND revision>0 AND kind IN ('RAW','WIP','FINISHED','QUARANTINE','LINE_SIDE','OUTSOURCE','TRANSIT') AND (kind<>'OUTSOURCE' OR "supplierId" IS NOT NULL));
ALTER TABLE "Location" ADD CONSTRAINT "Location_values_check" CHECK (length(trim(code))>0 AND length(trim(name))>0 AND revision>0);
ALTER TABLE "Lot" ADD CONSTRAINT "Lot_unit_check" CHECK ("quantityScale" BETWEEN 0 AND 6 AND length(trim("baseUnitCode"))>0);
ALTER TABLE "InventoryPeriod" ADD CONSTRAINT "InventoryPeriod_dates_check" CHECK ("startsOn"<="endsOn");
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_values_check" CHECK (quality IN ('PENDING','RELEASED','BLOCKED','REJECTED') AND "onHand">=0 AND reserved>=0 AND reserved<="onHand" AND (quality='RELEASED' OR reserved=0) AND revision>0);
ALTER TABLE "InventoryDocument" ADD CONSTRAINT "InventoryDocument_values_check" CHECK (
  kind IN ('RECEIPT','MOVE','QUALITY','CONSUME','PRODUCE','DELIVERY','RETURN','SCRAP','OPENING','COUNT_ADJUST') AND status IN ('DRAFT','APPROVED','POSTED','CANCELLED') AND revision>0 AND length(trim("sourceFactKey"))>0 AND length(trim(reason))>0 AND "timeZoneSnapshot"='Asia/Shanghai'
  AND (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedRevision" IS NOT NULL AND "approvedRevision"=revision))
  AND ((status='POSTED' AND "postedAt" IS NOT NULL AND "postedById" IS NOT NULL) OR (status<>'POSTED' AND "postedAt" IS NULL AND "postedById" IS NULL)));
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_values_check" CHECK ("lineNo">0 AND quantity>0 AND "transactionQuantity">0 AND "factorNumerator">0 AND "factorDenominator">0 AND quantity*"factorDenominator"="transactionQuantity"*"factorNumerator" AND length(trim("unitCode"))>0 AND length(trim("conversionVersion"))>0 AND num_nonnulls("fromBalanceId","toBalanceId")>0 AND ("fromBalanceId" IS NULL OR "toBalanceId" IS NULL OR "fromBalanceId"<>"toBalanceId"));
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_values_check" CHECK (direction IN ('IN','OUT') AND quantity>0);
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_values_check" CHECK (quantity>0 AND "consumedQuantity">=0 AND "releasedQuantity">=0 AND "consumedQuantity"+"releasedQuantity"<=quantity AND revision>0);

CREATE FUNCTION inventory_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Inventory identity or posted fact is immutable'; END $$;
CREATE TRIGGER stock_owner_immutable BEFORE UPDATE OR DELETE ON "StockOwner" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER lot_immutable BEFORE UPDATE OR DELETE ON "Lot" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER movement_immutable BEFORE UPDATE OR DELETE ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER inventory_mutation_immutable BEFORE UPDATE OR DELETE ON "InventoryMutation" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();

CREATE FUNCTION inventory_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "InventoryPeriod";
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Start inventory documents as draft'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.status IN ('POSTED','CANCELLED') THEN RAISE EXCEPTION 'Final inventory document is immutable'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cancel instead of deleting inventory documents'; END IF;
 IF OLD.status='APPROVED' AND (NEW.status<>'POSTED' OR (to_jsonb(OLD)-ARRAY['status','postedAt','postedById']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','postedAt','postedById'])) THEN RAISE EXCEPTION 'Approved content cannot change'; END IF;
 IF OLD.status='DRAFT' AND NEW.status NOT IN ('DRAFT','APPROVED','CANCELLED') THEN RAISE EXCEPTION 'Invalid inventory transition'; END IF;
 IF NEW.status='APPROVED' AND NOT EXISTS(SELECT 1 FROM "InventoryLine" WHERE "documentId"=NEW.id) THEN RAISE EXCEPTION 'Empty inventory document'; END IF;
 IF NEW.status='POSTED' THEN
   SELECT * INTO p FROM "InventoryPeriod" WHERE id=NEW."periodId" FOR UPDATE;
   IF p.closed OR NEW."businessDate"<p."startsOn" OR NEW."businessDate">p."endsOn" THEN RAISE EXCEPTION 'Inventory period closed or date outside period'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_document_guard BEFORE INSERT OR UPDATE OR DELETE ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION inventory_document_guard();

CREATE FUNCTION inventory_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; f "StockBalance"; t "StockBalance"; l "Lot"; owner_customer TEXT; demand_customer TEXT;
BEGIN
 IF TG_OP<>'INSERT' THEN
   SELECT * INTO d FROM "InventoryDocument" WHERE id=OLD."documentId" FOR UPDATE;
   IF d.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft lines can change'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 SELECT * INTO d FROM "InventoryDocument" WHERE id=NEW."documentId" FOR UPDATE;
 IF d.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft lines can change'; END IF;
 SELECT * INTO f FROM "StockBalance" WHERE id=NEW."fromBalanceId";
 SELECT * INTO t FROM "StockBalance" WHERE id=NEW."toBalanceId";
 IF d.kind IN ('MOVE','QUALITY') AND (f.id IS NULL OR t.id IS NULL OR f."lotId"<>t."lotId") THEN RAISE EXCEPTION 'Transfer must preserve lot and ownership'; END IF;
 IF d.kind='MOVE' AND f.quality<>t.quality THEN RAISE EXCEPTION 'Move cannot change quality'; END IF;
 IF d.kind='QUALITY' AND (f."locationId"<>t."locationId" OR f.quality=t.quality) THEN RAISE EXCEPTION 'Quality conversion must stay in same location'; END IF;
 IF d.kind IN ('RECEIPT','PRODUCE','OPENING') AND (f.id IS NOT NULL OR t.id IS NULL) THEN RAISE EXCEPTION 'Receipt direction invalid'; END IF;
 IF d.kind IN ('CONSUME','DELIVERY','SCRAP') AND (f.id IS NULL OR t.id IS NOT NULL) THEN RAISE EXCEPTION 'Issue direction invalid'; END IF;
 IF d.kind IN ('RETURN','COUNT_ADJUST') AND num_nonnulls(NEW."fromBalanceId",NEW."toBalanceId")<>1 THEN RAISE EXCEPTION 'Adjustment has exactly one direction'; END IF;
 SELECT * INTO l FROM "Lot" WHERE id=COALESCE(f."lotId",t."lotId");
 IF round(NEW.quantity,l."quantityScale")<>NEW.quantity THEN RAISE EXCEPTION 'Quantity violates base unit precision'; END IF;
 SELECT "customerId" INTO owner_customer FROM "StockOwner" WHERE id=l."ownerId";
 IF d.kind IN ('CONSUME','DELIVERY') AND owner_customer IS NOT NULL THEN
   SELECT COALESCE(b."customerId",o."customerId",sales."customerId") INTO demand_customer FROM "BusinessDocument" b LEFT JOIN "BusinessDocument" o ON o.id=b."orderId" LEFT JOIN "DocumentLine" dl ON dl.id=b."sourceLineId" LEFT JOIN "BusinessDocument" sales ON sales.id=dl."documentId" WHERE b.id=d."sourceDocumentId" AND b.kind IN ('WORK_ORDER','SALES_ORDER');
   IF demand_customer IS DISTINCT FROM owner_customer THEN RAISE EXCEPTION 'Customer-owned stock cannot be used for another customer'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "InventoryLine" FOR EACH ROW EXECUTE FUNCTION inventory_line_guard();

CREATE FUNCTION inventory_movement_apply() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "InventoryLine"; d "InventoryDocument"; b "StockBalance"; wh "Warehouse"; loc "Location"; owner_customer TEXT; demand_customer TEXT;
BEGIN
 SELECT * INTO l FROM "InventoryLine" WHERE id=NEW."lineId";
 SELECT * INTO d FROM "InventoryDocument" WHERE id=l."documentId" FOR UPDATE;
 SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId" FOR UPDATE;
 IF d.status<>'POSTED' OR NEW.quantity<>l.quantity OR (NEW.direction='IN' AND NEW."balanceId" IS DISTINCT FROM l."toBalanceId") OR (NEW.direction='OUT' AND NEW."balanceId" IS DISTINCT FROM l."fromBalanceId") THEN RAISE EXCEPTION 'Movement does not match posted source line'; END IF;
 SELECT * INTO loc FROM "Location" WHERE id=b."locationId";
 SELECT * INTO wh FROM "Warehouse" WHERE id=loc."warehouseId";
 IF NOT loc.active OR NOT wh.active THEN RAISE EXCEPTION 'Inactive location'; END IF;
 IF NEW.direction='OUT' AND d.kind IN ('CONSUME','DELIVERY') AND (b.quality<>'RELEASED' OR wh.kind='TRANSIT') THEN RAISE EXCEPTION 'Unreleased or in-transit stock is not available'; END IF;
 -- Recheck source ownership at posting, not only when creating a draft.
 SELECT o."customerId" INTO owner_customer FROM "Lot" lot JOIN "StockOwner" o ON o.id=lot."ownerId" WHERE lot.id=b."lotId";
 IF NEW.direction='OUT' AND d.kind IN ('CONSUME','DELIVERY') AND owner_customer IS NOT NULL THEN
   SELECT COALESCE(s."customerId",o."customerId",sales."customerId") INTO demand_customer FROM "BusinessDocument" s LEFT JOIN "BusinessDocument" o ON o.id=s."orderId" LEFT JOIN "DocumentLine" dl ON dl.id=s."sourceLineId" LEFT JOIN "BusinessDocument" sales ON sales.id=dl."documentId" WHERE s.id=d."sourceDocumentId" AND s.kind IN ('WORK_ORDER','SALES_ORDER');
   IF demand_customer IS DISTINCT FROM owner_customer THEN RAISE EXCEPTION 'Customer ownership mismatch'; END IF;
 END IF;
 UPDATE "StockBalance" SET "onHand"="onHand"+CASE NEW.direction WHEN 'IN' THEN NEW.quantity ELSE -NEW.quantity END,revision=revision+1 WHERE id=b.id;
 NEW."postedAt":=d."postedAt";
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_movement_apply BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION inventory_movement_apply();

CREATE FUNCTION inventory_balance_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep inventory bucket identity'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW."lotId",NEW."locationId",NEW.quality) IS DISTINCT FROM (OLD.id,OLD."lotId",OLD."locationId",OLD.quality) THEN RAISE EXCEPTION 'Inventory bucket identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_balance_guard BEFORE UPDATE OR DELETE ON "StockBalance" FOR EACH ROW EXECUTE FUNCTION inventory_balance_guard();
CREATE FUNCTION inventory_balance_reconcile() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "StockBalance"; actual NUMERIC; occupied NUMERIC;
BEGIN
 SELECT * INTO b FROM "StockBalance" WHERE id=NEW.id;
 SELECT COALESCE(sum(CASE direction WHEN 'IN' THEN quantity ELSE -quantity END),0) INTO actual FROM "StockMovement" WHERE "balanceId"=b.id;
 SELECT COALESCE(sum(quantity-"consumedQuantity"-"releasedQuantity"),0) INTO occupied FROM "StockReservation" WHERE "balanceId"=b.id;
 IF b."onHand"<>actual OR b.reserved<>occupied THEN RAISE EXCEPTION 'Balance must reconcile with immutable movements and reservations'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_balance_reconcile AFTER INSERT OR UPDATE ON "StockBalance" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_balance_reconcile();
CREATE FUNCTION inventory_post_complete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='POSTED' AND (NOT EXISTS(SELECT 1 FROM "InventoryLine" WHERE "documentId"=NEW.id) OR EXISTS(
 SELECT 1 FROM "InventoryLine" l WHERE l."documentId"=NEW.id AND
 ((l."fromBalanceId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StockMovement" m WHERE m."lineId"=l.id AND m.direction='OUT')) OR (l."toBalanceId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StockMovement" m WHERE m."lineId"=l.id AND m.direction='IN'))))) THEN RAISE EXCEPTION 'Posted document must have all movements atomically'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_post_complete AFTER UPDATE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_post_complete();

CREATE FUNCTION inventory_reservation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "StockBalance"; owner_customer TEXT; demand_customer TEXT; old_remaining NUMERIC:=0;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Release reservations instead of deleting history'; END IF;
 IF TG_OP='UPDATE' THEN
   IF (NEW.id,NEW."businessKey",NEW."balanceId",NEW."sourceDocumentId",NEW.quantity) IS DISTINCT FROM (OLD.id,OLD."businessKey",OLD."balanceId",OLD."sourceDocumentId",OLD.quantity) OR NEW."consumedQuantity"<OLD."consumedQuantity" OR NEW."releasedQuantity"<OLD."releasedQuantity" THEN RAISE EXCEPTION 'Reservation history cannot be rewritten'; END IF;
   old_remaining:=OLD.quantity-OLD."consumedQuantity"-OLD."releasedQuantity";
 END IF;
 SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId" FOR UPDATE;
 IF b.quality<>'RELEASED' THEN RAISE EXCEPTION 'Only released stock can be reserved'; END IF;
 IF EXISTS(SELECT 1 FROM "Location" loc JOIN "Warehouse" w ON w.id=loc."warehouseId" WHERE loc.id=b."locationId" AND (NOT loc.active OR NOT w.active OR w.kind='TRANSIT')) THEN RAISE EXCEPTION 'Unavailable location'; END IF;
 SELECT o."customerId" INTO owner_customer FROM "Lot" l JOIN "StockOwner" o ON o.id=l."ownerId" WHERE l.id=b."lotId";
 SELECT COALESCE(s."customerId",o."customerId",sales."customerId") INTO demand_customer FROM "BusinessDocument" s LEFT JOIN "BusinessDocument" o ON o.id=s."orderId" LEFT JOIN "DocumentLine" dl ON dl.id=s."sourceLineId" LEFT JOIN "BusinessDocument" sales ON sales.id=dl."documentId" WHERE s.id=NEW."sourceDocumentId" AND s.kind IN ('WORK_ORDER','SALES_ORDER');
 IF NOT FOUND OR (owner_customer IS NOT NULL AND demand_customer IS DISTINCT FROM owner_customer) THEN RAISE EXCEPTION 'Reservation demand ownership mismatch'; END IF;
 UPDATE "StockBalance" SET reserved=reserved-old_remaining+NEW.quantity-NEW."consumedQuantity"-NEW."releasedQuantity",revision=revision+1 WHERE id=b.id;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_reservation_guard BEFORE INSERT OR UPDATE OR DELETE ON "StockReservation" FOR EACH ROW EXECUTE FUNCTION inventory_reservation_guard();

INSERT INTO "Permission" (code,name) VALUES ('inventory.read','查看库存基础档案'),('inventory.write','维护仓库和库位'),('inventory.post','库存核心过账') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,'ALL'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r.code='ADMIN' AND p.code IN ('inventory.read','inventory.write','inventory.post') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,'inventory.read','ALL'::"DataScope" FROM "Role" r WHERE r."builtIn" AND r.code='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,'DEPARTMENT'::"DataScope" FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r.code='WAREHOUSE' AND p.code IN ('inventory.read','inventory.write') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT r.id,'inventory.read','DEPARTMENT'::"DataScope" FROM "Role" r WHERE r."builtIn" AND r.code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "AuditLog" (id,action,outcome,details) SELECT gen_random_uuid()::text,'permission.catalog.extended','SUCCESS','{"module":"inventory-core","noStockOpeningCreated":true}'::jsonb WHERE EXISTS(SELECT 1 FROM "Role");

CREATE FUNCTION inventory_master_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Deactivate inventory master data instead of deleting'; END IF;
 IF TG_TABLE_NAME='Warehouse' THEN
   IF EXISTS(SELECT 1 FROM "Location" WHERE "warehouseId"=OLD.id) AND (NEW.id,NEW.code,NEW.kind,NEW."departmentId",NEW."supplierId",NEW."createdById") IS DISTINCT FROM (OLD.id,OLD.code,OLD.kind,OLD."departmentId",OLD."supplierId",OLD."createdById") THEN RAISE EXCEPTION 'Warehouse identity in use'; END IF;
   IF NOT NEW.active AND EXISTS(SELECT 1 FROM "Location" WHERE "warehouseId"=OLD.id AND active) THEN RAISE EXCEPTION 'Active locations still exist'; END IF;
 ELSE
   IF EXISTS(SELECT 1 FROM "StockBalance" WHERE "locationId"=OLD.id) AND (NEW.id,NEW.code,NEW."warehouseId") IS DISTINCT FROM (OLD.id,OLD.code,OLD."warehouseId") THEN RAISE EXCEPTION 'Location identity in use'; END IF;
   IF NOT NEW.active AND EXISTS(SELECT 1 FROM "StockBalance" WHERE "locationId"=OLD.id AND ("onHand">0 OR reserved>0)) THEN RAISE EXCEPTION 'Stock or reservations still exist'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_warehouse_guard BEFORE UPDATE OR DELETE ON "Warehouse" FOR EACH ROW EXECUTE FUNCTION inventory_master_guard();
CREATE TRIGGER inventory_location_guard BEFORE UPDATE OR DELETE ON "Location" FOR EACH ROW EXECUTE FUNCTION inventory_master_guard();

CREATE FUNCTION inventory_header_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "InventoryLine" WHERE "documentId"=OLD.id) AND (NEW.id,NEW.code,NEW.kind,NEW."sourceFactKey",NEW."sourceDocumentId",NEW."businessDate",NEW."periodId",NEW."departmentId",NEW."createdById") IS DISTINCT FROM (OLD.id,OLD.code,OLD.kind,OLD."sourceFactKey",OLD."sourceDocumentId",OLD."businessDate",OLD."periodId",OLD."departmentId",OLD."createdById") THEN RAISE EXCEPTION 'Header identity frozen after first line'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_header_identity_guard BEFORE UPDATE ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION inventory_header_identity_guard();
CREATE FUNCTION inventory_period_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 PERFORM pg_advisory_xact_lock(46102917);
 IF TG_OP='UPDATE' AND (NEW.id,NEW."startsOn",NEW."endsOn") IS DISTINCT FROM (OLD.id,OLD."startsOn",OLD."endsOn") THEN RAISE EXCEPTION 'Period boundaries are immutable'; END IF;
 IF EXISTS(SELECT 1 FROM "InventoryPeriod" p WHERE p.id<>NEW.id AND p."startsOn"<=NEW."endsOn" AND p."endsOn">=NEW."startsOn") THEN RAISE EXCEPTION 'Inventory periods overlap'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_period_guard BEFORE INSERT OR UPDATE ON "InventoryPeriod" FOR EACH ROW EXECUTE FUNCTION inventory_period_guard();
-- Reservation consumption needs a linked allocation event in R1-B; fail closed in R1-A.
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_consumption_not_enabled" CHECK ("consumedQuantity"=0);
