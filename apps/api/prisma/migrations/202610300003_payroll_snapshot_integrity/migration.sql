CREATE FUNCTION payroll_related_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "PayrollRun"; l "PayrollLine"; prior "PayrollLine"; c "PayrollComponent";
BEGIN
 IF TG_TABLE_NAME='PayrollStatutoryConfig' THEN
  IF EXISTS(SELECT 1 FROM "PayrollRun" WHERE "ruleId"=NEW."ruleId") THEN RAISE EXCEPTION 'used rule version frozen'; END IF;
 ELSIF TG_TABLE_NAME='PayrollSource' THEN
  SELECT * INTO STRICT c FROM "PayrollComponent" WHERE id=NEW."componentId";
  SELECT * INTO STRICT l FROM "PayrollLine" WHERE id=c."lineId";
  SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=l."runId";
  IF r.status<>'DRAFT' THEN RAISE EXCEPTION 'source requires draft'; END IF;
 ELSIF TG_TABLE_NAME='PayrollComponent' AND NEW."adjustmentOfId" IS NOT NULL THEN
  SELECT * INTO STRICT l FROM "PayrollLine" WHERE id=NEW."lineId";
  SELECT pl.* INTO STRICT prior FROM "PayrollComponent" pc JOIN "PayrollLine" pl ON pl.id=pc."lineId" WHERE pc.id=NEW."adjustmentOfId";
  IF prior."employeeId"<>l."employeeId" OR NOT EXISTS(SELECT 1 FROM "PayrollRun" WHERE id=prior."runId" AND status='SEALED') THEN RAISE EXCEPTION 'adjustment requires own sealed source'; END IF;
 ELSIF TG_TABLE_NAME='PayrollLine' THEN
  IF NEW."assignmentId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "EmploymentAssignment" a JOIN "PayrollRun" r ON r.id=NEW."runId" JOIN "PayrollPeriod" p ON p.id=r."periodId" WHERE a.id=NEW."assignmentId" AND a."employeeId"=NEW."employeeId" AND a."departmentId"=NEW."departmentId" AND a."effectiveFrom"<=p."endsOn") THEN RAISE EXCEPTION 'assignment snapshot mismatch'; END IF;
 ELSIF TG_TABLE_NAME='PayrollApprovalHistory' THEN
  SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=NEW."runId";
  IF NEW.revision<>r.revision OR NEW."calculationHash" IS DISTINCT FROM r."calculationHash" THEN RAISE EXCEPTION 'approval revision mismatch'; END IF;
  IF NEW.action='SIMULATION_REVIEW' AND (r.status<>'REVIEWED' OR r."reviewedById"<>NEW."actorId") OR NEW.action='SIMULATION_APPROVE' AND (r.status<>'APPROVED' OR r."approvedById"<>NEW."actorId") OR NEW.action='SIMULATION_SEAL' AND (r.status<>'SEALED' OR r."sealedById"<>NEW."actorId") THEN RAISE EXCEPTION 'approval actor mismatch'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payroll_config_add_guard BEFORE INSERT ON "PayrollStatutoryConfig" FOR EACH ROW EXECUTE FUNCTION payroll_related_guard();
CREATE TRIGGER payroll_source_add_guard BEFORE INSERT ON "PayrollSource" FOR EACH ROW EXECUTE FUNCTION payroll_related_guard();
CREATE TRIGGER payroll_adjustment_guard BEFORE INSERT ON "PayrollComponent" FOR EACH ROW EXECUTE FUNCTION payroll_related_guard();
CREATE TRIGGER payroll_assignment_guard BEFORE INSERT ON "PayrollLine" FOR EACH ROW EXECUTE FUNCTION payroll_related_guard();
CREATE TRIGGER payroll_approval_guard BEFORE INSERT ON "PayrollApprovalHistory" FOR EACH ROW EXECUTE FUNCTION payroll_related_guard();
CREATE FUNCTION payroll_calculation_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "PayrollRun"; l "PayrollLine"; adds numeric; subs numeric;
BEGIN
 SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=NEW.id;
 IF r.status IN ('CALCULATED','SUBMITTED','REVIEWED','APPROVED','SEALED') THEN
  IF NOT EXISTS(SELECT 1 FROM "PayrollLine" WHERE "runId"=r.id) THEN RAISE EXCEPTION 'empty payroll calculation'; END IF;
  FOR l IN SELECT * FROM "PayrollLine" WHERE "runId"=r.id LOOP
   IF NOT EXISTS(SELECT 1 FROM "PayrollComponent" WHERE "lineId"=l.id) OR EXISTS(SELECT 1 FROM "PayrollComponent" c LEFT JOIN "PayrollSource" s ON s."componentId"=c.id WHERE c."lineId"=l.id AND (s.id IS NULL OR c.amount<>round(c.quantity*c."unitAmount",2))) THEN RAISE EXCEPTION 'component/source calculation mismatch'; END IF;
   SELECT COALESCE(sum(amount) FILTER(WHERE direction='ADD'),0),COALESCE(sum(amount) FILTER(WHERE direction='DEDUCT'),0) INTO adds,subs FROM "PayrollComponent" WHERE "lineId"=l.id;
   IF l.gross<>adds OR l.deductions<>subs OR l.net<>l.gross-l.deductions-l."socialEmployee"-l."fundEmployee"-l.tax THEN RAISE EXCEPTION 'payroll amount conservation violated'; END IF;
  END LOOP;
 END IF;
 IF r.status IN ('SUBMITTED','REVIEWED','APPROVED','SEALED') AND NOT EXISTS(SELECT 1 FROM "PayrollApprovalHistory" h WHERE h."runId"=r.id AND h.revision=r.revision) THEN RAISE EXCEPTION 'approval history required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payroll_calculation_consistency AFTER INSERT OR UPDATE ON "PayrollRun" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payroll_calculation_consistency();
