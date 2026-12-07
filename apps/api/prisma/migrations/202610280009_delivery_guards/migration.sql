ALTER TABLE "Attachment" DROP CONSTRAINT "Attachment_owner_check";
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_owner_check" CHECK(num_nonnulls("customerId","supplierId","productVersionId","contractVersionId","reportId","purchaseRequestId","purchaseOrderVersionId","purchaseQuoteId","deliveryId","salesReturnId")=1);
ALTER TABLE "Delivery" ADD CHECK(status IN ('DRAFT','SUBMITTED','APPROVED','OUTBOUND','SHIPPED','CANCELLED') AND revision>0 AND "orderRevision">0 AND length(trim(note))>=3 AND (status NOT IN ('APPROVED','OUTBOUND','SHIPPED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById" IS DISTINCT FROM "submittedById" AND "inventoryId" IS NOT NULL)));
ALTER TABLE "SalesReturn" ADD CHECK(status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','CANCELLED') AND revision>0 AND length(trim(reason))>=3 AND (status NOT IN ('APPROVED','POSTED') OR ("approvedById" IS NOT NULL AND "approvedById"<>"createdById" AND "approvedById" IS DISTINCT FROM "submittedById" AND "inventoryId" IS NOT NULL)));
ALTER TABLE "DeliveryLine" ADD CHECK(position>0 AND quantity>0 AND "quantityScale" BETWEEN 0 AND 6 AND length(trim("unitSnapshot"))>0);
ALTER TABLE "SalesReturnLine" ADD CHECK(position>0 AND quantity>0);
ALTER TABLE "AcceptanceLine" ADD CHECK(quantity>0);
ALTER TABLE "Acceptance" ADD CHECK(stage IN ('SIGNED','ACCEPTED','REFUSED','REJECTED') AND length(trim("externalReference"))>=2 AND length(trim(recipient))>0);
ALTER TABLE "LogisticsEvent" ADD CHECK(stage IN ('SHIPPED','IN_TRANSIT','ARRIVED') AND length(trim(carrier))>0 AND length(trim("trackingNumber"))>=2);
CREATE UNIQUE INDEX delivery_one_shipment ON "LogisticsEvent"("deliveryId") WHERE stage='SHIPPED';
ALTER TABLE "ReceivableSource" ADD CHECK(kind IN ('ACCEPTANCE','RETURN_REVIEW') AND quantity>0 AND "unitPrice">=0 AND currency='CNY' AND "pricingBasis"='LEGACY_ORDER_PRICE_TAX_UNSPECIFIED' AND num_nonnulls("acceptanceLineId","returnLineId")=1 AND (kind='ACCEPTANCE')=("acceptanceLineId" IS NOT NULL));
ALTER TABLE "DeliveryEvent" ADD CHECK("deliveryId" IS NOT NULL AND revision>0);
CREATE FUNCTION delivery_header_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Keep delivery history'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW.revision<>1 THEN RAISE EXCEPTION 'Delivery starts as draft'; END IF;
  IF TG_TABLE_NAME='Delivery' THEN
   IF NOT EXISTS(SELECT 1 FROM "BusinessDocument" o JOIN "Customer" c ON c.id=o."customerId" WHERE o.id=NEW."orderId" AND o.kind='SALES_ORDER' AND o.status='CONFIRMED' AND c.active AND o.revision=NEW."orderRevision") THEN RAISE EXCEPTION 'Delivery needs current confirmed sales order'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.code,NEW."departmentId",NEW."createdById",NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD.code,OLD."departmentId",OLD."createdById",OLD."createdAt") OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Delivery identity frozen and revision required'; END IF;
 IF OLD.status<>'DRAFT' AND (to_jsonb(NEW)-ARRAY['revision','status','submittedById','approvedById','inventoryId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revision','status','submittedById','approvedById','inventoryId']) THEN RAISE EXCEPTION 'Submitted delivery frozen'; END IF;
 IF TG_TABLE_NAME='Delivery' THEN
  IF NOT((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','DRAFT','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status='OUTBOUND') OR (OLD.status='OUTBOUND' AND NEW.status='SHIPPED')) THEN RAISE EXCEPTION 'Illegal delivery transition'; END IF;
 ELSE
  IF NOT((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED')) OR (OLD.status='APPROVED' AND NEW.status='POSTED')) THEN RAISE EXCEPTION 'Illegal sales return transition'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER delivery_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "Delivery" FOR EACH ROW EXECUTE FUNCTION delivery_header_guard();
CREATE TRIGGER delivery_header_guard BEFORE INSERT OR UPDATE OR DELETE ON "SalesReturn" FOR EACH ROW EXECUTE FUNCTION delivery_header_guard();
CREATE FUNCTION delivery_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE state TEXT;
BEGIN
 IF TG_TABLE_NAME='DeliveryLine' THEN
  SELECT status INTO state FROM "Delivery" WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD."deliveryId" ELSE NEW."deliveryId" END FOR UPDATE;
 ELSE
  SELECT status INTO state FROM "SalesReturn" WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD."returnId" ELSE NEW."returnId" END FOR UPDATE;
 END IF;
 IF state<>'DRAFT' THEN RAISE EXCEPTION 'Submitted delivery details frozen'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER delivery_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "DeliveryLine" FOR EACH ROW EXECUTE FUNCTION delivery_line_guard();
CREATE TRIGGER delivery_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "SalesReturnLine" FOR EACH ROW EXECUTE FUNCTION delivery_line_guard();
CREATE FUNCTION delivery_source_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_TABLE_NAME='DocumentLine' THEN
  IF EXISTS(SELECT 1 FROM "DeliveryLine" l JOIN "Delivery" d ON d.id=l."deliveryId" WHERE l."salesLineId"=OLD.id AND d.status NOT IN ('DRAFT','CANCELLED')) THEN RAISE EXCEPTION 'Shipped sales source frozen'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM "Delivery" WHERE "orderId"=OLD.id) AND (NEW.kind,NEW."customerId",NEW."departmentId") IS DISTINCT FROM (OLD.kind,OLD."customerId",OLD."departmentId") THEN RAISE EXCEPTION 'Delivery source identity frozen'; END IF;
  IF NEW.status='CANCELLED' AND OLD.status<>'CANCELLED' AND EXISTS(SELECT 1 FROM "Delivery" WHERE "orderId"=OLD.id AND status<>'CANCELLED') THEN RAISE EXCEPTION 'Resolve delivery before cancelling sales order'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
CREATE TRIGGER delivery_source_guard BEFORE UPDATE OR DELETE ON "DocumentLine" FOR EACH ROW EXECUTE FUNCTION delivery_source_guard();
CREATE TRIGGER delivery_source_guard BEFORE UPDATE ON "BusinessDocument" FOR EACH ROW EXECUTE FUNCTION delivery_source_guard();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "ProjectMilestone" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "LogisticsEvent" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "Acceptance" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "AcceptanceLine" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "ReceivableSource" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "DeliveryMutation" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE TRIGGER delivery_fact_immutable BEFORE UPDATE OR DELETE ON "DeliveryEvent" FOR EACH ROW EXECUTE FUNCTION procurement_immutable();
CREATE FUNCTION delivery_integrity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "Delivery" d JOIN "BusinessDocument" o ON o.id=d."orderId" LEFT JOIN "ContractVersion" cv ON cv.id=d."contractVersionId" LEFT JOIN "BusinessDocument" c ON c.id=cv."documentId" LEFT JOIN "ProjectMilestone" m ON m.id=d."milestoneId" WHERE o.kind<>'SALES_ORDER' OR d."customerId" IS DISTINCT FROM o."customerId" OR d."departmentId"<>o."departmentId" OR (cv.id IS NOT NULL AND (c.kind<>'CONTRACT' OR c."orderId"<>o.id)) OR (m.id IS NOT NULL AND m."departmentId"<>d."departmentId") OR NOT EXISTS(SELECT 1 FROM "DeliveryLine" l WHERE l."deliveryId"=d.id)) THEN RAISE EXCEPTION 'Delivery sales, contract or milestone source mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "DeliveryLine" l JOIN "Delivery" d ON d.id=l."deliveryId" JOIN "DocumentLine" sl ON sl.id=l."salesLineId" JOIN "ProductVersion" pv ON pv.id=sl."productVersionId" JOIN "StockBalance" b ON b.id=l."balanceId" JOIN "Lot" lot ON lot.id=b."lotId" JOIN "StockOwner" own ON own.id=lot."ownerId" JOIN "Location" loc ON loc.id=b."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" LEFT JOIN "StockReservation" r ON r.id=l."reservationId" WHERE sl."documentId"<>d."orderId" OR lot."productVersionId"<>sl."productVersionId" OR l."unitSnapshot"<>pv.unit OR lot."baseUnitCode"<>l."unitSnapshot" OR lot."quantityScale"<>l."quantityScale" OR round(l.quantity,least(4,l."quantityScale"))<>l.quantity OR b.quality<>'RELEASED' OR w."departmentId"<>d."departmentId" OR (own."customerId" IS NOT NULL AND own."customerId"<>d."customerId") OR (r.id IS NOT NULL AND (r."balanceId"<>b.id OR r."sourceDocumentId"<>d."orderId" OR r.quantity<>l.quantity)) OR (d.status IN ('SUBMITTED','APPROVED','OUTBOUND','SHIPPED') AND r.id IS NULL)) THEN RAISE EXCEPTION 'Delivery lot, ownership, unit, reservation or scope mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "DocumentLine" sl WHERE (SELECT coalesce(sum(l.quantity),0) FROM "DeliveryLine" l JOIN "Delivery" d ON d.id=l."deliveryId" WHERE l."salesLineId"=sl.id AND d.status<>'CANCELLED')>sl.quantity) THEN RAISE EXCEPTION 'Sales authorized delivery quantity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "Delivery" d JOIN "InventoryDocument" i ON i.id=d."inventoryId" WHERE i.kind<>'DELIVERY' OR i."sourceDocumentId"<>d."orderId" OR i."sourceFactKey"<>'delivery:outbound:'||d.id OR i."departmentId"<>d."departmentId" OR (i.status='POSTED')<>(d.status IN ('OUTBOUND','SHIPPED')) OR (SELECT count(*) FROM "InventoryLine" il WHERE il."documentId"=i.id)<>(SELECT count(*) FROM "DeliveryLine" l WHERE l."deliveryId"=d.id) OR EXISTS(SELECT 1 FROM "DeliveryLine" l WHERE l."deliveryId"=d.id AND NOT EXISTS(SELECT 1 FROM "InventoryLine" il WHERE il."documentId"=i.id AND il."lineNo"=l.position AND il."fromBalanceId"=l."balanceId" AND il."toBalanceId" IS NULL AND il.quantity=l.quantity AND il."reservationId"=l."reservationId"))) THEN RAISE EXCEPTION 'Delivery and inventory must post atomically and exactly'; END IF;
 IF EXISTS(SELECT 1 FROM "LogisticsEvent" e JOIN "Delivery" d ON d.id=e."deliveryId" WHERE d.status<>'SHIPPED' OR e."occurredOn"<d."businessDate" OR (e.stage<>'SHIPPED' AND NOT EXISTS(SELECT 1 FROM "LogisticsEvent" s WHERE s."deliveryId"=d.id AND s.stage='SHIPPED' AND s."occurredOn"<=e."occurredOn"))) OR EXISTS(SELECT 1 FROM "Delivery" d WHERE d.status='SHIPPED' AND NOT EXISTS(SELECT 1 FROM "LogisticsEvent" e WHERE e."deliveryId"=d.id AND e.stage='SHIPPED')) THEN RAISE EXCEPTION 'Logistics requires outbound shipment fact'; END IF;
 IF EXISTS(SELECT 1 FROM "Acceptance" a JOIN "Delivery" d ON d.id=a."deliveryId" LEFT JOIN "Attachment" f ON f.id=a."evidenceId" WHERE d.status<>'SHIPPED' OR NOT EXISTS(SELECT 1 FROM "LogisticsEvent" e WHERE e."deliveryId"=d.id AND e.stage='SHIPPED' AND e."occurredOn"<=a."occurredOn") OR (f.id IS NOT NULL AND f."deliveryId" IS DISTINCT FROM d.id) OR NOT EXISTS(SELECT 1 FROM "AcceptanceLine" l WHERE l."acceptanceId"=a.id)) THEN RAISE EXCEPTION 'Acceptance must follow shipment and preserve evidence'; END IF;
 IF EXISTS(SELECT 1 FROM "AcceptanceLine" al JOIN "Acceptance" a ON a.id=al."acceptanceId" JOIN "DeliveryLine" l ON l.id=al."deliveryLineId" WHERE a."deliveryId"<>l."deliveryId" OR round(al.quantity,least(4,l."quantityScale"))<>al.quantity) THEN RAISE EXCEPTION 'Acceptance line source mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "DeliveryLine" l WHERE (SELECT coalesce(sum(al.quantity),0) FROM "AcceptanceLine" al JOIN "Acceptance" a ON a.id=al."acceptanceId" WHERE al."deliveryLineId"=l.id AND a.stage IN ('SIGNED','REFUSED'))>l.quantity OR (SELECT coalesce(sum(al.quantity),0) FROM "AcceptanceLine" al JOIN "Acceptance" a ON a.id=al."acceptanceId" WHERE al."deliveryLineId"=l.id AND a.stage IN ('ACCEPTED','REJECTED'))>(SELECT coalesce(sum(al.quantity),0) FROM "AcceptanceLine" al JOIN "Acceptance" a ON a.id=al."acceptanceId" WHERE al."deliveryLineId"=l.id AND a.stage='SIGNED')) THEN RAISE EXCEPTION 'Signed or accepted quantity exceeded'; END IF;
 IF EXISTS(SELECT 1 FROM "SalesReturn" r JOIN "Delivery" d ON d.id=r."deliveryId" WHERE r."departmentId"<>d."departmentId" OR d.status<>'SHIPPED' OR NOT EXISTS(SELECT 1 FROM "LogisticsEvent" e WHERE e."deliveryId"=d.id AND e.stage='SHIPPED' AND e."occurredOn"<=r."businessDate") OR NOT EXISTS(SELECT 1 FROM "SalesReturnLine" l WHERE l."returnId"=r.id)) THEN RAISE EXCEPTION 'Return must reference original shipment'; END IF;
 IF EXISTS(SELECT 1 FROM "SalesReturnLine" l JOIN "SalesReturn" r ON r.id=l."returnId" JOIN "DeliveryLine" dl ON dl.id=l."deliveryLineId" JOIN "Location" loc ON loc.id=l."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" WHERE dl."deliveryId"<>r."deliveryId" OR w."departmentId"<>r."departmentId" OR round(l.quantity,least(4,dl."quantityScale"))<>l.quantity) THEN RAISE EXCEPTION 'Return scope, source or precision mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM "DeliveryLine" dl WHERE (SELECT coalesce(sum(l.quantity),0) FROM "SalesReturnLine" l JOIN "SalesReturn" r ON r.id=l."returnId" WHERE l."deliveryLineId"=dl.id AND r.status<>'CANCELLED')>dl.quantity) THEN RAISE EXCEPTION 'Sales return allocation exceeded shipment'; END IF;
 IF EXISTS(SELECT 1 FROM "SalesReturn" r JOIN "Delivery" d ON d.id=r."deliveryId" JOIN "InventoryDocument" i ON i.id=r."inventoryId" WHERE i.kind<>'RETURN' OR i."sourceDocumentId"<>d."orderId" OR i."sourceFactKey"<>'delivery:return:'||r.id OR (i.status='POSTED')<>(r.status='POSTED') OR (SELECT count(*) FROM "InventoryLine" il WHERE il."documentId"=i.id)<>(SELECT count(*) FROM "SalesReturnLine" l WHERE l."returnId"=r.id) OR EXISTS(SELECT 1 FROM "SalesReturnLine" l JOIN "DeliveryLine" dl ON dl.id=l."deliveryLineId" JOIN "StockBalance" f ON f.id=dl."balanceId" WHERE l."returnId"=r.id AND NOT EXISTS(SELECT 1 FROM "InventoryLine" il JOIN "StockBalance" b ON b.id=il."toBalanceId" WHERE il."documentId"=i.id AND il."lineNo"=l.position AND il."fromBalanceId" IS NULL AND il.quantity=l.quantity AND b."lotId"=f."lotId" AND b."locationId"=l."locationId" AND b.quality='PENDING'))) THEN RAISE EXCEPTION 'Sales return must post once to pending original-owned lot'; END IF;
 IF EXISTS(SELECT 1 FROM "ReceivableSource" s JOIN "DeliveryLine" dl ON dl.id=s."deliveryLineId" JOIN "Delivery" d ON d.id=dl."deliveryId" JOIN "DocumentLine" sl ON sl.id=dl."salesLineId" WHERE s."customerId"<>d."customerId" OR s."salesLineId"<>sl.id OR s."unitPrice"<>sl."unitPrice" OR (s.kind='ACCEPTANCE' AND NOT EXISTS(SELECT 1 FROM "AcceptanceLine" al JOIN "Acceptance" a ON a.id=al."acceptanceId" WHERE al.id=s."acceptanceLineId" AND al."deliveryLineId"=dl.id AND a.stage='ACCEPTED' AND al.quantity=s.quantity AND s."factKey"='accepted:'||al.id)) OR (s.kind='RETURN_REVIEW' AND NOT EXISTS(SELECT 1 FROM "SalesReturnLine" rl JOIN "SalesReturn" r ON r.id=rl."returnId" WHERE rl.id=s."returnLineId" AND rl."deliveryLineId"=dl.id AND rl.quantity=s.quantity AND r.status='POSTED' AND s."factKey"='return:'||rl.id))) THEN RAISE EXCEPTION 'Receivable candidate must reference real acceptance or return'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "Delivery" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "DeliveryLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "StockReservation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "LogisticsEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "Acceptance" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "AcceptanceLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "SalesReturn" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "SalesReturnLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "ReceivableSource" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "InventoryLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE CONSTRAINT TRIGGER delivery_integrity AFTER INSERT OR UPDATE OR DELETE ON "DocumentLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION delivery_integrity();
CREATE FUNCTION delivery_movement_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "InventoryDocument";
BEGIN
 SELECT d1.* INTO d FROM "InventoryDocument" d1 JOIN "InventoryLine" l ON l."documentId"=d1.id WHERE l.id=NEW."lineId";
 IF d.kind='DELIVERY' AND NOT EXISTS(SELECT 1 FROM "Delivery" WHERE "inventoryId"=d.id) THEN RAISE EXCEPTION 'Delivery movement requires typed delivery source'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER delivery_movement_gate BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION delivery_movement_gate();
CREATE FUNCTION delivery_reversal_gate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW."reversalOfId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InventoryDocument" WHERE id=NEW."reversalOfId" AND "sourceFactKey" LIKE 'delivery:%') THEN RAISE EXCEPTION 'Use typed sales return, not generic reversal'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER delivery_reversal_gate BEFORE INSERT ON "InventoryDocument" FOR EACH ROW EXECUTE FUNCTION delivery_reversal_gate();

INSERT INTO "Permission"(code,name) VALUES ('delivery.read','查看交付、物流、签收及批次追溯') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.write','维护交付并拣货提交') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.approve','审核交付及退回修改') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.post','交付实物出库') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.ship','登记发货物流') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.accept','登记客户签收、验收及拒收') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.return.write','登记销售退货') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.return.approve','审核销售退货') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.return.post','退货实物入待检库') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.attach','上传交付及退货凭据') ON CONFLICT DO NOTHING;
INSERT INTO "Permission"(code,name) VALUES ('delivery.milestone.write','维护工程交付里程碑') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.read','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.post','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.ship','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.accept','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.approve','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.post','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.attach','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.milestone.write','ALL' FROM "Role" WHERE code='ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.read','ALL' FROM "Role" WHERE code='BOSS' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.read','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.write','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.accept','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.approve','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.attach','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.milestone.write','DEPARTMENT' FROM "Role" WHERE code='SUPERVISOR' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.read','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.write','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.post','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.ship','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.write','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.return.post','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.attach','DEPARTMENT' FROM "Role" WHERE code='WAREHOUSE' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'delivery.read','DEPARTMENT' FROM "Role" WHERE code='QUALITY' ON CONFLICT DO NOTHING;
