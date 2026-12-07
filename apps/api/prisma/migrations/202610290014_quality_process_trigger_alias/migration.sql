-- Avoid collision between the trigger OLD record and the SQL table alias.
CREATE OR REPLACE FUNCTION quality_process_reinspection_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.stage='PROCESS' AND NEW.status='APPROVED' AND NEW.verdict='PASS' THEN
 IF EXISTS(SELECT 1 FROM "QualityRecord" previous_record WHERE previous_record."operationId"=NEW."operationId" AND previous_record.id<>NEW.id AND previous_record.status='APPROVED' AND previous_record.verdict='FAIL' AND previous_record."createdAt"<NEW."createdAt" AND NOT EXISTS(SELECT 1 FROM "CorrectiveAction" c WHERE c."recordId"=previous_record.id AND c.status='CLOSED')) THEN RAISE EXCEPTION 'Process failure requires verified corrective action before reinspection passes'; END IF;
 END IF;RETURN NEW;
END $$;
