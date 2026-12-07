CREATE FUNCTION outsource_editor_separation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE editor text;
BEGIN
 IF NEW.status IN ('APPROVED','CLOSED') THEN
 SELECT "actorId" INTO editor FROM "OutsourceEvent" WHERE "orderId"=NEW.id AND "eventType"='order.saved' ORDER BY revision DESC LIMIT 1;
 IF editor IS NOT NULL AND NEW."approvedById"=editor THEN RAISE EXCEPTION 'External last editor cannot approve their own revision'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER outsource_editor_approval_guard BEFORE UPDATE ON "OutsourceOrder" FOR EACH ROW EXECUTE FUNCTION outsource_editor_separation();
