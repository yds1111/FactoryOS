-- Additional exact quality allocation and direct-delivery chronology, no old rows rewritten.
CREATE FUNCTION outsource_exact_handover() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "OutsourceReceipt"; x "OutsourceIssue"; d "Delivery"; used numeric;
BEGIN
 IF TG_TABLE_NAME='OutsourceReceipt' THEN
 SELECT * INTO r FROM "OutsourceReceipt" WHERE id=NEW.id;
 IF r.status<>'POSTED' THEN RETURN NULL; END IF;
 SELECT * INTO x FROM "OutsourceIssue" WHERE id=r."issueId";
 IF r."goodQuantity">0 AND (SELECT coalesce(sum(l.quantity),0) FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=r."inventoryId" AND b.quality='RELEASED')<>r."goodQuantity" THEN RAISE EXCEPTION 'External good quantity allocation mismatch'; END IF;
 IF r."badQuantity">0 AND (SELECT coalesce(sum(l.quantity),0) FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=r."inventoryId" AND b.quality='REJECTED')<>r."badQuantity" THEN RAISE EXCEPTION 'External rejected quantity allocation mismatch'; END IF;
 IF r.mode='RETURN' AND EXISTS(SELECT 1 FROM "Location" l JOIN "Warehouse" w ON w.id=l."warehouseId" WHERE l.id=r."destinationId" AND w.kind IN ('OUTSOURCE','TRANSIT')) THEN RAISE EXCEPTION 'Return must use internal custody location'; END IF;
 IF r."scrapQuantity"+r."lossQuantity">0 AND NOT EXISTS(SELECT 1 FROM "InventoryDocument" z JOIN "InventoryLine" l ON l."documentId"=z.id WHERE z."sourceFactKey"='outsource:loss:'||r.id AND z.status='POSTED' AND l.quantity=r."scrapQuantity"+r."lossQuantity") THEN RAISE EXCEPTION 'External loss movement missing'; END IF;
 ELSIF TG_TABLE_NAME='Delivery' THEN
 SELECT * INTO d FROM "Delivery" WHERE id=NEW.id;
 IF d.status='CANCELLED' AND EXISTS(SELECT 1 FROM "OutsourceDeliveryLink" k JOIN "DeliveryLine" l ON l.id=k."deliveryLineId" WHERE l."deliveryId"=d.id) THEN RAISE EXCEPTION 'Linked external delivery requires controlled correction; cannot discard trace'; END IF;
 ELSE
 SELECT rr.* INTO r FROM "OutsourceReceipt" rr WHERE rr.id=NEW."receiptId";
 SELECT dd.* INTO d FROM "Delivery" dd JOIN "DeliveryLine" l ON l."deliveryId"=dd.id WHERE l.id=NEW."deliveryLineId";
 IF d."businessDate"<r."businessDate" THEN RAISE EXCEPTION 'Delivery cannot predate external inspection'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER outsource_receipt_exact AFTER INSERT OR UPDATE ON "OutsourceReceipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_exact_handover();
CREATE CONSTRAINT TRIGGER outsource_direct_chronology AFTER INSERT ON "OutsourceDeliveryLink" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_exact_handover();
CREATE CONSTRAINT TRIGGER outsource_delivery_correction_guard AFTER UPDATE ON "Delivery" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_exact_handover();
