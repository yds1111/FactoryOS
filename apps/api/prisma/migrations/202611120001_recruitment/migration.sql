-- CreateTable
CREATE TABLE "HeadcountPlan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "positionId" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "rationale" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HeadcountPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentRequest" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "openings" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentCandidate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentContact" (
    "candidateId" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "RecruitmentContact_pkey" PRIMARY KEY ("candidateId")
);

-- CreateTable
CREATE TABLE "RecruitmentInterview" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "interviewerId" TEXT NOT NULL,
    "interviewOn" DATE NOT NULL,
    "outcome" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentInterview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentOffer" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "expiresOn" DATE NOT NULL,
    "grade" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentOfferCompensation" (
    "offerId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CNY',
    "grossMonthly" DECIMAL(16,2) NOT NULL,

    CONSTRAINT "RecruitmentOfferCompensation_pkey" PRIMARY KEY ("offerId")
);

-- CreateTable
CREATE TABLE "RecruitmentHire" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentHire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecruitmentMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecruitmentMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "HeadcountPlan_code_key" ON "HeadcountPlan"("code");

-- CreateIndex
CREATE INDEX "HeadcountPlan_departmentId_positionId_status_idx" ON "HeadcountPlan"("departmentId", "positionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentRequest_code_key" ON "RecruitmentRequest"("code");

-- CreateIndex
CREATE INDEX "RecruitmentRequest_planId_status_idx" ON "RecruitmentRequest"("planId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentCandidate_code_key" ON "RecruitmentCandidate"("code");

-- CreateIndex
CREATE INDEX "RecruitmentCandidate_requestId_status_createdAt_idx" ON "RecruitmentCandidate"("requestId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "RecruitmentInterview_candidateId_interviewOn_createdAt_idx" ON "RecruitmentInterview"("candidateId", "interviewOn", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentOffer_code_key" ON "RecruitmentOffer"("code");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentOffer_candidateId_version_key" ON "RecruitmentOffer"("candidateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentHire_candidateId_key" ON "RecruitmentHire"("candidateId");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentHire_offerId_key" ON "RecruitmentHire"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentHire_employeeId_key" ON "RecruitmentHire"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "RecruitmentHire_eventId_key" ON "RecruitmentHire"("eventId");

-- AddForeignKey
ALTER TABLE "HeadcountPlan" ADD CONSTRAINT "HeadcountPlan_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HeadcountPlan" ADD CONSTRAINT "HeadcountPlan_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HeadcountPlan" ADD CONSTRAINT "HeadcountPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HeadcountPlan" ADD CONSTRAINT "HeadcountPlan_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentRequest" ADD CONSTRAINT "RecruitmentRequest_planId_fkey" FOREIGN KEY ("planId") REFERENCES "HeadcountPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentRequest" ADD CONSTRAINT "RecruitmentRequest_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentRequest" ADD CONSTRAINT "RecruitmentRequest_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentCandidate" ADD CONSTRAINT "RecruitmentCandidate_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "RecruitmentRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentCandidate" ADD CONSTRAINT "RecruitmentCandidate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentContact" ADD CONSTRAINT "RecruitmentContact_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "RecruitmentCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentInterview" ADD CONSTRAINT "RecruitmentInterview_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "RecruitmentCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentInterview" ADD CONSTRAINT "RecruitmentInterview_interviewerId_fkey" FOREIGN KEY ("interviewerId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentInterview" ADD CONSTRAINT "RecruitmentInterview_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentOffer" ADD CONSTRAINT "RecruitmentOffer_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "RecruitmentCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentOffer" ADD CONSTRAINT "RecruitmentOffer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentOffer" ADD CONSTRAINT "RecruitmentOffer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentOfferCompensation" ADD CONSTRAINT "RecruitmentOfferCompensation_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "RecruitmentOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentHire" ADD CONSTRAINT "RecruitmentHire_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "RecruitmentCandidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentHire" ADD CONSTRAINT "RecruitmentHire_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "RecruitmentOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentHire" ADD CONSTRAINT "RecruitmentHire_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentHire" ADD CONSTRAINT "RecruitmentHire_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EmploymentEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentHire" ADD CONSTRAINT "RecruitmentHire_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentMutation" ADD CONSTRAINT "RecruitmentMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecruitmentMutation" ADD CONSTRAINT "RecruitmentMutation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Protect the new recruitment tables without changing historical personnel or IAM structures.
ALTER TABLE "HeadcountPlan" ADD CONSTRAINT recruitment_plan_fields CHECK (
  seats BETWEEN 1 AND 500 AND revision > 0 AND status IN ('DRAFT','SUBMITTED','APPROVED','SUPERSEDED','CANCELLED')
  AND (status IN ('APPROVED','SUPERSEDED')) = ("approvedById" IS NOT NULL)
  AND "approvedById" IS DISTINCT FROM "createdById"
);
CREATE UNIQUE INDEX recruitment_active_plan ON "HeadcountPlan"("departmentId","positionId") WHERE status='APPROVED';
ALTER TABLE "RecruitmentRequest" ADD CONSTRAINT recruitment_request_fields CHECK (
  openings BETWEEN 1 AND 500 AND revision > 0 AND status IN ('DRAFT','SUBMITTED','OPEN','CLOSED','CANCELLED')
  AND (status IN ('OPEN','CLOSED')) = ("approvedById" IS NOT NULL)
  AND "approvedById" IS DISTINCT FROM "createdById"
);
ALTER TABLE "RecruitmentCandidate" ADD CONSTRAINT recruitment_candidate_fields
  CHECK (revision > 0 AND status IN ('NEW','INTERVIEW','REJECTED','HIRED') AND length(btrim("displayName")) > 0);
ALTER TABLE "RecruitmentContact" ADD CONSTRAINT recruitment_contact_revision CHECK (revision > 0);
ALTER TABLE "RecruitmentInterview" ADD CONSTRAINT recruitment_interview_fields CHECK (outcome IN ('PASS','HOLD','FAIL'));
ALTER TABLE "RecruitmentOffer" ADD CONSTRAINT recruitment_offer_fields CHECK (
  revision > 0 AND version > 0 AND "startsOn" >= "expiresOn"
  AND status IN ('DRAFT','SUBMITTED','APPROVED','ACCEPTED','DECLINED','CANCELLED','WITHDRAWN')
  AND (status IN ('APPROVED','ACCEPTED','DECLINED','WITHDRAWN')) = ("approvedById" IS NOT NULL)
  AND "approvedById" IS DISTINCT FROM "createdById"
);
CREATE UNIQUE INDEX recruitment_live_offer ON "RecruitmentOffer"("candidateId")
  WHERE status IN ('DRAFT','SUBMITTED','APPROVED','ACCEPTED');
ALTER TABLE "RecruitmentOfferCompensation" ADD CONSTRAINT recruitment_compensation_fields
  CHECK (currency='CNY' AND "grossMonthly">=0);

CREATE FUNCTION recruitment_capacity(dept text, job text) RETURNS integer LANGUAGE sql AS $$
  SELECT (
    (SELECT count(*) FROM "Employee" WHERE "departmentId"=dept AND "positionId"=job AND active)
    + coalesce((SELECT sum(r.openings - (SELECT count(*) FROM "RecruitmentCandidate" c WHERE c."requestId"=r.id AND c.status='HIRED'))
      FROM "RecruitmentRequest" r JOIN "HeadcountPlan" h ON h.id=r."planId"
      WHERE r.status='OPEN' AND h."departmentId"=dept AND h."positionId"=job),0)
  )::integer;
$$;

CREATE FUNCTION recruitment_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  allowed boolean := false;
  plan "HeadcountPlan";
  opening "RecruitmentRequest";
  candidate "RecruitmentCandidate";
  expected text := 'DRAFT';
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Recruitment history cannot be deleted'; END IF;
  IF TG_OP='INSERT' THEN
    IF TG_TABLE_NAME='RecruitmentCandidate' THEN expected := 'NEW'; END IF;
    IF NEW.status<>expected OR NEW.revision<>1 THEN RAISE EXCEPTION 'Invalid recruitment initial state'; END IF;
    IF TG_TABLE_NAME='RecruitmentCandidate' THEN
      IF NOT EXISTS (SELECT 1 FROM "RecruitmentRequest" r WHERE r.id=NEW."requestId" AND r.status='OPEN') THEN
        RAISE EXCEPTION 'Candidate requires an open request';
      END IF;
    ELSIF TG_TABLE_NAME='RecruitmentOffer' THEN
      SELECT * INTO candidate FROM "RecruitmentCandidate" WHERE id=NEW."candidateId";
      SELECT * INTO opening FROM "RecruitmentRequest" WHERE id=candidate."requestId";
      IF candidate.status IS DISTINCT FROM 'INTERVIEW' OR opening.status IS DISTINCT FROM 'OPEN'
        OR (SELECT outcome FROM "RecruitmentInterview" WHERE "candidateId"=candidate.id
            ORDER BY "interviewOn" DESC,"createdAt" DESC,id DESC LIMIT 1) IS DISTINCT FROM 'PASS'
      THEN RAISE EXCEPTION 'Offer requires an open candidate with a passed interview'; END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','revision','approvedById'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','approvedById']) THEN
    RAISE EXCEPTION 'Recruitment identity and submitted terms are immutable';
  END IF;
  IF to_jsonb(OLD)->>'approvedById' IS NOT NULL AND (to_jsonb(NEW)->>'approvedById') IS DISTINCT FROM (to_jsonb(OLD)->>'approvedById') THEN
    RAISE EXCEPTION 'Recruitment approval cannot be replaced';
  END IF;
  IF TG_TABLE_NAME='HeadcountPlan' THEN
    allowed := (OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED'))
      OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED'))
      OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED');
    IF NEW.status='APPROVED' THEN
      PERFORM pg_advisory_xact_lock(46102917);
      IF recruitment_capacity(NEW."departmentId",NEW."positionId") > NEW.seats THEN RAISE EXCEPTION 'Headcount capacity exceeded'; END IF;
    END IF;
  ELSIF TG_TABLE_NAME='RecruitmentRequest' THEN
    allowed := (OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED'))
      OR (OLD.status='SUBMITTED' AND NEW.status IN ('OPEN','CANCELLED')) OR (OLD.status='OPEN' AND NEW.status='CLOSED');
    IF NEW.status='OPEN' THEN
      PERFORM pg_advisory_xact_lock(46102917);
      SELECT * INTO plan FROM "HeadcountPlan" WHERE id=NEW."planId";
      IF plan.status<>'APPROVED' OR recruitment_capacity(plan."departmentId",plan."positionId")+NEW.openings>plan.seats THEN
        RAISE EXCEPTION 'Recruitment request capacity exceeded';
      END IF;
    END IF;
    IF NEW.status='CLOSED' AND EXISTS (SELECT 1 FROM "RecruitmentCandidate" WHERE "requestId"=NEW.id AND status NOT IN ('HIRED','REJECTED')) THEN
      RAISE EXCEPTION 'Open candidates remain';
    END IF;
  ELSIF TG_TABLE_NAME='RecruitmentCandidate' THEN
    allowed := (OLD.status='NEW' AND NEW.status IN ('INTERVIEW','REJECTED'))
      OR (OLD.status='INTERVIEW' AND NEW.status IN ('INTERVIEW','REJECTED','HIRED'));
    IF NEW.status='REJECTED' AND EXISTS (SELECT 1 FROM "RecruitmentOffer" WHERE "candidateId"=NEW.id AND status IN ('DRAFT','SUBMITTED','APPROVED','ACCEPTED')) THEN
      RAISE EXCEPTION 'Resolve open offer before rejecting candidate';
    END IF;
    IF NEW.status='HIRED' AND NOT EXISTS (SELECT 1 FROM "RecruitmentHire" WHERE "candidateId"=NEW.id) THEN
      RAISE EXCEPTION 'Hired candidate requires the original employee linkage';
    END IF;
  ELSIF TG_TABLE_NAME='RecruitmentOffer' THEN
    allowed := (OLD.status='DRAFT' AND NEW.status IN ('SUBMITTED','CANCELLED'))
      OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','CANCELLED'))
      OR (OLD.status='APPROVED' AND NEW.status IN ('ACCEPTED','DECLINED','WITHDRAWN'))
      OR (OLD.status='ACCEPTED' AND NEW.status='WITHDRAWN');
    SELECT * INTO candidate FROM "RecruitmentCandidate" WHERE id=NEW."candidateId";
    SELECT * INTO opening FROM "RecruitmentRequest" WHERE id=candidate."requestId";
    IF candidate.status<>'INTERVIEW' OR opening.status<>'OPEN' THEN RAISE EXCEPTION 'Offer requires an active candidate'; END IF;
    IF NEW.status IN ('SUBMITTED','APPROVED','ACCEPTED') AND (
      NEW."expiresOn" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date
      OR NOT EXISTS (SELECT 1 FROM "RecruitmentOfferCompensation" WHERE "offerId"=NEW.id)
    ) THEN RAISE EXCEPTION 'Offer requires valid dates and frozen compensation'; END IF;
  END IF;
  IF NOT allowed THEN RAISE EXCEPTION 'Invalid recruitment transition'; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER recruitment_plan_transition BEFORE INSERT OR UPDATE OR DELETE ON "HeadcountPlan"
  FOR EACH ROW EXECUTE FUNCTION recruitment_transition();
CREATE TRIGGER recruitment_request_transition BEFORE INSERT OR UPDATE OR DELETE ON "RecruitmentRequest"
  FOR EACH ROW EXECUTE FUNCTION recruitment_transition();
CREATE TRIGGER recruitment_candidate_transition BEFORE INSERT OR UPDATE OR DELETE ON "RecruitmentCandidate"
  FOR EACH ROW EXECUTE FUNCTION recruitment_transition();
CREATE TRIGGER recruitment_offer_transition BEFORE INSERT OR UPDATE OR DELETE ON "RecruitmentOffer"
  FOR EACH ROW EXECUTE FUNCTION recruitment_transition();

CREATE FUNCTION recruitment_hire_source() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  offer "RecruitmentOffer";
  candidate "RecruitmentCandidate";
  opening "RecruitmentRequest";
  plan "HeadcountPlan";
  employee "Employee";
  event "EmploymentEvent";
BEGIN
  PERFORM pg_advisory_xact_lock(46102917);
  SELECT * INTO offer FROM "RecruitmentOffer" WHERE id=NEW."offerId";
  SELECT * INTO candidate FROM "RecruitmentCandidate" WHERE id=NEW."candidateId";
  SELECT * INTO opening FROM "RecruitmentRequest" WHERE id=candidate."requestId";
  SELECT h.* INTO plan FROM "HeadcountPlan" h JOIN "HeadcountPlan" old ON old.id=opening."planId"
    WHERE h."departmentId"=old."departmentId" AND h."positionId"=old."positionId" AND h.status='APPROVED';
  SELECT * INTO employee FROM "Employee" WHERE id=NEW."employeeId";
  SELECT * INTO event FROM "EmploymentEvent" WHERE id=NEW."eventId";
  IF offer.id IS NULL OR candidate.id IS NULL OR opening.id IS NULL OR plan.id IS NULL OR employee.id IS NULL OR event.id IS NULL
    OR offer."candidateId"<>candidate.id OR candidate.status<>'INTERVIEW' OR opening.status<>'OPEN' OR offer.status<>'ACCEPTED'
    OR NEW."actorId"=offer."createdById" OR event."createdById"<>offer."createdById" OR event."approvedById"<>offer."approvedById"
    OR event."employeeId"<>employee.id OR event.kind<>'ONBOARD' OR event.status<>'APPLIED' OR event."effectiveOn"<>offer."startsOn"
    OR offer."startsOn"<>(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date
    OR employee."departmentId"<>plan."departmentId" OR employee."positionId" IS DISTINCT FROM plan."positionId"
    OR NOT employee.active OR employee.name<>candidate."displayName" OR EXISTS (SELECT 1 FROM "User" WHERE "employeeId"=employee.id)
    OR (SELECT count(*) FROM "RecruitmentCandidate" WHERE "requestId"=opening.id AND status='HIRED')>=opening.openings
    OR recruitment_capacity(plan."departmentId",plan."positionId")-1>plan.seats
  THEN RAISE EXCEPTION 'Recruitment hire must retain approved offer, capacity and applied employee linkage'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION recruitment_hire_completed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RecruitmentCandidate" WHERE id=NEW."candidateId" AND status='HIRED') THEN
    RAISE EXCEPTION 'Hire must advance candidate state in the same transaction';
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER recruitment_hire_source BEFORE INSERT ON "RecruitmentHire" FOR EACH ROW EXECUTE FUNCTION recruitment_hire_source();
CREATE CONSTRAINT TRIGGER recruitment_hire_completed AFTER INSERT ON "RecruitmentHire"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION recruitment_hire_completed();
CREATE TRIGGER recruitment_hire_immutable BEFORE UPDATE OR DELETE ON "RecruitmentHire" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER recruitment_interview_immutable BEFORE UPDATE OR DELETE ON "RecruitmentInterview" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER recruitment_compensation_immutable BEFORE UPDATE OR DELETE ON "RecruitmentOfferCompensation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER recruitment_mutation_immutable BEFORE UPDATE OR DELETE ON "RecruitmentMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
