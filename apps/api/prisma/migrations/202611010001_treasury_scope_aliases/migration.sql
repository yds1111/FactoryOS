-- Avoid collision between Payment row variable p and table aliases in refund/dimension checks.
-- Policies/accounts have no counterparty branch; explicitly allow dispatch fallthrough.
CREATE OR REPLACE FUNCTION treasury_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b "AccountingBook"; policy "TreasuryPolicyVersion"; inv "TradeInvoice"; cap numeric; party text; canonical text; p "Payment"; original "SettlementAllocation";
BEGIN
 IF TG_TABLE_NAME='PaymentDimension' THEN
  SELECT * INTO STRICT p FROM "Payment" WHERE id=NEW."paymentId";
  SELECT * INTO STRICT b FROM "AccountingBook" WHERE id=p."bookId";
  IF NEW."orderId" IS NOT NULL THEN IF NOT EXISTS(SELECT 1 FROM "BusinessDocument" WHERE id=NEW."orderId" AND kind='SALES_ORDER' AND "departmentId"=b."departmentId") THEN RAISE EXCEPTION 'order dimension scope'; END IF;
  ELSIF NEW."milestoneId" IS NOT NULL THEN IF NOT EXISTS(SELECT 1 FROM "ProjectMilestone" WHERE id=NEW."milestoneId" AND "departmentId"=b."departmentId") THEN RAISE EXCEPTION 'milestone dimension scope'; END IF;
  ELSE IF NOT EXISTS(SELECT 1 FROM "ProductVersion" v JOIN "Product" product_fact ON product_fact.id=v."productId" WHERE v.id=NEW."productVersionId" AND product_fact."departmentId"=b."departmentId") THEN RAISE EXCEPTION 'product dimension scope'; END IF; END IF;
  RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='SettlementAllocation' THEN
  IF NEW."reversalOfId" IS NOT NULL THEN
   SELECT * INTO STRICT original FROM "SettlementAllocation" WHERE id=NEW."reversalOfId";
   IF EXISTS(SELECT 1 FROM "OpenItem" i JOIN "Payment" payment_fact ON payment_fact.id=i."paymentId" WHERE i.id=original."debitItemId" AND payment_fact.kind='REFUND') THEN RAISE EXCEPTION 'confirmed refund settlement cannot be released'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO STRICT b FROM "AccountingBook" WHERE id=NEW."bookId";
 IF b.mode<>'SIMULATION' OR b."confirmationStatus"<>'UNCONFIRMED' THEN RAISE EXCEPTION 'treasury simulation only'; END IF;
 CASE TG_TABLE_NAME
 WHEN 'TradeInvoice','TradeCandidate','Payment' THEN
  IF NEW.side='AR' THEN IF NOT EXISTS(SELECT 1 FROM "Customer" WHERE id=NEW."customerId" AND "departmentId"=b."departmentId") THEN RAISE EXCEPTION 'customer scope'; END IF;
  ELSE IF NOT EXISTS(SELECT 1 FROM "Supplier" WHERE id=NEW."supplierId" AND "departmentId"=b."departmentId") THEN RAISE EXCEPTION 'supplier scope'; END IF; END IF;
 WHEN 'BankDifference' THEN IF NOT EXISTS(SELECT 1 FROM "BankStatementLine" l JOIN "TreasuryAccount" a ON a.id=l."accountId" WHERE l.id=NEW."statementLineId" AND a."bookId"=NEW."bookId") THEN RAISE EXCEPTION 'difference scope'; END IF;
 ELSE NULL;
 END CASE;
 IF TG_TABLE_NAME='TradeCandidate' THEN
  SELECT * INTO STRICT policy FROM "TreasuryPolicyVersion" WHERE id=NEW."policyId";
  IF policy."bookId"<>NEW."bookId" OR NEW."businessDate" NOT BETWEEN policy."effectiveFrom" AND policy."effectiveTo" THEN RAISE EXCEPTION 'policy version scope'; END IF;
  IF NEW."invoiceId" IS NOT NULL THEN
   SELECT * INTO STRICT inv FROM "TradeInvoice" WHERE id=NEW."invoiceId";
   IF inv."bookId"<>NEW."bookId" OR inv.side<>NEW.side OR (inv."customerId",inv."supplierId") IS DISTINCT FROM (NEW."customerId",NEW."supplierId") OR (NEW.side='AR' AND policy."arTrigger"<>'INVOICE') OR (NEW.side='AP' AND policy."apTrigger"<>'INVOICE') THEN RAISE EXCEPTION 'invoice candidate scope'; END IF;
   cap:=inv.amount;canonical:='INVOICE:'||inv.id;
  ELSIF NEW."receivableSourceId" IS NOT NULL THEN
   SELECT round(s.quantity*s."unitPrice",2),s."customerId",CASE WHEN s."returnLineId" IS NOT NULL THEN 'AR:RETURN:'||s."returnLineId" ELSE 'AR:DELIVERY:'||s."deliveryLineId" END INTO STRICT cap,party,canonical FROM "ReceivableSource" s JOIN "DeliveryLine" dl ON dl.id=s."deliveryLineId" JOIN "Delivery" d ON d.id=dl."deliveryId" WHERE s.id=NEW."receivableSourceId" AND d."departmentId"=b."departmentId" AND s.currency='CNY' AND ((NEW.kind='CHARGE' AND s.kind=policy."arTrigger" AND s.kind='ACCEPTANCE') OR (NEW.kind='CREDIT' AND s."returnLineId" IS NOT NULL));
   IF party<>NEW."customerId" THEN RAISE EXCEPTION 'AR source counterparty'; END IF;
  ELSE
   SELECT round(s.quantity*s."unitPrice",2),s."supplierId",CASE WHEN s."returnId" IS NOT NULL THEN 'AP:RETURN:'||s."returnId" ELSE 'AP:RECEIPT:'||s."receiptLineId" END INTO STRICT cap,party,canonical FROM "PayableSource" s JOIN "ReceiptLine" rl ON rl.id=s."receiptLineId" JOIN "Receipt" r ON r.id=rl."receiptId" WHERE s.id=NEW."payableSourceId" AND r."departmentId"=b."departmentId" AND s.currency='CNY' AND ((NEW.kind='CHARGE' AND s.kind=policy."apTrigger" AND s.kind='ACCEPTED') OR (NEW.kind='CREDIT' AND s."returnId" IS NOT NULL));
   IF party<>NEW."supplierId" THEN RAISE EXCEPTION 'AP source counterparty'; END IF;
  END IF;
  IF NEW.amount>cap OR NEW."canonicalKey"<>canonical THEN RAISE EXCEPTION 'source amount or canonical fact mismatch'; END IF;
 END IF;
 RETURN NEW;
END $$;
