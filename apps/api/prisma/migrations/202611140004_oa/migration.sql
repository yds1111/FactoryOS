-- CreateTable
CREATE TABLE "OaFollowUp" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "documentId" TEXT,
    "taskId" TEXT,
    "title" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OaFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OaApproval" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OaApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OaApprovalStep" (
    "id" TEXT NOT NULL,
    "approvalId" TEXT NOT NULL,
    "stage" INTEGER NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "actedById" TEXT,
    "delegationId" TEXT,
    "note" TEXT,
    "actedAt" TIMESTAMPTZ(3),

    CONSTRAINT "OaApprovalStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OaDelegation" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "delegateId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OaDelegation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OaReminder" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMPTZ(3),

    CONSTRAINT "OaReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OaMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "OaMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "OaFollowUp_code_key" ON "OaFollowUp"("code");

-- CreateIndex
CREATE INDEX "OaFollowUp_departmentId_status_dueOn_idx" ON "OaFollowUp"("departmentId", "status", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "OaApproval_code_key" ON "OaApproval"("code");

-- CreateIndex
CREATE INDEX "OaApproval_followUpId_status_idx" ON "OaApproval"("followUpId", "status");

-- CreateIndex
CREATE INDEX "OaApprovalStep_reviewerId_status_dueOn_idx" ON "OaApprovalStep"("reviewerId", "status", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "OaApprovalStep_approvalId_reviewerId_key" ON "OaApprovalStep"("approvalId", "reviewerId");

-- CreateIndex
CREATE INDEX "OaDelegation_stepId_revokedAt_idx" ON "OaDelegation"("stepId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OaReminder_stepId_key" ON "OaReminder"("stepId");

-- CreateIndex
CREATE INDEX "OaReminder_recipientId_createdAt_idx" ON "OaReminder"("recipientId", "createdAt");

-- AddForeignKey
ALTER TABLE "OaFollowUp" ADD CONSTRAINT "OaFollowUp_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaFollowUp" ADD CONSTRAINT "OaFollowUp_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaFollowUp" ADD CONSTRAINT "OaFollowUp_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "EmployeeTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaFollowUp" ADD CONSTRAINT "OaFollowUp_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaFollowUp" ADD CONSTRAINT "OaFollowUp_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApproval" ADD CONSTRAINT "OaApproval_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "OaFollowUp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApproval" ADD CONSTRAINT "OaApproval_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApprovalStep" ADD CONSTRAINT "OaApprovalStep_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "OaApproval"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApprovalStep" ADD CONSTRAINT "OaApprovalStep_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApprovalStep" ADD CONSTRAINT "OaApprovalStep_actedById_fkey" FOREIGN KEY ("actedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaApprovalStep" ADD CONSTRAINT "OaApprovalStep_delegationId_fkey" FOREIGN KEY ("delegationId") REFERENCES "OaDelegation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaDelegation" ADD CONSTRAINT "OaDelegation_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "OaApprovalStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaDelegation" ADD CONSTRAINT "OaDelegation_delegateId_fkey" FOREIGN KEY ("delegateId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaReminder" ADD CONSTRAINT "OaReminder_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "OaApprovalStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaReminder" ADD CONSTRAINT "OaReminder_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaMutation" ADD CONSTRAINT "OaMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OaMutation" ADD CONSTRAINT "OaMutation_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "OaFollowUp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OaFollowUp" ADD CHECK (
  num_nonnulls("documentId","taskId")=1 AND status IN ('OPEN','REVIEW','APPROVED','REJECTED') AND revision>0
);
ALTER TABLE "OaApproval" ADD CHECK (status IN ('PENDING','APPROVED','REJECTED') AND revision>0);
ALTER TABLE "OaApprovalStep" ADD CHECK (
  stage BETWEEN 1 AND 5 AND status IN ('PENDING','APPROVED','REJECTED')
  AND num_nonnulls("actedById",note,"actedAt")=CASE WHEN status='PENDING' THEN 0 ELSE 3 END
  AND (status<>'PENDING' OR "delegationId" IS NULL)
);
ALTER TABLE "OaDelegation" ADD CHECK ("startsOn"<="endsOn" AND "endsOn"-"startsOn"<=30 AND revision>0);
CREATE UNIQUE INDEX oa_active_approval ON "OaApproval"("followUpId") WHERE status='PENDING';
CREATE UNIQUE INDEX oa_one_vote_per_actor ON "OaApprovalStep"("approvalId","actedById") WHERE "actedById" IS NOT NULL;

CREATE FUNCTION oa_follow_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OA follow-up is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'OPEN' OR NEW.revision<>1 OR
      (NEW."documentId" IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM "BusinessDocument" d WHERE d.id=NEW."documentId" AND d."departmentId"=NEW."departmentId"
        AND d.kind IN ('SALES_ORDER','WORK_ORDER')
      )) OR (NEW."taskId" IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM "EmployeeTask" t WHERE t.id=NEW."taskId" AND t."departmentId"=NEW."departmentId"
      ))
    THEN RAISE EXCEPTION 'OA follow-up must reference an authorized source identity'; END IF;
  ELSIF NEW.revision<>OLD.revision+1 OR to_jsonb(NEW)-ARRAY['status','revision'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision']
    OR NOT ((OLD.status IN ('OPEN','REJECTED') AND NEW.status='REVIEW') OR (OLD.status='REVIEW' AND NEW.status IN ('APPROVED','REJECTED')))
  THEN RAISE EXCEPTION 'Invalid follow-up transition or immutable source'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oa_follow_guard BEFORE INSERT OR UPDATE OR DELETE ON "OaFollowUp" FOR EACH ROW EXECUTE FUNCTION oa_follow_guard();

CREATE FUNCTION oa_approval_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  follow_row "OaFollowUp";
  next_status text;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OA approval is historical'; END IF;
  SELECT * INTO follow_row FROM "OaFollowUp" WHERE id=NEW."followUpId";
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'PENDING' OR NEW.revision<>1 OR follow_row.status NOT IN ('OPEN','REJECTED')
      OR NEW."createdById" NOT IN (follow_row."createdById",follow_row."ownerId")
    THEN RAISE EXCEPTION 'Invalid OA approval origin'; END IF;
  ELSE
    next_status:=CASE WHEN EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=NEW.id AND status='REJECTED') THEN 'REJECTED'
      WHEN EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=NEW.id AND status='PENDING') THEN 'PENDING' ELSE 'APPROVED' END;
    IF OLD.status<>'PENDING' OR NEW.revision<>OLD.revision+1 OR NEW.status<>next_status OR
      to_jsonb(NEW)-ARRAY['status','revision'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision']
    THEN RAISE EXCEPTION 'OA approval must reflect stage decisions'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oa_approval_guard BEFORE INSERT OR UPDATE OR DELETE ON "OaApproval" FOR EACH ROW EXECUTE FUNCTION oa_approval_guard();

CREATE FUNCTION oa_step_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  approval_row "OaApproval";
  follow_row "OaFollowUp";
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OA steps are historical'; END IF;
  SELECT * INTO approval_row FROM "OaApproval" WHERE id=NEW."approvalId";
  SELECT * INTO follow_row FROM "OaFollowUp" WHERE id=approval_row."followUpId";
  IF approval_row.status IS DISTINCT FROM 'PENDING' THEN RAISE EXCEPTION 'OA approval is closed'; END IF;
  IF TG_OP='INSERT' THEN
    IF approval_row.revision<>1 OR follow_row.status NOT IN ('OPEN','REJECTED') OR NEW.status<>'PENDING' OR NEW."dueOn">follow_row."dueOn"
      OR NEW."reviewerId" IN (approval_row."createdById",follow_row."createdById",follow_row."ownerId")
    THEN RAISE EXCEPTION 'Approval step setup invalid'; END IF;
  ELSE
    IF OLD.status<>'PENDING' OR NEW.status NOT IN ('APPROVED','REJECTED') OR
      to_jsonb(NEW)-ARRAY['status','actedById','delegationId','note','actedAt'] IS DISTINCT FROM
        to_jsonb(OLD)-ARRAY['status','actedById','delegationId','note','actedAt']
      OR NEW."actedById" IN (approval_row."createdById",follow_row."createdById",follow_row."ownerId")
      OR EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=NEW."approvalId" AND stage<NEW.stage AND status<>'APPROVED')
      OR (NEW."actedById"=NEW."reviewerId" AND NEW."delegationId" IS NOT NULL)
      OR (NEW."actedById"<>NEW."reviewerId" AND (
        NOT EXISTS(SELECT 1 FROM "OaDelegation" d WHERE d.id=NEW."delegationId" AND d."stepId"=NEW.id
          AND d."delegateId"=NEW."actedById" AND d."revokedAt" IS NULL AND training_today() BETWEEN d."startsOn" AND d."endsOn")
        OR EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=NEW."approvalId" AND "reviewerId"=NEW."actedById")
      ))
    THEN RAISE EXCEPTION 'OA decision lacks valid stage, separation or delegation'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oa_step_guard BEFORE INSERT OR UPDATE OR DELETE ON "OaApprovalStep" FOR EACH ROW EXECUTE FUNCTION oa_step_guard();

CREATE FUNCTION oa_approval_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  approval_row "OaApproval";
  follow_row "OaFollowUp";
  next_status text;
  last_id text;
BEGIN
  IF TG_TABLE_NAME='OaApprovalStep' THEN
    SELECT * INTO approval_row FROM "OaApproval" WHERE id=NEW."approvalId";
  ELSE
    SELECT * INTO approval_row FROM "OaApproval" WHERE id=NEW.id;
  END IF;
  SELECT * INTO follow_row FROM "OaFollowUp" WHERE id=approval_row."followUpId";
  SELECT id INTO last_id FROM "OaApproval" WHERE "followUpId"=follow_row.id ORDER BY "createdAt" DESC,id ASC LIMIT 1;
  IF last_id<>approval_row.id THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=approval_row.id AND stage=1) OR EXISTS (
    SELECT 1 FROM "OaApprovalStep" s WHERE s."approvalId"=approval_row.id AND s.stage>1 AND NOT EXISTS (
      SELECT 1 FROM "OaApprovalStep" q WHERE q."approvalId"=approval_row.id AND q.stage=s.stage-1
    )
  ) THEN RAISE EXCEPTION 'OA stages must start at one and remain contiguous'; END IF;
  next_status:=CASE WHEN EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=approval_row.id AND status='REJECTED') THEN 'REJECTED'
      WHEN EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=approval_row.id AND status='PENDING') THEN 'PENDING' ELSE 'APPROVED' END;
  IF approval_row.status<>next_status OR follow_row.status<>(CASE next_status WHEN 'PENDING' THEN 'REVIEW' ELSE next_status END)
  THEN RAISE EXCEPTION 'OA approval projection mismatch'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER oa_approval_consistency AFTER INSERT OR UPDATE ON "OaApproval" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION oa_approval_consistency();
CREATE CONSTRAINT TRIGGER oa_step_consistency AFTER INSERT OR UPDATE ON "OaApprovalStep" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION oa_approval_consistency();

CREATE FUNCTION oa_delegation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  step_row "OaApprovalStep";
  approval_row "OaApproval";
  follow_row "OaFollowUp";
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OA delegation is historical'; END IF;
  SELECT * INTO step_row FROM "OaApprovalStep" WHERE id=NEW."stepId";
  SELECT * INTO approval_row FROM "OaApproval" WHERE id=step_row."approvalId";
  SELECT * INTO follow_row FROM "OaFollowUp" WHERE id=approval_row."followUpId";
  IF step_row.status IS DISTINCT FROM 'PENDING' OR approval_row.status IS DISTINCT FROM 'PENDING' THEN RAISE EXCEPTION 'Step no longer pending'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NEW."revokedAt" IS NOT NULL OR NEW."startsOn"<training_today()
      OR NEW."delegateId" IN (approval_row."createdById",follow_row."createdById",follow_row."ownerId")
      OR EXISTS(SELECT 1 FROM "OaApprovalStep" WHERE "approvalId"=approval_row.id
        AND ("reviewerId"=NEW."delegateId" OR "actedById"=NEW."delegateId"))
      OR EXISTS(SELECT 1 FROM "OaDelegation" WHERE "stepId"=NEW."stepId" AND "revokedAt" IS NULL AND "startsOn"<=NEW."endsOn" AND "endsOn">=NEW."startsOn")
    THEN RAISE EXCEPTION 'OA delegation candidate or dates invalid'; END IF;
  ELSIF NEW.revision<>OLD.revision+1 OR OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL OR
    to_jsonb(NEW)-ARRAY['revision','revokedAt'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['revision','revokedAt']
  THEN RAISE EXCEPTION 'OA delegation can only be revoked'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oa_delegation_guard BEFORE INSERT OR UPDATE OR DELETE ON "OaDelegation" FOR EACH ROW EXECUTE FUNCTION oa_delegation_guard();

CREATE FUNCTION oa_reminder_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'OA reminders are historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW."readAt" IS NOT NULL OR NOT EXISTS(SELECT 1 FROM "OaApprovalStep" s JOIN "OaApproval" a ON a.id=s."approvalId"
      JOIN "OaFollowUp" f ON f.id=a."followUpId"
      WHERE s.id=NEW."stepId" AND s.status='PENDING' AND a.status='PENDING' AND f."ownerId"=NEW."recipientId"
      AND s."dueOn"<training_today() AND NOT EXISTS (SELECT 1 FROM "OaApprovalStep" prev
        WHERE prev."approvalId"=a.id AND prev.stage<s.stage AND prev.status<>'APPROVED'))
    THEN RAISE EXCEPTION 'OA reminder requires a due active step'; END IF;
  ELSIF OLD."readAt" IS NOT NULL OR NEW."readAt" IS NULL OR to_jsonb(NEW)-'readAt' IS DISTINCT FROM to_jsonb(OLD)-'readAt'
  THEN RAISE EXCEPTION 'OA reminder can only be acknowledged'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER oa_reminder_guard BEFORE INSERT OR UPDATE OR DELETE ON "OaReminder" FOR EACH ROW EXECUTE FUNCTION oa_reminder_guard();
CREATE TRIGGER oa_mutation_history BEFORE UPDATE OR DELETE ON "OaMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
INSERT INTO "Permission"(code,name) VALUES ('oa.read','查看授权OA跟进、审批和文件入口'),
  ('oa.manage','建立跟进、发起审批和触发逾期提醒'),('oa.review','处理已分配OA审批并设置单步代理')
ON CONFLICT DO NOTHING;
