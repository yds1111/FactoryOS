CREATE FUNCTION production_legacy_task_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."workOrderId" IS NOT NULL AND EXISTS(SELECT 1 FROM "ProductionExecution" WHERE "workOrderId"=NEW."workOrderId") THEN RAISE EXCEPTION 'Use operation assignments instead of legacy production tasks'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER production_legacy_task_guard BEFORE INSERT ON "EmployeeTask" FOR EACH ROW EXECUTE FUNCTION production_legacy_task_guard();
CREATE FUNCTION production_work_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "ProductionExecution" WHERE "workOrderId"=NEW.id) THEN
  IF (NEW.kind,NEW."plannedQuantity",NEW."departmentId",NEW."productVersionId",NEW."bomRevisionId",NEW."sourceLineId") IS DISTINCT FROM (OLD.kind,OLD."plannedQuantity",OLD."departmentId",OLD."productVersionId",OLD."bomRevisionId",OLD."sourceLineId") OR NEW.status='CANCELLED' THEN RAISE EXCEPTION 'Fixed operation work order identity immutable'; END IF;
  IF NEW.status='COMPLETED' AND EXISTS(SELECT 1 FROM "WorkOrderOperation" o JOIN "ProductionExecution" e ON e.id=o."executionId" WHERE e."workOrderId"=NEW.id AND o.status<>'COMPLETED') THEN RAISE EXCEPTION 'All operations must finish first'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_work_release_guard BEFORE UPDATE ON "BusinessDocument" FOR EACH ROW EXECUTE FUNCTION production_work_release_guard();
CREATE FUNCTION production_report_state_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."operationId" IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'DRAFT' OR NEW.revision<>1 THEN RAISE EXCEPTION 'Operation report starts draft'; END IF;
 ELSE
  IF OLD."operationId" IS NULL OR NOT((OLD.status IN ('DRAFT','RETURNED') AND NEW.status IN ('DRAFT','RETURNED','SUBMITTED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','RETURNED'))) THEN RAISE EXCEPTION 'Illegal operation report transition'; END IF;
 END IF;
 IF NEW.status IN ('SUBMITTED','APPROVED') AND EXISTS(SELECT 1 FROM "WorkReport" r WHERE r.id<>NEW.id AND r."authorId"=NEW."authorId" AND r."workDate"=NEW."workDate" AND r.status IN ('SUBMITTED','APPROVED') AND r."startMinute"<NEW."endMinute" AND r."endMinute">NEW."startMinute") THEN RAISE EXCEPTION 'Operation time overlaps daily or production report'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_report_state_guard BEFORE INSERT OR UPDATE ON "WorkReport" FOR EACH ROW EXECUTE FUNCTION production_report_state_guard();
CREATE FUNCTION production_stock_safety() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "InventoryLine"; d "InventoryDocument"; b "StockBalance";
BEGIN
 SELECT * INTO l FROM "InventoryLine" WHERE id=NEW."lineId";SELECT * INTO d FROM "InventoryDocument" WHERE id=l."documentId";SELECT * INTO b FROM "StockBalance" WHERE id=NEW."balanceId";
 IF NEW.direction='IN' AND EXISTS(SELECT 1 FROM "ProductionReceipt" WHERE "lotId"=b."lotId") THEN
  IF d.kind IN ('RECEIPT','PRODUCE','OPENING') AND NOT EXISTS(SELECT 1 FROM "ProductionReceipt" WHERE "inventoryId"=d.id) THEN RAISE EXCEPTION 'Do not receive final production output twice'; END IF;
  IF b.quality='RELEASED' AND NOT EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" WHERE q."releaseInventoryId"=d.id AND r."lotId"=b."lotId") AND NOT EXISTS(SELECT 1 FROM "ProductionInspection" q JOIN "ProductionReceipt" r ON r.id=q."receiptId" WHERE r."lotId"=b."lotId" AND q.status='RELEASED') THEN RAISE EXCEPTION 'Final production lot has not passed final inspection'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_stock_safety BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION production_stock_safety();
CREATE FUNCTION production_ownership_safety() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "ProductionReceipt" r JOIN "Lot" lot ON lot.id=r."lotId" JOIN "StockOwner" own ON own.id=lot."ownerId" JOIN "ProductionExecution" e ON e.id=r."executionId" JOIN "BusinessDocument" w ON w.id=e."workOrderId" LEFT JOIN "DocumentLine" sl ON sl.id=w."sourceLineId" LEFT JOIN "BusinessDocument" sales ON sales.id=sl."documentId" WHERE (own."customerId" IS NOT NULL AND own."customerId" IS DISTINCT FROM sales."customerId") OR
  EXISTS(SELECT 1 FROM "ProductionMaterial" m JOIN "ProductionMaterialLine" ml ON ml."documentId"=m.id JOIN "StockBalance" b ON b.id=ml."balanceId" JOIN "Lot" material_lot ON material_lot.id=b."lotId" JOIN "StockOwner" material_owner ON material_owner.id=material_lot."ownerId" WHERE m."executionId"=e.id AND m.kind='ISSUE' AND m.status='POSTED' AND material_owner."customerId" IS NOT NULL AND material_owner."customerId" IS DISTINCT FROM own."customerId")) THEN RAISE EXCEPTION 'Customer material output ownership must remain explicit and consistent'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER production_ownership_safety AFTER INSERT OR UPDATE ON "ProductionReceipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_ownership_safety();
CREATE CONSTRAINT TRIGGER production_ownership_safety AFTER INSERT OR UPDATE ON "ProductionMaterial" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION production_ownership_safety();
