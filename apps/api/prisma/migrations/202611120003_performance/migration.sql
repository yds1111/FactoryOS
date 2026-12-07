-- CreateTable
CREATE TABLE "KpiVersion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiMetric" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "KpiMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceCycle" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "kpiVersionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "appealBy" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceReview" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "evaluatorId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "employeeNo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "selfComment" TEXT,
    "supervisorComment" TEXT,
    "supervisorTotal" DECIMAL(5,2),
    "publishedAt" TIMESTAMPTZ(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceScore" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "phase" TEXT NOT NULL,
    "value" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "PerformanceScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceEvidence" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "workReportId" TEXT,
    "qualityRecordId" TEXT,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceAppeal" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "resolvedById" TEXT,
    "conclusion" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PerformanceMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "employeeId" TEXT,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PerformanceMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "KpiVersion_code_key" ON "KpiVersion"("code");

-- CreateIndex
CREATE INDEX "KpiVersion_departmentId_status_createdAt_idx" ON "KpiVersion"("departmentId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KpiVersion_departmentId_title_version_key" ON "KpiVersion"("departmentId", "title", "version");

-- CreateIndex
CREATE UNIQUE INDEX "KpiMetric_versionId_code_key" ON "KpiMetric"("versionId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceCycle_code_key" ON "PerformanceCycle"("code");

-- CreateIndex
CREATE INDEX "PerformanceCycle_departmentId_status_startsOn_idx" ON "PerformanceCycle"("departmentId", "status", "startsOn");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceReview_code_key" ON "PerformanceReview"("code");

-- CreateIndex
CREATE INDEX "PerformanceReview_evaluatorId_status_idx" ON "PerformanceReview"("evaluatorId", "status");

-- CreateIndex
CREATE INDEX "PerformanceReview_employeeId_status_idx" ON "PerformanceReview"("employeeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceReview_cycleId_employeeId_key" ON "PerformanceReview"("cycleId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceScore_reviewId_metricId_phase_key" ON "PerformanceScore"("reviewId", "metricId", "phase");

-- CreateIndex
CREATE INDEX "PerformanceEvidence_reviewId_createdAt_idx" ON "PerformanceEvidence"("reviewId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceEvidence_reviewId_workReportId_key" ON "PerformanceEvidence"("reviewId", "workReportId");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceEvidence_reviewId_qualityRecordId_key" ON "PerformanceEvidence"("reviewId", "qualityRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "PerformanceAppeal_reviewId_key" ON "PerformanceAppeal"("reviewId");

-- AddForeignKey
ALTER TABLE "KpiVersion" ADD CONSTRAINT "KpiVersion_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiVersion" ADD CONSTRAINT "KpiVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiVersion" ADD CONSTRAINT "KpiVersion_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiMetric" ADD CONSTRAINT "KpiMetric_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "KpiVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceCycle" ADD CONSTRAINT "PerformanceCycle_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceCycle" ADD CONSTRAINT "PerformanceCycle_kpiVersionId_fkey" FOREIGN KEY ("kpiVersionId") REFERENCES "KpiVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceCycle" ADD CONSTRAINT "PerformanceCycle_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "PerformanceCycle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceReview" ADD CONSTRAINT "PerformanceReview_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceScore" ADD CONSTRAINT "PerformanceScore_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PerformanceReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceScore" ADD CONSTRAINT "PerformanceScore_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "KpiMetric"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceEvidence" ADD CONSTRAINT "PerformanceEvidence_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PerformanceReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceEvidence" ADD CONSTRAINT "PerformanceEvidence_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceEvidence" ADD CONSTRAINT "PerformanceEvidence_workReportId_fkey" FOREIGN KEY ("workReportId") REFERENCES "WorkReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceEvidence" ADD CONSTRAINT "PerformanceEvidence_qualityRecordId_fkey" FOREIGN KEY ("qualityRecordId") REFERENCES "QualityRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceAppeal" ADD CONSTRAINT "PerformanceAppeal_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PerformanceReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceAppeal" ADD CONSTRAINT "PerformanceAppeal_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceAppeal" ADD CONSTRAINT "PerformanceAppeal_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceMutation" ADD CONSTRAINT "PerformanceMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceMutation" ADD CONSTRAINT "PerformanceMutation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PerformanceMutation" ADD CONSTRAINT "PerformanceMutation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "KpiVersion" ADD CONSTRAINT performance_kpi_state CHECK (
  version>0 AND revision>0 AND status IN ('DRAFT','APPROVED')
  AND (status='APPROVED')=("approvedById" IS NOT NULL) AND "approvedById" IS DISTINCT FROM "createdById"
);
ALTER TABLE "KpiMetric" ADD CONSTRAINT performance_metric_weight CHECK (weight>0 AND weight<=100);
ALTER TABLE "PerformanceCycle" ADD CONSTRAINT performance_cycle_window CHECK (
  "startsOn"<="endsOn" AND "endsOn"<="appealBy" AND revision>0 AND status IN ('OPEN','CLOSED')
);
ALTER TABLE "PerformanceReview" ADD CONSTRAINT performance_review_state CHECK (
  status IN ('DRAFT','SELF_SUBMITTED','EVALUATED','PUBLISHED') AND revision>0
  AND (status<>'DRAFT')=("selfComment" IS NOT NULL)
  AND num_nonnulls("supervisorComment","supervisorTotal")=CASE WHEN status IN ('EVALUATED','PUBLISHED') THEN 2 ELSE 0 END
  AND ("supervisorTotal" IS NULL OR "supervisorTotal" BETWEEN 0 AND 100)
  AND (status='PUBLISHED')=("publishedAt" IS NOT NULL)
);
ALTER TABLE "PerformanceScore" ADD CONSTRAINT performance_score_bounds CHECK (phase IN ('SELF','SUPERVISOR') AND value BETWEEN 0 AND 100);
ALTER TABLE "PerformanceEvidence" ADD CONSTRAINT performance_evidence_source CHECK (num_nonnulls("workReportId","qualityRecordId")<=1);
ALTER TABLE "PerformanceAppeal" ADD CONSTRAINT performance_appeal_state CHECK (
  revision>0 AND ((status='OPEN' AND num_nonnulls("resolvedById",conclusion,"resolvedAt")=0) OR
  (status='RESOLVED' AND num_nonnulls("resolvedById",conclusion,"resolvedAt")=3 AND "resolvedById"<>"authorId"))
);

CREATE FUNCTION performance_kpi_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'KPI version is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'DRAFT' OR NEW.revision<>1 THEN RAISE EXCEPTION 'KPI version starts in draft'; END IF;
  ELSIF OLD.status<>'DRAFT' OR NEW.status<>'APPROVED' OR NEW.revision<>OLD.revision+1 OR
    to_jsonb(NEW)-ARRAY['status','revision','approvedById'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','approvedById'] OR
    coalesce((SELECT sum(weight) FROM "KpiMetric" WHERE "versionId"=NEW.id),0)<>100
  THEN RAISE EXCEPTION 'KPI approval must freeze a complete 100 percent version'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_metric_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'KPI metrics require a new version'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "KpiVersion" WHERE id=NEW."versionId" AND status='DRAFT') THEN
    RAISE EXCEPTION 'Cannot append metrics to approved KPI version';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_cycle_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Performance cycle is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'OPEN' OR NEW.revision<>1 OR NOT EXISTS (
      SELECT 1 FROM "KpiVersion" WHERE id=NEW."kpiVersionId" AND "departmentId"=NEW."departmentId" AND status='APPROVED'
    ) THEN RAISE EXCEPTION 'Cycle requires approved same department KPI'; END IF;
  ELSIF OLD.status='OPEN' AND NEW.status='OPEN' THEN
    IF NEW.revision<>OLD.revision+1 OR NEW."appealBy"<=OLD."appealBy" OR
      NEW."appealBy"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date OR
      to_jsonb(NEW)-ARRAY['appealBy','revision'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['appealBy','revision']
    THEN RAISE EXCEPTION 'Cycle extension must increase the appeal deadline'; END IF;
  ELSIF OLD.status<>'OPEN' OR NEW.status<>'CLOSED' OR NEW.revision<>OLD.revision+1 OR
    to_jsonb(NEW)-ARRAY['status','revision'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision'] OR
    (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date<=NEW."appealBy" OR
    EXISTS(SELECT 1 FROM "PerformanceReview" r LEFT JOIN "PerformanceAppeal" a ON a."reviewId"=r.id
      WHERE r."cycleId"=NEW.id AND (r.status<>'PUBLISHED' OR a.status='OPEN'))
  THEN RAISE EXCEPTION 'Cannot close an active or unresolved performance cycle'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cycle_row "PerformanceCycle";
  expected integer;
  actual integer;
  total numeric;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Performance review is historical'; END IF;
  SELECT * INTO cycle_row FROM "PerformanceCycle" WHERE id=NEW."cycleId";
  IF cycle_row.status IS DISTINCT FROM 'OPEN' THEN RAISE EXCEPTION 'Performance cycle is closed'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'DRAFT' OR NEW.revision<>1 OR NOT EXISTS (SELECT 1 FROM "Employee" e
      JOIN "User" u ON u.id=NEW."evaluatorId" JOIN "Employee" evaluator ON evaluator.id=u."employeeId"
      WHERE e.id=NEW."employeeId" AND e.id<>evaluator.id AND e."departmentId"=cycle_row."departmentId"
        AND evaluator."departmentId"=cycle_row."departmentId" AND e.active AND evaluator.active AND u.enabled
        AND e.name=NEW."employeeName" AND e."employeeNo"=NEW."employeeNo") THEN RAISE EXCEPTION 'Invalid performance subject or evaluator'; END IF;
    RETURN NEW;
  END IF;

  IF NEW.revision<>OLD.revision+1 OR to_jsonb(NEW)-ARRAY['status','revision','selfComment','supervisorComment','supervisorTotal','publishedAt']
    IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','selfComment','supervisorComment','supervisorTotal','publishedAt'] OR
    (OLD."selfComment" IS NOT NULL AND OLD."selfComment" IS DISTINCT FROM NEW."selfComment") OR
    (OLD."supervisorComment" IS NOT NULL AND (OLD."supervisorComment",OLD."supervisorTotal") IS DISTINCT FROM
      (NEW."supervisorComment",NEW."supervisorTotal")) OR
    NOT ((OLD.status='DRAFT' AND NEW.status IN ('DRAFT','SELF_SUBMITTED')) OR
      (OLD.status='SELF_SUBMITTED' AND NEW.status IN ('SELF_SUBMITTED','EVALUATED')) OR
      (OLD.status='EVALUATED' AND NEW.status='PUBLISHED'))
  THEN RAISE EXCEPTION 'Invalid performance review transition or history change'; END IF;

  IF OLD.status<>NEW.status AND NEW.status IN ('SELF_SUBMITTED','EVALUATED') THEN
    SELECT count(*) INTO expected FROM "KpiMetric" WHERE "versionId"=cycle_row."kpiVersionId";
    SELECT count(*),round(sum(s.value*m.weight)/100,2) INTO actual,total FROM "PerformanceScore" s JOIN "KpiMetric" m ON m.id=s."metricId"
      WHERE s."reviewId"=NEW.id AND s.phase=CASE NEW.status WHEN 'SELF_SUBMITTED' THEN 'SELF' ELSE 'SUPERVISOR' END;
    IF expected=0 OR actual<>expected OR (NEW.status='EVALUATED' AND NEW."supervisorTotal" IS DISTINCT FROM total)
    THEN RAISE EXCEPTION 'Performance submission needs all versioned scores and matching total'; END IF;
  END IF;
  IF NEW.status='PUBLISHED' AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date>=cycle_row."appealBy" THEN
    RAISE EXCEPTION 'Publication must allow time to appeal';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_score_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Performance scores are historical'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "PerformanceReview" r JOIN "PerformanceCycle" c ON c.id=r."cycleId"
    JOIN "KpiMetric" m ON m.id=NEW."metricId" AND m."versionId"=c."kpiVersionId"
    WHERE r.id=NEW."reviewId" AND c.status='OPEN' AND r.status=CASE NEW.phase WHEN 'SELF' THEN 'DRAFT' ELSE 'SELF_SUBMITTED' END)
  THEN RAISE EXCEPTION 'Performance score does not match frozen version or phase'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  review_row "PerformanceReview";
  cycle_row "PerformanceCycle";
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Performance evidence is historical'; END IF;
  SELECT * INTO review_row FROM "PerformanceReview" WHERE id=NEW."reviewId";
  SELECT * INTO cycle_row FROM "PerformanceCycle" WHERE id=review_row."cycleId";
  IF cycle_row.status IS DISTINCT FROM 'OPEN' OR NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id=NEW."authorId" AND
    ((review_row.status='DRAFT' AND u."employeeId"=review_row."employeeId") OR
      (review_row.status='SELF_SUBMITTED' AND u.id=review_row."evaluatorId")))
  THEN RAISE EXCEPTION 'Performance evidence phase or author invalid'; END IF;
  IF NEW."workReportId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WorkReport" w JOIN "User" u ON u.id=w."authorId"
    WHERE w.id=NEW."workReportId" AND w.kind='PRODUCTION' AND w.status='APPROVED' AND u."employeeId"=review_row."employeeId"
    AND w."departmentId"=cycle_row."departmentId" AND w."workDate" BETWEEN cycle_row."startsOn" AND cycle_row."endsOn")
  THEN RAISE EXCEPTION 'Performance report source invalid'; END IF;
  IF NEW."qualityRecordId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "QualityRecord" q JOIN "WorkOrderOperation" o ON o.id=q."operationId"
    WHERE q.id=NEW."qualityRecordId" AND q.stage='PROCESS' AND q.status='APPROVED' AND o."assigneeId"=review_row."employeeId"
    AND q."departmentId"=cycle_row."departmentId" AND q."businessDate" BETWEEN cycle_row."startsOn" AND cycle_row."endsOn")
  THEN RAISE EXCEPTION 'Performance quality source invalid'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION performance_appeal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  review_row "PerformanceReview";
  cycle_row "PerformanceCycle";
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Performance appeal is historical'; END IF;
  SELECT * INTO review_row FROM "PerformanceReview" WHERE id=NEW."reviewId";
  SELECT * INTO cycle_row FROM "PerformanceCycle" WHERE id=review_row."cycleId";
  IF review_row.status IS DISTINCT FROM 'PUBLISHED' OR cycle_row.status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'Appeal requires a published review and open cycle'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'OPEN' OR NEW.revision<>1 OR (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date>cycle_row."appealBy"
      OR NOT EXISTS (SELECT 1 FROM "User" WHERE id=NEW."authorId" AND "employeeId"=review_row."employeeId")
    THEN RAISE EXCEPTION 'Only the subject can appeal within the window'; END IF;
  ELSIF OLD.status<>'OPEN' OR NEW.status<>'RESOLVED' OR NEW.revision<>OLD.revision+1 OR
    NEW."resolvedById"=review_row."evaluatorId" OR to_jsonb(NEW)-ARRAY['status','revision','resolvedById','conclusion','resolvedAt']
    IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision','resolvedById','conclusion','resolvedAt']
  THEN RAISE EXCEPTION 'Appeal resolution must remain independent'; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER performance_kpi_guard BEFORE INSERT OR UPDATE OR DELETE ON "KpiVersion" FOR EACH ROW EXECUTE FUNCTION performance_kpi_guard();
CREATE TRIGGER performance_metric_guard BEFORE INSERT OR UPDATE OR DELETE ON "KpiMetric" FOR EACH ROW EXECUTE FUNCTION performance_metric_guard();
CREATE TRIGGER performance_cycle_guard BEFORE INSERT OR UPDATE OR DELETE ON "PerformanceCycle" FOR EACH ROW EXECUTE FUNCTION performance_cycle_guard();
CREATE TRIGGER performance_review_guard BEFORE INSERT OR UPDATE OR DELETE ON "PerformanceReview" FOR EACH ROW EXECUTE FUNCTION performance_review_guard();
CREATE TRIGGER performance_score_guard BEFORE INSERT OR UPDATE OR DELETE ON "PerformanceScore" FOR EACH ROW EXECUTE FUNCTION performance_score_guard();
CREATE TRIGGER performance_evidence_guard BEFORE INSERT OR UPDATE OR DELETE ON "PerformanceEvidence" FOR EACH ROW EXECUTE FUNCTION performance_evidence_guard();
CREATE TRIGGER performance_appeal_guard BEFORE INSERT OR UPDATE OR DELETE ON "PerformanceAppeal" FOR EACH ROW EXECUTE FUNCTION performance_appeal_guard();
CREATE TRIGGER performance_mutation_immutable BEFORE UPDATE OR DELETE ON "PerformanceMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
