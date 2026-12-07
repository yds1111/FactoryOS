-- Plan row-specific expressions only inside their matching trigger branch.
CREATE OR REPLACE FUNCTION incoming_detail_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='ReceiptLine' THEN
  IF NOT EXISTS(SELECT 1 FROM "Receipt" WHERE id=NEW."receiptId" AND status='DRAFT') THEN RAISE EXCEPTION 'Receipt lines frozen after submission'; END IF;
 ELSIF TG_TABLE_NAME='InspectionResult' THEN
  IF NOT EXISTS(SELECT 1 FROM "Inspection" WHERE id=NEW."inspectionId" AND status='SUBMITTED') THEN RAISE EXCEPTION 'Inspection results frozen'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION incoming_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; f "StockBalance"; b "StockBalance"; line "InventoryLine"; receipt_lot BOOLEAN;
BEGIN
 SELECT * INTO line FROM "InventoryLine" WHERE id=NEW."lineId";
 SELECT * INTO d FROM "InventoryDocument" WHERE id=line."documentId";
 SELECT * INTO f FROM "StockBalance" WHERE id=line."fromBalanceId";
 SELECT * INTO b FROM "StockBalance" WHERE id=line."toBalanceId";
 receipt_lot:=EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId");
 IF NEW.direction='IN' AND receipt_lot AND b.quality='RELEASED' THEN
  IF NOT EXISTS(SELECT 1 FROM "QualityDisposition" q JOIN "Inspection" i ON i.id=q."inspectionId" JOIN "ReceiptLine" r ON r.id=i."receiptLineId" WHERE q."inventoryId"=d.id AND r."lotId"=b."lotId") THEN
   IF d.kind IN ('QUALITY','RECEIPT','PRODUCE','OPENING','REVERSAL') OR
      NOT EXISTS(SELECT 1 FROM "Inspection" i JOIN "ReceiptLine" r ON r.id=i."receiptLineId" WHERE r."lotId"=b."lotId" AND i.status='POSTED' AND i."acceptedQuantity">0)
   THEN RAISE EXCEPTION 'Incoming release requires typed inspected disposition'; END IF;
  END IF;
 END IF;
 IF d.kind='RECEIPT' AND receipt_lot AND NOT EXISTS(SELECT 1 FROM "Receipt" WHERE "inventoryId"=d.id)
 THEN RAISE EXCEPTION 'Cannot receive incoming fact twice'; END IF;
 RETURN NEW;
END $$;
