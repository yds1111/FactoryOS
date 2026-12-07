ALTER TABLE "AccountingBook" ADD CHECK(mode='SIMULATION' AND "confirmationStatus"='UNCONFIRMED' AND currency='CNY' AND timezone='Asia/Shanghai' AND "standardChoice" IN ('UNCONFIRMED','ASBE','SMALL_ENTERPRISE') AND "taxpayerChoice" IN ('UNCONFIRMED','GENERAL','SMALL_SCALE'));
ALTER TABLE "Account" ADD CHECK(kind IN ('ASSET','LIABILITY','EQUITY','COST','INCOME','EXPENSE') AND "normalSide" IN ('DEBIT','CREDIT') AND revision>0 AND id IS DISTINCT FROM "parentId");
ALTER TABLE "AccountingPeriod" ADD CHECK("startsOn"<="endsOn" AND extract(year from "startsOn")=extract(year from "endsOn") AND status IN ('OPEN','LOCKED') AND revision>0 AND (status='OPEN' AND "lockedById" IS NULL AND "lockedAt" IS NULL OR status='LOCKED' AND "lockedById" IS NOT NULL AND "lockedAt" IS NOT NULL));
ALTER TABLE "Journal" ADD CHECK(kind IN ('OPENING','MANUAL','EVENT','REVERSAL') AND status IN ('DRAFT','SUBMITTED','REVIEWED','POSTED','CANCELLED') AND revision>0 AND (NOT "zeroOpening" OR kind='OPENING') AND (kind='REVERSAL')=("reversalOfId" IS NOT NULL));
ALTER TABLE "Journal" ADD CHECK(("reviewedById" IS NULL OR "reviewedById"<>"createdById") AND ("postedById" IS NULL OR "postedById"<>"createdById" AND "postedById"<>"reviewedById") AND (status<>'POSTED' OR "reviewedById" IS NOT NULL AND "postedById" IS NOT NULL AND "postedAt" IS NOT NULL));
CREATE UNIQUE INDEX accounting_unique_live_opening ON "Journal"("bookId") WHERE kind='OPENING' AND status<>'CANCELLED';
ALTER TABLE "JournalLine" ADD CHECK(position>0 AND debit>=0 AND credit>=0 AND ((debit>0 AND credit=0) OR (credit>0 AND debit=0)));
ALTER TABLE "AccountingEvent" ADD CHECK("sourceKey" LIKE 'SIM:%' AND "sourceType" LIKE 'SIM:%' AND "sourceRevision">0 AND amount>0 AND currency='CNY');
ALTER TABLE "PostingRuleVersion" ADD CHECK(version>0 AND "eventType" LIKE 'SIM:%' AND "effectiveFrom"<="effectiveTo" AND "debitAccountId"<>"creditAccountId");
CREATE FUNCTION accounting_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'accounting immutable history'; END $$;
CREATE TRIGGER accounting_book_immutable BEFORE UPDATE OR DELETE ON "AccountingBook" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_event_immutable BEFORE UPDATE OR DELETE ON "AccountingEvent" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_rule_immutable BEFORE UPDATE OR DELETE ON "PostingRuleVersion" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_link_immutable BEFORE UPDATE OR DELETE ON "SourceVoucherLink" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_history_immutable BEFORE UPDATE OR DELETE ON "JournalApprovalHistory" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE TRIGGER accounting_mutation_immutable BEFORE UPDATE OR DELETE ON "AccountingMutation" FOR EACH ROW EXECUTE FUNCTION accounting_immutable();
CREATE FUNCTION accounting_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'account retained'; END IF;
 IF TG_OP='INSERT' THEN
  PERFORM 1 FROM "AccountingBook" WHERE id=NEW."bookId" FOR UPDATE;
  IF NEW."parentId" IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM "Account" WHERE id=NEW."parentId" AND "bookId"=NEW."bookId" AND active) OR EXISTS(SELECT 1 FROM "JournalLine" WHERE "accountId"=NEW."parentId") OR EXISTS(SELECT 1 FROM "PostingRuleVersion" WHERE "debitAccountId"=NEW."parentId" OR "creditAccountId"=NEW."parentId") THEN RAISE EXCEPTION 'parent must be unused same-book account'; END IF;
  END IF;
 ELSE
  IF (to_jsonb(NEW)-ARRAY['active','revision']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['active','revision']) OR NOT OLD.active OR NEW.active OR NEW.revision<>OLD.revision+1 OR EXISTS(SELECT 1 FROM "JournalLine" l JOIN "Journal" j ON j.id=l."journalId" WHERE l."accountId"=NEW.id AND j.status IN ('DRAFT','SUBMITTED','REVIEWED')) THEN RAISE EXCEPTION 'account version frozen'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_account_guard BEFORE INSERT OR UPDATE OR DELETE ON "Account" FOR EACH ROW EXECUTE FUNCTION accounting_account_guard();
CREATE FUNCTION accounting_period_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'period retained'; END IF;
 PERFORM 1 FROM "AccountingBook" WHERE id=NEW."bookId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' OR NEW.revision<>1 OR NEW."startsOn"<(SELECT "startsOn" FROM "AccountingBook" WHERE id=NEW."bookId") OR EXISTS(SELECT 1 FROM "AccountingPeriod" WHERE "bookId"=NEW."bookId" AND "startsOn"<=NEW."endsOn" AND "endsOn">=NEW."startsOn") THEN RAISE EXCEPTION 'overlapping or invalid period'; END IF;
 ELSE
  IF OLD.status<>'OPEN' OR NEW.status<>'LOCKED' OR NEW.revision<>OLD.revision+1 OR (NEW.id,NEW."bookId",NEW.code,NEW."startsOn",NEW."endsOn",NEW."createdById") IS DISTINCT FROM (OLD.id,OLD."bookId",OLD.code,OLD."startsOn",OLD."endsOn",OLD."createdById") OR EXISTS(SELECT 1 FROM "Journal" WHERE "periodId"=NEW.id AND status NOT IN ('POSTED','CANCELLED')) OR EXISTS(SELECT 1 FROM "AccountingEvent" e LEFT JOIN "SourceVoucherLink" l ON l."eventId"=e.id WHERE e."bookId"=NEW."bookId" AND e."businessDate" BETWEEN NEW."startsOn" AND NEW."endsOn" AND l.id IS NULL) THEN RAISE EXCEPTION 'period has pending work or history frozen'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_period_guard BEFORE INSERT OR UPDATE OR DELETE ON "AccountingPeriod" FOR EACH ROW EXECUTE FUNCTION accounting_period_guard();
CREATE FUNCTION accounting_journal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p "AccountingPeriod"; original "Journal";
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'journal retained'; END IF;
 SELECT * INTO STRICT p FROM "AccountingPeriod" WHERE id=NEW."periodId" FOR UPDATE;
 IF p."bookId"<>NEW."bookId" OR p.status<>'OPEN' OR NEW."businessDate" NOT BETWEEN p."startsOn" AND p."endsOn" THEN RAISE EXCEPTION 'closed or foreign period'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW.revision<>1 OR NEW."reviewedById" IS NOT NULL OR NEW."postedById" IS NOT NULL OR NEW."contentHash" IS NOT NULL OR NEW."postedAt" IS NOT NULL THEN RAISE EXCEPTION 'journal starts as draft'; END IF;
  IF NEW.kind='OPENING' AND NEW."businessDate"<>(SELECT "startsOn" FROM "AccountingBook" WHERE id=NEW."bookId") THEN RAISE EXCEPTION 'opening date mismatch'; END IF;
  IF NEW."reversalOfId" IS NOT NULL THEN
   SELECT * INTO STRICT original FROM "Journal" WHERE id=NEW."reversalOfId";
   IF original.status<>'POSTED' OR original."bookId"<>NEW."bookId" OR original.kind IN ('OPENING','REVERSAL') THEN RAISE EXCEPTION 'invalid reversal source'; END IF;
  END IF;
 ELSE
  IF OLD.status IN ('POSTED','CANCELLED') OR NEW.revision<>OLD.revision+1 OR (NEW.id,NEW."bookId",NEW."periodId",NEW.code,NEW.kind,NEW."businessDate",NEW."createdById",NEW."reversalOfId") IS DISTINCT FROM (OLD.id,OLD."bookId",OLD."periodId",OLD.code,OLD.kind,OLD."businessDate",OLD."createdById",OLD."reversalOfId") THEN RAISE EXCEPTION 'journal history frozen'; END IF;
  IF NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SUBMITTED','CANCELLED')) OR (OLD.status='SUBMITTED' AND NEW.status IN ('DRAFT','REVIEWED')) OR (OLD.status='REVIEWED' AND NEW.status IN ('DRAFT','POSTED'))) THEN RAISE EXCEPTION 'illegal journal transition'; END IF;
  IF OLD.status<>'DRAFT' AND (NEW.description,NEW."evidenceReference",NEW."zeroOpening") IS DISTINCT FROM (OLD.description,OLD."evidenceReference",OLD."zeroOpening") THEN RAISE EXCEPTION 'submitted snapshot frozen'; END IF;
  IF NEW.status IN ('SUBMITTED','REVIEWED','POSTED') AND NEW."contentHash" IS NULL OR NEW.status IN ('REVIEWED','POSTED') AND NEW."reviewedById" IS NULL THEN RAISE EXCEPTION 'review evidence required'; END IF;
  IF NEW.status='POSTED' AND NEW.kind<>'OPENING' AND NOT EXISTS(SELECT 1 FROM "Journal" WHERE "bookId"=NEW."bookId" AND kind='OPENING' AND status='POSTED') THEN RAISE EXCEPTION 'opening unknown'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_journal_guard BEFORE INSERT OR UPDATE OR DELETE ON "Journal" FOR EACH ROW EXECUTE FUNCTION accounting_journal_guard();
CREATE FUNCTION accounting_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j "Journal"; a "Account"; journal_id text;
BEGIN
 IF TG_OP='DELETE' THEN journal_id:=OLD."journalId"; ELSE journal_id:=NEW."journalId"; END IF;
 SELECT * INTO STRICT j FROM "Journal" WHERE id=journal_id FOR UPDATE;
 IF j.status<>'DRAFT' OR NOT EXISTS(SELECT 1 FROM "AccountingPeriod" WHERE id=j."periodId" AND status='OPEN') THEN RAISE EXCEPTION 'journal lines frozen'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND NEW."journalId"<>OLD."journalId" THEN RAISE EXCEPTION 'line identity frozen'; END IF;
 SELECT * INTO STRICT a FROM "Account" WHERE id=NEW."accountId" FOR UPDATE;
 IF a."bookId"<>j."bookId" OR NOT a.active OR NEW."accountCodeSnapshot"<>a.code OR NEW."accountNameSnapshot"<>a.name OR EXISTS(SELECT 1 FROM "Account" WHERE "parentId"=a.id) THEN RAISE EXCEPTION 'invalid account snapshot'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_line_guard BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine" FOR EACH ROW EXECUTE FUNCTION accounting_line_guard();
CREATE FUNCTION accounting_related_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE j "Journal"; e "AccountingEvent"; r "PostingRuleVersion";
BEGIN
 CASE TG_TABLE_NAME
 WHEN 'PostingRuleVersion' THEN
  IF NOT EXISTS(SELECT 1 FROM "Account" WHERE id=NEW."debitAccountId" AND "bookId"=NEW."bookId" AND active) OR NOT EXISTS(SELECT 1 FROM "Account" WHERE id=NEW."creditAccountId" AND "bookId"=NEW."bookId" AND active) THEN RAISE EXCEPTION 'cross-book mapping'; END IF;
 WHEN 'SourceVoucherLink' THEN
  SELECT * INTO STRICT j FROM "Journal" WHERE id=NEW."journalId";
  SELECT * INTO STRICT e FROM "AccountingEvent" WHERE id=NEW."eventId";
  SELECT * INTO STRICT r FROM "PostingRuleVersion" WHERE id=NEW."ruleId";
  IF j.kind<>'EVENT' OR j.status<>'DRAFT' OR j."bookId"<>e."bookId" OR r."bookId"<>e."bookId" OR r."eventType"<>e."sourceType" OR e."businessDate" NOT BETWEEN r."effectiveFrom" AND r."effectiveTo" OR j."businessDate"<>e."businessDate" THEN RAISE EXCEPTION 'source mapping mismatch'; END IF;
 WHEN 'JournalApprovalHistory' THEN
  SELECT * INTO STRICT j FROM "Journal" WHERE id=NEW."journalId";
  IF NEW.revision<>j.revision OR NEW."contentHash" IS DISTINCT FROM j."contentHash" OR NEW.action='SIMULATION_REVIEW' AND NEW."actorId"<>j."reviewedById" OR NEW.action='SIMULATION_POST' AND NEW."actorId"<>j."postedById" THEN RAISE EXCEPTION 'approval evidence mismatch'; END IF;
 END CASE;
 RETURN NEW;
END $$;
CREATE TRIGGER accounting_rule_guard BEFORE INSERT ON "PostingRuleVersion" FOR EACH ROW EXECUTE FUNCTION accounting_related_guard();
CREATE TRIGGER accounting_link_guard BEFORE INSERT ON "SourceVoucherLink" FOR EACH ROW EXECUTE FUNCTION accounting_related_guard();
CREATE TRIGGER accounting_history_guard BEFORE INSERT ON "JournalApprovalHistory" FOR EACH ROW EXECUTE FUNCTION accounting_related_guard();
CREATE FUNCTION accounting_balance_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE jid text; j "Journal"; n int; dr numeric; cr numeric; link "SourceVoucherLink"; e "AccountingEvent"; r "PostingRuleVersion";
BEGIN
 CASE TG_TABLE_NAME WHEN 'Journal' THEN jid:=NEW.id; WHEN 'JournalLine' THEN IF TG_OP='DELETE' THEN jid:=OLD."journalId"; ELSE jid:=NEW."journalId"; END IF; WHEN 'SourceVoucherLink' THEN jid:=NEW."journalId"; END CASE;
 SELECT * INTO STRICT j FROM "Journal" WHERE id=jid;
 SELECT count(*),COALESCE(sum(debit),0),COALESCE(sum(credit),0) INTO n,dr,cr FROM "JournalLine" WHERE "journalId"=jid;
 IF j."zeroOpening" THEN IF n<>0 OR j.kind<>'OPENING' THEN RAISE EXCEPTION 'zero opening must be explicit and empty'; END IF;
 ELSIF n<2 OR dr<=0 OR dr<>cr THEN RAISE EXCEPTION 'unbalanced journal'; END IF;
 IF j.status IN ('SUBMITTED','REVIEWED','POSTED') AND NOT EXISTS(SELECT 1 FROM "JournalApprovalHistory" WHERE "journalId"=jid AND revision=j.revision) THEN RAISE EXCEPTION 'approval history missing'; END IF;
 IF j."reversalOfId" IS NOT NULL AND EXISTS((SELECT position,"accountId",debit,credit FROM "JournalLine" WHERE "journalId"=jid EXCEPT SELECT position,"accountId",credit,debit FROM "JournalLine" WHERE "journalId"=j."reversalOfId") UNION ALL (SELECT position,"accountId",credit,debit FROM "JournalLine" WHERE "journalId"=j."reversalOfId" EXCEPT SELECT position,"accountId",debit,credit FROM "JournalLine" WHERE "journalId"=jid)) THEN RAISE EXCEPTION 'reversal conservation mismatch'; END IF;
 IF j.kind='EVENT' THEN
  SELECT * INTO STRICT link FROM "SourceVoucherLink" WHERE "journalId"=jid;
  SELECT * INTO STRICT e FROM "AccountingEvent" WHERE id=link."eventId";
  SELECT * INTO STRICT r FROM "PostingRuleVersion" WHERE id=link."ruleId";
  IF n<>2 OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "journalId"=jid AND "accountId"=r."debitAccountId" AND debit=e.amount AND credit=0) OR NOT EXISTS(SELECT 1 FROM "JournalLine" WHERE "journalId"=jid AND "accountId"=r."creditAccountId" AND credit=e.amount AND debit=0) THEN RAISE EXCEPTION 'source amount mismatch'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER accounting_journal_balanced AFTER INSERT OR UPDATE ON "Journal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION accounting_balance_check();
CREATE CONSTRAINT TRIGGER accounting_line_balanced AFTER INSERT OR UPDATE OR DELETE ON "JournalLine" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION accounting_balance_check();
CREATE CONSTRAINT TRIGGER accounting_source_balanced AFTER INSERT ON "SourceVoucherLink" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION accounting_balance_check();
INSERT INTO "Permission"(code,name) VALUES ('finance.book.manage','维护虚构会计账套'),('finance.account.manage','维护会计科目与版本映射'),('finance.period.manage','维护会计期间与锁期'),('finance.journal.write','编制会计凭证'),('finance.journal.review','独立审核会计凭证'),('finance.journal.simulate','虚构账套模拟过账'),('finance.ledger.read','查看授权账套账簿'),('finance.ledger.export','导出授权账套账簿') ON CONFLICT DO NOTHING;
