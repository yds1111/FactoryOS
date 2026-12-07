-- CreateTable
CREATE TABLE "AssetRule" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "months" INTEGER NOT NULL,
    "residualRate" DECIMAL(5,2) NOT NULL,
    "effectiveOn" DATE NOT NULL,
    "createdById" TEXT NOT NULL,

    CONSTRAINT "AssetRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FixedAsset" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "equipmentId" TEXT,
    "departmentId" TEXT NOT NULL,
    "custodianId" TEXT NOT NULL,
    "originalValue" DECIMAL(18,2) NOT NULL,
    "acceptedOn" DATE,
    "disposedOn" DATE,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FixedAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAction" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "departmentId" TEXT NOT NULL,
    "custodianId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetDepreciation" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CALCULATED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetDepreciation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "AssetMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetRule_code_key" ON "AssetRule"("code");

-- CreateIndex
CREATE INDEX "AssetRule_bookId_effectiveOn_idx" ON "AssetRule"("bookId", "effectiveOn");

-- CreateIndex
CREATE UNIQUE INDEX "FixedAsset_code_key" ON "FixedAsset"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FixedAsset_equipmentId_key" ON "FixedAsset"("equipmentId");

-- CreateIndex
CREATE INDEX "FixedAsset_bookId_status_idx" ON "FixedAsset"("bookId", "status");

-- CreateIndex
CREATE INDEX "AssetAction_assetId_businessDate_createdAt_idx" ON "AssetAction"("assetId", "businessDate", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssetDepreciation_assetId_periodId_key" ON "AssetDepreciation"("assetId", "periodId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetDepreciation_assetId_ordinal_key" ON "AssetDepreciation"("assetId", "ordinal");

-- AddForeignKey
ALTER TABLE "AssetRule" ADD CONSTRAINT "AssetRule_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetRule" ADD CONSTRAINT "AssetRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AssetRule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_custodianId_fkey" FOREIGN KEY ("custodianId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAction" ADD CONSTRAINT "AssetAction_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "FixedAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAction" ADD CONSTRAINT "AssetAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAction" ADD CONSTRAINT "AssetAction_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAction" ADD CONSTRAINT "AssetAction_custodianId_fkey" FOREIGN KEY ("custodianId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "FixedAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "AccountingPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetDepreciation" ADD CONSTRAINT "AssetDepreciation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetMutation" ADD CONSTRAINT "AssetMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetMutation" ADD CONSTRAINT "AssetMutation_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "AccountingBook"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AssetRule" ADD CHECK (months BETWEEN 1 AND 600 AND "residualRate">=0 AND "residualRate"<100);
ALTER TABLE "FixedAsset" ADD CHECK (
  "originalValue">0 AND revision>0 AND status IN ('DRAFT','ACTIVE','DISPOSED')
  AND (status<>'DRAFT')=("acceptedOn" IS NOT NULL) AND (status='DISPOSED')=("disposedOn" IS NOT NULL)
  AND ("disposedOn" IS NULL OR "disposedOn">="acceptedOn")
);
ALTER TABLE "AssetAction" ADD CHECK (kind IN ('ACCEPT','TRANSFER','COUNT_FOUND','COUNT_DIFFERENCE','DISPOSE'));
ALTER TABLE "AssetDepreciation" ADD CHECK (
  amount>=0 AND ordinal>0 AND revision>0 AND status IN ('CALCULATED','REVIEWED')
  AND (status='REVIEWED')=("reviewedById" IS NOT NULL) AND "reviewedById" IS DISTINCT FROM "createdById"
);

CREATE FUNCTION assets_simulation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "AccountingBook" WHERE id=NEW."bookId" AND mode='SIMULATION' AND currency='CNY') THEN
    RAISE EXCEPTION 'Asset module uses CNY simulation books only';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assets_rule_simulation BEFORE INSERT ON "AssetRule" FOR EACH ROW EXECUTE FUNCTION assets_simulation_guard();
CREATE TRIGGER assets_card_simulation BEFORE INSERT ON "FixedAsset" FOR EACH ROW EXECUTE FUNCTION assets_simulation_guard();

CREATE FUNCTION assets_card_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Retain asset cards'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'DRAFT' OR NEW.revision<>1 OR NOT EXISTS (
      SELECT 1 FROM "AssetRule" WHERE id=NEW."ruleId" AND "bookId"=NEW."bookId"
    ) OR (NEW."equipmentId" IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM "Equipment" e JOIN "WorkCenter" c ON c.id=e."workCenterId"
      WHERE e.id=NEW."equipmentId" AND e.status='ACTIVE' AND c."departmentId"=NEW."departmentId"
    )) THEN RAISE EXCEPTION 'Asset card source mismatch'; END IF;
  ELSIF NEW.revision<>OLD.revision+1 OR to_jsonb(NEW)-ARRAY['status','revision','acceptedOn','disposedOn','departmentId','custodianId']
    IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','acceptedOn','disposedOn','departmentId','custodianId']
    OR NOT ((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status IN ('ACTIVE','DISPOSED')))
    OR (OLD."acceptedOn" IS NOT NULL AND OLD."acceptedOn" IS DISTINCT FROM NEW."acceptedOn")
    OR (OLD.status<>NEW.status AND (NEW."departmentId",NEW."custodianId") IS DISTINCT FROM (OLD."departmentId",OLD."custodianId"))
    OR (NEW."disposedOn" IS NOT NULL AND EXISTS(SELECT 1 FROM "AssetDepreciation" d JOIN "AccountingPeriod" p ON p.id=d."periodId"
      WHERE d."assetId"=NEW.id AND p."endsOn">=NEW."disposedOn"))
  THEN RAISE EXCEPTION 'Asset card transition or history invalid'; END IF;
  IF (TG_OP='INSERT' OR NEW.status='ACTIVE') AND NOT EXISTS(SELECT 1 FROM "Employee" WHERE id=NEW."custodianId"
    AND "departmentId"=NEW."departmentId" AND active)
  THEN RAISE EXCEPTION 'Invalid asset custodian'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assets_card_guard BEFORE INSERT OR UPDATE OR DELETE ON "FixedAsset" FOR EACH ROW EXECUTE FUNCTION assets_card_guard();

CREATE FUNCTION assets_action_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE card "FixedAsset";
BEGIN
  SELECT * INTO card FROM "FixedAsset" WHERE id=NEW."assetId";
  IF NEW."businessDate">training_today() OR NEW."departmentId"<>card."departmentId" OR NEW."custodianId"<>card."custodianId"
    OR EXISTS(SELECT 1 FROM "AssetAction" WHERE "assetId"=NEW."assetId" AND "businessDate">NEW."businessDate")
    OR (NEW.kind='ACCEPT' AND (card.status<>'ACTIVE' OR NEW."actorId"=card."createdById" OR NEW."businessDate"<>card."acceptedOn"
      OR NEW."businessDate"<(SELECT "effectiveOn" FROM "AssetRule" WHERE id=card."ruleId")))
    OR (NEW.kind='DISPOSE' AND (card.status<>'DISPOSED' OR NEW."businessDate"<>card."disposedOn"))
    OR (NEW.kind IN ('TRANSFER','COUNT_FOUND','COUNT_DIFFERENCE') AND card.status<>'ACTIVE')
  THEN RAISE EXCEPTION 'Asset action source or date invalid'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assets_action_guard BEFORE INSERT ON "AssetAction" FOR EACH ROW EXECUTE FUNCTION assets_action_guard();
CREATE UNIQUE INDEX assets_one_acceptance ON "AssetAction"("assetId") WHERE kind='ACCEPT';
CREATE UNIQUE INDEX assets_one_disposal ON "AssetAction"("assetId") WHERE kind='DISPOSE';

CREATE FUNCTION assets_minimum_action() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status<>NEW.status AND NOT EXISTS(SELECT 1 FROM "AssetAction" WHERE "assetId"=NEW.id
    AND kind=CASE NEW.status WHEN 'ACTIVE' THEN 'ACCEPT' ELSE 'DISPOSE' END)
  THEN RAISE EXCEPTION 'Asset requires the corresponding historical fact'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER assets_minimum_action AFTER UPDATE ON "FixedAsset" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION assets_minimum_action();

CREATE FUNCTION assets_depreciation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  card "FixedAsset";
  period_row "AccountingPeriod";
  rule_row "AssetRule";
  age_months integer;
  prior_count integer;
  remaining numeric;
  base numeric;
  matched numeric;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Retain depreciation facts'; END IF;
  SELECT * INTO card FROM "FixedAsset" WHERE id=NEW."assetId";
  PERFORM 1 FROM "AccountingBook" WHERE id=card."bookId" AND mode='SIMULATION' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Simulation only'; END IF;
  SELECT * INTO period_row FROM "AccountingPeriod" WHERE id=NEW."periodId";
  IF period_row."bookId" IS DISTINCT FROM card."bookId" OR period_row.status IS DISTINCT FROM 'OPEN' OR card."acceptedOn" IS NULL THEN
    RAISE EXCEPTION 'Depreciation requires a matching open period and accepted asset';
  END IF;
  IF TG_OP='INSERT' THEN
    SELECT * INTO rule_row FROM "AssetRule" WHERE id=card."ruleId";
    age_months := (extract(year from period_row."startsOn")-extract(year from card."acceptedOn"))*12+
      extract(month from period_row."startsOn")-extract(month from card."acceptedOn");
    base := card."originalValue" - round(card."originalValue"*rule_row."residualRate"/100,2);
    SELECT count(*),base-coalesce(sum(amount),0) INTO prior_count,remaining
      FROM "AssetDepreciation" WHERE "assetId"=card.id AND status='REVIEWED' AND ordinal<age_months;
    matched := CASE WHEN age_months=rule_row.months THEN remaining ELSE least(remaining,round(base/rule_row.months,2)) END;
    IF NEW.status<>'CALCULATED' OR NEW.revision<>1 OR NEW.ordinal<>age_months OR age_months NOT BETWEEN 1 AND rule_row.months
      OR prior_count<>age_months-1 OR NEW.amount IS DISTINCT FROM matched
      OR extract(day from period_row."startsOn")<>1 OR period_row."endsOn"<>(period_row."startsOn"+interval '1 month' - interval '1 day')::date
      OR period_row."endsOn">training_today() OR (card."disposedOn" IS NOT NULL AND card."disposedOn"<=period_row."endsOn")
    THEN RAISE EXCEPTION 'Depreciation period, sequence or amount invalid'; END IF;
  ELSIF OLD.status<>'CALCULATED' OR NEW.status<>'REVIEWED' OR NEW.revision<>OLD.revision+1 OR
    to_jsonb(NEW)-ARRAY['status','revision','reviewedById'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','reviewedById']
  THEN RAISE EXCEPTION 'Depreciation is historical after review'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assets_depreciation_guard BEFORE INSERT OR UPDATE OR DELETE ON "AssetDepreciation" FOR EACH ROW EXECUTE FUNCTION assets_depreciation_guard();

CREATE FUNCTION assets_period_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='LOCKED' AND EXISTS(SELECT 1 FROM "AssetDepreciation" WHERE "periodId"=NEW.id AND status='CALCULATED')
  THEN RAISE EXCEPTION 'Review asset depreciation before period lock'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER assets_period_guard BEFORE UPDATE ON "AccountingPeriod" FOR EACH ROW EXECUTE FUNCTION assets_period_guard();
CREATE TRIGGER assets_action_history BEFORE UPDATE OR DELETE ON "AssetAction" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER assets_rule_history BEFORE UPDATE OR DELETE ON "AssetRule" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER assets_mutation_history BEFORE UPDATE OR DELETE ON "AssetMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
