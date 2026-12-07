ALTER TABLE "PlanningRuleVersion" ADD CHECK(version>0 AND "engineVersion"='MRP-1');
ALTER TABLE "PlanningItemPolicy" ADD CHECK(kind IN ('MAKE','BUY') AND ownership IN ('COMPANY','CUSTOMER') AND "quantityScale" BETWEEN 0 AND 4 AND "leadDays" BETWEEN 0 AND 730 AND minimum>=0 AND multiple>0 AND "scrapRate">=0 AND "scrapRate"<1 AND "safetyStock">=0 AND ("capacityPerDay" IS NULL OR "capacityPerDay">0) AND (kind='BUY' AND "bomRevisionId" IS NULL AND "routingVersionId" IS NULL OR kind='MAKE' AND "bomRevisionId" IS NOT NULL AND "routingVersionId" IS NOT NULL));
ALTER TABLE "MpsVersion" ADD CHECK(version>0 AND revision>0 AND "startsOn"<="endsOn" AND bucket IN ('DAY','WEEK','MONTH') AND status IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED'));
ALTER TABLE "MpsLine" ADD CHECK(position>0 AND quantity>0 AND kind IN ('ORDER','FORECAST','STOCK') AND (kind='ORDER' AND "sourceLineId" IS NOT NULL AND "customerId" IS NOT NULL OR kind IN ('FORECAST','STOCK') AND "sourceLineId" IS NULL AND "customerId" IS NULL AND NOT "useCustomerMaterial"));
ALTER TABLE "MrpRun" ADD CHECK("engineVersion"='MRP-1' AND length("inputHash")=64 AND length("outputHash")=64);
ALTER TABLE "MrpDemand" ADD CHECK(quantity>=0 AND "netQuantity">=0 AND "fulfilledQuantity">=0 AND quantity="netQuantity"+"fulfilledQuantity" AND "forecastConsumed">=0 AND depth BETWEEN 0 AND 19 AND (NOT "useCustomerMaterial" OR "customerId" IS NOT NULL));
ALTER TABLE "PlannedOrder" ADD CHECK(quantity>0 AND "startOn"<="dueDate" AND revision>0 AND kind IN ('MAKE','BUY','CUSTOMER_REQUEST') AND status IN ('PROPOSED','APPROVED','CONVERTED') AND (kind<>'MAKE' OR "bomRevisionId" IS NOT NULL AND "routingVersionId" IS NOT NULL));
ALTER TABLE "Pegging" ADD CHECK(quantity>0 AND "supplyQuantity">0 AND ratio>0 AND kind IN ('STOCK','RESERVATION','PURCHASE','WORK','PLANNED') AND (kind='STOCK' AND "balanceId" IS NOT NULL AND num_nonnulls("reservationId","purchaseLineId","workOrderId","plannedOrderId")=0 OR kind='RESERVATION' AND "balanceId" IS NOT NULL AND "reservationId" IS NOT NULL AND num_nonnulls("purchaseLineId","workOrderId","plannedOrderId")=0 OR kind='PURCHASE' AND "purchaseLineId" IS NOT NULL AND num_nonnulls("balanceId","reservationId","workOrderId","plannedOrderId")=0 OR kind='WORK' AND "workOrderId" IS NOT NULL AND num_nonnulls("balanceId","reservationId","purchaseLineId","plannedOrderId")=0 OR kind='PLANNED' AND "plannedOrderId" IS NOT NULL AND num_nonnulls("balanceId","reservationId","purchaseLineId","workOrderId")=0));
ALTER TABLE "PlanningApproval" ADD CHECK(num_nonnulls("versionId","plannedOrderId")=1 AND revision>0);

CREATE FUNCTION planning_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Planning snapshots and facts are append-only'; END $$;
CREATE TRIGGER planning_rule_immutable BEFORE UPDATE OR DELETE ON "PlanningRuleVersion" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_policy_immutable BEFORE UPDATE OR DELETE ON "PlanningItemPolicy" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_line_immutable BEFORE UPDATE OR DELETE ON "MpsLine" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_run_immutable BEFORE UPDATE OR DELETE ON "MrpRun" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_demand_immutable BEFORE UPDATE OR DELETE ON "MrpDemand" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_pegging_immutable BEFORE UPDATE OR DELETE ON "Pegging" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_approval_immutable BEFORE UPDATE OR DELETE ON "PlanningApproval" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE TRIGGER planning_mutation_immutable BEFORE UPDATE OR DELETE ON "PlanningMutation" FOR EACH ROW EXECUTE FUNCTION planning_immutable();
CREATE FUNCTION planning_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Do not delete MPS history'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'DRAFT' OR NEW.revision<>1 OR NEW."conversionRunId" IS NOT NULL THEN RAISE EXCEPTION 'MPS starts as draft'; END IF; RETURN NEW; END IF;
 IF (to_jsonb(NEW)-ARRAY['status','revision','submittedById','approvedById','conversionRunId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','submittedById','approvedById','conversionRunId']) THEN RAISE EXCEPTION 'MPS identity frozen; create a new version'; END IF;
 IF NEW.status<>OLD.status THEN
  IF NEW.revision<>OLD.revision+1 OR NOT(OLD.status='DRAFT' AND NEW.status='SUBMITTED' AND NEW."submittedById" IS NOT NULL OR OLD.status='SUBMITTED' AND NEW.status='APPROVED' AND NEW."approvedById" IS NOT NULL AND NEW."approvedById"<>OLD."createdById" AND NEW."approvedById"<>OLD."submittedById" OR OLD.status<>'CANCELLED' AND NEW.status='CANCELLED' AND NOT EXISTS(SELECT 1 FROM "PlannedOrder" p JOIN "MrpRun" r ON r.id=p."runId" WHERE r."versionId"=OLD.id AND p.status='CONVERTED')) THEN RAISE EXCEPTION 'Invalid MPS transition'; END IF;
 ELSIF (NEW.revision,NEW."approvedById",NEW."submittedById") IS DISTINCT FROM (OLD.revision,OLD."approvedById",OLD."submittedById") THEN RAISE EXCEPTION 'MPS audit state frozen'; END IF;
 IF OLD."conversionRunId" IS NOT NULL AND NEW."conversionRunId" IS DISTINCT FROM OLD."conversionRunId" THEN RAISE EXCEPTION 'MPS execution run pinned'; END IF;
 IF NEW."conversionRunId" IS NOT NULL AND (NEW.status<>'APPROVED' OR NOT EXISTS(SELECT 1 FROM "MrpRun" WHERE id=NEW."conversionRunId" AND "versionId"=NEW.id AND "replayOfId" IS NULL)) THEN RAISE EXCEPTION 'Execution run must belong to approved MPS'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER planning_version_guard BEFORE INSERT OR UPDATE OR DELETE ON "MpsVersion" FOR EACH ROW EXECUTE FUNCTION planning_version_guard();
CREATE FUNCTION planning_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE dept text; product text; root "MpsLine"; parent_run text;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'PlanningItemPolicy' THEN
  SELECT "departmentId" INTO STRICT dept FROM "PlanningRuleVersion" WHERE id=NEW."ruleId";
  IF EXISTS(SELECT 1 FROM "MpsVersion" WHERE "ruleId"=NEW."ruleId") OR NOT EXISTS(SELECT 1 FROM "ProductVersion" v JOIN "Product" p ON p.id=v."productId" WHERE v.id=NEW."productVersionId" AND p."departmentId"=dept AND v.unit=NEW."unitSnapshot") THEN RAISE EXCEPTION 'Policy scope or used version'; END IF;
  IF NEW.kind='MAKE' AND (NOT EXISTS(SELECT 1 FROM "BomRevision" WHERE id=NEW."bomRevisionId" AND "productVersionId"=NEW."productVersionId" AND status='APPROVED') OR NOT EXISTS(SELECT 1 FROM "RoutingVersion" WHERE id=NEW."routingVersionId" AND "productVersionId"=NEW."productVersionId" AND "departmentId"=dept AND status='APPROVED')) THEN RAISE EXCEPTION 'Policy approved BOM/routing mismatch'; END IF;
 WHEN 'MpsVersion' THEN IF NOT EXISTS(SELECT 1 FROM "PlanningRuleVersion" WHERE id=NEW."ruleId" AND "departmentId"=NEW."departmentId") THEN RAISE EXCEPTION 'MPS rule scope'; END IF;
 WHEN 'MpsLine' THEN
  SELECT "departmentId" INTO STRICT dept FROM "MpsVersion" WHERE id=NEW."versionId" AND status='DRAFT';
  IF NOT EXISTS(SELECT 1 FROM "ProductVersion" v JOIN "Product" p ON p.id=v."productId" WHERE v.id=NEW."productVersionId" AND p."departmentId"=dept) THEN RAISE EXCEPTION 'MPS line scope'; END IF;
  IF NEW."sourceLineId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "DocumentLine" l JOIN "BusinessDocument" d ON d.id=l."documentId" WHERE l.id=NEW."sourceLineId" AND l."productVersionId"=NEW."productVersionId" AND d."departmentId"=dept AND d.kind='SALES_ORDER' AND d.status='CONFIRMED' AND d."customerId"=NEW."customerId" AND l.quantity>=NEW.quantity) THEN RAISE EXCEPTION 'MPS source mismatch'; END IF;
 WHEN 'MrpRun' THEN
  IF NOT EXISTS(SELECT 1 FROM "MpsVersion" WHERE id=NEW."versionId" AND "departmentId"=NEW."departmentId" AND (status='APPROVED' OR NEW."replayOfId" IS NOT NULL)) THEN RAISE EXCEPTION 'MRP scope'; END IF;
 WHEN 'MrpDemand' THEN
  SELECT l.* INTO STRICT root FROM "MpsLine" l JOIN "MrpRun" r ON r."versionId"=l."versionId" WHERE r.id=NEW."runId" AND l.id=NEW."mpsLineId";
  IF NEW."customerId" IS DISTINCT FROM root."customerId" OR NEW."useCustomerMaterial"<>root."useCustomerMaterial" THEN RAISE EXCEPTION 'Demand ownership drift'; END IF;
  IF NEW."parentId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "MrpDemand" WHERE id=NEW."parentId" AND "runId"=NEW."runId" AND "mpsLineId"=NEW."mpsLineId" AND depth=NEW.depth-1) THEN RAISE EXCEPTION 'Demand parent mismatch'; END IF;
 WHEN 'PlannedOrder' THEN
  IF NOT EXISTS(SELECT 1 FROM "MrpDemand" WHERE id=NEW."demandId" AND "runId"=NEW."runId" AND "productVersionId"=NEW."productVersionId" AND "netQuantity">0 AND "netQuantity"<=NEW.quantity) THEN RAISE EXCEPTION 'Planned source mismatch'; END IF;
 WHEN 'Pegging' THEN
  IF NOT EXISTS(SELECT 1 FROM "MrpDemand" WHERE id=NEW."demandId" AND "runId"=NEW."runId") THEN RAISE EXCEPTION 'Pegging run mismatch'; END IF;
  IF NEW."plannedOrderId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "PlannedOrder" WHERE id=NEW."plannedOrderId" AND "runId"=NEW."runId") THEN RAISE EXCEPTION 'Pegged planned run mismatch'; END IF;
 ELSE RAISE EXCEPTION 'Unknown planning table'; END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER planning_policy_scope BEFORE INSERT ON "PlanningItemPolicy" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_mps_scope BEFORE INSERT ON "MpsVersion" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_line_scope BEFORE INSERT ON "MpsLine" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_run_scope BEFORE INSERT ON "MrpRun" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_demand_scope BEFORE INSERT ON "MrpDemand" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_order_scope BEFORE INSERT ON "PlannedOrder" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE TRIGGER planning_pegging_scope BEFORE INSERT ON "Pegging" FOR EACH ROW EXECUTE FUNCTION planning_scope_guard();
CREATE FUNCTION planning_order_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE creator text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Do not delete plan suggestions'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'PROPOSED' OR NEW.revision<>1 THEN RAISE EXCEPTION 'Suggestion starts proposed'; END IF; RETURN NEW; END IF;
 IF (to_jsonb(NEW)-ARRAY['status','revision','approvedById','convertedRequestId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','approvedById','convertedRequestId']) OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Suggestion identity frozen'; END IF;
 SELECT "createdById" INTO STRICT creator FROM "MrpRun" WHERE id=NEW."runId";
 IF OLD.status='PROPOSED' AND NEW.status='APPROVED' AND NEW."approvedById" IS NOT NULL AND NEW."approvedById"<>creator THEN RETURN NEW; END IF;
 IF OLD.status='APPROVED' AND NEW.status='CONVERTED' AND NEW."approvedById"=OLD."approvedById" AND NEW.kind<>'CUSTOMER_REQUEST' THEN
  IF NEW.kind='BUY' AND NEW."convertedRequestId" IS NOT NULL AND EXISTS(SELECT 1 FROM "PurchaseRequest" q JOIN "MrpRun" r ON r.id=NEW."runId" WHERE q.id=NEW."convertedRequestId" AND q."departmentId"=r."departmentId" AND q.status='DRAFT') THEN RETURN NEW; END IF;
  IF NEW.kind='MAKE' AND NEW."convertedRequestId" IS NULL AND EXISTS(SELECT 1 FROM "BusinessDocument" WHERE "planningOrderId"=NEW.id AND status='DRAFT') THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'Invalid suggestion transition';
END $$;
CREATE TRIGGER planning_order_guard BEFORE INSERT OR UPDATE OR DELETE ON "PlannedOrder" FOR EACH ROW EXECUTE FUNCTION planning_order_guard();

-- Preserve the original kind check, adding only a typed, independently guarded planning origin for derived MTO work.
ALTER TABLE "BusinessDocument" DROP CONSTRAINT "BusinessDocument_kind_check";
ALTER TABLE "BusinessDocument" ADD CONSTRAINT "BusinessDocument_kind_check" CHECK (
 (kind='SALES_ORDER' AND "customerId" IS NOT NULL AND "productionMode" IS NOT NULL AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NULL AND "planningOrderId" IS NULL) OR
 (kind='STOCK_PLAN' AND "customerId" IS NULL AND "productionMode"='MTS' AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NULL AND "totalAmount"=0 AND "planningOrderId" IS NULL) OR
 (kind='CONTRACT' AND "customerId" IS NULL AND "productionMode" IS NULL AND "sourceLineId" IS NULL AND "productVersionId" IS NULL AND "plannedQuantity" IS NULL AND "orderId" IS NOT NULL AND "currentVersion" IS NOT NULL AND "totalAmount"=0 AND "planningOrderId" IS NULL) OR
 (kind='WORK_ORDER' AND "customerId" IS NULL AND "orderId" IS NULL AND "productVersionId" IS NOT NULL AND "plannedQuantity">0 AND "startDate" IS NOT NULL AND "totalAmount"=0 AND ("productionMode"='MTS' OR "productionMode"='MTO' AND ("sourceLineId" IS NOT NULL OR "planningOrderId" IS NOT NULL)))
);
CREATE FUNCTION planning_work_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='UPDATE' AND NEW."planningOrderId" IS DISTINCT FROM OLD."planningOrderId" THEN RAISE EXCEPTION 'Planning work origin immutable'; END IF;
 IF NEW."planningOrderId" IS NOT NULL AND (TG_OP='INSERT' OR (NEW."productVersionId",NEW."plannedQuantity",NEW."bomRevisionId",NEW."departmentId",NEW."startDate",NEW."dueDate") IS DISTINCT FROM (OLD."productVersionId",OLD."plannedQuantity",OLD."bomRevisionId",OLD."departmentId",OLD."startDate",OLD."dueDate")) AND NOT EXISTS(SELECT 1 FROM "PlannedOrder" p JOIN "MrpRun" r ON r.id=p."runId" WHERE p.id=NEW."planningOrderId" AND p.status='APPROVED' AND p.kind='MAKE' AND p."productVersionId"=NEW."productVersionId" AND p.quantity=NEW."plannedQuantity" AND p."bomRevisionId"=NEW."bomRevisionId" AND r."departmentId"=NEW."departmentId" AND p."startOn"=NEW."startDate" AND p."dueDate"=NEW."dueDate") THEN RAISE EXCEPTION 'Planning work source mismatch'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER planning_work_guard BEFORE INSERT OR UPDATE ON "BusinessDocument" FOR EACH ROW EXECUTE FUNCTION planning_work_guard();
INSERT INTO "Permission"(code,name) VALUES ('planning.read','查看计划及物料缺口'),('planning.write','编制计划版本和物料策略'),('planning.run','运行和复算MRP'),('planning.review','独立审核计划及转单建议'),('planning.convert','将审核建议转现有业务草稿'),('planning.customer.use','计划中使用明确客户来料');
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT r.id,p.code,CASE WHEN r.code='SUPERVISOR' THEN 'DEPARTMENT'::"DataScope" ELSE 'ALL'::"DataScope" END FROM "Role" r CROSS JOIN "Permission" p WHERE r."builtIn" AND r.code IN ('ADMIN','BOSS','SUPERVISOR') AND p.code LIKE 'planning.%' AND (r.code<>'SUPERVISOR' OR p.code<>'planning.customer.use') ON CONFLICT DO NOTHING;
CREATE FUNCTION planning_pegging_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "MrpDemand"; supplied numeric; cap numeric; used numeric; snap jsonb;
BEGIN
 SELECT * INTO STRICT d FROM "MrpDemand" WHERE id=CASE WHEN TG_TABLE_NAME='MrpDemand' THEN NEW.id ELSE NEW."demandId" END;
 SELECT COALESCE(sum(quantity),0) INTO supplied FROM "Pegging" WHERE "demandId"=d.id;
 IF supplied<>d."fulfilledQuantity" THEN RAISE EXCEPTION 'Demand pegging must conserve fulfilled quantity'; END IF;
 IF TG_TABLE_NAME='Pegging' THEN
  SELECT "inputSnapshot"::jsonb INTO snap FROM "MrpRun" WHERE id=NEW."runId";
  IF NEW.kind='PLANNED' THEN SELECT p.quantity-md."netQuantity" INTO STRICT cap FROM "PlannedOrder" p JOIN "MrpDemand" md ON md.id=p."demandId" WHERE p.id=NEW."plannedOrderId" AND p."runId"=NEW."runId";
  ELSE SELECT (x->>'quantity')::numeric INTO STRICT cap FROM jsonb_array_elements(snap->'supplies') x WHERE x->>'key'=NEW."supplyKey"; END IF;
  SELECT sum("supplyQuantity") INTO used FROM "Pegging" WHERE "runId"=NEW."runId" AND "supplyKey"=NEW."supplyKey";
  IF used>cap THEN RAISE EXCEPTION 'Supply cannot be allocated twice'; END IF;
  IF NEW."balanceId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StockBalance" b JOIN "Lot" l ON l.id=b."lotId" JOIN "StockOwner" o ON o.id=l."ownerId" JOIN "Location" loc ON loc.id=b."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" JOIN "MrpRun" r ON r.id=NEW."runId" WHERE b.id=NEW."balanceId" AND l."productVersionId"=NEW."supplyProductVersionId" AND w."departmentId"=r."departmentId" AND b.quality='RELEASED' AND (o.kind='COMPANY' OR d."useCustomerMaterial" AND o."customerId"=d."customerId")) THEN RAISE EXCEPTION 'Pegging ownership, quality or department mismatch'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER planning_demand_conservation AFTER INSERT ON "MrpDemand" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION planning_pegging_conservation();
CREATE CONSTRAINT TRIGGER planning_pegging_conservation AFTER INSERT ON "Pegging" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION planning_pegging_conservation();

CREATE OR REPLACE FUNCTION production_ownership_safety() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "ProductionReceipt" r JOIN "Lot" lot ON lot.id=r."lotId" JOIN "StockOwner" own ON own.id=lot."ownerId" JOIN "ProductionExecution" e ON e.id=r."executionId" JOIN "BusinessDocument" w ON w.id=e."workOrderId" LEFT JOIN "DocumentLine" sl ON sl.id=w."sourceLineId" LEFT JOIN "BusinessDocument" sales ON sales.id=sl."documentId" LEFT JOIN "PlannedOrder" plan ON plan.id=w."planningOrderId" LEFT JOIN "MrpDemand" demand ON demand.id=plan."demandId" LEFT JOIN "MpsLine" mps ON mps.id=demand."mpsLineId" WHERE (own."customerId" IS NOT NULL AND own."customerId" IS DISTINCT FROM COALESCE(sales."customerId",mps."customerId")) OR
  EXISTS(SELECT 1 FROM "ProductionMaterial" m JOIN "ProductionMaterialLine" ml ON ml."documentId"=m.id JOIN "StockBalance" b ON b.id=ml."balanceId" JOIN "Lot" material_lot ON material_lot.id=b."lotId" JOIN "StockOwner" material_owner ON material_owner.id=material_lot."ownerId" WHERE m."executionId"=e.id AND m.kind='ISSUE' AND m.status='POSTED' AND material_owner."customerId" IS NOT NULL AND material_owner."customerId" IS DISTINCT FROM own."customerId")) THEN RAISE EXCEPTION 'Customer material output ownership must remain explicit and consistent'; END IF;
 RETURN NULL;
END $$;
