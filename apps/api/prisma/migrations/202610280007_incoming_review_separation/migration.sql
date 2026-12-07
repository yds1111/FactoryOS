CREATE FUNCTION incoming_review_separation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='APPROVED' AND OLD.status='SUBMITTED' THEN
  IF TG_TABLE_NAME='Receipt' THEN
   IF EXISTS(SELECT 1 FROM "IncomingEvent" WHERE "receiptId"=NEW.id AND "eventType"='incoming.receipt.submit' AND "actorId"=NEW."approvedById") THEN RAISE EXCEPTION 'Receipt submitter cannot approve'; END IF;
  ELSIF TG_TABLE_NAME='PurchaseReturn' THEN
   IF EXISTS(SELECT 1 FROM "IncomingEvent" WHERE "returnId"=NEW.id AND "eventType"='incoming.return.submit' AND "actorId"=NEW."approvedById") THEN RAISE EXCEPTION 'Return submitter cannot approve'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER incoming_review_separation BEFORE UPDATE ON "Receipt" FOR EACH ROW EXECUTE FUNCTION incoming_review_separation();
CREATE TRIGGER incoming_review_separation BEFORE UPDATE ON "PurchaseReturn" FOR EACH ROW EXECUTE FUNCTION incoming_review_separation();
