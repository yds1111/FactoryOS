-- Preserve approval evidence when an authorized user cancels an unposted document.
CREATE OR REPLACE FUNCTION inventory_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "InventoryPeriod";
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Start inventory documents as draft'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.status IN ('POSTED','CANCELLED') THEN RAISE EXCEPTION 'Final inventory document is immutable'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cancel instead of deleting inventory documents'; END IF;
 IF OLD.status='SUBMITTED' AND (NEW.status NOT IN ('APPROVED','DRAFT','CANCELLED') OR (to_jsonb(OLD)-ARRAY['status','revision','approvedById','approvedRevision']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','revision','approvedById','approvedRevision'])) THEN RAISE EXCEPTION 'Submitted content cannot change'; END IF;
 IF OLD.status='APPROVED' AND (NEW.status NOT IN ('POSTED','CANCELLED') OR (to_jsonb(OLD)-ARRAY['status','postedAt','postedById']) IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['status','postedAt','postedById'])) THEN RAISE EXCEPTION 'Approved content cannot change'; END IF;
 IF OLD.status='DRAFT' AND NEW.status NOT IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') THEN RAISE EXCEPTION 'Invalid inventory transition'; END IF;
 IF NEW.status='APPROVED' AND NOT EXISTS(SELECT 1 FROM "InventoryLine" WHERE "documentId"=NEW.id) THEN RAISE EXCEPTION 'Empty inventory document'; END IF;
 IF NEW.status='POSTED' THEN
   SELECT * INTO p FROM "InventoryPeriod" WHERE id=NEW."periodId" FOR UPDATE;
   IF p.closed OR NEW."businessDate"<p."startsOn" OR NEW."businessDate">p."endsOn" THEN RAISE EXCEPTION 'Inventory period closed or date outside period'; END IF;
 END IF;
 RETURN NEW;
END $$;
