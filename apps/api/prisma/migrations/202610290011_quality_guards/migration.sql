ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK(num_nonnulls("customerId","supplierId","productVersionId","contractVersionId","reportId","purchaseRequestId","purchaseOrderVersionId","purchaseQuoteId","deliveryId","salesReturnId","qualityRecordId")=1);
ALTER TABLE "QualityStandardProfile" ADD CHECK(status IN ('DRAFT','APPROVED') AND method IN ('FULL','SAMPLE') AND "sampleSize">=0 AND (method<>'SAMPLE' OR "sampleSize">0) AND "acceptanceNumber">=0 AND cardinality(stages)>0 AND stages<@ARRAY['INCOMING','PROCESS','FINISHED','OUTSOURCE']::text[] AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById") AND revision>0);
ALTER TABLE "DefectCategory" ADD CHECK(severity IN ('CRITICAL','MAJOR','MINOR') AND length(trim(code))>0 AND length(trim(name))>0);
ALTER TABLE "QualityRecord" ADD CHECK(stage IN ('INCOMING','PROCESS','FINISHED','OUTSOURCE') AND status IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND method IN ('FULL','SAMPLE') AND verdict IN ('PASS','FAIL') AND "inspectedQuantity">0 AND "sampleQuantity">0 AND "sampleQuantity"<="inspectedQuantity" AND "acceptedQuantity">=0 AND "rejectedQuantity">=0 AND "acceptedQuantity"+"rejectedQuantity"="inspectedQuantity" AND (method<>'FULL' OR "sampleQuantity"="inspectedQuantity") AND num_nonnulls("incomingInspectionId","productionInspectionId","outsourceReceiptId","operationId","originActionId")=1 AND revision>0 AND "sourceRevision">0 AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById"<>"lastEditedById" AND "approvedAt" IS NOT NULL));
ALTER TABLE "QualityFinding" ADD CHECK(occurrences>0 AND occurrences<=100000);
ALTER TABLE "QualityDispositionAction" ADD CHECK(kind IN ('REWORK','CONCESSION','SCRAP','RELEASE') AND quantity>0 AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND (kind<>'CONCESSION' OR length(trim("consentReference"))>0) AND (status NOT IN ('APPROVED','POSTED') OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById") AND (status<>'POSTED' OR "inventoryId" IS NOT NULL));
CREATE UNIQUE INDEX "QualityDisposition_one_release" ON "QualityDispositionAction"("recordId") WHERE kind='RELEASE' AND status<>'CANCELLED';
ALTER TABLE "CorrectiveAction" ADD CHECK(kind IN ('CORRECTIVE','PREVENTIVE') AND status IN ('OPEN','IN_PROGRESS','SUBMITTED','CLOSED') AND revision>0 AND (status<>'CLOSED' OR "verifiedById" IS NOT NULL AND "verifiedById"<>"createdById" AND length(trim(verification))>0));

CREATE FUNCTION quality_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Quality history is immutable'; END $$;
CREATE TRIGGER quality_event_immutable BEFORE UPDATE OR DELETE ON "QualityEvent" FOR EACH ROW EXECUTE FUNCTION quality_immutable();
CREATE TRIGGER quality_submission_immutable BEFORE UPDATE OR DELETE ON "QualitySubmission" FOR EACH ROW EXECUTE FUNCTION quality_immutable();
CREATE TRIGGER quality_mutation_immutable BEFORE UPDATE OR DELETE ON "QualityMutation" FOR EACH ROW EXECUTE FUNCTION quality_immutable();
CREATE TRIGGER quality_defect_category_immutable BEFORE UPDATE OR DELETE ON "DefectCategory" FOR EACH ROW EXECUTE FUNCTION quality_immutable();
CREATE FUNCTION quality_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Quality records cannot be deleted'; END IF;
 IF OLD.status IN ('APPROVED','POSTED','CLOSED','CANCELLED') AND NOT (TG_TABLE_NAME='QualityDispositionAction' AND OLD.status='APPROVED') THEN RAISE EXCEPTION 'Approved quality history cannot be overwritten'; END IF;
 IF TG_TABLE_NAME='QualityDispositionAction' AND to_jsonb(NEW)-ARRAY['status','revision','approvedById','inventoryId'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById','inventoryId'] THEN RAISE EXCEPTION 'Quality disposition identity cannot change'; END IF;
 IF TG_TABLE_NAME='QualityRecord' THEN IF ((NEW."incomingInspectionId",NEW."productionInspectionId",NEW."outsourceReceiptId",NEW."operationId",NEW."originActionId",NEW."createdById") IS DISTINCT FROM (OLD."incomingInspectionId",OLD."productionInspectionId",OLD."outsourceReceiptId",OLD."operationId",OLD."originActionId",OLD."createdById")) THEN RAISE EXCEPTION 'Quality source identity cannot change'; END IF; END IF;
 IF TG_TABLE_NAME='QualityRecord' AND OLD.status='SUBMITTED' AND to_jsonb(NEW)-ARRAY['status','revision','approvedById','approvedAt','reviewNote'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById','approvedAt','reviewNote'] THEN RAISE EXCEPTION 'Submitted quality snapshot cannot change'; END IF;
 IF NEW.revision<>OLD.revision+1 AND NOT (TG_TABLE_NAME='QualityDispositionAction' AND NEW.revision=OLD.revision AND to_jsonb(NEW)-'inventoryId'=to_jsonb(OLD)-'inventoryId') THEN RAISE EXCEPTION 'Quality revision conflict'; END IF;
 IF TG_TABLE_NAME='QualityRecord' AND NOT ((OLD.status IN ('DRAFT','RETURNED') AND NEW.status IN ('DRAFT','SUBMITTED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','RETURNED'))) THEN RAISE EXCEPTION 'Invalid quality record transition'; END IF;
 IF TG_TABLE_NAME='QualityDispositionAction' AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status IN ('APPROVED','POSTED'))) THEN RAISE EXCEPTION 'Invalid quality disposition transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quality_record_history BEFORE UPDATE OR DELETE ON "QualityRecord" FOR EACH ROW EXECUTE FUNCTION quality_history_guard();
CREATE TRIGGER quality_profile_history BEFORE UPDATE OR DELETE ON "QualityStandardProfile" FOR EACH ROW EXECUTE FUNCTION quality_history_guard();
CREATE TRIGGER quality_disposition_history BEFORE UPDATE OR DELETE ON "QualityDispositionAction" FOR EACH ROW EXECUTE FUNCTION quality_history_guard();
CREATE TRIGGER quality_capa_history BEFORE UPDATE OR DELETE ON "CorrectiveAction" FOR EACH ROW EXECUTE FUNCTION quality_history_guard();
CREATE FUNCTION quality_child_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "QualityRecord";
BEGIN SELECT * INTO r FROM "QualityRecord" WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD."recordId" ELSE NEW."recordId" END;
 IF r.status NOT IN ('DRAFT','RETURNED') THEN RAISE EXCEPTION 'Quality submitted details cannot change'; END IF; IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER quality_results_history BEFORE INSERT OR UPDATE OR DELETE ON "QualityCheckResult" FOR EACH ROW EXECUTE FUNCTION quality_child_guard();
CREATE TRIGGER quality_findings_history BEFORE INSERT OR UPDATE OR DELETE ON "QualityFinding" FOR EACH ROW EXECUTE FUNCTION quality_child_guard();

CREATE FUNCTION quality_record_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "QualityRecord"; s "InspectionSpec"; p "QualityStandardProfile"; pv text; dept text; lot text; good numeric; bad numeric; st text; source_date date; oprev int; failures int; defects int; critical boolean; expected text;
BEGIN SELECT * INTO r FROM "QualityRecord" WHERE id=NEW.id; SELECT * INTO s FROM "InspectionSpec" WHERE id=r."specId"; SELECT * INTO p FROM "QualityStandardProfile" WHERE "specId"=s.id;
 IF s.status<>'APPROVED' OR p.status<>'APPROVED' OR NOT r.stage=ANY(p.stages) OR r.method<>p.method OR r."businessDate"<s."effectiveOn" OR r.method='SAMPLE' AND r."sampleQuantity"<>least(r."inspectedQuantity",p."sampleSize") THEN RAISE EXCEPTION 'Quality standard snapshot mismatch'; END IF;
 IF r."incomingInspectionId" IS NOT NULL THEN SELECT l."productVersionId",i."departmentId",rl."lotId",i."acceptedQuantity",i."rejectedQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "Inspection" i JOIN "ReceiptLine" rl ON rl.id=i."receiptLineId" JOIN "Lot" l ON l.id=rl."lotId" JOIN "Receipt" rc ON rc.id=rl."receiptId" WHERE i.id=r."incomingInspectionId" AND i."specId"=r."specId";st='INCOMING';
 ELSIF r."productionInspectionId" IS NOT NULL THEN SELECT e."productVersionId",rc."departmentId",rc."lotId",i."goodQuantity",i."badQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "ProductionInspection" i JOIN "ProductionReceipt" rc ON rc.id=i."receiptId" JOIN "ProductionExecution" e ON e.id=rc."executionId" WHERE i.id=r."productionInspectionId";st='FINISHED';
 ELSIF r."outsourceReceiptId" IS NOT NULL THEN SELECT o."productVersionId",o."departmentId",b."lotId",rc."goodQuantity",rc."badQuantity"+rc."reworkQuantity"+rc."scrapQuantity",rc."businessDate" INTO pv,dept,lot,good,bad,source_date FROM "OutsourceReceipt" rc JOIN "OutsourceIssue" x ON x.id=rc."issueId" JOIN "OutsourceOrder" o ON o.id=x."orderId" JOIN "StockBalance" b ON b.id=x."balanceId" WHERE rc.id=r."outsourceReceiptId";st='OUTSOURCE';
 ELSIF r."operationId" IS NOT NULL THEN SELECT e."productVersionId",e."departmentId",o."goodQuantity",o."reworkPending"+o."scrapQuantity",w."startDate",o.revision INTO pv,dept,good,bad,source_date,oprev FROM "WorkOrderOperation" o JOIN "ProductionExecution" e ON e.id=o."executionId" JOIN "BusinessDocument" w ON w.id=e."workOrderId" WHERE o.id=r."operationId";st='PROCESS';IF r."sourceRevision"<>oprev THEN RAISE EXCEPTION 'Operation changed since inspection'; END IF;
 ELSE SELECT rr."productVersionId",rr."departmentId",b."lotId",r."acceptedQuantity",r."rejectedQuantity",d."businessDate",rr.stage INTO pv,dept,lot,good,bad,source_date,st FROM "QualityDispositionAction" d JOIN "QualityRecord" rr ON rr.id=d."recordId" JOIN "StockBalance" b ON b.id=d."balanceId" WHERE d.id=r."originActionId" AND d.kind='REWORK' AND d.status='POSTED' AND d.quantity=r."inspectedQuantity";
 END IF;
 IF pv IS NULL OR pv<>r."productVersionId" OR s."productVersionId"<>pv OR s."departmentId"<>dept OR r."departmentId"<>dept OR r."lotId" IS DISTINCT FROM lot OR r."acceptedQuantity"<>good OR r."rejectedQuantity"<>bad OR r.stage<>st OR r."businessDate"<source_date THEN RAISE EXCEPTION 'Quality source quantities or ownership mismatch'; END IF;
 IF lot IS NOT NULL AND EXISTS(SELECT 1 FROM "Lot" l WHERE l.id=lot AND (r."sampleQuantity"<>round(r."sampleQuantity",l."quantityScale") OR good<>round(good,l."quantityScale") OR bad<>round(bad,l."quantityScale"))) THEN RAISE EXCEPTION 'Quality unit precision mismatch'; END IF;
 IF (SELECT count(*) FROM "QualityCheckResult" WHERE "recordId"=r.id)<>jsonb_array_length(s.checks) OR EXISTS(SELECT 1 FROM "QualityCheckResult" cr WHERE cr."recordId"=r.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(s.checks) c WHERE c->>'code'=cr."checkCode")) OR EXISTS(SELECT 1 FROM "QualityFinding" f JOIN "DefectCategory" c ON c.id=f."categoryId" WHERE f."recordId"=r.id AND c."departmentId"<>dept) THEN RAISE EXCEPTION 'Quality results or defect scope mismatch'; END IF;
 SELECT count(*) INTO failures FROM "QualityCheckResult" WHERE "recordId"=r.id AND NOT passed;SELECT coalesce(sum(f.occurrences),0),coalesce(bool_or(c.severity='CRITICAL'),false) INTO defects,critical FROM "QualityFinding" f JOIN "DefectCategory" c ON c.id=f."categoryId" WHERE f."recordId"=r.id;expected=CASE WHEN failures>0 OR critical OR defects>p."acceptanceNumber" THEN 'FAIL' ELSE 'PASS' END;
 IF r.verdict<>expected OR expected='FAIL' AND r."rejectedQuantity"=0 THEN RAISE EXCEPTION 'Quality verdict mismatch'; END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quality_record_consistency AFTER INSERT OR UPDATE ON "QualityRecord" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_record_check();

CREATE FUNCTION quality_gate(stage_name text,source_id text,pv text,source_created timestamptz,source_revision int DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE record_id text; approved boolean; governed boolean;
BEGIN SELECT id,status='APPROVED' INTO record_id,approved FROM "QualityRecord" WHERE (stage_name='INCOMING' AND "incomingInspectionId"=source_id) OR (stage_name='FINISHED' AND "productionInspectionId"=source_id) OR (stage_name='OUTSOURCE' AND "outsourceReceiptId"=source_id) OR (stage_name='PROCESS' AND "operationId"=source_id AND "sourceRevision"=source_revision) ORDER BY "createdAt" DESC LIMIT 1;
 SELECT EXISTS(SELECT 1 FROM "QualityStandardProfile" p JOIN "InspectionSpec" s ON s.id=p."specId" WHERE p.status='APPROVED' AND s.status='APPROVED' AND s."productVersionId"=pv AND stage_name=ANY(p.stages) AND p."createdAt"<=source_created) INTO governed;
 IF (record_id IS NOT NULL OR governed) AND approved IS DISTINCT FROM true THEN RAISE EXCEPTION 'Unified quality review required before native release'; END IF;
END $$;
CREATE FUNCTION quality_native_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pv text; source_id text; source_time timestamptz;
BEGIN
 IF TG_TABLE_NAME='QualityDisposition' THEN SELECT l."productVersionId",i.id,i."createdAt" INTO pv,source_id,source_time FROM "Inspection" i JOIN "ReceiptLine" rl ON rl.id=i."receiptLineId" JOIN "Lot" l ON l.id=rl."lotId" WHERE i.id=NEW."inspectionId";PERFORM quality_gate('INCOMING',source_id,pv,source_time);
 ELSIF TG_TABLE_NAME='ProductionInspection' THEN IF NEW.status IN ('APPROVED','RELEASED') THEN SELECT e."productVersionId" INTO pv FROM "ProductionReceipt" r JOIN "ProductionExecution" e ON e.id=r."executionId" WHERE r.id=NEW."receiptId";PERFORM quality_gate('FINISHED',NEW.id,pv,NEW."createdAt");END IF;
 ELSIF TG_TABLE_NAME='OutsourceReceipt' THEN IF NEW.status IN ('APPROVED','POSTED') AND NEW."goodQuantity"+NEW."badQuantity"+NEW."scrapQuantity"+NEW."reworkQuantity">0 THEN SELECT o."productVersionId" INTO pv FROM "OutsourceIssue" x JOIN "OutsourceOrder" o ON o.id=x."orderId" WHERE x.id=NEW."issueId";PERFORM quality_gate('OUTSOURCE',NEW.id,pv,NEW."createdAt");END IF;
 ELSIF TG_TABLE_NAME='WorkOrderOperation' THEN IF OLD.status<>'COMPLETED' AND NEW.status='COMPLETED' AND OLD."firstPassQuantity">0 THEN SELECT e."productVersionId",e."createdAt" INTO pv,source_time FROM "ProductionExecution" e WHERE e.id=NEW."executionId";PERFORM quality_gate('PROCESS',NEW.id,pv,source_time,OLD.revision);END IF;
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER quality_incoming_release_gate BEFORE INSERT ON "QualityDisposition" FOR EACH ROW EXECUTE FUNCTION quality_native_gate();
CREATE TRIGGER quality_finished_release_gate BEFORE UPDATE ON "ProductionInspection" FOR EACH ROW EXECUTE FUNCTION quality_native_gate();
CREATE TRIGGER quality_external_release_gate BEFORE UPDATE ON "OutsourceReceipt" FOR EACH ROW EXECUTE FUNCTION quality_native_gate();
CREATE TRIGGER quality_process_gate BEFORE UPDATE ON "WorkOrderOperation" FOR EACH ROW EXECUTE FUNCTION quality_native_gate();

CREATE FUNCTION quality_disposition_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE x "QualityDispositionAction"; r "QualityRecord"; b "StockBalance"; l "Lot"; d "InventoryDocument"; ln "InventoryLine"; dest "StockBalance"; used numeric; quantity_sum numeric;
BEGIN SELECT * INTO x FROM "QualityDispositionAction" WHERE id=NEW.id;SELECT * INTO r FROM "QualityRecord" WHERE id=x."recordId";SELECT * INTO b FROM "StockBalance" WHERE id=x."balanceId";SELECT * INTO l FROM "Lot" WHERE id=b."lotId";
 IF r.status<>'APPROVED' OR r."lotId" IS DISTINCT FROM b."lotId" OR x.quantity<>round(x.quantity,l."quantityScale") OR x."businessDate"<r."businessDate" OR NOT EXISTS(SELECT 1 FROM "Location" loc JOIN "Warehouse" w ON w.id=loc."warehouseId" WHERE loc.id=b."locationId" AND w."departmentId"=r."departmentId") THEN RAISE EXCEPTION 'Quality disposition source mismatch'; END IF;
 IF x.kind='RELEASE' THEN IF r."originActionId" IS NULL OR b.quality<>'PENDING' OR x.quantity<>r."inspectedQuantity" THEN RAISE EXCEPTION 'Quality reinspection release mismatch'; END IF;
 ELSE IF b.quality<>'REJECTED' THEN RAISE EXCEPTION 'Only rejected quantities may be dispositioned'; END IF;SELECT coalesce(sum(quantity),0) INTO used FROM "QualityDispositionAction" WHERE "recordId"=r.id AND kind<>'RELEASE' AND status<>'CANCELLED';IF used>r."rejectedQuantity" THEN RAISE EXCEPTION 'Quality disposition exceeds rejected quantity'; END IF;END IF;
 IF x.kind='CONCESSION' OR x.kind='SCRAP' AND EXISTS(SELECT 1 FROM "StockOwner" o WHERE o.id=l."ownerId" AND o.kind='CUSTOMER') THEN IF coalesce(length(trim(x."consentReference")),0)=0 THEN RAISE EXCEPTION 'Customer/concession consent evidence is required'; END IF;END IF;
 IF x.kind='CONCESSION' AND x.status IN ('APPROVED','POSTED') AND NOT EXISTS(SELECT 1 FROM "Attachment" f WHERE f."qualityRecordId"=r.id) THEN RAISE EXCEPTION 'Concession evidence attachment required'; END IF;
 IF x.status='POSTED' THEN SELECT * INTO d FROM "InventoryDocument" WHERE id=x."inventoryId";IF d.id IS NULL OR d.status<>'POSTED' OR d."sourceFactKey"<>'quality:'||x.id OR d."departmentId"<>r."departmentId" OR d."businessDate"<>x."businessDate" OR d."periodId"<>x."periodId" OR d."createdById"<>x."createdById" OR d."approvedById"<>x."approvedById" OR d.kind<>(CASE WHEN x.kind='SCRAP' THEN 'SCRAP' ELSE 'QUALITY' END) THEN RAISE EXCEPTION 'Quality inventory linkage mismatch'; END IF;
 SELECT coalesce(sum(quantity),0) INTO quantity_sum FROM "InventoryLine" WHERE "documentId"=d.id;IF quantity_sum<>x.quantity THEN RAISE EXCEPTION 'Quality inventory quantity mismatch'; END IF;
 FOR ln IN SELECT * FROM "InventoryLine" WHERE "documentId"=d.id LOOP
 IF ln."fromBalanceId"<>b.id THEN RAISE EXCEPTION 'Quality stock origin mismatch'; END IF;
 IF x.kind<>'SCRAP' THEN SELECT * INTO dest FROM "StockBalance" WHERE id=ln."toBalanceId";IF x.kind='RELEASE' THEN IF dest.quality NOT IN ('RELEASED','REJECTED') OR ln.quantity<>(CASE WHEN dest.quality='RELEASED' THEN r."acceptedQuantity" ELSE r."rejectedQuantity" END) THEN RAISE EXCEPTION 'Reinspection exact allocation mismatch'; END IF;ELSIF dest.quality<>(CASE WHEN x.kind='REWORK' THEN 'PENDING' ELSE 'RELEASED' END) THEN RAISE EXCEPTION 'Quality destination mismatch';END IF;END IF;END LOOP;
 END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER quality_disposition_consistency AFTER INSERT OR UPDATE ON "QualityDispositionAction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_disposition_check();
CREATE FUNCTION quality_inventory_link_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status='POSTED' AND NEW."sourceFactKey" LIKE 'quality:%' AND NOT EXISTS(SELECT 1 FROM "QualityDispositionAction" x WHERE x.id=substring(NEW."sourceFactKey" from 9) AND x."inventoryId"=NEW.id AND x.status='POSTED') THEN RAISE EXCEPTION 'Typed quality source required'; END IF;RETURN NULL;END $$;
CREATE CONSTRAINT TRIGGER quality_inventory_source AFTER INSERT OR UPDATE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION quality_inventory_link_check();
CREATE FUNCTION quality_capa_check() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.status='CLOSED' AND (NEW."verifiedById"=NEW."createdById" OR EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."verifiedById" AND u."employeeId"=NEW."assigneeId")) THEN RAISE EXCEPTION 'CAPA requires independent effectiveness verification'; END IF;RETURN NEW;END $$;
CREATE TRIGGER quality_capa_independent BEFORE UPDATE ON "CorrectiveAction" FOR EACH ROW EXECUTE FUNCTION quality_capa_check();

-- Recognize the new typed quality workflow at external custody locations.
CREATE OR REPLACE FUNCTION outsource_inventory_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; r "OutsourceReceipt"; x "OutsourceIssue"; o "OutsourceOrder"; source text; expected numeric; f "StockBalance"; t "StockBalance"; ln "InventoryLine"; n int;
BEGIN
 SELECT * INTO d FROM "InventoryDocument" WHERE id=NEW.id; IF d.status<>'POSTED' THEN RETURN NULL; END IF;
 IF d."sourceFactKey" NOT LIKE 'outsource:%' THEN
 IF EXISTS(SELECT 1 FROM "InventoryLine" l JOIN "StockBalance" b ON b.id IN(l."fromBalanceId",l."toBalanceId") JOIN "OutsourceOrder" o2 ON o2."externalLocationId"=b."locationId" WHERE l."documentId"=d.id) AND d."sourceFactKey" NOT LIKE 'delivery:%' AND d."sourceFactKey" NOT LIKE 'quality:%' THEN RAISE EXCEPTION 'External custody stock requires domain workflow'; END IF; RETURN NULL; END IF;
 source=split_part(d."sourceFactKey",':',2);
 IF source IN ('issue','pending') THEN SELECT * INTO x FROM "OutsourceIssue" WHERE id=split_part(d."sourceFactKey",':',3); expected=x.quantity;
 ELSE SELECT * INTO r FROM "OutsourceReceipt" WHERE id=split_part(d."sourceFactKey",':',3); SELECT * INTO x FROM "OutsourceIssue" WHERE id=r."issueId"; expected=CASE WHEN source='loss' THEN r."scrapQuantity"+r."lossQuantity" ELSE r."goodQuantity"+r."badQuantity" END;
 END IF;
 SELECT * INTO o FROM "OutsourceOrder" WHERE id=x."orderId";
 IF x.id IS NULL OR o.id IS NULL OR x.status<>'POSTED' OR source NOT IN ('issue','pending','quality','return','loss') OR source NOT IN ('issue','pending') AND r.status<>'POSTED' OR d."departmentId"<>o."departmentId" OR d."sourceDocumentId" IS DISTINCT FROM o."workOrderId" OR d."createdById" IS DISTINCT FROM (CASE WHEN source IN ('issue','pending') THEN x."createdById" ELSE r."createdById" END) OR d."approvedById" IS DISTINCT FROM (CASE WHEN source IN ('issue','pending') THEN x."approvedById" ELSE r."approvedById" END) OR d."periodId" IS DISTINCT FROM (CASE WHEN source IN ('issue','pending') THEN x."periodId" ELSE r."periodId" END) OR d."businessDate" IS DISTINCT FROM (CASE WHEN source IN ('issue','pending') THEN x."businessDate" ELSE r."businessDate" END) THEN RAISE EXCEPTION 'External inventory source mismatch'; END IF;
 IF (SELECT coalesce(sum(quantity),0) FROM "InventoryLine" WHERE "documentId"=d.id)<>expected THEN RAISE EXCEPTION 'External inventory quantity mismatch'; END IF;
 n=0;
 FOR ln IN SELECT * FROM "InventoryLine" WHERE "documentId"=d.id LOOP
 n=n+1; SELECT * INTO f FROM "StockBalance" WHERE id=ln."fromBalanceId"; SELECT * INTO t FROM "StockBalance" WHERE id=ln."toBalanceId";
 IF f."lotId" IS DISTINCT FROM (SELECT "lotId" FROM "StockBalance" WHERE id=x."balanceId") THEN RAISE EXCEPTION 'External lot cannot change'; END IF;
 IF source='issue' AND (d.kind<>'MOVE' OR f.id<>x."balanceId" OR t."locationId"<>o."externalLocationId" OR t.quality<>'RELEASED' OR n>1) OR source='pending' AND (d.kind<>'QUALITY' OR f."locationId"<>o."externalLocationId" OR f.quality<>'RELEASED' OR t.quality<>'PENDING' OR n>1) OR source='quality' AND (d.kind<>'QUALITY' OR f."locationId"<>o."externalLocationId" OR f.quality<>'PENDING' OR t.quality NOT IN ('RELEASED','REJECTED') OR ln.quantity<>(CASE WHEN t.quality='RELEASED' THEN r."goodQuantity" ELSE r."badQuantity" END)) OR source='return' AND (d.kind<>'MOVE' OR r.mode<>'RETURN' OR f."locationId"<>o."externalLocationId" OR t."locationId"<>r."destinationId" OR f.quality NOT IN ('RELEASED','REJECTED') OR ln.quantity<>(CASE WHEN f.quality='RELEASED' THEN r."goodQuantity" ELSE r."badQuantity" END)) OR source='loss' AND (d.kind<>'SCRAP' OR f."locationId"<>o."externalLocationId" OR f.quality<>'PENDING' OR n>1) THEN RAISE EXCEPTION 'External physical direction mismatch'; END IF;
 END LOOP;
 RETURN NULL;
END $$;
INSERT INTO "Permission"(code,name) VALUES ('quality.read','查看授权质量、缺陷和追溯') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.standard.write','编制统一质量标准及缺陷分类') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.standard.approve','审核统一质量标准') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.inspect','记录统一检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.approve','复核统一检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.disposition','提出不合格处置') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.disposition.approve','审核质量处置') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.concession','独立批准让步接收') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.post','执行受控质量库存流水') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.capa.write','创建与分派纠正预防措施') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.capa.work','办理本人整改') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.capa.verify','独立验证整改效果') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('quality.attach','上传授权检验附件') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.read','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.standard.write','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.standard.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.inspect','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.concession','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.post','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.write','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.work','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.verify','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.attach','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.read','ALL'::"DataScope" FROM "Role" WHERE code='BOSS' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.standard.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.standard.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.inspect','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.post','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.work','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.verify','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.attach','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.work','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.verify','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.disposition','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.post','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'quality.capa.work','SELF'::"DataScope" FROM "Role" WHERE code='EMPLOYEE' AND "builtIn"=true ON CONFLICT DO NOTHING;
