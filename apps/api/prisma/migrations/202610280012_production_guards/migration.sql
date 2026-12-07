ALTER TABLE "WorkReport" DROP CONSTRAINT "WorkReport_values_check";
ALTER TABLE "WorkReport" ADD CONSTRAINT "WorkReport_values_check" CHECK("startMinute">=0 AND "endMinute"<=1440 AND "endMinute">"startMinute" AND minutes="endMinute"-"startMinute" AND progress BETWEEN 0 AND 100 AND "goodQuantity">=0 AND "badQuantity">=0 AND
 (("operationId" IS NULL AND "measurementSource" IS NULL AND "scrapQuantity" IS NULL AND "completedQuantity"="goodQuantity"+"badQuantity" AND ((kind='DAILY' AND "completedQuantity"=0) OR (kind='PRODUCTION' AND "taskId" IS NOT NULL AND "completedQuantity">0 AND progress=0))) OR
 ("operationId" IS NOT NULL AND kind='PRODUCTION' AND "taskId" IS NULL AND "measurementSource" IN ('FIRST_PASS','REWORK') AND "scrapQuantity">=0 AND "completedQuantity"="goodQuantity"+"badQuantity"+"scrapQuantity" AND "completedQuantity">0 AND progress=0)));
ALTER TABLE "RoutingVersion" ADD CHECK(version>0 AND revision>0 AND status IN ('DRAFT','APPROVED') AND ("effectiveTo" IS NULL OR "effectiveTo">"effectiveFrom") AND (status<>'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedAt" IS NOT NULL)));
ALTER TABLE "RoutingStep" ADD CHECK(position>0 AND length(trim(code))>0 AND length(trim(name))>0);
ALTER TABLE "ProductionExecution" ADD CHECK("plannedQuantity">0 AND length(trim("unitSnapshot"))>0 AND jsonb_typeof(snapshot)='object');
ALTER TABLE "WorkOrderOperation" ADD CHECK(status IN ('READY','RUNNING','PAUSED','COMPLETED') AND revision>0 AND position>0 AND "firstPassQuantity">=0 AND "goodQuantity">=0 AND "reworkPending">=0 AND "scrapQuantity">=0 AND "reworkQuantity">=0 AND "approvedMinutes">=0 AND "firstPassQuantity"="goodQuantity"+"reworkPending"+"scrapQuantity" AND (status<>'COMPLETED' OR "reworkPending"=0));
ALTER TABLE "ProductionMaterial" ADD CHECK(kind IN ('ISSUE','RETURN') AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND (status NOT IN ('APPROVED','POSTED') OR ("inventoryId" IS NOT NULL AND "approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById" IS DISTINCT FROM "submittedById")));
ALTER TABLE "ProductionMaterialLine" ADD CHECK(quantity>0 AND position>0 AND (("balanceId" IS NOT NULL AND "sourceIssueLineId" IS NULL AND "locationId" IS NULL) OR ("balanceId" IS NULL AND "sourceIssueLineId" IS NOT NULL AND "locationId" IS NOT NULL)));
ALTER TABLE "ProductionReceipt" ADD CHECK(quantity>0 AND revision>0 AND status IN ('DRAFT','SUBMITTED','APPROVED','POSTED') AND (status NOT IN ('APPROVED','POSTED') OR ("inventoryId" IS NOT NULL AND "approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById" IS DISTINCT FROM "submittedById")));
ALTER TABLE "ProductionInspection" ADD CHECK(status IN ('SUBMITTED','APPROVED','RELEASED') AND revision>0 AND "goodQuantity">=0 AND "badQuantity">=0 AND "goodQuantity"+"badQuantity">0 AND (status='SUBMITTED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById")) AND (status<>'RELEASED' OR "releaseInventoryId" IS NOT NULL));
CREATE TRIGGER production_execution_immutable BEFORE UPDATE OR DELETE ON "ProductionExecution" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER production_event_immutable BEFORE UPDATE OR DELETE ON "ProductionEvent" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER production_mutation_immutable BEFORE UPDATE OR DELETE ON "ProductionMutation" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE FUNCTION production_route_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep routing versions'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'DRAFT' THEN RAISE EXCEPTION 'Route starts draft'; END IF; RETURN NEW; END IF;
 IF OLD.status<>'DRAFT' OR NEW.status<>'APPROVED' OR NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','revision','approvedById','approvedAt'])<>(to_jsonb(OLD)-ARRAY['status','revision','approvedById','approvedAt']) THEN RAISE EXCEPTION 'Routing version frozen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_route_guard BEFORE INSERT OR UPDATE OR DELETE ON "RoutingVersion" FOR EACH ROW EXECUTE FUNCTION production_route_guard();
CREATE FUNCTION production_step_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Route steps are append-only within new draft'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "RoutingVersion" WHERE id=NEW."routingVersionId" AND status='DRAFT') THEN RAISE EXCEPTION 'Approved route steps frozen'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER production_step_guard BEFORE INSERT OR UPDATE OR DELETE ON "RoutingStep" FOR EACH ROW EXECUTE FUNCTION production_step_guard();
CREATE FUNCTION production_operation_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep operation history'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'READY' OR NEW."firstPassQuantity"<>0 THEN RAISE EXCEPTION 'Operation starts ready'; END IF; RETURN NEW; END IF;
 IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','revision','assigneeId','firstPassQuantity','goodQuantity','reworkPending','scrapQuantity','reworkQuantity','approvedMinutes'])<>(to_jsonb(OLD)-ARRAY['status','revision','assigneeId','firstPassQuantity','goodQuantity','reworkPending','scrapQuantity','reworkQuantity','approvedMinutes']) THEN RAISE EXCEPTION 'Operation snapshot immutable'; END IF;
 IF OLD.status='COMPLETED' OR NOT((OLD.status='READY' AND NEW.status IN ('READY','RUNNING')) OR (OLD.status='RUNNING' AND NEW.status IN ('RUNNING','PAUSED','COMPLETED')) OR (OLD.status='PAUSED' AND NEW.status IN ('PAUSED','RUNNING','COMPLETED'))) THEN RAISE EXCEPTION 'Illegal operation transition'; END IF;
 IF NEW."assigneeId"<>OLD."assigneeId" AND OLD.status<>'READY' THEN RAISE EXCEPTION 'Running operation assignee frozen'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_operation_guard BEFORE INSERT OR UPDATE OR DELETE ON "WorkOrderOperation" FOR EACH ROW EXECUTE FUNCTION production_operation_guard();
CREATE FUNCTION production_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep production documents'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>(CASE WHEN TG_TABLE_NAME='ProductionInspection' THEN 'SUBMITTED' ELSE 'DRAFT' END) OR NEW.revision<>1 THEN RAISE EXCEPTION 'Production initial state'; END IF; RETURN NEW;
 END IF;
 IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','revision','submittedById','approvedById','inventoryId','releaseInventoryId'])<>(to_jsonb(OLD)-ARRAY['status','revision','submittedById','approvedById','inventoryId','releaseInventoryId']) THEN RAISE EXCEPTION 'Production submitted content immutable'; END IF;
 IF TG_TABLE_NAME='ProductionInspection' THEN
  IF NOT((OLD.status='SUBMITTED' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='RELEASED')) THEN RAISE EXCEPTION 'Illegal inspection transition'; END IF;
 ELSE
  IF NOT((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status='POSTED')) THEN RAISE EXCEPTION 'Illegal production document transition'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_document_guard BEFORE INSERT OR UPDATE OR DELETE ON "ProductionMaterial" FOR EACH ROW EXECUTE FUNCTION production_document_guard();
CREATE TRIGGER production_document_guard BEFORE INSERT OR UPDATE OR DELETE ON "ProductionReceipt" FOR EACH ROW EXECUTE FUNCTION production_document_guard();
CREATE TRIGGER production_document_guard BEFORE INSERT OR UPDATE OR DELETE ON "ProductionInspection" FOR EACH ROW EXECUTE FUNCTION production_document_guard();
CREATE FUNCTION production_material_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP<>'INSERT' OR NOT EXISTS(SELECT 1 FROM "ProductionMaterial" WHERE id=NEW."documentId" AND status='DRAFT') THEN RAISE EXCEPTION 'Production material details immutable'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER production_material_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "ProductionMaterialLine" FOR EACH ROW EXECUTE FUNCTION production_material_line_guard();
CREATE FUNCTION production_report_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN IF OLD."operationId" IS NOT NULL THEN RAISE EXCEPTION 'Keep operation reports'; END IF; RETURN OLD; END IF;
 IF NEW."operationId" IS NOT NULL THEN
  IF TG_OP='UPDATE' THEN
   IF OLD."operationId" IS DISTINCT FROM NEW."operationId" OR OLD."measurementSource" IS DISTINCT FROM NEW."measurementSource" OR OLD."authorId"<>NEW."authorId" OR OLD."departmentId"<>NEW."departmentId" OR NEW.revision<>OLD.revision+1 OR OLD.status='APPROVED' THEN RAISE EXCEPTION 'Operation report identity frozen'; END IF;
   IF OLD.status='SUBMITTED' AND (to_jsonb(NEW)-ARRAY['revision','status','reviewNote','reviewedById','approvedAt','updatedAt'])<>(to_jsonb(OLD)-ARRAY['revision','status','reviewNote','reviewedById','approvedAt','updatedAt']) THEN RAISE EXCEPTION 'Submitted operation result frozen'; END IF;
  END IF;
 ELSIF NEW.kind='PRODUCTION' AND EXISTS(SELECT 1 FROM "EmployeeTask" t JOIN "ProductionExecution" e ON e."workOrderId"=t."workOrderId" WHERE t.id=NEW."taskId") THEN RAISE EXCEPTION 'Routed work forbids legacy production counting'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_report_guard BEFORE INSERT OR UPDATE OR DELETE ON "WorkReport" FOR EACH ROW EXECUTE FUNCTION production_report_guard();
CREATE FUNCTION production_integrity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "ProductionExecution" e JOIN "BusinessDocument" w ON w.id=e."workOrderId" JOIN "RoutingVersion" r ON r.id=e."routingVersionId" JOIN "BomRevision" b ON b.id=e."bomRevisionId" WHERE w.kind<>'WORK_ORDER' OR w."productVersionId"<>e."productVersionId" OR w."bomRevisionId"<>e."bomRevisionId" OR w."plannedQuantity"<>e."plannedQuantity" OR w."departmentId"<>e."departmentId" OR r.status<>'APPROVED' OR b.status<>'APPROVED' OR r."productVersionId"<>e."productVersionId" OR b."productVersionId"<>e."productVersionId" OR r."effectiveFrom">w."startDate" OR r."effectiveTo"<=w."startDate" OR (SELECT count(*) FROM "WorkOrderOperation" o WHERE o."executionId"=e.id)<>(SELECT count(*) FROM "RoutingStep" s WHERE s."routingVersionId"=r.id)) THEN RAISE EXCEPTION 'Execution must fix approved matching BOM and route'; END IF;
 IF EXISTS(SELECT 1 FROM "WorkOrderOperation" o JOIN "ProductionExecution" e ON e.id=o."executionId" JOIN "RoutingStep" s ON s.id=o."routingStepId" JOIN "Employee" emp ON emp.id=o."assigneeId" LEFT JOIN "WorkOrderOperation" prev ON prev."executionId"=e.id AND prev.position=o.position-1 WHERE s."routingVersionId"<>e."routingVersionId" OR (o.position,o.code,o.name,o.instructions,o."workCenter") IS DISTINCT FROM (s.position,s.code,s.name,s.instructions,s."workCenter") OR emp."departmentId"<>e."departmentId" OR o."firstPassQuantity">coalesce(prev."goodQuantity",e."plannedQuantity") OR (o.status IN ('RUNNING','PAUSED','COMPLETED') AND o.position>1 AND prev.status<>'COMPLETED') OR (o.status='COMPLETED' AND o."firstPassQuantity"<>coalesce(prev."goodQuantity",e."plannedQuantity"))) THEN RAISE EXCEPTION 'Operation snapshot, sequence or input quantity mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "WorkReport" r JOIN "WorkOrderOperation" o ON o.id=r."operationId" JOIN "ProductionExecution" e ON e.id=o."executionId" JOIN "User" u ON u.id=r."authorId" WHERE r."departmentId"<>e."departmentId" OR u."employeeId"<>o."assigneeId" OR (r.status='APPROVED' AND (r."reviewedById" IS NULL OR r."reviewedById"=r."authorId"))) THEN RAISE EXCEPTION 'Operation report scope, assignee or review mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "WorkOrderOperation" o WHERE
  o."firstPassQuantity"<>(SELECT coalesce(sum(r."completedQuantity"),0) FROM "WorkReport" r WHERE r."operationId"=o.id AND r.status='APPROVED' AND r."measurementSource"='FIRST_PASS') OR
  o."goodQuantity"<>(SELECT coalesce(sum(r."goodQuantity"),0) FROM "WorkReport" r WHERE r."operationId"=o.id AND r.status='APPROVED') OR
  o."scrapQuantity"<>(SELECT coalesce(sum(r."scrapQuantity"),0) FROM "WorkReport" r WHERE r."operationId"=o.id AND r.status='APPROVED') OR
  o."reworkQuantity"<>(SELECT coalesce(sum(r."completedQuantity"),0) FROM "WorkReport" r WHERE r."operationId"=o.id AND r.status='APPROVED' AND r."measurementSource"='REWORK') OR
  o."approvedMinutes"<>(SELECT coalesce(sum(r.minutes),0) FROM "WorkReport" r WHERE r."operationId"=o.id AND r.status='APPROVED')) THEN RAISE EXCEPTION 'Operation totals must derive only from approved reports'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionExecution" e JOIN "BusinessDocument" w ON w.id=e."workOrderId" WHERE w."approvedGood"<>coalesce((SELECT o."goodQuantity" FROM "WorkOrderOperation" o WHERE o."executionId"=e.id ORDER BY o.position DESC LIMIT 1),0) OR w."approvedBad"<>(SELECT coalesce(sum(o."scrapQuantity"),0) FROM "WorkOrderOperation" o WHERE o."executionId"=e.id) OR w."approvedMinutes"<>(SELECT coalesce(sum(o."approvedMinutes"),0) FROM "WorkOrderOperation" o WHERE o."executionId"=e.id)) THEN RAISE EXCEPTION 'Final production quantity is last-operation good, not sum of steps'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionMaterialLine" l JOIN "ProductionMaterial" d ON d.id=l."documentId" JOIN "ProductionExecution" e ON e.id=d."executionId" JOIN "BomLine" b ON b.id=l."bomLineId" LEFT JOIN "StockBalance" sb ON sb.id=l."balanceId" LEFT JOIN "Lot" lot ON lot.id=sb."lotId" LEFT JOIN "ProductionMaterialLine" source ON source.id=l."sourceIssueLineId" LEFT JOIN "ProductionMaterial" source_d ON source_d.id=source."documentId" WHERE b."bomRevisionId"<>e."bomRevisionId" OR d."departmentId"<>e."departmentId" OR (d.kind='ISSUE' AND (sb.id IS NULL OR lot."productVersionId"<>b."componentVersionId" OR sb.quality<>'RELEASED' OR round(l.quantity,lot."quantityScale")<>l.quantity)) OR (d.kind='RETURN' AND (source.id IS NULL OR source_d."executionId"<>e.id OR source_d.kind<>'ISSUE' OR source_d.status<>'POSTED' OR source."bomLineId"<>b.id))) THEN RAISE EXCEPTION 'Material must preserve fixed BOM and original issue'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionMaterialLine" l WHERE (SELECT coalesce(sum(x.quantity),0) FROM "ProductionMaterialLine" x JOIN "ProductionMaterial" d ON d.id=x."documentId" WHERE x."sourceIssueLineId"=l.id AND d.status<>'CANCELLED')>l.quantity) THEN RAISE EXCEPTION 'Material return exceeds original issue'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionMaterial" d JOIN "ProductionExecution" e ON e.id=d."executionId" JOIN "InventoryDocument" i ON i.id=d."inventoryId" WHERE i."sourceDocumentId"<>e."workOrderId" OR i."sourceFactKey"<>'production:material:'||d.id OR (i.status='POSTED')<>(d.status='POSTED') OR i.kind<>(CASE WHEN d.kind='ISSUE' THEN 'CONSUME' ELSE 'RETURN' END) OR (SELECT count(*) FROM "InventoryLine" il WHERE il."documentId"=i.id)<>(SELECT count(*) FROM "ProductionMaterialLine" l WHERE l."documentId"=d.id) OR EXISTS(SELECT 1 FROM "ProductionMaterialLine" l WHERE l."documentId"=d.id AND NOT EXISTS(SELECT 1 FROM "InventoryLine" il WHERE il."documentId"=i.id AND il."lineNo"=l.position AND il.quantity=l.quantity AND ((d.kind='ISSUE' AND il."fromBalanceId"=l."balanceId" AND il."toBalanceId" IS NULL) OR (d.kind='RETURN' AND il."fromBalanceId" IS NULL AND EXISTS(SELECT 1 FROM "StockBalance" target JOIN "ProductionMaterialLine" source ON source.id=l."sourceIssueLineId" JOIN "StockBalance" original ON original.id=source."balanceId" WHERE target.id=il."toBalanceId" AND target."lotId"=original."lotId" AND target."locationId"=l."locationId" AND target.quality='PENDING')))))) THEN RAISE EXCEPTION 'Material and inventory must post atomically and exactly'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionReceipt" r JOIN "ProductionExecution" e ON e.id=r."executionId" JOIN "Lot" lot ON lot.id=r."lotId" WHERE lot."productVersionId"<>e."productVersionId" OR r."departmentId"<>e."departmentId" OR r.quantity<>coalesce((SELECT o."goodQuantity" FROM "WorkOrderOperation" o WHERE o."executionId"=e.id ORDER BY position DESC LIMIT 1),0) OR EXISTS(SELECT 1 FROM "WorkOrderOperation" o WHERE o."executionId"=e.id AND o.status<>'COMPLETED')) THEN RAISE EXCEPTION 'Finished receipt is final operation good only'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionReceipt" r JOIN "InventoryDocument" i ON i.id=r."inventoryId" WHERE i.kind<>'PRODUCE' OR i."sourceFactKey"<>'production:receipt:'||r.id OR (i.status='POSTED')<>(r.status='POSTED') OR (SELECT count(*) FROM "InventoryLine" l WHERE l."documentId"=i.id)<>1 OR NOT EXISTS(SELECT 1 FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=i.id AND l."fromBalanceId" IS NULL AND b."lotId"=r."lotId" AND b."locationId"=r."locationId" AND b.quality='PENDING' AND l.quantity=r.quantity)) THEN RAISE EXCEPTION 'Finished receipt inventory must post exactly once pending'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" WHERE r.status<>'POSTED' OR q."goodQuantity"+q."badQuantity"<>r.quantity) THEN RAISE EXCEPTION 'Finished inspection must conserve receipt quantity'; END IF;
 IF EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" JOIN "InventoryDocument" d ON d.id=q."releaseInventoryId" WHERE q.status<>'RELEASED' OR d.status<>'POSTED' OR d.kind<>'QUALITY' OR d."sourceFactKey"<>'production:inspection:'||q.id OR coalesce((SELECT sum(l.quantity) FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=d.id AND b."lotId"=r."lotId" AND b.quality='RELEASED'),0)<>q."goodQuantity" OR coalesce((SELECT sum(l.quantity) FROM "InventoryLine" l JOIN "StockBalance" b ON b.id=l."toBalanceId" WHERE l."documentId"=d.id AND b."lotId"=r."lotId" AND b.quality='REJECTED'),0)<>q."badQuantity") THEN RAISE EXCEPTION 'Finished release quantity must match approved inspection'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "ProductionExecution" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "WorkOrderOperation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "WorkReport" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "BusinessDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "ProductionMaterial" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "ProductionMaterialLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "ProductionReceipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "ProductionInspection" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE CONSTRAINT TRIGGER production_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_integrity();
CREATE FUNCTION production_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; b "StockBalance";
BEGIN
 SELECT x.* INTO d FROM "InventoryDocument" x JOIN "InventoryLine" l ON l."documentId"=x.id WHERE l.id=NEW."lineId";
 SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId";
 IF NEW.direction='IN' AND b.quality='RELEASED' AND d.kind IN ('QUALITY','PRODUCE','RECEIPT','OPENING','REVERSAL') AND EXISTS(SELECT 1 FROM "ProductionReceipt" WHERE "lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" WHERE q."releaseInventoryId"=d.id AND r."lotId"=b."lotId") THEN RAISE EXCEPTION 'Finished goods need approved final inspection'; END IF;
 IF d."reversalOfId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InventoryDocument" WHERE id=d."reversalOfId" AND "sourceFactKey" LIKE 'production:%') THEN RAISE EXCEPTION 'Use typed production correction'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_movement_gate BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION production_movement_gate();

INSERT INTO "Permission"(code,name) VALUES ('production.read','查看授权工序及生产用料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.routing.write','编制工艺路线版本') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.routing.approve','审核工艺路线') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.release','固定BOM与路线下达工单') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.assign','工序派工') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.execute','工序开工暂停完工') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.report','填写工序报工') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.review','审核工序报工') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.material.write','登记生产领退料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.material.approve','审核生产领退料') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.material.post','生产领退料过账') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.receipt.write','登记完工待检入库') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.receipt.approve','审核完工入库') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.receipt.post','完工库存过账') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.inspect','记录完工检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.inspect.approve','复核完工检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('production.quality.release','按批准检验放行成品') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.routing.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.routing.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.release','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.assign','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.execute','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.report','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.review','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.post','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.post','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.inspect','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.inspect.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.quality.release','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','ALL' FROM "Role" WHERE code='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.routing.write','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.release','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.assign','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.execute','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.review','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','SELF' FROM "Role" WHERE code='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.execute','SELF' FROM "Role" WHERE code='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.report','SELF' FROM "Role" WHERE code='EMPLOYEE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.routing.approve','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.inspect','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.inspect.approve','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.quality.release','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.read','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.write','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.material.post','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.write','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'production.receipt.post','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
