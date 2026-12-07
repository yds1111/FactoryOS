CREATE UNIQUE INDEX "Handover_pending_task" ON "EmploymentHandover"("taskId") WHERE "taskId" IS NOT NULL AND status<>'COMPLETED';
CREATE UNIQUE INDEX "Handover_pending_operation" ON "EmploymentHandover"("operationId") WHERE "operationId" IS NOT NULL AND status<>'COMPLETED';
CREATE UNIQUE INDEX "Handover_pending_document" ON "EmploymentHandover"("documentId") WHERE "documentId" IS NOT NULL AND status<>'COMPLETED';
CREATE UNIQUE INDEX "Handover_pending_capa" ON "EmploymentHandover"("capaId") WHERE "capaId" IS NOT NULL AND status<>'COMPLETED';
CREATE UNIQUE INDEX "Handover_event_checklist" ON "EmploymentHandover"("eventId") WHERE kind='CHECKLIST';
CREATE FUNCTION personnel_event_scope_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "Employee";
BEGIN SELECT * INTO e FROM "Employee" WHERE id=NEW."employeeId";
 IF TG_OP='INSERT' THEN
 IF NEW."departmentId"<>e."departmentId" OR NEW."priorSnapshot"->>'departmentId'<>e."departmentId" OR (NEW."priorSnapshot"->>'positionId') IS DISTINCT FROM e."positionId" OR (NEW."priorSnapshot"->>'active')::boolean<>e.active OR EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."createdById" AND u."employeeId"=e.id) THEN RAISE EXCEPTION 'Employment source snapshot or self appointment invalid';END IF;
 END IF;
 IF NEW.status='APPROVED' AND EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."approvedById" AND u."employeeId"=e.id) THEN RAISE EXCEPTION 'Employee cannot approve own appointment';END IF;RETURN NEW;
END $$;
CREATE TRIGGER personnel_event_scope BEFORE INSERT OR UPDATE ON "EmploymentEvent" FOR EACH ROW EXECUTE FUNCTION personnel_event_scope_check();
CREATE FUNCTION personnel_assignment_chronology() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF EXISTS(SELECT 1 FROM "EmploymentAssignment" a WHERE a."employeeId"=NEW."employeeId" AND a."effectiveFrom">=NEW."effectiveFrom") THEN RAISE EXCEPTION 'Assignment cannot replace or backfill known history';END IF;RETURN NEW;END $$;
CREATE TRIGGER personnel_assignment_chronology BEFORE INSERT ON "EmploymentAssignment" FOR EACH ROW EXECUTE FUNCTION personnel_assignment_chronology();
CREATE FUNCTION personnel_handover_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "EmploymentEvent"; receiver "Employee"; verified_employee text;
BEGIN SELECT * INTO e FROM "EmploymentEvent" WHERE id=NEW."eventId";IF e.status<>'APPLIED' OR e."employeeId"<>NEW."employeeId" OR e.kind NOT IN ('TRANSFER','EXIT') THEN RAISE EXCEPTION 'Handover must originate in applied departure/transfer';END IF;
 IF NEW.kind='TASK' AND NOT EXISTS(SELECT 1 FROM "EmployeeTask" t WHERE t.id=NEW."taskId" AND t."departmentId"=NEW."departmentId" AND t."assigneeId"=NEW."employeeId") OR NEW.kind='OPERATION' AND NOT EXISTS(SELECT 1 FROM "WorkOrderOperation" o JOIN "ProductionExecution" x ON x.id=o."executionId" WHERE o.id=NEW."operationId" AND x."departmentId"=NEW."departmentId" AND o."assigneeId"=NEW."employeeId") OR NEW.kind='DOCUMENT' AND NOT EXISTS(SELECT 1 FROM "BusinessDocument" d WHERE d.id=NEW."documentId" AND d."departmentId"=NEW."departmentId" AND d."responsibleId"=NEW."employeeId") OR NEW.kind='CAPA' AND NOT EXISTS(SELECT 1 FROM "CorrectiveAction" c WHERE c.id=NEW."capaId" AND c."departmentId"=NEW."departmentId" AND c."assigneeId"=NEW."employeeId") THEN RAISE EXCEPTION 'Handover original source scope mismatch';END IF;
 IF NEW."assigneeId" IS NOT NULL THEN SELECT * INTO receiver FROM "Employee" WHERE id=NEW."assigneeId";IF NOT receiver.active OR receiver."departmentId"<>NEW."departmentId" OR receiver.id=NEW."employeeId" THEN RAISE EXCEPTION 'Handover receiver must remain active in original department';END IF;END IF;
 IF NEW.status='COMPLETED' THEN SELECT "employeeId" INTO verified_employee FROM "User" WHERE id=NEW."verifiedById";IF verified_employee=NEW."assigneeId" THEN RAISE EXCEPTION 'Receiver cannot verify own handover';END IF;END IF;RETURN NEW;
END $$;
CREATE TRIGGER personnel_handover_scope BEFORE INSERT OR UPDATE ON "EmploymentHandover" FOR EACH ROW EXECUTE FUNCTION personnel_handover_scope();
CREATE FUNCTION personnel_private_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Private profile deletion requires explicit retention workflow';END IF;IF (NEW.id,NEW."employeeId") IS DISTINCT FROM (OLD.id,OLD."employeeId") OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Private profile identity/revision cannot be bypassed';END IF;RETURN NEW;END $$;
CREATE TRIGGER personnel_private_identity BEFORE UPDATE OR DELETE ON "EmployeePrivateProfile" FOR EACH ROW EXECUTE FUNCTION personnel_private_identity();
