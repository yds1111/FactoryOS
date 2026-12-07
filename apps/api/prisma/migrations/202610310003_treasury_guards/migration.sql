ALTER TABLE "TreasuryPolicyVersion" ADD CHECK("confirmationStatus"='UNCONFIRMED' AND version>0 AND "arTrigger" IN ('ACCEPTANCE','INVOICE') AND "apTrigger" IN ('ACCEPTED','INVOICE') AND "effectiveFrom"<="effectiveTo");
ALTER TABLE "TradeInvoice" ADD CHECK("invoiceKey" LIKE 'SIM:%' AND amount>0 AND ((side='AR' AND "customerId" IS NOT NULL AND "supplierId" IS NULL) OR (side='AP' AND "supplierId" IS NOT NULL AND "customerId" IS NULL)));
ALTER TABLE "TradeCandidate" ADD CHECK(amount>0 AND kind IN ('CHARGE','CREDIT') AND num_nonnulls("receivableSourceId","payableSourceId","invoiceId")=1 AND ((side='AR' AND "customerId" IS NOT NULL AND "supplierId" IS NULL AND "payableSourceId" IS NULL) OR (side='AP' AND "supplierId" IS NOT NULL AND "customerId" IS NULL AND "receivableSourceId" IS NULL)));
ALTER TABLE "Receivable" ADD CHECK(amount>0 AND kind IN ('CHARGE','CREDIT') AND (kind='CREDIT')=("originalId" IS NOT NULL) AND status IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') AND revision>0 AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "accountingEventId" IS NOT NULL AND "approvedById"<>"createdById"));
ALTER TABLE "Payable" ADD CHECK(amount>0 AND kind IN ('CHARGE','CREDIT') AND (kind='CREDIT')=("originalId" IS NOT NULL) AND status IN ('DRAFT','SUBMITTED','APPROVED','CANCELLED') AND revision>0 AND (status<>'APPROVED' OR "approvedById" IS NOT NULL AND "accountingEventId" IS NOT NULL AND "approvedById"<>"createdById"));
ALTER TABLE "TreasuryAccount" ADD CHECK(currency='CNY' AND kind IN ('BANK','CASH') AND "maskedReference" LIKE 'SIM:%' AND ("openingBalance" IS NULL OR "openingBalance">=0));
ALTER TABLE "Payment" ADD CHECK(amount>0 AND side IN ('AR','AP') AND direction IN ('IN','OUT') AND kind IN ('STANDARD','REFUND') AND status IN ('DRAFT','SUBMITTED','APPROVED','EXECUTED','CONFIRMED','CANCELLED') AND revision>0 AND (kind='REFUND')=("refundItemId" IS NOT NULL) AND ((side='AR' AND "customerId" IS NOT NULL AND "supplierId" IS NULL) OR (side='AP' AND "supplierId" IS NOT NULL AND "customerId" IS NULL)) AND ((kind='STANDARD' AND (side='AR')=(direction='IN')) OR (kind='REFUND' AND (side='AR')=(direction='OUT'))));
ALTER TABLE "Payment" ADD CHECK(("approvedById" IS NULL OR "approvedById"<>"createdById") AND ("executedById" IS NULL OR "executedById"<>"createdById" AND "executedById"<>"approvedById") AND (status NOT IN ('APPROVED','EXECUTED','CONFIRMED') OR "approvedById" IS NOT NULL) AND (status NOT IN ('EXECUTED','CONFIRMED') OR "executedById" IS NOT NULL AND "executionReference" LIKE 'SIM:%'));
ALTER TABLE "OpenItem" ADD CHECK(amount>0 AND side IN ('AR','AP') AND polarity IN ('DEBIT','CREDIT') AND kind IN ('CHARGE','CREDIT','ADVANCE','REFUND') AND num_nonnulls("receivableId","payableId","paymentId")=1 AND ((side='AR' AND "customerId" IS NOT NULL AND "supplierId" IS NULL AND "payableId" IS NULL) OR (side='AP' AND "supplierId" IS NOT NULL AND "customerId" IS NULL AND "receivableId" IS NULL)));
ALTER TABLE "SettlementAllocation" ADD CHECK(amount>0 AND "debitItemId"<>"creditItemId" AND id IS DISTINCT FROM "reversalOfId");
ALTER TABLE "PaymentDimension" ADD CHECK(amount>0 AND num_nonnulls("orderId","milestoneId","productVersionId")=1);
ALTER TABLE "BankStatement" ADD CHECK("statementKey" LIKE 'SIM:%');
ALTER TABLE "BankStatementLine" ADD CHECK(amount>0 AND currency='CNY' AND direction IN ('IN','OUT') AND "externalId" LIKE 'SIM:%');
ALTER TABLE "BankDifference" ADD CHECK(status IN ('OPEN','RESOLVED') AND revision>0 AND (status<>'RESOLVED' OR "resolvedById" IS NOT NULL AND resolution IS NOT NULL AND "resolvedById"<>"createdById"));
ALTER TABLE "TreasuryApprovalHistory" ADD CHECK(num_nonnulls("receivableId","payableId","paymentId")=1 AND revision>0);
CREATE FUNCTION treasury_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'treasury immutable fact'; END $$;
CREATE TRIGGER treasury_policy_immutable BEFORE UPDATE OR DELETE ON "TreasuryPolicyVersion" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_invoice_immutable BEFORE UPDATE OR DELETE ON "TradeInvoice" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_candidate_immutable BEFORE UPDATE OR DELETE ON "TradeCandidate" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_account_immutable BEFORE UPDATE OR DELETE ON "TreasuryAccount" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_openitem_immutable BEFORE UPDATE OR DELETE ON "OpenItem" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_allocation_immutable BEFORE UPDATE OR DELETE ON "SettlementAllocation" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_dimension_immutable BEFORE UPDATE OR DELETE ON "PaymentDimension" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_statement_immutable BEFORE UPDATE OR DELETE ON "BankStatement" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_bankline_immutable BEFORE UPDATE OR DELETE ON "BankStatementLine" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_recon_immutable BEFORE UPDATE OR DELETE ON "Reconciliation" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_history_immutable BEFORE UPDATE OR DELETE ON "TreasuryApprovalHistory" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE TRIGGER treasury_mutation_immutable BEFORE UPDATE OR DELETE ON "TreasuryMutation" FOR EACH ROW EXECUTE FUNCTION treasury_immutable();
CREATE FUNCTION treasury_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c "TradeCandidate";
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'treasury history retained'; END IF;
 CASE TG_TABLE_NAME
 WHEN 'Receivable','Payable' THEN
  IF TG_OP='INSERT' THEN
   SELECT * INTO STRICT c FROM "TradeCandidate" WHERE id=NEW."candidateId";
   IF c."bookId"<>NEW."bookId" OR c.kind<>NEW.kind OR c.amount<>NEW.amount OR c."dueDate"<>NEW."dueDate" OR NEW.status<>'DRAFT' OR NEW.revision<>1 THEN RAISE EXCEPTION 'trade candidate mismatch'; END IF;
   IF TG_TABLE_NAME='Receivable' THEN IF c.side<>'AR' OR c."customerId"<>NEW."customerId" THEN RAISE EXCEPTION 'AR counterparty mismatch'; END IF;
   ELSE IF c.side<>'AP' OR c."supplierId"<>NEW."supplierId" THEN RAISE EXCEPTION 'AP counterparty mismatch'; END IF; END IF;
  ELSE
   IF (to_jsonb(NEW)-ARRAY['status','revision','approvedById','accountingEventId']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','approvedById','accountingEventId']) OR NEW.revision<>OLD.revision+1 OR NOT ((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status='APPROVED')) THEN RAISE EXCEPTION 'trade history frozen'; END IF;
  END IF;
 WHEN 'Payment' THEN
  IF NOT EXISTS(SELECT 1 FROM "TreasuryAccount" WHERE id=NEW."accountId" AND "bookId"=NEW."bookId") THEN RAISE EXCEPTION 'payment account mismatch'; END IF;
  IF TG_OP='INSERT' THEN IF NEW.status<>'DRAFT' OR NEW.revision<>1 THEN RAISE EXCEPTION 'payment starts as draft'; END IF;
  ELSE
   IF (to_jsonb(NEW)-ARRAY['status','revision','approvedById','executedById','executionReference']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','approvedById','executedById','executionReference']) OR NEW.revision<>OLD.revision+1 OR NOT ((OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status='APPROVED') OR (OLD.status='APPROVED' AND NEW.status='EXECUTED') OR (OLD.status='EXECUTED' AND NEW.status='CONFIRMED')) THEN RAISE EXCEPTION 'payment history frozen'; END IF;
   IF OLD.status IN ('APPROVED','EXECUTED') AND NEW."approvedById" IS DISTINCT FROM OLD."approvedById" OR OLD.status='EXECUTED' AND (NEW."executedById",NEW."executionReference") IS DISTINCT FROM (OLD."executedById",OLD."executionReference") THEN RAISE EXCEPTION 'payment approval frozen'; END IF;
  END IF;
 WHEN 'BankDifference' THEN
  IF TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['status','revision','resolvedById','resolution']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','resolvedById','resolution']) OR OLD.status<>'OPEN' OR NEW.status<>'RESOLVED' OR NEW.revision<>OLD.revision+1) THEN RAISE EXCEPTION 'difference history frozen'; END IF;
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER treasury_ar_guard BEFORE INSERT OR UPDATE OR DELETE ON "Receivable" FOR EACH ROW EXECUTE FUNCTION treasury_transition_guard();
CREATE TRIGGER treasury_ap_guard BEFORE INSERT OR UPDATE OR DELETE ON "Payable" FOR EACH ROW EXECUTE FUNCTION treasury_transition_guard();
CREATE TRIGGER treasury_payment_guard BEFORE INSERT OR UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION treasury_transition_guard();
CREATE TRIGGER treasury_difference_guard BEFORE INSERT OR UPDATE OR DELETE ON "BankDifference" FOR EACH ROW EXECUTE FUNCTION treasury_transition_guard();
CREATE FUNCTION treasury_allocation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "OpenItem"; c "OpenItem"; prior "SettlementAllocation"; used_d numeric; used_c numeric;
BEGIN
 PERFORM 1 FROM "OpenItem" WHERE id IN (NEW."debitItemId",NEW."creditItemId") ORDER BY id FOR UPDATE;
 SELECT * INTO STRICT d FROM "OpenItem" WHERE id=NEW."debitItemId";
 SELECT * INTO STRICT c FROM "OpenItem" WHERE id=NEW."creditItemId";
 IF d."bookId"<>NEW."bookId" OR c."bookId"<>NEW."bookId" OR d.side<>c.side OR d.polarity<>'DEBIT' OR c.polarity<>'CREDIT' OR (d."customerId",d."supplierId") IS DISTINCT FROM (c."customerId",c."supplierId") THEN RAISE EXCEPTION 'settlement scope mismatch'; END IF;
 IF NEW."reversalOfId" IS NOT NULL THEN
  SELECT * INTO STRICT prior FROM "SettlementAllocation" WHERE id=NEW."reversalOfId";
  IF prior."reversalOfId" IS NOT NULL OR (prior."bookId",prior."debitItemId",prior."creditItemId",prior.amount) IS DISTINCT FROM (NEW."bookId",NEW."debitItemId",NEW."creditItemId",NEW.amount) THEN RAISE EXCEPTION 'allocation reversal mismatch'; END IF;
 ELSE
  SELECT COALESCE(sum(CASE WHEN "reversalOfId" IS NULL THEN amount ELSE -amount END),0) INTO used_d FROM "SettlementAllocation" WHERE "debitItemId"=d.id;
  SELECT COALESCE(sum(CASE WHEN "reversalOfId" IS NULL THEN amount ELSE -amount END),0) INTO used_c FROM "SettlementAllocation" WHERE "creditItemId"=c.id;
  IF used_d+NEW.amount>d.amount OR used_c+NEW.amount>c.amount THEN RAISE EXCEPTION 'settlement over-allocation'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER treasury_allocation_guard BEFORE INSERT ON "SettlementAllocation" FOR EACH ROW EXECUTE FUNCTION treasury_allocation_guard();
CREATE FUNCTION treasury_relations_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "Payment"; l "BankStatementLine"; ar "Receivable"; ap "Payable"; origin "OpenItem";
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'BankStatementLine' THEN
  IF NOT EXISTS(SELECT 1 FROM "BankStatement" WHERE id=NEW."statementId" AND "accountId"=NEW."accountId") THEN RAISE EXCEPTION 'statement account mismatch'; END IF;
 WHEN 'BankStatement' THEN
  IF NOT EXISTS(SELECT 1 FROM "TreasuryAccount" WHERE id=NEW."accountId" AND "bookId"=NEW."bookId") THEN RAISE EXCEPTION 'bank book mismatch'; END IF;
 WHEN 'Reconciliation' THEN
  SELECT * INTO STRICT p FROM "Payment" WHERE id=NEW."paymentId" FOR UPDATE;
  SELECT * INTO STRICT l FROM "BankStatementLine" WHERE id=NEW."statementLineId" FOR UPDATE;
  IF p.status<>'EXECUTED' OR p."bookId"<>NEW."bookId" OR p."accountId"<>l."accountId" OR p.amount<>l.amount OR p.direction<>l.direction OR NEW."createdById" IN (p."createdById",p."approvedById",p."executedById") OR EXISTS(SELECT 1 FROM "BankDifference" WHERE "statementLineId"=l.id AND status='OPEN') THEN RAISE EXCEPTION 'bank reconciliation mismatch'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "AccountingEvent" WHERE id=NEW."accountingEventId" AND "bookId"=NEW."bookId" AND amount=p.amount AND "sourceId"=p.id AND "businessDate"=l."businessDate" AND "sourceType"='SIM:CASH_'||p.direction) THEN RAISE EXCEPTION 'cash source mismatch'; END IF;
 WHEN 'OpenItem' THEN
  IF NEW."receivableId" IS NOT NULL THEN SELECT * INTO STRICT ar FROM "Receivable" WHERE id=NEW."receivableId"; IF ar.status<>'APPROVED' OR ar."bookId"<>NEW."bookId" OR ar.amount<>NEW.amount OR ar."customerId"<>NEW."customerId" OR NEW.kind<>ar.kind OR NEW.polarity<>(CASE WHEN ar.kind='CHARGE' THEN 'DEBIT' ELSE 'CREDIT' END) THEN RAISE EXCEPTION 'AR open item mismatch'; END IF;
  ELSIF NEW."payableId" IS NOT NULL THEN SELECT * INTO STRICT ap FROM "Payable" WHERE id=NEW."payableId"; IF ap.status<>'APPROVED' OR ap."bookId"<>NEW."bookId" OR ap.amount<>NEW.amount OR ap."supplierId"<>NEW."supplierId" OR NEW.kind<>ap.kind OR NEW.polarity<>(CASE WHEN ap.kind='CHARGE' THEN 'DEBIT' ELSE 'CREDIT' END) THEN RAISE EXCEPTION 'AP open item mismatch'; END IF;
  ELSE SELECT * INTO STRICT p FROM "Payment" WHERE id=NEW."paymentId"; IF p.status<>'CONFIRMED' OR p."bookId"<>NEW."bookId" OR p.amount<>NEW.amount OR p.side<>NEW.side OR (p."customerId",p."supplierId") IS DISTINCT FROM (NEW."customerId",NEW."supplierId") OR NEW.polarity<>(CASE WHEN p.kind='STANDARD' THEN 'CREDIT' ELSE 'DEBIT' END) THEN RAISE EXCEPTION 'payment open item mismatch'; END IF; END IF;
 WHEN 'PaymentDimension' THEN
  SELECT * INTO STRICT p FROM "Payment" WHERE id=NEW."paymentId";
  IF p.status<>'DRAFT' THEN RAISE EXCEPTION 'payment dimensions frozen'; END IF;
 WHEN 'Payment' THEN
  IF NEW."refundItemId" IS NOT NULL THEN SELECT * INTO STRICT origin FROM "OpenItem" WHERE id=NEW."refundItemId"; IF origin."bookId"<>NEW."bookId" OR origin.side<>NEW.side OR origin.polarity<>'CREDIT' OR (origin."customerId",origin."supplierId") IS DISTINCT FROM (NEW."customerId",NEW."supplierId") THEN RAISE EXCEPTION 'refund source mismatch'; END IF; END IF;
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER treasury_bankstatement_guard BEFORE INSERT ON "BankStatement" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE TRIGGER treasury_bankline_guard BEFORE INSERT ON "BankStatementLine" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE TRIGGER treasury_recon_guard BEFORE INSERT ON "Reconciliation" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE TRIGGER treasury_openitem_guard BEFORE INSERT ON "OpenItem" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE TRIGGER treasury_dimension_guard BEFORE INSERT ON "PaymentDimension" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE TRIGGER treasury_refund_guard BEFORE INSERT ON "Payment" FOR EACH ROW EXECUTE FUNCTION treasury_relations_guard();
CREATE FUNCTION treasury_fact_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "Payment"; ar "Receivable"; ap "Payable"; total numeric; n int;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'Payment' THEN
  SELECT * INTO STRICT p FROM "Payment" WHERE id=NEW.id;
  SELECT count(*),COALESCE(sum(amount),0) INTO n,total FROM "PaymentDimension" WHERE "paymentId"=p.id;
  IF n>0 AND total<>p.amount THEN RAISE EXCEPTION 'dimension allocation conservation'; END IF;
  IF p.status='CONFIRMED' AND (NOT EXISTS(SELECT 1 FROM "Reconciliation" WHERE "paymentId"=p.id) OR NOT EXISTS(SELECT 1 FROM "OpenItem" WHERE "paymentId"=p.id)) THEN RAISE EXCEPTION 'bank confirmation facts missing'; END IF;
  IF p.status IN ('SUBMITTED','APPROVED','EXECUTED','CONFIRMED') AND NOT EXISTS(SELECT 1 FROM "TreasuryApprovalHistory" WHERE "paymentId"=p.id AND revision=p.revision) THEN RAISE EXCEPTION 'payment approval missing'; END IF;
 WHEN 'Receivable' THEN
  SELECT * INTO STRICT ar FROM "Receivable" WHERE id=NEW.id;
  IF ar.status='APPROVED' THEN
   IF NOT EXISTS(SELECT 1 FROM "OpenItem" WHERE "receivableId"=ar.id) OR NOT EXISTS(SELECT 1 FROM "AccountingEvent" WHERE id=ar."accountingEventId" AND "sourceId"=ar.id AND "bookId"=ar."bookId" AND amount=ar.amount) THEN RAISE EXCEPTION 'AR source missing'; END IF;
   IF ar."originalId" IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM "Receivable" WHERE id=ar."originalId" AND "bookId"=ar."bookId" AND "customerId"=ar."customerId" AND status='APPROVED' AND kind='CHARGE') OR (SELECT sum(amount) FROM "Receivable" WHERE "originalId"=ar."originalId" AND status='APPROVED')>(SELECT amount FROM "Receivable" WHERE id=ar."originalId")) THEN RAISE EXCEPTION 'AR credit exceeds original'; END IF;
  END IF;
 WHEN 'Payable' THEN
  SELECT * INTO STRICT ap FROM "Payable" WHERE id=NEW.id;
  IF ap.status='APPROVED' THEN
   IF NOT EXISTS(SELECT 1 FROM "OpenItem" WHERE "payableId"=ap.id) OR NOT EXISTS(SELECT 1 FROM "AccountingEvent" WHERE id=ap."accountingEventId" AND "sourceId"=ap.id AND "bookId"=ap."bookId" AND amount=ap.amount) THEN RAISE EXCEPTION 'AP source missing'; END IF;
   IF ap."originalId" IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM "Payable" WHERE id=ap."originalId" AND "bookId"=ap."bookId" AND "supplierId"=ap."supplierId" AND status='APPROVED' AND kind='CHARGE') OR (SELECT sum(amount) FROM "Payable" WHERE "originalId"=ap."originalId" AND status='APPROVED')>(SELECT amount FROM "Payable" WHERE id=ap."originalId")) THEN RAISE EXCEPTION 'AP credit exceeds original'; END IF;
  END IF;
 END CASE;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER treasury_payment_facts AFTER INSERT OR UPDATE ON "Payment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION treasury_fact_consistency();
CREATE CONSTRAINT TRIGGER treasury_ar_facts AFTER INSERT OR UPDATE ON "Receivable" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION treasury_fact_consistency();
CREATE CONSTRAINT TRIGGER treasury_ap_facts AFTER INSERT OR UPDATE ON "Payable" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION treasury_fact_consistency();
INSERT INTO "Permission"(code,name) VALUES ('finance.treasury.read','查看应收应付与模拟公司资金'),('finance.treasury.configure','配置模拟资金账户与政策'),('finance.trade.write','编制应收应付候选'),('finance.trade.approve','独立确认模拟应收应付'),('finance.payment.request','申请模拟收付款'),('finance.payment.approve','独立审批模拟收付款'),('finance.payment.simulate','登记虚构支付执行'),('finance.bank.import','导入虚构银行流水'),('finance.bank.reconcile','独立确认银行匹配和差异'),('finance.settlement.write','核销及反向核销'),('finance.treasury.export','导出应收应付资金模拟台账') ON CONFLICT DO NOTHING;
