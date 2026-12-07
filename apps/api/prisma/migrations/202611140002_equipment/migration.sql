-- CreateTable
CREATE TABLE "WorkCenter" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "dailyMinutes" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkCenter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equipment" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "workCenterId" TEXT NOT NULL,
    "checkEveryDays" INTEGER NOT NULL,
    "commissionedOn" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentInspection" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "checkedOn" DATE NOT NULL,
    "result" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentFault" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "inspectionId" TEXT,
    "note" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "repairStartedAt" TIMESTAMPTZ(3),
    "repairedAt" TIMESTAMPTZ(3),
    "restoredAt" TIMESTAMPTZ(3),
    "repairNote" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REPORTED',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reportedById" TEXT NOT NULL,
    "repairById" TEXT,
    "verifiedById" TEXT,
    "verificationNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentFault_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentMutation" (
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentMutation_pkey" PRIMARY KEY ("actorId","requestKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkCenter_code_key" ON "WorkCenter"("code");

-- CreateIndex
CREATE INDEX "WorkCenter_departmentId_name_idx" ON "WorkCenter"("departmentId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_code_key" ON "Equipment"("code");

-- CreateIndex
CREATE INDEX "Equipment_workCenterId_status_name_idx" ON "Equipment"("workCenterId", "status", "name");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentInspection_equipmentId_checkedOn_key" ON "EquipmentInspection"("equipmentId", "checkedOn");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentFault_code_key" ON "EquipmentFault"("code");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentFault_inspectionId_key" ON "EquipmentFault"("inspectionId");

-- CreateIndex
CREATE INDEX "EquipmentFault_equipmentId_occurredAt_idx" ON "EquipmentFault"("equipmentId", "occurredAt");

-- AddForeignKey
ALTER TABLE "WorkCenter" ADD CONSTRAINT "WorkCenter_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkCenter" ADD CONSTRAINT "WorkCenter_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_workCenterId_fkey" FOREIGN KEY ("workCenterId") REFERENCES "WorkCenter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentInspection" ADD CONSTRAINT "EquipmentInspection_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentInspection" ADD CONSTRAINT "EquipmentInspection_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "EquipmentInspection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_repairById_fkey" FOREIGN KEY ("repairById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentFault" ADD CONSTRAINT "EquipmentFault_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentMutation" ADD CONSTRAINT "EquipmentMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentMutation" ADD CONSTRAINT "EquipmentMutation_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "WorkCenter" ADD CHECK ("dailyMinutes" BETWEEN 1 AND 1440);
ALTER TABLE "Equipment" ADD CHECK ("checkEveryDays" BETWEEN 1 AND 365 AND revision>0 AND status IN ('ACTIVE','RETIRED'));
ALTER TABLE "EquipmentInspection" ADD CHECK (result IN ('PASS','FAIL'));
ALTER TABLE "EquipmentFault" ADD CHECK (
  revision>0 AND status IN ('REPORTED','REPAIRING','AWAITING_VERIFY','RESTORED')
  AND num_nonnulls("repairById","repairStartedAt")=CASE WHEN status='REPORTED' THEN 0 ELSE 2 END
  AND num_nonnulls("repairedAt","repairNote")=CASE WHEN status IN ('AWAITING_VERIFY','RESTORED') THEN 2 ELSE 0 END
  AND num_nonnulls("restoredAt","verifiedById","verificationNote")=CASE WHEN status='RESTORED' THEN 3 ELSE 0 END
  AND ("repairStartedAt" IS NULL OR "occurredAt"<="repairStartedAt")
  AND ("repairedAt" IS NULL OR "repairStartedAt"<="repairedAt")
  AND ("restoredAt" IS NULL OR "repairedAt"<="restoredAt")
  AND ("verifiedById" IS NULL OR "verifiedById"<>"repairById")
);
CREATE UNIQUE INDEX equipment_single_open_fault ON "EquipmentFault"("equipmentId") WHERE status<>'RESTORED';

CREATE FUNCTION equipment_machine_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Equipment is historical'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'ACTIVE' OR NEW.revision<>1 OR NEW."commissionedOn">training_today() THEN RAISE EXCEPTION 'Invalid new machine'; END IF;
  ELSE
    IF OLD.status<>'ACTIVE' OR NEW.revision<>OLD.revision+1 OR
      to_jsonb(NEW)-ARRAY['revision','name','model','checkEveryDays','status'] IS DISTINCT FROM
      to_jsonb(OLD)-ARRAY['revision','name','model','checkEveryDays','status'] OR
      (NEW.status='RETIRED' AND EXISTS (SELECT 1 FROM "EquipmentFault" WHERE "equipmentId"=NEW.id AND status<>'RESTORED'))
    THEN RAISE EXCEPTION 'Equipment status or history invalid'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER equipment_machine_guard BEFORE INSERT OR UPDATE OR DELETE ON "Equipment" FOR EACH ROW EXECUTE FUNCTION equipment_machine_guard();

CREATE FUNCTION equipment_fault_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Fault is historical'; END IF;
  IF TG_OP='INSERT' THEN
    PERFORM pg_advisory_xact_lock(46102917);
    IF NEW.status<>'REPORTED' OR NEW.revision<>1 OR NEW."occurredAt">clock_timestamp() OR NOT EXISTS (
      SELECT 1 FROM "Equipment" e WHERE e.id=NEW."equipmentId" AND e.status='ACTIVE'
      AND NEW."occurredAt">=e."commissionedOn"::timestamp AT TIME ZONE 'Asia/Shanghai'
    ) OR EXISTS (SELECT 1 FROM "EquipmentFault" f WHERE f."equipmentId"=NEW."equipmentId" AND
      (f."restoredAt" IS NULL OR f."restoredAt">NEW."occurredAt"))
    OR (NEW."inspectionId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "EquipmentInspection" i
      WHERE i.id=NEW."inspectionId" AND i."equipmentId"=NEW."equipmentId" AND i.result='FAIL' AND i."actorId"=NEW."reportedById"))
    THEN RAISE EXCEPTION 'Equipment fault source or timeline invalid'; END IF;
  ELSIF NEW.revision<>OLD.revision+1 OR
    to_jsonb(NEW)-ARRAY['revision','status','repairById','repairStartedAt','repairedAt','repairNote','restoredAt','verifiedById','verificationNote'] IS DISTINCT FROM
    to_jsonb(OLD)-ARRAY['revision','status','repairById','repairStartedAt','repairedAt','repairNote','restoredAt','verifiedById','verificationNote']
    OR (OLD."repairById" IS NOT NULL AND (NEW."repairById",NEW."repairStartedAt") IS DISTINCT FROM (OLD."repairById",OLD."repairStartedAt"))
    OR (OLD."repairedAt" IS NOT NULL AND (NEW."repairedAt",NEW."repairNote") IS DISTINCT FROM (OLD."repairedAt",OLD."repairNote"))
    OR NOT ((OLD.status='REPORTED' AND NEW.status='REPAIRING') OR (OLD.status='REPAIRING' AND NEW.status='AWAITING_VERIFY') OR
      (OLD.status='AWAITING_VERIFY' AND NEW.status='RESTORED'))
    OR greatest(NEW."repairStartedAt",NEW."repairedAt",NEW."restoredAt")>clock_timestamp()
  THEN RAISE EXCEPTION 'Illegal equipment maintenance transition'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER equipment_fault_guard BEFORE INSERT OR UPDATE OR DELETE ON "EquipmentFault" FOR EACH ROW EXECUTE FUNCTION equipment_fault_guard();

CREATE FUNCTION equipment_inspection_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."checkedOn"<>training_today() OR NOT EXISTS (SELECT 1 FROM "Equipment" WHERE id=NEW."equipmentId" AND status='ACTIVE')
  THEN RAISE EXCEPTION 'Invalid equipment inspection'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER equipment_inspection_guard BEFORE INSERT ON "EquipmentInspection" FOR EACH ROW EXECUTE FUNCTION equipment_inspection_guard();

CREATE FUNCTION equipment_inspection_fault() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.result='FAIL' AND NOT EXISTS (SELECT 1 FROM "EquipmentFault" WHERE "inspectionId"=NEW.id) THEN
    RAISE EXCEPTION 'Failed equipment inspection must persist a fault';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER equipment_inspection_fault AFTER INSERT ON "EquipmentInspection" DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION equipment_inspection_fault();
CREATE TRIGGER equipment_inspection_history BEFORE UPDATE OR DELETE ON "EquipmentInspection" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER equipment_center_history BEFORE UPDATE OR DELETE ON "WorkCenter" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();
CREATE TRIGGER equipment_mutation_history BEFORE UPDATE OR DELETE ON "EquipmentMutation" FOR EACH ROW EXECUTE FUNCTION personnel_immutable();

INSERT INTO "Permission"(code,name) VALUES
  ('equipment.read','查看授权设备和停机'),('equipment.manage','建立工作中心与设备档案'),
  ('equipment.inspect','登记点检和故障'),('equipment.repair','执行维修及提请复机'),('equipment.verify','独立验证复机')
ON CONFLICT DO NOTHING;
