-- Extend the old gates with equivalent typed evidence, never with a prefix-only bypass.
CREATE FUNCTION quality_authorized_release(document_id text,lot_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "QualityDispositionAction" x JOIN "QualityRecord" r ON r.id=x."recordId" JOIN "StockBalance" b ON b.id=x."balanceId" JOIN "InventoryDocument" d ON d.id=x."inventoryId" WHERE x."inventoryId"=document_id AND b."lotId"=lot_id AND r."lotId"=lot_id AND r.status='APPROVED' AND x.status IN ('APPROVED','POSTED') AND x.kind IN ('CONCESSION','RELEASE') AND x."approvedById" IS NOT NULL AND x."approvedById"<>x."createdById" AND d."sourceFactKey"='quality:'||x.id AND d.kind='QUALITY')
 OR EXISTS(SELECT 1 FROM "OutsourceReceipt" r JOIN "OutsourceIssue" i ON i.id=r."issueId" JOIN "StockBalance" b ON b.id=i."balanceId" JOIN "InventoryDocument" d ON d.id=r."inventoryId" WHERE r."inventoryId"=document_id AND b."lotId"=lot_id AND r.status IN ('APPROVED','POSTED') AND r."approvedById" IS NOT NULL AND r."approvedById"<>r."createdById" AND r."goodQuantity">0 AND d.kind='QUALITY' AND d."sourceFactKey"='outsource:quality:'||r.id)
$$;
CREATE OR REPLACE FUNCTION incoming_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; f "StockBalance"; b "StockBalance"; line "InventoryLine";
BEGIN
 SELECT * INTO line FROM "InventoryLine" WHERE id=NEW."lineId";SELECT * INTO d FROM "InventoryDocument" WHERE id=line."documentId";SELECT * INTO f FROM "StockBalance" WHERE id=line."fromBalanceId";SELECT * INTO b FROM "StockBalance" WHERE id=line."toBalanceId";
 IF b.quality='RELEASED' AND f.quality<>'RELEASED' AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "QualityDisposition" q JOIN "Inspection" i ON i.id=q."inspectionId" JOIN "ReceiptLine" r ON r.id=i."receiptLineId" WHERE q."inventoryId"=d.id AND r."lotId"=b."lotId") AND NOT quality_authorized_release(d.id,b."lotId") THEN RAISE EXCEPTION 'Incoming release requires typed inspected disposition'; END IF;
 IF d.kind='RECEIPT' AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "Receipt" WHERE "inventoryId"=d.id) THEN RAISE EXCEPTION 'Cannot receive incoming fact twice'; END IF;RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION production_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; b "StockBalance";
BEGIN SELECT x.* INTO d FROM "InventoryDocument" x JOIN "InventoryLine" l ON l."documentId"=x.id WHERE l.id=NEW."lineId";SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId";
 IF NEW.direction='IN' AND b.quality='RELEASED' AND d.kind IN ('QUALITY','PRODUCE','RECEIPT','OPENING','REVERSAL') AND EXISTS(SELECT 1 FROM "ProductionReceipt" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" WHERE q."releaseInventoryId"=d.id AND r."lotId"=b."lotId") AND NOT quality_authorized_release(d.id,b."lotId") THEN RAISE EXCEPTION 'Finished goods need approved final inspection'; END IF;
 IF d."reversalOfId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InventoryDocument" WHERE id=d."reversalOfId" AND "sourceFactKey" LIKE 'production:%') THEN RAISE EXCEPTION 'Use typed production correction'; END IF;RETURN NEW;
END $$;
CREATE FUNCTION quality_reinspection_reject_ready() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.kind<>'RELEASE' AND EXISTS(SELECT 1 FROM "QualityRecord" r WHERE r.id=NEW."recordId" AND r."originActionId" IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM "QualityDispositionAction" x WHERE x."recordId"=NEW."recordId" AND x.kind='RELEASE' AND x.status='POSTED') THEN RAISE EXCEPTION 'Reinspection disposition must classify the full pending quantity before rejected stock can be reused'; END IF;RETURN NEW;END $$;
CREATE TRIGGER quality_reinspection_reject_source BEFORE INSERT ON "QualityDispositionAction" FOR EACH ROW EXECUTE FUNCTION quality_reinspection_reject_ready();
