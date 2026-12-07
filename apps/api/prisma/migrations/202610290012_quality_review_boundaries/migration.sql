CREATE OR REPLACE FUNCTION quality_capa_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE submitter text;
BEGIN
 IF NOT ((OLD.status='OPEN' AND NEW.status='IN_PROGRESS') OR (OLD.status='IN_PROGRESS' AND NEW.status='SUBMITTED') OR (OLD.status='SUBMITTED' AND NEW.status IN ('IN_PROGRESS','CLOSED'))) THEN RAISE EXCEPTION 'Invalid CAPA transition'; END IF;
 IF (NEW."recordId",NEW."departmentId",NEW."createdById",NEW."assigneeId",NEW.kind,NEW."dueDate",NEW."rootCause",NEW."actionPlan") IS DISTINCT FROM (OLD."recordId",OLD."departmentId",OLD."createdById",OLD."assigneeId",OLD.kind,OLD."dueDate",OLD."rootCause",OLD."actionPlan") THEN RAISE EXCEPTION 'CAPA assignment snapshot cannot change'; END IF;
 IF NEW.status='CLOSED' THEN
 SELECT "actorId" INTO submitter FROM "QualityEvent" WHERE "sourceId"=NEW.id AND "eventType"='capa.submit' ORDER BY revision DESC LIMIT 1;
 IF NEW."verifiedById"=NEW."createdById" OR NEW."verifiedById"=submitter OR EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."verifiedById" AND u."employeeId"=NEW."assigneeId") THEN RAISE EXCEPTION 'CAPA requires independent effectiveness verification'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE FUNCTION quality_native_source_ready() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "QualityRecord"; x "QualityDispositionAction"; customer_owned boolean;
BEGIN
 SELECT * INTO x FROM "QualityDispositionAction" WHERE id=NEW.id;SELECT * INTO r FROM "QualityRecord" WHERE id=x."recordId";
 IF r."incomingInspectionId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "Inspection" i WHERE i.id=r."incomingInspectionId" AND i.status='POSTED') OR r."productionInspectionId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "ProductionInspection" i WHERE i.id=r."productionInspectionId" AND i.status='RELEASED') OR r."outsourceReceiptId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "OutsourceReceipt" i WHERE i.id=r."outsourceReceiptId" AND i.status='POSTED') OR r."originActionId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "QualityDispositionAction" i WHERE i.id=r."originActionId" AND i.status='POSTED' AND i.kind='REWORK') THEN RAISE EXCEPTION 'Original native stock disposition must complete first'; END IF;
 IF x.status IN ('APPROVED','POSTED') THEN
 SELECT o.kind='CUSTOMER' INTO customer_owned FROM "StockBalance" b JOIN "Lot" l ON l.id=b."lotId" JOIN "StockOwner" o ON o.id=l."ownerId" WHERE b.id=x."balanceId";
 IF (x.kind='CONCESSION' OR x.kind='SCRAP' AND customer_owned) AND NOT EXISTS(SELECT 1 FROM "Attachment" f WHERE f."qualityRecordId"=r.id) THEN RAISE EXCEPTION 'Consent attachment required before customer stock disposition'; END IF;
 IF x.kind='CONCESSION' AND NOT EXISTS(SELECT 1 FROM "UserRole" ur JOIN "Role" ro ON ro.id=ur."roleId" JOIN "RolePermission" rp ON rp."roleId"=ro.id JOIN "User" u ON u.id=ur."userId" JOIN "Employee" e ON e.id=u."employeeId" WHERE ur."userId"=x."approvedById" AND u.enabled AND e.active AND rp."permissionCode"='quality.concession' AND (coalesce(rp."scopeOverride",ro.scope)='ALL' OR coalesce(rp."scopeOverride",ro.scope)='DEPARTMENT' AND e."departmentId"=r."departmentId")) THEN RAISE EXCEPTION 'Explicit scoped concession authority required'; END IF;
 END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quality_native_source_ready_guard AFTER INSERT OR UPDATE ON "QualityDispositionAction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_native_source_ready();
CREATE FUNCTION quality_reinspection_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE x "QualityDispositionAction"; r "QualityRecord"; q numeric;
BEGIN SELECT * INTO x FROM "QualityDispositionAction" WHERE id=NEW.id;IF x.status<>'POSTED' OR x.kind<>'RELEASE' THEN RETURN NULL;END IF;SELECT * INTO r FROM "QualityRecord" WHERE id=x."recordId";
 SELECT coalesce(sum(l.quantity),0) INTO q FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=x."inventoryId" AND b.quality='RELEASED';IF q<>r."acceptedQuantity" THEN RAISE EXCEPTION 'Reinspection accepted allocation mismatch'; END IF;
 SELECT coalesce(sum(l.quantity),0) INTO q FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=x."inventoryId" AND b.quality='REJECTED';IF q<>r."rejectedQuantity" THEN RAISE EXCEPTION 'Reinspection rejected allocation mismatch'; END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quality_reinspection_exact_guard AFTER INSERT OR UPDATE ON "QualityDispositionAction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_reinspection_allocation();

CREATE OR REPLACE FUNCTION quality_record_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "QualityRecord"; s "InspectionSpec"; p "QualityStandardProfile"; pv text; dept text; lot text; good numeric; bad numeric; st text; source_date date; oprev int; failures int; defects int; critical boolean; expected text;
BEGIN SELECT * INTO r FROM "QualityRecord" WHERE id=NEW.id; SELECT * INTO s FROM "InspectionSpec" WHERE id=r."specId"; SELECT * INTO p FROM "QualityStandardProfile" WHERE "specId"=s.id;
 IF s.status<>'APPROVED' OR p.status<>'APPROVED' OR NOT r.stage=ANY(p.stages) OR r.method<>p.method OR r."businessDate"<s."effectiveOn" OR r.method='SAMPLE' AND r."sampleQuantity"<>least(r."inspectedQuantity",p."sampleSize") THEN RAISE EXCEPTION 'Quality standard snapshot mismatch'; END IF;
 IF r."incomingInspectionId" IS NOT NULL THEN SELECT l."productVersionId",i."departmentId",rl."lotId",i."acceptedQuantity",i."rejectedQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "Inspection" i JOIN "ReceiptLine" rl ON rl.id=i."receiptLineId" JOIN "Lot" l ON l.id=rl."lotId" JOIN "Receipt" rc ON rc.id=rl."receiptId" WHERE i.id=r."incomingInspectionId" AND i."specId"=r."specId";st='INCOMING';
 ELSIF r."productionInspectionId" IS NOT NULL THEN SELECT e."productVersionId",rc."departmentId",rc."lotId",i."goodQuantity",i."badQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "ProductionInspection" i JOIN "ProductionReceipt" rc ON rc.id=i."receiptId" JOIN "ProductionExecution" e ON e.id=rc."executionId" WHERE i.id=r."productionInspectionId";st='FINISHED';
 ELSIF r."outsourceReceiptId" IS NOT NULL THEN SELECT o."productVersionId",o."departmentId",b."lotId",rc."goodQuantity",rc."badQuantity"+rc."reworkQuantity"+rc."scrapQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "OutsourceReceipt" rc JOIN "OutsourceIssue" x ON x.id=rc."issueId" JOIN "OutsourceOrder" o ON o.id=x."orderId" JOIN "StockBalance" b ON b.id=x."balanceId" WHERE rc.id=r."outsourceReceiptId";st='OUTSOURCE';
 ELSIF r."operationId" IS NOT NULL THEN SELECT e."productVersionId",e."departmentId",o."goodQuantity",o."reworkPending"+o."scrapQuantity",w."startDate",o.revision INTO pv,dept,good,bad,source_date,oprev FROM "WorkOrderOperation" o JOIN "ProductionExecution" e ON e.id=o."executionId" JOIN "BusinessDocument" w ON w.id=e."workOrderId" WHERE o.id=r."operationId";st='PROCESS';IF r."sourceRevision"<>oprev THEN RAISE EXCEPTION 'Operation changed since inspection'; END IF;
 ELSE SELECT rr."productVersionId",rr."departmentId",b."lotId",r."acceptedQuantity",r."rejectedQuantity",d."businessDate",rr.stage INTO pv,dept,lot,good,bad,source_date,st FROM "QualityDispositionAction" d JOIN "QualityRecord" rr ON rr.id=d."recordId" JOIN "StockBalance" b ON b.id=d."balanceId" WHERE d.id=r."originActionId" AND d.kind='REWORK' AND d.status='POSTED' AND d.quantity=r."inspectedQuantity";
 END IF;
 IF pv IS NULL OR pv<>r."productVersionId" OR s."productVersionId"<>pv OR s."departmentId"<>dept OR r."departmentId"<>dept OR r."lotId" IS DISTINCT FROM lot OR (st<>'PROCESS' AND (r."acceptedQuantity"<>good OR r."rejectedQuantity"<>bad)) OR (st='PROCESS' AND (r."inspectedQuantity"<>good+bad OR r."acceptedQuantity">good)) OR r.stage<>st OR r."businessDate"<source_date THEN RAISE EXCEPTION 'Quality source quantities or ownership mismatch'; END IF;
 IF lot IS NOT NULL AND EXISTS(SELECT 1 FROM "Lot" l WHERE l.id=lot AND (r."sampleQuantity"<>round(r."sampleQuantity",l."quantityScale") OR good<>round(good,l."quantityScale") OR bad<>round(bad,l."quantityScale"))) THEN RAISE EXCEPTION 'Quality unit precision mismatch'; END IF;
 IF (SELECT count(*) FROM "QualityCheckResult" WHERE "recordId"=r.id)<>jsonb_array_length(s.checks) OR EXISTS(SELECT 1 FROM "QualityCheckResult" cr WHERE cr."recordId"=r.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.checks) c WHERE c->>'code'=cr."checkCode")) OR EXISTS(SELECT 1 FROM "QualityFinding" f JOIN "DefectCategory" c ON c.id=f."categoryId" WHERE f."recordId"=r.id AND c."departmentId"<>dept) THEN RAISE EXCEPTION 'Quality results or defect scope mismatch'; END IF;
 SELECT count(*) INTO failures FROM "QualityCheckResult" WHERE "recordId"=r.id AND NOT passed;SELECT coalesce(sum(f.occurrences),0),coalesce(bool_or(c.severity='CRITICAL'),false) INTO defects,critical FROM "QualityFinding" f JOIN "DefectCategory" c ON c.id=f."categoryId" WHERE f."recordId"=r.id;expected=CASE WHEN failures>0 OR critical OR defects>p."acceptanceNumber" THEN 'FAIL' ELSE 'PASS' END;
 IF r.verdict<>expected OR expected='FAIL' AND r."rejectedQuantity"=0 THEN RAISE EXCEPTION 'Quality verdict mismatch'; END IF;RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION quality_gate(stage_name text,source_id text,pv text,source_created timestamptz,source_revision int DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE record_id text; approved boolean; governed boolean; verdict text;
BEGIN SELECT id,status='APPROVED',q.verdict INTO record_id,approved,verdict FROM "QualityRecord" q WHERE (stage_name='INCOMING' AND "incomingInspectionId"=source_id) OR (stage_name='FINISHED' AND "productionInspectionId"=source_id) OR (stage_name='OUTSOURCE' AND "outsourceReceiptId"=source_id) OR (stage_name='PROCESS' AND "operationId"=source_id AND "sourceRevision"=source_revision) ORDER BY "createdAt" DESC LIMIT 1;
 SELECT EXISTS(SELECT 1 FROM "QualityStandardProfile" p JOIN "InspectionSpec" s ON s.id=p."specId" WHERE p.status='APPROVED' AND s.status='APPROVED' AND s."productVersionId"=pv AND stage_name=ANY(p.stages) AND p."createdAt"<=source_created) INTO governed;
 IF (record_id IS NOT NULL OR governed) AND approved IS DISTINCT FROM true OR stage_name='PROCESS' AND verdict='FAIL' THEN RAISE EXCEPTION 'Unified quality review/pass required before native release'; END IF; END $$;
