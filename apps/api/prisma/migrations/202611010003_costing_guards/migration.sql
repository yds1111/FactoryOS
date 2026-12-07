ALTER TABLE "ValuationPolicyVersion" ADD CHECK(method IN ('FIFO','MOVING_AVERAGE','PERIOD_AVERAGE') AND version>0 AND "effectiveFrom"<="effectiveTo" AND "confirmationStatus"='UNCONFIRMED');
ALTER TABLE "ValuationRun" ADD CHECK(status IN ('SIMULATED','REVIEWED') AND revision>0 AND "fromDate"<="toDate" AND (status<>'REVIEWED' OR "reviewedById" IS NOT NULL AND "reviewedById"<>"createdById"));
ALTER TABLE "InventoryValueEntry" ADD CHECK(kind IN ('RECEIPT','ISSUE','TRANSFER','CUSTODY') AND quantity>0 AND amount>=0 AND basis IN ('ESTIMATED','ACTUAL','MIXED','CUSTODY') AND "ownerKindSnapshot" IN ('COMPANY','CUSTOMER') AND ("ownerKindSnapshot"<>'CUSTOMER' OR amount=0 AND kind='CUSTODY' AND basis='CUSTODY'));
ALTER TABLE "ValuationLayer" ADD CHECK(quantity>0 AND amount>=0 AND position>0 AND basis IN ('ESTIMATED','ACTUAL'));
ALTER TABLE "ValuationConsumption" ADD CHECK(quantity>0 AND amount>=0);
ALTER TABLE "CostObject" ADD CHECK(num_nonnulls("orderId","workOrderId","productVersionId","milestoneId")>0 AND stage IN ('WIP','FINISHED','DELIVERED','PROJECT'));
ALTER TABLE "CostEntry" ADD CHECK(side IN ('COST','REVENUE') AND category IN ('MATERIAL','LABOR','OVERHEAD','OUTSOURCE','LOGISTICS','ENGINEERING','SALES','ADJUSTMENT') AND basis IN ('ESTIMATED','ACTUAL') AND amount<>0 AND (amount>0 OR "adjustmentOfId" IS NOT NULL) AND "sourceKey" LIKE 'SIM:%' AND "economicKey" LIKE 'SIM:%' AND num_nonnulls("valueEntryId","outsourceFeeId","journalLineId")<=1);
ALTER TABLE "CostRun" ADD CHECK(status IN ('SIMULATED','REVIEWED') AND revision>0 AND (status<>'REVIEWED' OR "reviewedById" IS NOT NULL AND "reviewedById"<>"createdById"));
ALTER TABLE "CostAllocation" ADD CHECK(amount<>0);
ALTER TABLE "FinancialReportMappingVersion" ADD CHECK(version>0 AND "effectiveFrom"<="effectiveTo" AND "confirmationStatus"='UNCONFIRMED');
ALTER TABLE "FinancialReportAccountMap" ADD CHECK(section IN ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE') AND (NOT "isCash" OR section='ASSET'));
ALTER TABLE "FinancialCashFlowTag" ADD CHECK(activity IN ('OPERATING','INVESTING','FINANCING','INTERNAL'));
CREATE FUNCTION costing_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'costing facts immutable'; END $$;
CREATE TRIGGER costing_policy_immutable BEFORE UPDATE OR DELETE ON "ValuationPolicyVersion" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_value_immutable BEFORE UPDATE OR DELETE ON "InventoryValueEntry" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_layer_immutable BEFORE UPDATE OR DELETE ON "ValuationLayer" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_consumption_immutable BEFORE UPDATE OR DELETE ON "ValuationConsumption" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_object_immutable BEFORE UPDATE OR DELETE ON "CostObject" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_entry_immutable BEFORE UPDATE OR DELETE ON "CostEntry" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_runentry_immutable BEFORE UPDATE OR DELETE ON "CostRunEntry" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_allocation_immutable BEFORE UPDATE OR DELETE ON "CostAllocation" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_mapping_immutable BEFORE UPDATE OR DELETE ON "FinancialReportMappingVersion" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_accountmap_immutable BEFORE UPDATE OR DELETE ON "FinancialReportAccountMap" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_cashtag_immutable BEFORE UPDATE OR DELETE ON "FinancialCashFlowTag" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE TRIGGER costing_mutation_immutable BEFORE UPDATE OR DELETE ON "CostingMutation" FOR EACH ROW EXECUTE FUNCTION costing_immutable();
CREATE FUNCTION costing_run_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'cost runs retained'; END IF;
 IF TG_OP='INSERT' THEN IF NEW.status<>'SIMULATED' OR NEW.revision<>1 OR NEW."reviewedById" IS NOT NULL THEN RAISE EXCEPTION 'simulation run starts unreviewed'; END IF;
 ELSE IF (to_jsonb(NEW)-ARRAY['status','revision','reviewedById']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','reviewedById']) OR OLD.status<>'SIMULATED' OR NEW.status<>'REVIEWED' OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'run history frozen'; END IF; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER costing_valuation_run BEFORE INSERT OR UPDATE OR DELETE ON "ValuationRun" FOR EACH ROW EXECUTE FUNCTION costing_run_guard();
CREATE TRIGGER costing_cost_run BEFORE INSERT OR UPDATE OR DELETE ON "CostRun" FOR EACH ROW EXECUTE FUNCTION costing_run_guard();
CREATE FUNCTION costing_value_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "InventoryValueEntry"; l "ValuationLayer"; m "StockMovement"; r "ValuationRun"; q numeric; val numeric;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'InventoryValueEntry' THEN
  SELECT * INTO STRICT m FROM "StockMovement" WHERE id=NEW."movementId";
  SELECT * INTO STRICT r FROM "ValuationRun" WHERE id=NEW."runId";
  IF r."bookId"<>NEW."bookId" OR r.status<>'SIMULATED' OR m.quantity<>NEW.quantity OR NOT EXISTS(SELECT 1 FROM "StockBalance" b JOIN "Lot" lot ON lot.id=b."lotId" JOIN "StockOwner" own ON own.id=lot."ownerId" JOIN "Location" loc ON loc.id=b."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" JOIN "AccountingBook" bk ON bk.id=NEW."bookId" JOIN "InventoryLine" il ON il.id=m."lineId" JOIN "InventoryDocument" d ON d.id=il."documentId" WHERE b.id=m."balanceId" AND own.kind=NEW."ownerKindSnapshot" AND w."departmentId"=bk."departmentId" AND d."departmentId"=bk."departmentId" AND d.status='POSTED' AND d."businessDate"=NEW."businessDate") THEN RAISE EXCEPTION 'value scope/source mismatch'; END IF;
 WHEN 'ValuationLayer' THEN
  SELECT * INTO STRICT e FROM "InventoryValueEntry" WHERE id=NEW."entryId";
  IF e."bookId"<>NEW."bookId" OR e."ownerKindSnapshot"<>'COMPANY' OR NOT EXISTS(SELECT 1 FROM "StockMovement" WHERE id=e."movementId" AND direction='IN' AND "balanceId"=NEW."balanceId") THEN RAISE EXCEPTION 'customer or outbound cannot create value layer'; END IF;
  IF NEW."originLayerId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "ValuationLayer" origin WHERE origin.id=NEW."originLayerId" AND origin."bookId"=NEW."bookId" AND origin.basis=NEW.basis AND origin."priorityAt"=NEW."priorityAt") THEN RAISE EXCEPTION 'transfer origin mismatch'; END IF;
 WHEN 'ValuationConsumption' THEN
  SELECT * INTO STRICT l FROM "ValuationLayer" WHERE id=NEW."layerId" FOR UPDATE;
  SELECT * INTO STRICT e FROM "InventoryValueEntry" WHERE id=NEW."entryId";
  IF e."bookId"<>l."bookId" OR e."ownerKindSnapshot"<>'COMPANY' OR NOT EXISTS(SELECT 1 FROM "StockMovement" WHERE id=e."movementId" AND direction='OUT' AND "balanceId"=l."balanceId") THEN RAISE EXCEPTION 'value consumption scope'; END IF;
  SELECT COALESCE(sum(quantity),0),COALESCE(sum(amount),0) INTO q,val FROM "ValuationConsumption" WHERE "layerId"=l.id;
  IF q+NEW.quantity>l.quantity OR val+NEW.amount>l.amount THEN RAISE EXCEPTION 'negative value layer forbidden'; END IF;
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER costing_value_scope BEFORE INSERT ON "InventoryValueEntry" FOR EACH ROW EXECUTE FUNCTION costing_value_scope();
CREATE TRIGGER costing_layer_scope BEFORE INSERT ON "ValuationLayer" FOR EACH ROW EXECUTE FUNCTION costing_value_scope();
CREATE TRIGGER costing_consumption_scope BEFORE INSERT ON "ValuationConsumption" FOR EACH ROW EXECUTE FUNCTION costing_value_scope();
CREATE FUNCTION costing_value_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE eid text; e "InventoryValueEntry"; m "StockMovement"; q numeric; val numeric; paired "InventoryValueEntry";
BEGIN
 CASE TG_TABLE_NAME WHEN 'InventoryValueEntry' THEN eid:=NEW.id; ELSE eid:=NEW."entryId"; END CASE;
 SELECT * INTO STRICT e FROM "InventoryValueEntry" WHERE id=eid;
 SELECT * INTO STRICT m FROM "StockMovement" WHERE id=e."movementId";
 IF e.kind='CUSTODY' THEN
  IF EXISTS(SELECT 1 FROM "ValuationLayer" WHERE "entryId"=eid) OR EXISTS(SELECT 1 FROM "ValuationConsumption" WHERE "entryId"=eid) THEN RAISE EXCEPTION 'customer property cannot enter company assets'; END IF;
 ELSIF m.direction='IN' THEN SELECT COALESCE(sum(quantity),0),COALESCE(sum(amount),0) INTO q,val FROM "ValuationLayer" WHERE "entryId"=eid; IF q<>e.quantity OR val<>e.amount THEN RAISE EXCEPTION 'inbound layer conservation'; END IF;
 ELSE SELECT COALESCE(sum(quantity),0),COALESCE(sum(amount),0) INTO q,val FROM "ValuationConsumption" WHERE "entryId"=eid; IF q<>e.quantity OR val<>e.amount THEN RAISE EXCEPTION 'outbound value conservation'; END IF; END IF;
 IF e.kind='TRANSFER' THEN
  SELECT ev.* INTO STRICT paired FROM "InventoryValueEntry" ev JOIN "StockMovement" sm ON sm.id=ev."movementId" WHERE ev."bookId"=e."bookId" AND sm."lineId"=m."lineId" AND sm.direction<>m.direction;
  IF paired.quantity<>e.quantity OR paired.amount<>e.amount OR paired."ownerKindSnapshot"<>e."ownerKindSnapshot" THEN RAISE EXCEPTION 'transfer value must conserve'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER costing_entry_conservation AFTER INSERT ON "InventoryValueEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION costing_value_conservation();
CREATE CONSTRAINT TRIGGER costing_layer_conservation AFTER INSERT ON "ValuationLayer" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION costing_value_conservation();
CREATE CONSTRAINT TRIGGER costing_consumption_conservation AFTER INSERT ON "ValuationConsumption" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION costing_value_conservation();
CREATE FUNCTION costing_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_entry "CostEntry"; parent "CostEntry";
BEGIN
 PERFORM 1 FROM "AccountingBook" WHERE id=NEW."bookId" FOR UPDATE;
 IF NEW."replacesEstimateId" IS NOT NULL THEN
  SELECT * INTO STRICT old_entry FROM "CostEntry" WHERE id=NEW."replacesEstimateId";
  IF old_entry."bookId"<>NEW."bookId" OR old_entry.basis<>'ESTIMATED' OR NEW.basis<>'ACTUAL' OR (old_entry."economicKey",old_entry.side,old_entry.category) IS DISTINCT FROM (NEW."economicKey",NEW.side,NEW.category) THEN RAISE EXCEPTION 'estimate replacement mismatch'; END IF;
 ELSIF NEW.basis='ACTUAL' AND EXISTS(SELECT 1 FROM "CostEntry" WHERE "bookId"=NEW."bookId" AND "economicKey"=NEW."economicKey" AND basis='ESTIMATED') THEN RAISE EXCEPTION 'actual must explicitly replace estimate'; END IF;
 IF NEW.basis='ESTIMATED' AND EXISTS(SELECT 1 FROM "CostEntry" WHERE "bookId"=NEW."bookId" AND "economicKey"=NEW."economicKey" AND basis='ACTUAL') THEN RAISE EXCEPTION 'cannot add estimate after actual'; END IF;
 IF NEW."adjustmentOfId" IS NOT NULL THEN SELECT * INTO STRICT parent FROM "CostEntry" WHERE id=NEW."adjustmentOfId"; IF parent."bookId"<>NEW."bookId" OR parent.basis<>'ACTUAL' OR NEW.basis<>'ACTUAL' OR NEW.category<>'ADJUSTMENT' OR parent.side<>NEW.side THEN RAISE EXCEPTION 'adjustment source mismatch'; END IF; END IF;
 IF NEW."valueEntryId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "InventoryValueEntry" WHERE id=NEW."valueEntryId" AND "bookId"=NEW."bookId" AND "ownerKindSnapshot"='COMPANY' AND kind='ISSUE' AND amount=NEW.amount AND basis=NEW.basis) THEN RAISE EXCEPTION 'material value source mismatch'; END IF;
 IF NEW."journalLineId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "JournalLine" l JOIN "Journal" j ON j.id=l."journalId" WHERE l.id=NEW."journalLineId" AND j."bookId"=NEW."bookId" AND j.status='POSTED' AND NEW.amount=CASE WHEN NEW.side='COST' THEN l.debit ELSE l.credit END) THEN RAISE EXCEPTION 'cost source must be posted'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER costing_entry_guard BEFORE INSERT ON "CostEntry" FOR EACH ROW EXECUTE FUNCTION costing_entry_guard();
CREATE FUNCTION costing_allocation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e "CostEntry"; r "CostRun"; object_book text; n numeric;
BEGIN
 SELECT * INTO STRICT e FROM "CostEntry" WHERE id=NEW."entryId" FOR UPDATE;
 SELECT * INTO STRICT r FROM "CostRun" WHERE id=NEW."runId";
 IF r."bookId"<>e."bookId" OR r.status<>'SIMULATED' OR EXISTS(SELECT 1 FROM "CostEntry" WHERE "replacesEstimateId"=e.id) THEN RAISE EXCEPTION 'cost run/source scope'; END IF;
 IF TG_TABLE_NAME='CostAllocation' THEN
  SELECT "bookId" INTO STRICT object_book FROM "CostObject" WHERE id=NEW."objectId";
  IF object_book<>e."bookId" OR sign(NEW.amount)<>sign(e.amount) OR NOT EXISTS(SELECT 1 FROM "CostRunEntry" WHERE "entryId"=e.id AND "runId"=r.id) THEN RAISE EXCEPTION 'allocation object mismatch'; END IF;
  SELECT COALESCE(sum(amount),0) INTO n FROM "CostAllocation" WHERE "entryId"=e.id;
  IF abs(n+NEW.amount)>abs(e.amount) THEN RAISE EXCEPTION 'allocation exceeds unique source'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER costing_runentry_guard BEFORE INSERT ON "CostRunEntry" FOR EACH ROW EXECUTE FUNCTION costing_allocation_guard();
CREATE TRIGGER costing_allocation_guard BEFORE INSERT ON "CostAllocation" FOR EACH ROW EXECUTE FUNCTION costing_allocation_guard();
CREATE FUNCTION costing_allocation_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE amount_source numeric; amount_allocated numeric;
BEGIN
 SELECT amount INTO STRICT amount_source FROM "CostEntry" WHERE id=NEW."entryId";
 SELECT COALESCE(sum(amount),0) INTO amount_allocated FROM "CostAllocation" WHERE "entryId"=NEW."entryId";
 IF amount_source<>amount_allocated THEN RAISE EXCEPTION 'allocation must conserve source amount'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER costing_runentry_conservation AFTER INSERT ON "CostRunEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION costing_allocation_conservation();
CREATE CONSTRAINT TRIGGER costing_allocation_conservation AFTER INSERT ON "CostAllocation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION costing_allocation_conservation();
CREATE FUNCTION costing_report_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mapping "FinancialReportMappingVersion";
BEGIN
 SELECT * INTO STRICT mapping FROM "FinancialReportMappingVersion" WHERE id=NEW."mappingId";
 IF TG_TABLE_NAME='FinancialReportAccountMap' THEN
  IF NOT EXISTS(SELECT 1 FROM "Account" WHERE id=NEW."accountId" AND "bookId"=mapping."bookId") OR EXISTS(SELECT 1 FROM "FinancialCashFlowTag" WHERE "mappingId"=mapping.id) THEN RAISE EXCEPTION 'mapping scope or used version frozen'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM "JournalLine" l JOIN "Journal" j ON j.id=l."journalId" JOIN "FinancialReportAccountMap" m ON m."accountId"=l."accountId" AND m."mappingId"=mapping.id WHERE l.id=NEW."journalLineId" AND j."bookId"=mapping."bookId" AND j.status='POSTED' AND j.kind<>'OPENING' AND m."isCash") THEN RAISE EXCEPTION 'cash tag must reference posted cash'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER costing_accountmap_scope BEFORE INSERT ON "FinancialReportAccountMap" FOR EACH ROW EXECUTE FUNCTION costing_report_scope();
CREATE TRIGGER costing_cashtag_scope BEFORE INSERT ON "FinancialCashFlowTag" FOR EACH ROW EXECUTE FUNCTION costing_report_scope();
INSERT INTO "Permission"(code,name) VALUES ('finance.cost.read','查看存货价值和经营成本'),('finance.cost.configure','配置模拟计价及成本规则'),('finance.valuation.run','执行存货模拟计价'),('finance.cost.write','编制唯一成本和收入来源'),('finance.cost.allocate','运行经营成本分摊'),('finance.cost.review','独立复核计价及分摊'),('finance.report.configure','配置模拟财务报表映射及现金分类'),('finance.cost.export','导出模拟成本和报表'),('finance.dashboard.read','查看授权经营驾驶舱汇总') ON CONFLICT DO NOTHING;
