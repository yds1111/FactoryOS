CREATE FUNCTION accounting_snapshot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE original "Journal";
BEGIN
 IF TG_TABLE_NAME='Journal' THEN
  IF TG_OP='UPDATE' THEN
   IF OLD.status IN ('SUBMITTED','REVIEWED') AND NEW.status<>'DRAFT' AND NEW."contentHash" IS DISTINCT FROM OLD."contentHash" THEN RAISE EXCEPTION 'approved content hash frozen'; END IF;
   IF OLD.status='REVIEWED' AND NEW.status='POSTED' AND NEW."reviewedById" IS DISTINCT FROM OLD."reviewedById" THEN RAISE EXCEPTION 'reviewer frozen'; END IF;
  ELSE
   IF NEW."reversalOfId" IS NOT NULL THEN
    SELECT * INTO STRICT original FROM "Journal" WHERE id=NEW."reversalOfId";
    IF NEW."businessDate"<original."businessDate" THEN RAISE EXCEPTION 'reversal cannot predate source'; END IF;
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME='AccountingEvent' THEN
  IF NOT EXISTS(SELECT 1 FROM "AccountingPeriod" WHERE "bookId"=NEW."bookId" AND status='OPEN' AND NEW."businessDate" BETWEEN "startsOn" AND "endsOn") THEN RAISE EXCEPTION 'event requires open period'; END IF;
 ELSIF TG_TABLE_NAME='AccountingPeriod' THEN
  IF NEW.status='LOCKED' AND NOT EXISTS(SELECT 1 FROM "Journal" WHERE "bookId"=NEW."bookId" AND kind='OPENING' AND status='POSTED') THEN RAISE EXCEPTION 'cannot lock unknown opening'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_snapshot_guard BEFORE INSERT OR UPDATE ON "Journal" FOR EACH ROW EXECUTE FUNCTION accounting_snapshot_guard();
CREATE TRIGGER accounting_event_period_guard BEFORE INSERT ON "AccountingEvent" FOR EACH ROW EXECUTE FUNCTION accounting_snapshot_guard();
CREATE TRIGGER accounting_lock_opening_guard BEFORE UPDATE ON "AccountingPeriod" FOR EACH ROW EXECUTE FUNCTION accounting_snapshot_guard();
