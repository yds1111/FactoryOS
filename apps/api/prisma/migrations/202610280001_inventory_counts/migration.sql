-- R1-C: additive only. Scoped count freeze, immutable snapshot, controlled differences.
CREATE TABLE "InventoryCount" (
 id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE,
 "warehouseId" TEXT NOT NULL REFERENCES "Warehouse"(id) ON DELETE RESTRICT,
 "locationId" TEXT REFERENCES "Location"(id) ON DELETE RESTRICT,
 "lotId" TEXT REFERENCES "Lot"(id) ON DELETE RESTRICT,
 "periodId" TEXT NOT NULL REFERENCES "InventoryPeriod"(id) ON DELETE RESTRICT,
 "businessDate" DATE NOT NULL, "snapshotAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 status TEXT NOT NULL DEFAULT 'COUNTING' CHECK(status IN ('COUNTING','SUBMITTED','APPROVED','POSTED','CANCELLED')),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0), reason TEXT NOT NULL CHECK(length(trim(reason))>=3),
 "createdById" TEXT NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 "approvedById" TEXT REFERENCES "User"(id) ON DELETE RESTRICT,
 "adjustmentId" TEXT UNIQUE REFERENCES "InventoryDocument"(id) ON DELETE RESTRICT,
 CHECK (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById"))
);
CREATE INDEX "InventoryCount_scope_status" ON "InventoryCount"("warehouseId",status);
CREATE TABLE "InventoryCountSubmission" (
 id TEXT PRIMARY KEY, "countId" TEXT NOT NULL REFERENCES "InventoryCount"(id) ON DELETE RESTRICT,
 revision INTEGER NOT NULL CHECK(revision>0), snapshot JSONB NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("countId",revision)
);
CREATE TRIGGER inventory_count_submission_immutable BEFORE UPDATE OR DELETE ON "InventoryCountSubmission" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TABLE "InventoryCountLine" (
 id TEXT PRIMARY KEY, "countId" TEXT NOT NULL REFERENCES "InventoryCount"(id) ON DELETE RESTRICT,
 "balanceId" TEXT NOT NULL REFERENCES "StockBalance"(id) ON DELETE RESTRICT,
 "snapshotQuantity" DECIMAL(20,6) NOT NULL CHECK("snapshotQuantity">=0),
 "snapshotRevision" INTEGER NOT NULL CHECK("snapshotRevision">0),
 "countedQuantity" DECIMAL(20,6) CHECK("countedQuantity">=0), note TEXT NOT NULL DEFAULT '',
 UNIQUE("countId","balanceId")
);
CREATE TABLE "InventoryNotice" (
 id TEXT PRIMARY KEY, "recipientId" TEXT NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
 "eventKey" TEXT NOT NULL, "documentId" TEXT REFERENCES "InventoryDocument"(id) ON DELETE RESTRICT,
 "countId" TEXT REFERENCES "InventoryCount"(id) ON DELETE RESTRICT,
 title TEXT NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "readAt" TIMESTAMPTZ(3), CHECK(num_nonnulls("documentId","countId")=1), UNIQUE("recipientId","eventKey")
);
CREATE INDEX "InventoryNotice_inbox" ON "InventoryNotice"("recipientId","createdAt");
CREATE TABLE "InventorySafetyRule" (
 id TEXT PRIMARY KEY, "locationId" TEXT NOT NULL REFERENCES "Location"(id) ON DELETE RESTRICT,
 "productVersionId" TEXT NOT NULL REFERENCES "ProductVersion"(id) ON DELETE RESTRICT,
 "ownerId" TEXT NOT NULL REFERENCES "StockOwner"(id) ON DELETE RESTRICT,
 minimum DECIMAL(20,6) NOT NULL CHECK(minimum>=0), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 UNIQUE("locationId","productVersionId","ownerId")
);
CREATE FUNCTION inventory_count_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep count history'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (NEW.id,NEW.code,NEW."warehouseId",NEW."locationId",NEW."lotId",NEW."periodId",NEW."businessDate",NEW."snapshotAt",NEW."createdById",NEW.reason) IS DISTINCT FROM (OLD.id,OLD.code,OLD."warehouseId",OLD."locationId",OLD."lotId",OLD."periodId",OLD."businessDate",OLD."snapshotAt",OLD."createdById",OLD.reason) THEN RAISE EXCEPTION 'Count scope and snapshot immutable'; END IF;
  IF OLD.status IN ('POSTED','CANCELLED') THEN RAISE EXCEPTION 'Count final immutable'; END IF;
  IF NOT ((OLD.status='COUNTING' AND NEW.status IN ('COUNTING','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('COUNTING','APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status='POSTED')) THEN RAISE EXCEPTION 'Illegal count transition'; END IF;
  IF OLD.status='APPROVED' AND (NEW."adjustmentId",NEW."approvedById") IS DISTINCT FROM (OLD."adjustmentId",OLD."approvedById") THEN RAISE EXCEPTION 'Approved count frozen'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM "Warehouse" w WHERE w.id=NEW."warehouseId" AND w.active) OR (NEW."locationId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Location" WHERE id=NEW."locationId" AND "warehouseId"=NEW."warehouseId" AND active)) THEN RAISE EXCEPTION 'Invalid count scope'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_count_guard BEFORE INSERT OR UPDATE OR DELETE ON "InventoryCount" FOR EACH ROW EXECUTE FUNCTION inventory_count_guard();
CREATE FUNCTION inventory_count_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c "InventoryCount"; b "StockBalance"; scale INTEGER;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep count snapshot'; END IF;
 SELECT * INTO c FROM "InventoryCount" WHERE id=NEW."countId" FOR UPDATE;
 IF c.status<>'COUNTING' THEN RAISE EXCEPTION 'Only counting entries editable'; END IF;
 SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId";
 IF NOT EXISTS(SELECT 1 FROM "Location" WHERE id=b."locationId" AND "warehouseId"=c."warehouseId") OR (c."locationId" IS NOT NULL AND c."locationId"<>b."locationId") OR (c."lotId" IS NOT NULL AND c."lotId"<>b."lotId") THEN RAISE EXCEPTION 'Outside count scope'; END IF;
 IF TG_OP='UPDATE' AND (NEW.id,NEW."countId",NEW."balanceId",NEW."snapshotQuantity",NEW."snapshotRevision") IS DISTINCT FROM (OLD.id,OLD."countId",OLD."balanceId",OLD."snapshotQuantity",OLD."snapshotRevision") THEN RAISE EXCEPTION 'Snapshot immutable'; END IF;
 IF TG_OP='INSERT' AND (NEW."snapshotQuantity"<>b."onHand" OR NEW."snapshotRevision"<>b.revision) THEN RAISE EXCEPTION 'Invalid initial snapshot'; END IF;
 SELECT "quantityScale" INTO scale FROM "Lot" WHERE id=b."lotId";
 IF NEW."countedQuantity"<>round(NEW."countedQuantity",scale) THEN RAISE EXCEPTION 'Count unit precision'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_count_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "InventoryCountLine" FOR EACH ROW EXECUTE FUNCTION inventory_count_line_guard();
CREATE FUNCTION inventory_count_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE bucket TEXT; document TEXT;
BEGIN
 IF TG_TABLE_NAME='StockMovement' THEN bucket:=NEW."balanceId"; SELECT "documentId" INTO document FROM "InventoryLine" WHERE id=NEW."lineId"; ELSE bucket:=NEW."balanceId"; END IF;
 IF EXISTS(SELECT 1 FROM "InventoryCount" c JOIN "StockBalance" b ON b.id=bucket JOIN "Location" l ON l.id=b."locationId" WHERE c.status IN ('COUNTING','SUBMITTED','APPROVED') AND c."warehouseId"=l."warehouseId" AND (c."locationId" IS NULL OR c."locationId"=l.id) AND (c."lotId" IS NULL OR c."lotId"=b."lotId") AND (document IS NULL OR c."adjustmentId" IS DISTINCT FROM document)) THEN RAISE EXCEPTION 'Stock frozen for physical count'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_count_freeze_movement BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION inventory_count_freeze();
CREATE TRIGGER inventory_count_freeze_reservation BEFORE INSERT OR UPDATE ON "StockReservation" FOR EACH ROW EXECUTE FUNCTION inventory_count_freeze();
CREATE FUNCTION inventory_count_adjust_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.kind='COUNT_ADJUST' AND NEW.status IN ('SUBMITTED','APPROVED','POSTED') AND NOT EXISTS(SELECT 1 FROM "InventoryCount" c WHERE c."adjustmentId"=NEW.id AND c.status IN ('SUBMITTED','APPROVED') AND c."createdById"=NEW."createdById" AND c."approvedById"=NEW."approvedById") THEN RAISE EXCEPTION 'Count adjustment needs count review'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_count_adjust_guard BEFORE UPDATE ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION inventory_count_adjust_guard();
CREATE FUNCTION inventory_count_complete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.status='POSTED' AND (
 EXISTS(SELECT 1 FROM "InventoryCountLine" l WHERE l."countId"=NEW.id AND (l."countedQuantity" IS NULL OR (l."countedQuantity"<>l."snapshotQuantity" AND NOT EXISTS(SELECT 1 FROM "InventoryLine" i JOIN "InventoryDocument" d ON d.id=i."documentId" WHERE d.id=NEW."adjustmentId" AND d.status='POSTED' AND i.quantity=abs(l."countedQuantity"-l."snapshotQuantity") AND ((l."countedQuantity">l."snapshotQuantity" AND i."toBalanceId"=l."balanceId" AND i."fromBalanceId" IS NULL) OR (l."countedQuantity"<l."snapshotQuantity" AND i."fromBalanceId"=l."balanceId" AND i."toBalanceId" IS NULL))))))
 OR EXISTS(SELECT 1 FROM "InventoryLine" i WHERE i."documentId"=NEW."adjustmentId" AND NOT EXISTS(SELECT 1 FROM "InventoryCountLine" l WHERE l."countId"=NEW.id AND i.quantity=abs(l."countedQuantity"-l."snapshotQuantity") AND COALESCE(i."fromBalanceId",i."toBalanceId")=l."balanceId"))
 ) THEN RAISE EXCEPTION 'Count differences must match posted adjustments'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_count_complete AFTER UPDATE ON "InventoryCount" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_count_complete();
CREATE FUNCTION inventory_count_post_complete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.kind='COUNT_ADJUST' AND NEW.status='POSTED' AND NOT EXISTS(SELECT 1 FROM "InventoryCount" WHERE "adjustmentId"=NEW.id AND status='POSTED') THEN RAISE EXCEPTION 'Post adjustment and count atomically'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_count_post_complete AFTER UPDATE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_count_post_complete();
CREATE FUNCTION inventory_notice_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR (to_jsonb(NEW)-'readAt') IS DISTINCT FROM (to_jsonb(OLD)-'readAt') OR (OLD."readAt" IS NOT NULL AND NEW."readAt" IS DISTINCT FROM OLD."readAt") THEN RAISE EXCEPTION 'Notice immutable except first acknowledgement'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER inventory_notice_guard BEFORE UPDATE OR DELETE ON "InventoryNotice" FOR EACH ROW EXECUTE FUNCTION inventory_notice_guard();
INSERT INTO "Permission"(code,name) VALUES ('inventory.count','创建及录入盘点'),('inventory.count.approve','审核盘点差异'),('inventory.export','导出授权库存台账'),('inventory.reconcile','库存一致性核验'),('inventory.safety','维护安全库存标准') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,CASE WHEN r.code IN ('ADMIN','BOSS') THEN 'ALL'::"DataScope" ELSE 'DEPARTMENT'::"DataScope" END FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND ((r.code='ADMIN' AND p.code IN ('inventory.count','inventory.count.approve','inventory.export','inventory.reconcile','inventory.safety')) OR (r.code='WAREHOUSE' AND p.code IN ('inventory.count','inventory.export','inventory.reconcile','inventory.safety')) OR (r.code='SUPERVISOR' AND p.code IN ('inventory.count.approve','inventory.reconcile')) OR (r.code='BOSS' AND p.code IN ('inventory.export','inventory.reconcile'))) ON CONFLICT DO NOTHING;
