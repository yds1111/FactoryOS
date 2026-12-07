-- A delivery pick cannot be consumed by an unrelated manual issue.
CREATE FUNCTION delivery_reservation_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "StockReservation"; d "InventoryDocument";
BEGIN
 IF NEW."reservationId" IS NOT NULL THEN
  SELECT * INTO r FROM "StockReservation" WHERE id=NEW."reservationId";
  IF r."businessKey" LIKE 'delivery:%' THEN
   SELECT * INTO d FROM "InventoryDocument" WHERE id=NEW."documentId";
   IF d.kind<>'DELIVERY' OR NOT EXISTS(SELECT 1 FROM "DeliveryLine" l WHERE l."reservationId"=r.id AND d."sourceFactKey"='delivery:outbound:'||l."deliveryId")
   THEN RAISE EXCEPTION 'Delivery reservation belongs to typed delivery only'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER delivery_reservation_line_guard BEFORE INSERT ON "InventoryLine" FOR EACH ROW EXECUTE FUNCTION delivery_reservation_line_guard();
