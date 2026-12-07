-- CreateTable
CREATE TABLE "TrainingQualification" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "validityDays" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingQualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingCourse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "qualificationId" TEXT,
    "passScore" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingCourse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingSession" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sessionOn" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingParticipant" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ENROLLED',
    "score" INTEGER,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "attendanceById" TEXT,
    "assessedById" TEXT,

    CONSTRAINT "TrainingParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingCertificate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "qualificationId" TEXT NOT NULL,
    "issuedOn" DATE NOT NULL,
    "validThrough" DATE NOT NULL,
    "issuedById" TEXT NOT NULL,
    "revokedById" TEXT,
    "revokedOn" DATE,
    "revocationNote" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TrainingCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoutingTrainingRequirement" (
    "routingStepId" TEXT NOT NULL,
    "qualificationId" TEXT NOT NULL,

    CONSTRAINT "RoutingTrainingRequirement_pkey" PRIMARY KEY ("routingStepId")
);

-- CreateTable
CREATE TABLE "OperationQualificationCheck" (
    "operationId" TEXT NOT NULL,
    "operationRevision" INTEGER NOT NULL,
    "certificateId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "businessDate" DATE NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationQualificationCheck_pkey" PRIMARY KEY ("operationId","operationRevision")
);

-- CreateTable
CREATE TABLE "TrainingMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainingMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrainingQualification_code_key" ON "TrainingQualification"("code");

-- CreateIndex
CREATE INDEX "TrainingQualification_departmentId_name_idx" ON "TrainingQualification"("departmentId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingCourse_code_key" ON "TrainingCourse"("code");

-- CreateIndex
CREATE INDEX "TrainingCourse_departmentId_title_idx" ON "TrainingCourse"("departmentId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingSession_code_key" ON "TrainingSession"("code");

-- CreateIndex
CREATE INDEX "TrainingSession_courseId_sessionOn_status_idx" ON "TrainingSession"("courseId", "sessionOn", "status");

-- CreateIndex
CREATE INDEX "TrainingParticipant_employeeId_status_idx" ON "TrainingParticipant"("employeeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingParticipant_sessionId_employeeId_key" ON "TrainingParticipant"("sessionId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingCertificate_code_key" ON "TrainingCertificate"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingCertificate_participantId_key" ON "TrainingCertificate"("participantId");

-- CreateIndex
CREATE INDEX "TrainingCertificate_employeeId_qualificationId_revokedOn_va_idx" ON "TrainingCertificate"("employeeId", "qualificationId", "revokedOn", "validThrough");

-- AddForeignKey
ALTER TABLE "TrainingQualification" ADD CONSTRAINT "TrainingQualification_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingQualification" ADD CONSTRAINT "TrainingQualification_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCourse" ADD CONSTRAINT "TrainingCourse_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCourse" ADD CONSTRAINT "TrainingCourse_qualificationId_fkey" FOREIGN KEY ("qualificationId") REFERENCES "TrainingQualification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCourse" ADD CONSTRAINT "TrainingCourse_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "TrainingCourse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSession" ADD CONSTRAINT "TrainingSession_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TrainingSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_attendanceById_fkey" FOREIGN KEY ("attendanceById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingParticipant" ADD CONSTRAINT "TrainingParticipant_assessedById_fkey" FOREIGN KEY ("assessedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCertificate" ADD CONSTRAINT "TrainingCertificate_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "TrainingParticipant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCertificate" ADD CONSTRAINT "TrainingCertificate_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCertificate" ADD CONSTRAINT "TrainingCertificate_qualificationId_fkey" FOREIGN KEY ("qualificationId") REFERENCES "TrainingQualification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCertificate" ADD CONSTRAINT "TrainingCertificate_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCertificate" ADD CONSTRAINT "TrainingCertificate_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutingTrainingRequirement" ADD CONSTRAINT "RoutingTrainingRequirement_routingStepId_fkey" FOREIGN KEY ("routingStepId") REFERENCES "RoutingStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RoutingTrainingRequirement" ADD CONSTRAINT "RoutingTrainingRequirement_qualificationId_fkey" FOREIGN KEY ("qualificationId") REFERENCES "TrainingQualification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationQualificationCheck" ADD CONSTRAINT "OperationQualificationCheck_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "WorkOrderOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationQualificationCheck" ADD CONSTRAINT "OperationQualificationCheck_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "TrainingCertificate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationQualificationCheck" ADD CONSTRAINT "OperationQualificationCheck_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingMutation" ADD CONSTRAINT "TrainingMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingMutation" ADD CONSTRAINT "TrainingMutation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainingQualification" ADD CHECK ("validityDays" BETWEEN 1 AND 3650);
ALTER TABLE "TrainingCourse" ADD CHECK ("passScore" BETWEEN 0 AND 100);
ALTER TABLE "TrainingSession" ADD CHECK (revision>0 AND status IN ('OPEN','CLOSED'));
ALTER TABLE "TrainingParticipant" ADD CHECK (
  revision>0 AND status IN ('ENROLLED','ATTENDED','ABSENT','PASSED','FAILED')
  AND (status<>'ENROLLED')=("attendanceById" IS NOT NULL)
  AND num_nonnulls(score,"assessedById")=CASE WHEN status IN ('PASSED','FAILED') THEN 2 ELSE 0 END
  AND (score IS NULL OR score BETWEEN 0 AND 100)
);
ALTER TABLE "TrainingCertificate" ADD CHECK (
  revision>0 AND "validThrough">="issuedOn" AND num_nonnulls("revokedById","revokedOn","revocationNote") IN (0,3)
  AND ("revokedOn" IS NULL OR "revokedOn">="issuedOn")
);
ALTER TABLE "OperationQualificationCheck" ADD CHECK (action IN ('ASSIGN','START','RESUME') AND "operationRevision">0);

CREATE FUNCTION training_today() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date
$$;

CREATE FUNCTION training_course_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."qualificationId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "TrainingQualification" WHERE id=NEW."qualificationId" AND "departmentId"=NEW."departmentId"
  ) THEN RAISE EXCEPTION 'Course qualification belongs to another department'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_course_guard BEFORE INSERT ON "TrainingCourse" FOR EACH ROW EXECUTE FUNCTION training_course_guard();
CREATE TRIGGER training_course_history BEFORE UPDATE OR DELETE ON "TrainingCourse" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER training_qualification_history BEFORE UPDATE OR DELETE ON "TrainingQualification" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();

CREATE FUNCTION training_session_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Training session is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'OPEN' OR NEW.revision<>1 OR NEW."sessionOn"<training_today() OR NOT EXISTS (
      SELECT 1 FROM "TrainingCourse" c JOIN "Employee" e ON e.id=NEW."trainerId"
      WHERE c.id=NEW."courseId" AND e.active AND e."departmentId"=c."departmentId"
    ) THEN RAISE EXCEPTION 'Training session requires a future or current date and a same department trainer'; END IF;
  ELSIF OLD.status<>'OPEN' OR NEW.status<>'CLOSED' OR NEW.revision<>OLD.revision+1 OR NEW."sessionOn">training_today()
    OR to_jsonb(NEW)-ARRAY['status','revision'] IS DISTINCT FROM to_jsonb(OLD)-ARRAY['status','revision']
    OR EXISTS (SELECT 1 FROM "TrainingParticipant" WHERE "sessionId"=NEW.id AND status IN ('ENROLLED','ATTENDED'))
  THEN RAISE EXCEPTION 'Pending attendance or assessments block training closure'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_session_guard BEFORE INSERT OR UPDATE OR DELETE ON "TrainingSession" FOR EACH ROW EXECUTE FUNCTION training_session_guard();

CREATE FUNCTION training_participant_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  session_row "TrainingSession";
  course_row "TrainingCourse";
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Training participation is historical'; END IF;
  SELECT * INTO session_row FROM "TrainingSession" WHERE id=NEW."sessionId";
  SELECT * INTO course_row FROM "TrainingCourse" WHERE id=session_row."courseId";
  IF session_row.status IS DISTINCT FROM 'OPEN' THEN RAISE EXCEPTION 'Training session is closed'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NEW.status<>'ENROLLED' OR NEW."employeeId"=session_row."trainerId" OR session_row."sessionOn"<training_today()
      OR NOT EXISTS (SELECT 1 FROM "Employee" e WHERE e.id=NEW."employeeId" AND e."departmentId"=course_row."departmentId"
        AND e.name=NEW."employeeName" AND e.active)
    THEN RAISE EXCEPTION 'Training enrollment invalid'; END IF;
  ELSIF NEW.revision<>OLD.revision+1 OR session_row."sessionOn">training_today() OR
    to_jsonb(NEW)-ARRAY['status','revision','score','attendanceById','assessedById'] IS DISTINCT FROM
      to_jsonb(OLD)-ARRAY['status','revision','score','attendanceById','assessedById'] OR
    NOT (
      (OLD.status='ENROLLED' AND NEW.status IN ('ATTENDED','ABSENT') AND NOT EXISTS (
        SELECT 1 FROM "User" WHERE id=NEW."attendanceById" AND "employeeId"=NEW."employeeId"
      )) OR
      (OLD.status='ATTENDED' AND NEW.status=CASE WHEN NEW.score>=course_row."passScore" THEN 'PASSED' ELSE 'FAILED' END
      AND NEW."attendanceById"=OLD."attendanceById" AND NOT EXISTS (
        SELECT 1 FROM "User" WHERE id=NEW."assessedById" AND "employeeId"=NEW."employeeId"
      ))
    ) THEN RAISE EXCEPTION 'Training attendance or assessment invalid'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_participant_guard BEFORE INSERT OR UPDATE OR DELETE ON "TrainingParticipant" FOR EACH ROW EXECUTE FUNCTION training_participant_guard();

CREATE FUNCTION training_certificate_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Training certificate is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NEW."revokedOn" IS NOT NULL OR NEW."issuedOn"<>training_today() OR NOT EXISTS (
      SELECT 1 FROM "TrainingParticipant" p JOIN "TrainingSession" s ON s.id=p."sessionId"
      JOIN "TrainingCourse" c ON c.id=s."courseId" JOIN "TrainingQualification" q ON q.id=c."qualificationId"
      JOIN "User" u ON u.id=NEW."issuedById" JOIN "Employee" e ON e.id=p."employeeId"
      WHERE p.id=NEW."participantId" AND p.status='PASSED' AND e.active AND e."departmentId"=q."departmentId"
      AND p."employeeId"=NEW."employeeId" AND u."employeeId"<>p."employeeId" AND p."assessedById"<>u.id
      AND q.id=NEW."qualificationId" AND NEW."validThrough"=NEW."issuedOn"+(q."validityDays"-1)
    ) THEN RAISE EXCEPTION 'Certificate requires a passed assessment and independent issuer'; END IF;
  ELSIF OLD."revokedOn" IS NOT NULL OR NEW."revokedOn" IS DISTINCT FROM training_today() OR NEW.revision<>OLD.revision+1 OR
    to_jsonb(NEW)-ARRAY['revision','revokedOn','revokedById','revocationNote'] IS DISTINCT FROM
      to_jsonb(OLD)-ARRAY['revision','revokedOn','revokedById','revocationNote'] OR
    EXISTS (SELECT 1 FROM "User" WHERE id=NEW."revokedById" AND "employeeId"=NEW."employeeId")
  THEN RAISE EXCEPTION 'Training certificate revocation invalid'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_certificate_guard BEFORE INSERT OR UPDATE OR DELETE ON "TrainingCertificate" FOR EACH ROW EXECUTE FUNCTION training_certificate_guard();

CREATE FUNCTION training_route_requirement_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Create a new route version to change a qualification requirement'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "RoutingStep" s JOIN "RoutingVersion" r ON r.id=s."routingVersionId"
    JOIN "TrainingQualification" q ON q.id=NEW."qualificationId"
    WHERE s.id=NEW."routingStepId" AND r.status='DRAFT' AND r."departmentId"=q."departmentId"
  ) THEN RAISE EXCEPTION 'Qualification requires a draft route of the same department'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_route_requirement_guard BEFORE INSERT OR UPDATE OR DELETE ON "RoutingTrainingRequirement" FOR EACH ROW EXECUTE FUNCTION training_route_requirement_guard();

CREATE FUNCTION training_operation_proof() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "WorkOrderOperation" o JOIN "RoutingTrainingRequirement" r ON r."routingStepId"=o."routingStepId"
    JOIN "ProductionExecution" x ON x.id=o."executionId"
    JOIN "Employee" e ON e.id=o."assigneeId" AND e.active AND e."departmentId"=x."departmentId"
    JOIN "User" u ON u."employeeId"=e.id AND u.enabled
    JOIN "TrainingCertificate" c ON c.id=NEW."certificateId" AND c."employeeId"=o."assigneeId" AND c."qualificationId"=r."qualificationId"
    WHERE o.id=NEW."operationId" AND o.revision=NEW."operationRevision"
      AND ((NEW.action='ASSIGN' AND o.status='READY') OR (NEW.action IN ('START','RESUME') AND o.status='RUNNING'))
      AND c."revokedOn" IS NULL AND NEW."businessDate"=training_today()
      AND NEW."businessDate" BETWEEN c."issuedOn" AND c."validThrough"
  ) THEN RAISE EXCEPTION 'Operation qualification proof invalid'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER training_operation_proof BEFORE INSERT ON "OperationQualificationCheck" FOR EACH ROW EXECUTE FUNCTION training_operation_proof();

CREATE FUNCTION training_operation_requires_proof() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "RoutingTrainingRequirement" WHERE "routingStepId"=NEW."routingStepId") THEN RETURN NULL; END IF;
  expected := CASE WHEN NEW."assigneeId"<>OLD."assigneeId" THEN 'ASSIGN'
    WHEN NEW.status='RUNNING' AND OLD.status='READY' THEN 'START'
    WHEN NEW.status='RUNNING' AND OLD.status='PAUSED' THEN 'RESUME' END;
  IF expected IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "OperationQualificationCheck"
    WHERE "operationId"=NEW.id AND "operationRevision"=NEW.revision AND action=expected)
  THEN RAISE EXCEPTION 'Operation transition requires qualification proof'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER training_operation_requires_proof AFTER UPDATE ON "WorkOrderOperation"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION training_operation_requires_proof();
CREATE TRIGGER training_operation_proof_history BEFORE UPDATE OR DELETE ON "OperationQualificationCheck" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER training_mutation_history BEFORE UPDATE OR DELETE ON "TrainingMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
