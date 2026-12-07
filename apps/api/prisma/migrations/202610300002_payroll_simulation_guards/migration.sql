-- No confirmed city, employment rules or tax examples: database-level simulation only.
ALTER TABLE "PayrollPeriod" ADD CHECK ("startsOn" <= "endsOn" AND mode='SIMULATION');
ALTER TABLE "PayrollRuleVersion" ADD CHECK (version>0 AND "effectiveFrom"<="effectiveTo" AND currency='CNY' AND rounding='HALF_UP_2' AND "confirmationStatus"='UNCONFIRMED');
ALTER TABLE "PayrollStatutoryConfig" ADD CHECK (kind IN ('SOCIAL','FUND') AND "employeeRate">=0 AND "employeeRate"<=1 AND "employerRate">=0 AND "employerRate"<=1 AND "minimumBase">=0 AND "maximumBase">="minimumBase");
ALTER TABLE "PayrollRun" ADD CHECK (mode='SIMULATION' AND revision>0 AND status IN ('DRAFT','CALCULATED','SUBMITTED','REVIEWED','APPROVED','SEALED','CANCELLED'));
ALTER TABLE "PayrollRun" ADD CHECK (("reviewedById" IS NULL OR "reviewedById"<>"createdById") AND ("approvedById" IS NULL OR ("approvedById"<>"createdById" AND "approvedById"<>"reviewedById")) AND (NOT published OR status='SEALED'));
ALTER TABLE "PayrollLine" ADD CHECK (("socialBase" IS NULL OR "socialBase">=0) AND ("fundBase" IS NULL OR "fundBase">=0) AND ("taxInput" IS NULL OR "taxInput">=0) AND gross>=0 AND deductions>=0 AND "socialEmployee">=0 AND "socialEmployer">=0 AND "fundEmployee">=0 AND "fundEmployer">=0 AND tax>=0 AND net>=0);
ALTER TABLE "PayrollComponent" ADD CHECK (kind IN ('MONTHLY','TIME','PIECE','OVERTIME','ALLOWANCE','BONUS','DEDUCTION','ADJUSTMENT') AND direction IN ('ADD','DEDUCT') AND quantity>0 AND "unitAmount">=0 AND amount>=0 AND (kind<>'DEDUCTION' OR direction='DEDUCT') AND (kind='ADJUSTMENT' OR "adjustmentOfId" IS NULL));
ALTER TABLE "PayrollSource" ADD CHECK ("confirmationStatus"='SIMULATION_ONLY' AND "sourceFactKey" LIKE 'SIM:%' AND "workReportId" IS NULL AND "qualityRecordId" IS NULL);
CREATE FUNCTION payroll_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'payroll append-only snapshot'; END $$;
CREATE TRIGGER payroll_rule_immutable BEFORE UPDATE OR DELETE ON "PayrollRuleVersion" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE TRIGGER payroll_config_immutable BEFORE UPDATE OR DELETE ON "PayrollStatutoryConfig" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE TRIGGER payroll_period_immutable BEFORE UPDATE OR DELETE ON "PayrollPeriod" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE TRIGGER payroll_source_immutable BEFORE UPDATE OR DELETE ON "PayrollSource" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE TRIGGER payroll_history_immutable BEFORE UPDATE OR DELETE ON "PayrollApprovalHistory" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE TRIGGER payroll_mutation_immutable BEFORE UPDATE OR DELETE ON "PayrollMutation" FOR EACH ROW EXECUTE FUNCTION payroll_immutable();
CREATE FUNCTION payroll_run_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'payroll run retained'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW.revision<>1 OR NEW.published THEN RAISE EXCEPTION 'payroll starts as draft'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "PayrollPeriod" p JOIN "PayrollRuleVersion" r ON r.id=NEW."ruleId" WHERE p.id=NEW."periodId" AND p."startsOn">=r."effectiveFrom" AND p."endsOn"<=r."effectiveTo") THEN RAISE EXCEPTION 'payroll rule outside period'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status IN ('SEALED','CANCELLED') OR NEW.revision<>OLD.revision+1 OR (NEW.id,NEW.code,NEW."periodId",NEW."ruleId",NEW."departmentId",NEW."createdById",NEW.mode) IS DISTINCT FROM (OLD.id,OLD.code,OLD."periodId",OLD."ruleId",OLD."departmentId",OLD."createdById",OLD.mode) THEN RAISE EXCEPTION 'payroll history frozen'; END IF;
 IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','CALCULATED','CANCELLED')) OR (OLD.status='CALCULATED' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('DRAFT','REVIEWED')) OR (OLD.status='REVIEWED' AND NEW.status IN ('DRAFT','APPROVED')) OR (OLD.status='APPROVED' AND NEW.status='SEALED')) THEN RAISE EXCEPTION 'illegal payroll transition'; END IF;
 IF NEW.status<>'DRAFT' AND NEW.status<>'CANCELLED' AND NEW."calculationHash" IS NULL THEN RAISE EXCEPTION 'calculation snapshot required'; END IF;
 IF NEW.status IN ('REVIEWED','APPROVED','SEALED') AND NEW."reviewedById" IS NULL OR NEW.status IN ('APPROVED','SEALED') AND NEW."approvedById" IS NULL OR NEW.status='SEALED' AND NEW."sealedById" IS NULL THEN RAISE EXCEPTION 'review evidence required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payroll_run_guard BEFORE INSERT OR UPDATE OR DELETE ON "PayrollRun" FOR EACH ROW EXECUTE FUNCTION payroll_run_guard();
CREATE FUNCTION payroll_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "PayrollLine"; r "PayrollRun";
BEGIN
 IF TG_TABLE_NAME='PayrollLine' THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'payroll line retained'; END IF;
  l:=NEW;
  IF TG_OP='UPDATE' AND (NEW."employeeId",NEW."runId",NEW."departmentId",NEW."assignmentId",NEW."employeeNoSnapshot",NEW."employeeNameSnapshot",NEW."departmentNameSnapshot") IS DISTINCT FROM (OLD."employeeId",OLD."runId",OLD."departmentId",OLD."assignmentId",OLD."employeeNoSnapshot",OLD."employeeNameSnapshot",OLD."departmentNameSnapshot") THEN RAISE EXCEPTION 'line identity frozen'; END IF;
 ELSE
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'component retained'; END IF;
  SELECT * INTO STRICT l FROM "PayrollLine" WHERE id=NEW."lineId";
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'amount') IS DISTINCT FROM (to_jsonb(OLD)-'amount') THEN RAISE EXCEPTION 'component inputs frozen'; END IF;
 END IF;
 SELECT * INTO STRICT r FROM "PayrollRun" WHERE id=l."runId" FOR UPDATE;
 IF r.status<>'DRAFT' OR l."departmentId"<>r."departmentId" THEN RAISE EXCEPTION 'payroll draft department required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER payroll_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "PayrollLine" FOR EACH ROW EXECUTE FUNCTION payroll_line_guard();
CREATE TRIGGER payroll_component_guard BEFORE INSERT OR UPDATE OR DELETE ON "PayrollComponent" FOR EACH ROW EXECUTE FUNCTION payroll_line_guard();
INSERT INTO "Permission" (code,name) VALUES ('payroll.review','复核薪资试算'),('payroll.seal','封存薪资试算'),('payroll.rule.write','维护薪资模拟规则版本'),('payroll.self','查看本人已发布模拟工资条') ON CONFLICT DO NOTHING;
-- Permission directory only, never grant to built-in roles or existing administrators.
