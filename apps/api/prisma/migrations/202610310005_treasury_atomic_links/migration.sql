CREATE FUNCTION treasury_atomic_links() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pid text; p "Payment"; n int; total numeric;
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'PaymentDimension' THEN pid:=NEW."paymentId";
 WHEN 'Reconciliation' THEN pid:=NEW."paymentId";
 END CASE;
 SELECT * INTO STRICT p FROM "Payment" WHERE id=pid;
 SELECT count(*),COALESCE(sum(amount),0) INTO n,total FROM "PaymentDimension" WHERE "paymentId"=pid;
 IF n>0 AND total<>p.amount THEN RAISE EXCEPTION 'dimension amounts cannot duplicate company funds'; END IF;
 IF TG_TABLE_NAME='Reconciliation' THEN
  IF p.status<>'CONFIRMED' OR NOT EXISTS(SELECT 1 FROM "OpenItem" WHERE "paymentId"=pid) THEN RAISE EXCEPTION 'bank fact and payment confirmation must commit together'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER treasury_dimension_conservation AFTER INSERT ON "PaymentDimension" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION treasury_atomic_links();
CREATE CONSTRAINT TRIGGER treasury_recon_atomic AFTER INSERT ON "Reconciliation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION treasury_atomic_links();
CREATE FUNCTION treasury_policy_basis_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM "AccountingBook" WHERE id=NEW."bookId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "TradeCandidate" c JOIN "TreasuryPolicyVersion" p ON p.id=c."policyId" WHERE c."bookId"=NEW."bookId" AND (p."arTrigger"<>NEW."arTrigger" OR p."apTrigger"<>NEW."apTrigger")) THEN RAISE EXCEPTION 'cannot mix confirmation bases after candidate recognition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER treasury_policy_basis_guard BEFORE INSERT ON "TreasuryPolicyVersion" FOR EACH ROW EXECUTE FUNCTION treasury_policy_basis_guard();
