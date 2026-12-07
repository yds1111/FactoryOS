ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK(num_nonnulls("customerId","supplierId","productVersionId","contractVersionId","reportId","purchaseRequestId","purchaseOrderVersionId","purchaseQuoteId","deliveryId","salesReturnId","qualityRecordId","laborContractId")=1);
ALTER TABLE "EmploymentEvent" ADD CHECK(kind IN ('ONBOARD','REGULARIZE','TRANSFER','PROMOTION','EXIT') AND status IN ('DRAFT','SUBMITTED','APPROVED','APPLIED','BLOCKED','CANCELLED') AND revision>0 AND (status NOT IN ('APPROVED','APPLIED','BLOCKED') OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById") AND (status<>'APPLIED' OR "appliedAt" IS NOT NULL));
CREATE UNIQUE INDEX "EmploymentEvent_pending_employee" ON "EmploymentEvent"("employeeId") WHERE status IN ('DRAFT','SUBMITTED','APPROVED','BLOCKED');
ALTER TABLE "EmploymentAssignment" ADD CHECK("employmentStatus" IN ('PROBATION','REGULAR','ACTIVE','EXITED') AND length(trim(grade))>0);
ALTER TABLE "EmployeePrivateProfile" ADD CHECK(revision>0);
ALTER TABLE "LaborContract" ADD CHECK(status IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') AND kind IN ('FIXED','OPEN_ENDED') AND revision>0 AND "remindDays" BETWEEN 1 AND 180 AND (kind='FIXED' AND "endsOn" IS NOT NULL AND "endsOn">="startsOn" OR kind='OPEN_ENDED' AND "endsOn" IS NULL) AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById"));
ALTER TABLE "EmploymentHandover" ADD CHECK(kind IN ('TASK','OPERATION','DOCUMENT','CAPA','CHECKLIST') AND status IN ('OPEN','ASSIGNED','SUBMITTED','COMPLETED') AND revision>0 AND (kind='CHECKLIST' AND num_nonnulls("taskId","operationId","documentId","capaId")=0 OR kind<>'CHECKLIST' AND num_nonnulls("taskId","operationId","documentId","capaId")=1) AND (status='OPEN' OR "assigneeId" IS NOT NULL) AND (status<>'COMPLETED' OR "verifiedById" IS NOT NULL AND length(trim(evidence))>0));
CREATE FUNCTION personnel_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Personnel history is immutable'; END $$;
CREATE TRIGGER employment_assignment_history BEFORE UPDATE OR DELETE ON "EmploymentAssignment" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER personnel_audit_history BEFORE UPDATE OR DELETE ON "PersonnelAuditEvent" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER personnel_mutation_history BEFORE UPDATE OR DELETE ON "PersonnelMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE FUNCTION personnel_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Personnel source records cannot be deleted';END IF;
 IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Personnel revision conflict';END IF;
 IF OLD.status IN ('APPLIED','CANCELLED','COMPLETED') OR TG_TABLE_NAME='LaborContract' AND OLD.status='APPROVED' THEN RAISE EXCEPTION 'Personnel finalized history cannot change';END IF;
 IF TG_TABLE_NAME='EmploymentEvent' THEN
 IF to_jsonb(NEW)-ARRAY['status','revision','approvedById','appliedAt'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById','appliedAt'] THEN RAISE EXCEPTION 'Employment event snapshot immutable';END IF;
 IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status IN ('APPLIED','BLOCKED','CANCELLED')) OR (OLD.status='BLOCKED' AND NEW.status='CANCELLED')) THEN RAISE EXCEPTION 'Illegal employment transition';END IF;
 ELSIF TG_TABLE_NAME='LaborContract' THEN
 IF to_jsonb(NEW)-ARRAY['status','revision','approvedById'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById'] THEN RAISE EXCEPTION 'Contract submitted identity immutable';END IF;
 IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED'))) THEN RAISE EXCEPTION 'Illegal labor contract transition';END IF;
 ELSE
 IF to_jsonb(NEW)-ARRAY['status','revision','assigneeId','verifiedById','evidence'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','assigneeId','verifiedById','evidence'] THEN RAISE EXCEPTION 'Handover source identity immutable';END IF;
 IF NOT ((OLD.status='OPEN' AND NEW.status='ASSIGNED') OR (OLD.status='ASSIGNED' AND NEW.status='SUBMITTED') OR (OLD.status='SUBMITTED' AND NEW.status='COMPLETED')) THEN RAISE EXCEPTION 'Illegal handover transition';END IF;
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER employment_event_history BEFORE UPDATE OR DELETE ON "EmploymentEvent" FOR EACH ROW EXECUTE FUNCTION personnel_history_guard();
CREATE TRIGGER labor_contract_history BEFORE UPDATE OR DELETE ON "LaborContract" FOR EACH ROW EXECUTE FUNCTION personnel_history_guard();
CREATE TRIGGER employment_handover_history BEFORE UPDATE OR DELETE ON "EmploymentHandover" FOR EACH ROW EXECUTE FUNCTION personnel_history_guard();
CREATE FUNCTION employment_assignment_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "EmploymentEvent";
BEGIN SELECT * INTO e FROM "EmploymentEvent" WHERE id=NEW."eventId";
 IF e.status<>'APPLIED' OR e."employeeId"<>NEW."employeeId" OR e."targetDepartmentId"<>NEW."departmentId" OR e."targetPositionId" IS DISTINCT FROM NEW."positionId" OR e."effectiveOn"<>NEW."effectiveFrom" OR e.grade<>NEW.grade OR (e.kind='EXIT')<>(NEW."employmentStatus"='EXITED') THEN RAISE EXCEPTION 'Assignment must match applied approved event';END IF;RETURN NEW;
END $$;
CREATE TRIGGER employment_assignment_source BEFORE INSERT ON "EmploymentAssignment" FOR EACH ROW EXECUTE FUNCTION employment_assignment_check();
CREATE FUNCTION employment_applied_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "EmploymentEvent";emp "Employee";
BEGIN SELECT * INTO e FROM "EmploymentEvent" WHERE id=NEW.id;IF e.status<>'APPLIED' THEN RETURN NULL;END IF;
 SELECT * INTO emp FROM "Employee" WHERE id=e."employeeId";
 IF NOT EXISTS(SELECT 1 FROM "EmploymentAssignment" a WHERE a."eventId"=e.id) OR emp."departmentId"<>e."targetDepartmentId" OR emp."positionId" IS DISTINCT FROM e."targetPositionId" OR emp.active<>(e.kind<>'EXIT') THEN RAISE EXCEPTION 'Applied assignment and current employee mismatch';END IF;
 IF e.kind='EXIT' AND (EXISTS(SELECT 1 FROM "User" u WHERE u."employeeId"=emp.id AND u.enabled) OR EXISTS(SELECT 1 FROM "Session" s JOIN "User" u ON u.id=s."userId" WHERE u."employeeId"=emp.id)) THEN RAISE EXCEPTION 'Exited employee must lose account and sessions';END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER employment_applied_consistency AFTER UPDATE ON "EmploymentEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION employment_applied_check();
CREATE FUNCTION employee_assignment_projection_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF (NEW."departmentId",NEW."positionId",NEW.active) IS DISTINCT FROM (OLD."departmentId",OLD."positionId",OLD.active) AND EXISTS(SELECT 1 FROM "EmploymentAssignment" WHERE "employeeId"=NEW.id) AND NOT EXISTS(SELECT 1 FROM "EmploymentAssignment" a JOIN "EmploymentEvent" e ON e.id=a."eventId" WHERE a."employeeId"=NEW.id AND e.status='APPLIED' AND a."departmentId"=NEW."departmentId" AND a."positionId" IS NOT DISTINCT FROM NEW."positionId" AND NEW.active=(a."employmentStatus"<>'EXITED') AND a."effectiveFrom"=(SELECT max("effectiveFrom") FROM "EmploymentAssignment" WHERE "employeeId"=NEW.id)) THEN RAISE EXCEPTION 'Managed employee changes require approved effective employment event';END IF;RETURN NEW;END $$;
CREATE TRIGGER employee_assignment_projection BEFORE UPDATE ON "Employee" FOR EACH ROW EXECUTE FUNCTION employee_assignment_projection_guard();
CREATE FUNCTION labor_contract_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."previousContractId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "LaborContract" c WHERE c.id=NEW."previousContractId" AND c."employeeId"=NEW."employeeId" AND c.status='APPROVED' AND c."endsOn"<NEW."startsOn") THEN RAISE EXCEPTION 'Renewal must retain previous employee contract';END IF;
 IF NEW.status='APPROVED' THEN
 IF EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."approvedById" AND u."employeeId"=NEW."employeeId") OR NOT EXISTS(SELECT 1 FROM "Attachment" WHERE "laborContractId"=NEW.id) OR EXISTS(SELECT 1 FROM "LaborContract" c WHERE c.id<>NEW.id AND c."employeeId"=NEW."employeeId" AND c.status='APPROVED' AND daterange(c."startsOn",c."endsOn",'[]')&&daterange(NEW."startsOn",NEW."endsOn",'[]')) THEN RAISE EXCEPTION 'Contract evidence, independent review or dates invalid';END IF;
 END IF;RETURN NEW;END $$;
CREATE TRIGGER labor_contract_consistency BEFORE INSERT OR UPDATE ON "LaborContract" FOR EACH ROW EXECUTE FUNCTION labor_contract_check();
CREATE FUNCTION labor_contract_file_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF TG_OP='UPDATE' OR TG_OP='DELETE' THEN IF OLD."laborContractId" IS NOT NULL THEN RAISE EXCEPTION 'Labor contract files cannot be overwritten';END IF;END IF;IF TG_OP<>'DELETE' THEN IF NEW."laborContractId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "LaborContract" c WHERE c.id=NEW."laborContractId" AND c.status='DRAFT') THEN RAISE EXCEPTION 'Contract files fixed before submission';END IF;RETURN NEW;END IF;RETURN OLD;END $$;
CREATE TRIGGER labor_contract_attachment_guard BEFORE INSERT OR UPDATE OR DELETE ON "Attachment" FOR EACH ROW EXECUTE FUNCTION labor_contract_file_guard();
INSERT INTO "Permission"(code,name) VALUES('personnel.self','查看本人任职、合同摘要和交接') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'personnel.self','SELF'::"DataScope" FROM "Role" WHERE "builtIn" AND code IN ('ADMIN','BOSS','SUPERVISOR','EMPLOYEE','PURCHASE','WAREHOUSE','FINANCE','QUALITY') ON CONFLICT DO NOTHING;

INSERT INTO "Permission"(code,name) VALUES('hr.read','查看授权人事任职与事件') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.write','编制入转调离与交接') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.approve','独立审核人事事件') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.contract.read','查看劳动合同') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.contract.write','编制劳动合同及续签') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.contract.approve','独立审核劳动合同') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.contract.download','下载劳动合同附件') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.private.export','导出授权人事私密资料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.bank.write','维护员工银行资料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.bank.export','导出员工银行资料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.private.read','查看人事私密资料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.private.write','维护人事私密资料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES('hr.bank.read','查看员工银行资料') ON CONFLICT DO NOTHING;