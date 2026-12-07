-- Ordinary procurement-fee visibility only; does not grant HR/payroll/bank privileges.
INSERT INTO "RolePermission"("roleId","permissionCode","scopeOverride") SELECT id,'outsource.read','DEPARTMENT'::"DataScope" FROM "Role" WHERE code='FINANCE' AND "builtIn"=true ON CONFLICT DO NOTHING;
CREATE FUNCTION outsource_close_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o "OutsourceOrder"; x "OutsourceIssue"; r "OutsourceReceipt"; settled numeric; customer_done numeric;
BEGIN
 SELECT * INTO o FROM "OutsourceOrder" WHERE id=NEW.id; IF o.status<>'CLOSED' THEN RETURN NULL; END IF;
 FOR x IN SELECT * FROM "OutsourceIssue" WHERE "orderId"=o.id AND status<>'CANCELLED' LOOP
 IF x.status<>'POSTED' OR EXISTS(SELECT 1 FROM "OutsourceReceipt" rr WHERE rr."issueId"=x.id AND rr.status NOT IN ('POSTED','CANCELLED')) THEN RAISE EXCEPTION 'External handover remains open'; END IF;
 SELECT coalesce(sum("goodQuantity"+"badQuantity"+"scrapQuantity"+"lossQuantity"),0) INTO settled FROM "OutsourceReceipt" WHERE "issueId"=x.id AND status='POSTED';
 IF settled<>x.quantity THEN RAISE EXCEPTION 'External issued quantity remains unsettled'; END IF;
 FOR r IN SELECT * FROM "OutsourceReceipt" WHERE "issueId"=x.id AND status='POSTED' AND mode='DIRECT' AND "goodQuantity">0 LOOP
 SELECT coalesce(sum(al.quantity),0) INTO customer_done FROM "OutsourceDeliveryLink" k JOIN "DeliveryLine" dl ON dl.id=k."deliveryLineId" JOIN "AcceptanceLine" al ON al."deliveryLineId"=dl.id JOIN "Acceptance" ac ON ac.id=al."acceptanceId" WHERE k."receiptId"=r.id AND ac.stage IN ('ACCEPTED','REJECTED','REFUSED');
 IF customer_done<>r."goodQuantity" THEN RAISE EXCEPTION 'External direct delivery lacks full customer acknowledgement/disposition'; END IF;
 END LOOP;
 END LOOP; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER outsource_closed_customer_chain AFTER UPDATE ON "OutsourceOrder" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION outsource_close_check();
