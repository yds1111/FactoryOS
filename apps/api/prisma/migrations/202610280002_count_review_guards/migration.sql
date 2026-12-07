-- Do not revise the already exercised count migration. Add recorder/reviewer separation.
ALTER TABLE "InventoryCountLine" ADD COLUMN "recordedById" TEXT REFERENCES "User"(id) ON DELETE RESTRICT;
CREATE FUNCTION inventory_count_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.status='SUBMITTED' THEN
  IF NOT EXISTS(SELECT 1 FROM "InventoryCountLine" WHERE "countId"=NEW.id) OR EXISTS(SELECT 1 FROM "InventoryCountLine" WHERE "countId"=NEW.id AND ("countedQuantity" IS NULL OR "recordedById" IS NULL)) THEN RAISE EXCEPTION 'Complete recorded physical count required'; END IF;
 END IF;
 IF NEW.status='APPROVED' AND EXISTS(SELECT 1 FROM "InventoryCountLine" WHERE "countId"=NEW.id AND "recordedById"=NEW."approvedById") THEN RAISE EXCEPTION 'Count recorder cannot review own result'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER inventory_count_review_guard BEFORE UPDATE ON "InventoryCount" FOR EACH ROW EXECUTE FUNCTION inventory_count_review_guard();
