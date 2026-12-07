-- Scope NEW fields to each trigger table before evaluating table-specific columns.
CREATE OR REPLACE FUNCTION payroll_related_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "PayrollRun"; l "PayrollLine"; prior "PayrollLine"; c "PayrollComponent";
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'PayrollStatutoryConfig' THEN
  IF EXISTS(SELECT 1 FROM "PayrollRun" WHERE "ruleId"=NEW."ruleId") THEN RAISE EXCEPTION 'used rule version frozen'; END IF;
 WHEN 'PayrollSource' THEN
  SELECT * INTO STRICT c FROM "PayrollComponent" WHERE id=NEW."componentId";
  SELECT * INTO STRICT l FROM "PayrollLine" WHERE id=c."lineId";
  SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=l."runId";
  IF r.status<>'DRAFT' THEN RAISE EXCEPTION 'source requires draft'; END IF;
 WHEN 'PayrollComponent' THEN
  IF NEW."adjustmentOfId" IS NOT NULL THEN
   SELECT * INTO STRICT l FROM "PayrollLine" WHERE id=NEW."lineId";
   SELECT pl.* INTO STRICT prior FROM "PayrollComponent" pc JOIN "PayrollLine" pl ON pl.id=pc."lineId" WHERE pc.id=NEW."adjustmentOfId";
   IF prior."employeeId"<>l."employeeId" OR NOT EXISTS(SELECT 1 FROM "PayrollRun" WHERE id=prior."runId" AND status='SEALED') THEN RAISE EXCEPTION 'adjustment requires own sealed source'; END IF;
  END IF;
 WHEN 'PayrollLine' THEN
  IF NEW."assignmentId" IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM "EmploymentAssignment" a JOIN "PayrollRun" r ON r.id=NEW."runId" JOIN "PayrollPeriod" p ON p.id=r."periodId" WHERE a.id=NEW."assignmentId" AND a."employeeId"=NEW."employeeId" AND a."departmentId"=NEW."departmentId" AND a."effectiveFrom"<=p."endsOn") THEN RAISE EXCEPTION 'assignment snapshot mismatch'; END IF;
  END IF;
 WHEN 'PayrollApprovalHistory' THEN
  SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=NEW."runId";
  IF NEW.revision<>r.revision OR NEW."calculationHash" IS DISTINCT FROM r."calculationHash" THEN RAISE EXCEPTION 'approval revision mismatch'; END IF;
  IF NEW.action='SIMULATION_REVIEW' AND (r.status<>'REVIEWED' OR r."reviewedById"<>NEW."actorId") OR NEW.action='SIMULATION_APPROVE' AND (r.status<>'APPROVED' OR r."approvedById"<>NEW."actorId") OR NEW.action='SIMULATION_SEAL' AND (r.status<>'SEALED' OR r."sealedById"<>NEW."actorId") THEN RAISE EXCEPTION 'approval actor mismatch'; END IF;
 ELSE RAISE EXCEPTION 'unsupported payroll trigger table';
 END CASE;
 RETURN NEW;
END $$;
