-- Receipt-backed lots cannot bypass incoming inspection by freezing first and
-- then using the generic release entry. Reinspection/regrading needs a future
-- typed correction fact; this migration never rewrites historical movements.
CREATE OR REPLACE FUNCTION incoming_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; f "StockBalance"; b "StockBalance"; line "InventoryLine";
BEGIN
 SELECT * INTO line FROM "InventoryLine" WHERE id=NEW."lineId";
 SELECT * INTO d FROM "InventoryDocument" WHERE id=line."documentId";
 SELECT * INTO f FROM "StockBalance" WHERE id=line."fromBalanceId";
 SELECT * INTO b FROM "StockBalance" WHERE id=line."toBalanceId";
 IF b.quality='RELEASED' AND f.quality<>'RELEASED'
    AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId")
    AND NOT EXISTS(SELECT 1 FROM "QualityDisposition" q JOIN "Inspection" i ON i.id=q."inspectionId" JOIN "ReceiptLine" r ON r.id=i."receiptLineId" WHERE q."inventoryId"=d.id AND r."lotId"=b."lotId")
 THEN RAISE EXCEPTION 'Incoming release requires typed inspected disposition'; END IF;
 IF d.kind='RECEIPT' AND EXISTS(SELECT 1 FROM "ReceiptLine" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "Receipt" WHERE "inventoryId"=d.id)
 THEN RAISE EXCEPTION 'Cannot receive incoming fact twice'; END IF;
 RETURN NEW;
END $$;
