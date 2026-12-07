-- Additional R1-A guards; keep the first exercised migration unchanged.
ALTER TABLE "InventoryLine" ADD CONSTRAINT "InventoryLine_finite_check" CHECK (quantity<100000000000000 AND "transactionQuantity"<100000000000000 AND "factorNumerator"<1000000000000000000000000 AND "factorDenominator"<1000000000000000000000000);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_finite_check" CHECK (quantity<100000000000000);
ALTER TABLE "StockReservation" ADD CONSTRAINT "StockReservation_finite_check" CHECK (quantity<100000000000000);
CREATE FUNCTION inventory_reservation_precision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE scale INTEGER;
BEGIN
 SELECT l."quantityScale" INTO scale FROM "StockBalance" b JOIN "Lot" l ON l.id=b."lotId" WHERE b.id=NEW."balanceId";
 IF round(NEW.quantity,scale)<>NEW.quantity OR round(NEW."releasedQuantity",scale)<>NEW."releasedQuantity" THEN RAISE EXCEPTION 'Reservation violates base unit precision'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_reservation_precision_guard BEFORE INSERT OR UPDATE ON "StockReservation" FOR EACH ROW EXECUTE FUNCTION inventory_reservation_precision_guard();
