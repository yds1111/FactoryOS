-- Incremental external custody and approval protection; existing history is untouched.
ALTER TABLE "OutsourceOrder" ADD CONSTRAINT "OutsourceOrder_values" CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','CLOSED','CANCELLED') AND kind IN ('PROCESS','ASSEMBLY') AND "plannedQuantity">0 AND "unitFee">=0 AND currency='CNY' AND revision>0 AND (status NOT IN ('APPROVED','CLOSED') OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById"));
ALTER TABLE "OutsourceIssue" ADD CONSTRAINT "OutsourceIssue_values" CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND quantity>0 AND revision>0 AND (status NOT IN ('APPROVED','POSTED') OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById") AND (status<>'POSTED' OR "inventoryId" IS NOT NULL AND "freezeInventoryId" IS NOT NULL));
ALTER TABLE "OutsourceReceipt" ADD CONSTRAINT "OutsourceReceipt_values" CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND mode IN ('RETURN','DIRECT','REWORK') AND "goodQuantity">=0 AND "badQuantity">=0 AND "reworkQuantity">=0 AND "scrapQuantity">=0 AND "lossQuantity">=0 AND "goodQuantity"+"badQuantity"+"reworkQuantity"+"scrapQuantity"+"lossQuantity">0 AND revision>0 AND (mode='RETURN')=("destinationId" IS NOT NULL) AND (mode<>'REWORK' OR "goodQuantity"=0) AND (status NOT IN ('APPROVED','POSTED') OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById") AND length(trim("specificationVersion"))>0 AND length(trim("inspectionReference"))>0);
ALTER TABLE "OutsourceReport" ADD CONSTRAINT "OutsourceReport_values" CHECK (quantity>0 AND kind IN ('PROGRESS','REWORK','EXCEPTION') AND status IN ('SUBMITTED','APPROVED') AND revision>0 AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "approvedById"<>"createdById"));
ALTER TABLE "OutsourceFeeSource" ADD CONSTRAINT "OutsourceFeeSource_values" CHECK (quantity>0 AND "unitFee">=0 AND amount=round(quantity*"unitFee",2) AND status='CANDIDATE' AND currency='CNY');

CREATE FUNCTION outsource_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'External history is immutable'; END $$;
CREATE TRIGGER outsource_mutation_immutable BEFORE UPDATE OR DELETE ON "OutsourceMutation" FOR EACH ROW EXECUTE FUNCTION outsource_immutable();
CREATE TRIGGER outsource_event_immutable BEFORE UPDATE OR DELETE ON "OutsourceEvent" FOR EACH ROW EXECUTE FUNCTION outsource_immutable();
CREATE TRIGGER outsource_fee_immutable BEFORE UPDATE OR DELETE ON "OutsourceFeeSource" FOR EACH ROW EXECUTE FUNCTION outsource_immutable();
CREATE TRIGGER outsource_delivery_immutable BEFORE UPDATE OR DELETE ON "OutsourceDeliveryLink" FOR EACH ROW EXECUTE FUNCTION outsource_immutable();

CREATE FUNCTION outsource_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'External records cannot be deleted'; END IF;
 IF OLD.status IN ('POSTED','CLOSED','CANCELLED') OR TG_TABLE_NAME='OutsourceReport' AND OLD.status='APPROVED' THEN RAISE EXCEPTION 'External posted records are immutable'; END IF;
 IF NEW.revision<>OLD.revision+1 AND to_jsonb(NEW)-ARRAY['inventoryId','freezeInventoryId','returnInventoryId'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['inventoryId','freezeInventoryId','returnInventoryId'] THEN RAISE EXCEPTION 'External revision conflict'; END IF;
 IF OLD.status<>'DRAFT' AND to_jsonb(NEW)-ARRAY['status','revision','approvedById','inventoryId','freezeInventoryId','returnInventoryId'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById','inventoryId','freezeInventoryId','returnInventoryId'] THEN RAISE EXCEPTION 'Submitted external snapshot cannot be replaced'; END IF;
 IF TG_TABLE_NAME='OutsourceOrder' AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status='CLOSED')) THEN RAISE EXCEPTION 'Invalid external order transition'; END IF;
 IF TG_TABLE_NAME IN ('OutsourceIssue','OutsourceReceipt') AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status IN ('APPROVED','POSTED'))) THEN RAISE EXCEPTION 'Invalid external stock transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER outsource_order_history BEFORE UPDATE OR DELETE ON "OutsourceOrder" FOR EACH ROW EXECUTE FUNCTION outsource_history_guard();
CREATE TRIGGER outsource_issue_history BEFORE UPDATE OR DELETE ON "OutsourceIssue" FOR EACH ROW EXECUTE FUNCTION outsource_history_guard();
CREATE TRIGGER outsource_receipt_history BEFORE UPDATE OR DELETE ON "OutsourceReceipt" FOR EACH ROW EXECUTE FUNCTION outsource_history_guard();
CREATE TRIGGER outsource_report_history BEFORE UPDATE OR DELETE ON "OutsourceReport" FOR EACH ROW EXECUTE FUNCTION outsource_history_guard();

CREATE FUNCTION outsource_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o "OutsourceOrder"; x "OutsourceIssue"; r "OutsourceReceipt"; b "StockBalance"; l "Lot"; w "BusinessDocument"; loc "Location"; wh "Warehouse"; used numeric; expected numeric;
BEGIN
 IF TG_TABLE_NAME='OutsourceOrder' THEN SELECT * INTO o FROM "OutsourceOrder" WHERE id=NEW.id;
 ELSIF TG_TABLE_NAME='OutsourceIssue' THEN SELECT * INTO x FROM "OutsourceIssue" WHERE id=NEW.id; SELECT * INTO o FROM "OutsourceOrder" WHERE id=x."orderId";
 ELSIF TG_TABLE_NAME='OutsourceReceipt' THEN SELECT * INTO r FROM "OutsourceReceipt" WHERE id=NEW.id; SELECT * INTO x FROM "OutsourceIssue" WHERE id=r."issueId"; SELECT * INTO o FROM "OutsourceOrder" WHERE id=x."orderId";
 ELSE SELECT * INTO o FROM "OutsourceOrder" WHERE id=NEW."orderId"; END IF;
 SELECT * INTO w FROM "BusinessDocument" WHERE id=o."workOrderId";
 SELECT * INTO loc FROM "Location" WHERE id=o."externalLocationId"; SELECT * INTO wh FROM "Warehouse" WHERE id=loc."warehouseId";
 IF w.kind<>'WORK_ORDER' OR w."productVersionId"<>o."productVersionId" OR w."departmentId"<>o."departmentId" OR wh.kind<>'OUTSOURCE' OR wh."supplierId" IS DISTINCT FROM o."supplierId" OR wh."departmentId"<>o."departmentId" OR o."plannedQuantity">w."plannedQuantity" THEN RAISE EXCEPTION 'External source and custody mismatch'; END IF;
 IF o."operationId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "WorkOrderOperation" op JOIN "ProductionExecution" e ON e.id=op."executionId" WHERE op.id=o."operationId" AND e."workOrderId"=w.id) THEN RAISE EXCEPTION 'External operation mismatch'; END IF;
 SELECT coalesce(sum(quantity),0) INTO used FROM "OutsourceIssue" WHERE "orderId"=o.id AND status<>'CANCELLED'; IF used>o."plannedQuantity" THEN RAISE EXCEPTION 'External issue exceeds plan'; END IF;
 IF x.id IS NOT NULL THEN
 SELECT * INTO b FROM "StockBalance" WHERE id=x."balanceId"; SELECT * INTO l FROM "Lot" WHERE id=b."lotId";
 IF l."productVersionId"<>o."productVersionId" OR b.quality<>'RELEASED' OR x.quantity<>round(x.quantity,l."quantityScale") THEN RAISE EXCEPTION 'External lot or precision mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "StockOwner" so WHERE so.id=l."ownerId" AND so.kind='CUSTOMER' AND NOT EXISTS(SELECT 1 FROM "DocumentLine" dl JOIN "BusinessDocument" so2 ON so2.id=dl."documentId" WHERE dl.id=w."sourceLineId" AND so2."customerId"=so."customerId")) THEN RAISE EXCEPTION 'Customer material scope mismatch'; END IF;
 SELECT coalesce(sum("goodQuantity"+"badQuantity"+"scrapQuantity"+"lossQuantity"+CASE WHEN status='POSTED' THEN 0 ELSE "reworkQuantity" END),0) INTO used FROM "OutsourceReceipt" WHERE "issueId"=x.id AND status<>'CANCELLED'; IF used>x.quantity THEN RAISE EXCEPTION 'External receipt exceeds issued quantity'; END IF;
 IF x.status='POSTED' AND (NOT EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=x."inventoryId" AND d.status='POSTED' AND d.kind='MOVE' AND d."sourceFactKey"='outsource:issue:'||x.id) OR NOT EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=x."freezeInventoryId" AND d.status='POSTED' AND d.kind='QUALITY' AND d."sourceFactKey"='outsource:pending:'||x.id)) THEN RAISE EXCEPTION 'External issue inventory incomplete'; END IF;
 END IF;
 IF r.id IS NOT NULL THEN
 IF x.status<>'POSTED' OR r."businessDate"<x."businessDate" OR (r."goodQuantity"<>round(r."goodQuantity",l."quantityScale") OR r."badQuantity"<>round(r."badQuantity",l."quantityScale") OR r."scrapQuantity"<>round(r."scrapQuantity",l."quantityScale") OR r."lossQuantity"<>round(r."lossQuantity",l."quantityScale") OR r."reworkQuantity"<>round(r."reworkQuantity",l."quantityScale")) THEN RAISE EXCEPTION 'External inspection source invalid'; END IF;
 IF r.status='POSTED' THEN
 IF r."goodQuantity"+r."badQuantity">0 AND NOT EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=r."inventoryId" AND d.status='POSTED' AND d.kind='QUALITY' AND d."sourceFactKey"='outsource:quality:'||r.id) THEN RAISE EXCEPTION 'External quality facts missing'; END IF;
 IF r.mode='RETURN' AND r."goodQuantity"+r."badQuantity">0 AND NOT EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=r."returnInventoryId" AND d.status='POSTED' AND d.kind='MOVE' AND d."sourceFactKey"='outsource:return:'||r.id) THEN RAISE EXCEPTION 'External return facts missing'; END IF;
 IF r."goodQuantity">0 AND NOT EXISTS(SELECT 1 FROM "OutsourceFeeSource" f WHERE f."receiptId"=r.id AND f.quantity=r."goodQuantity" AND f."unitFee"=o."unitFee" AND f."supplierId"=o."supplierId") THEN RAISE EXCEPTION 'External fee candidate missing'; END IF;
 END IF; END IF;
 IF TG_TABLE_NAME='OutsourceReport' THEN SELECT coalesce(sum(quantity),0) INTO used FROM "OutsourceReport" WHERE "orderId"=o.id AND status='APPROVED' AND kind='PROGRESS'; IF used>o."plannedQuantity" THEN RAISE EXCEPTION 'External progress exceeds plan'; END IF; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER outsource_order_consistency AFTER INSERT OR UPDATE ON "OutsourceOrder" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_consistency();
CREATE CONSTRAINT TRIGGER outsource_issue_consistency AFTER INSERT OR UPDATE ON "OutsourceIssue" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_consistency();
CREATE CONSTRAINT TRIGGER outsource_receipt_consistency AFTER INSERT OR UPDATE ON "OutsourceReceipt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_consistency();
CREATE CONSTRAINT TRIGGER outsource_report_consistency AFTER INSERT OR UPDATE ON "OutsourceReport" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_consistency();

CREATE FUNCTION outsource_delivery_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r "OutsourceReceipt"; x "OutsourceIssue"; o "OutsourceOrder"; dl "DeliveryLine"; b "StockBalance"; used numeric;
BEGIN
 IF TG_TABLE_NAME='OutsourceDeliveryLink' THEN SELECT * INTO dl FROM "DeliveryLine" WHERE id=NEW."deliveryLineId";
 ELSIF TG_TABLE_NAME='DeliveryLine' THEN SELECT * INTO dl FROM "DeliveryLine" WHERE id=NEW.id;
 ELSE
 IF NEW.status IN ('SUBMITTED','APPROVED','OUTBOUND','SHIPPED') AND EXISTS(SELECT 1 FROM "DeliveryLine" d JOIN "StockBalance" b2 ON b2.id=d."balanceId" JOIN "OutsourceOrder" o2 ON o2."externalLocationId"=b2."locationId" WHERE d."deliveryId"=NEW.id AND NOT EXISTS(SELECT 1 FROM "OutsourceDeliveryLink" k WHERE k."deliveryLineId"=d.id)) THEN RAISE EXCEPTION 'External direct delivery requires approved quality linkage'; END IF; RETURN NULL;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM "OutsourceDeliveryLink" k WHERE k."deliveryLineId"=dl.id) THEN RETURN NULL; END IF;
 SELECT rr.* INTO r FROM "OutsourceReceipt" rr JOIN "OutsourceDeliveryLink" k ON k."receiptId"=rr.id WHERE k."deliveryLineId"=dl.id;
 SELECT * INTO x FROM "OutsourceIssue" WHERE id=r."issueId"; SELECT * INTO o FROM "OutsourceOrder" WHERE id=x."orderId"; SELECT * INTO b FROM "StockBalance" WHERE id=dl."balanceId";
 IF r.status<>'POSTED' OR r.mode<>'DIRECT' OR b."locationId"<>o."externalLocationId" OR b.quality<>'RELEASED' OR b."lotId"<>(SELECT "lotId" FROM "StockBalance" WHERE id=x."balanceId") THEN RAISE EXCEPTION 'External delivery trace mismatch'; END IF;
 IF (SELECT w."sourceLineId" FROM "BusinessDocument" w WHERE w.id=o."workOrderId") IS NOT NULL AND dl."salesLineId" IS DISTINCT FROM (SELECT w."sourceLineId" FROM "BusinessDocument" w WHERE w.id=o."workOrderId") THEN RAISE EXCEPTION 'External delivery sales origin mismatch'; END IF;
 SELECT coalesce(sum(l.quantity),0) INTO used FROM "OutsourceDeliveryLink" k JOIN "DeliveryLine" l ON l.id=k."deliveryLineId" WHERE k."receiptId"=r.id; IF used>r."goodQuantity" THEN RAISE EXCEPTION 'External delivery exceeds inspected quantity'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER outsource_delivery_link_check AFTER INSERT ON "OutsourceDeliveryLink" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_delivery_check();
CREATE CONSTRAINT TRIGGER outsource_delivery_line_check AFTER INSERT OR UPDATE ON "DeliveryLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_delivery_check();
CREATE CONSTRAINT TRIGGER outsource_delivery_header_check AFTER INSERT OR UPDATE ON "Delivery" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_delivery_check();

CREATE FUNCTION outsource_inventory_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument"; r "OutsourceReceipt"; x "OutsourceIssue"; o "OutsourceOrder"; source text; expected numeric; f "StockBalance"; t "StockBalance"; ln "InventoryLine"; n int;
BEGIN
 SELECT * INTO d FROM "InventoryDocument" WHERE id=NEW.id; IF d.status<>'POSTED' THEN RETURN NULL; END IF;
 IF d."sourceFactKey" NOT LIKE 'outsource:%' THEN
 IF EXISTS(SELECT 1 FROM "InventoryLine" l JOIN "StockBalance" b ON b.id IN(l."fromBalanceId",l."toBalanceId") JOIN "OutsourceOrder" o2 ON o2."externalLocationId"=b."locationId" WHERE l."documentId"=d.id) AND d."sourceFactKey" NOT LIKE 'delivery:%' THEN RAISE EXCEPTION 'External custody stock requires domain workflow'; END IF; RETURN NULL; END IF;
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
CREATE CONSTRAINT TRIGGER outsource_inventory_document_check AFTER INSERT OR UPDATE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_inventory_check();

INSERT INTO "Permission"(code,name) VALUES ('outsource.read','查看外协、在外库存及对账') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.write','编制外协订单及组装反馈') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.approve','审核外协订单及组装反馈') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.issue','登记外协交接') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.issue.approve','审核外协发出') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.post','外协库存过账') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.inspect','记录外协检验与损耗') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.inspect.approve','复核外协检验') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('outsource.link','关联外协直交凭据') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.write','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.issue','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.issue.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.post','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.inspect','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.inspect.approve','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.link','ALL'::"DataScope" FROM "Role" WHERE code='ADMIN' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','ALL'::"DataScope" FROM "Role" WHERE code='BOSS' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.issue.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.inspect.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.link','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='SUPERVISOR' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='PURCHASE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.write','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='PURCHASE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.link','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='PURCHASE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.issue','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.post','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='WAREHOUSE' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.inspect','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.inspect.approve','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.post','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='QUALITY' AND "builtIn"=true ON CONFLICT DO NOTHING;
