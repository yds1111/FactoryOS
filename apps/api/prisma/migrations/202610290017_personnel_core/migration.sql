-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "laborContractId" TEXT;

-- CreateTable
CREATE TABLE "EmploymentAssignment" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "positionId" TEXT,
    "departmentName" TEXT NOT NULL,
    "positionName" TEXT,
    "employeeName" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "employmentStatus" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmploymentAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentEvent" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "targetDepartmentId" TEXT NOT NULL,
    "targetPositionId" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "effectiveOn" DATE NOT NULL,
    "grade" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "priorSnapshot" JSONB NOT NULL,
    "appliedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmploymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeePrivateProfile" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "homeAddress" TEXT NOT NULL,
    "familyContact" TEXT NOT NULL,
    "familyPhone" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "bankAccount" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EmployeePrivateProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LaborContract" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "previousContractId" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "signedOn" DATE NOT NULL,
    "remindDays" INTEGER NOT NULL DEFAULT 30,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LaborContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmploymentHandover" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "assigneeId" TEXT,
    "verifiedById" TEXT,
    "taskId" TEXT,
    "operationId" TEXT,
    "documentId" TEXT,
    "capaId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "snapshot" JSONB NOT NULL,
    "evidence" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmploymentHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonnelMutation" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonnelMutation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonnelAuditEvent" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "eventId" TEXT,
    "contractId" TEXT,
    "handoverId" TEXT,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonnelAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentAssignment_eventId_key" ON "EmploymentAssignment"("eventId");

-- CreateIndex
CREATE INDEX "EmploymentAssignment_departmentId_effectiveFrom_idx" ON "EmploymentAssignment"("departmentId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentAssignment_employeeId_effectiveFrom_key" ON "EmploymentAssignment"("employeeId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "EmploymentEvent_code_key" ON "EmploymentEvent"("code");

-- CreateIndex
CREATE INDEX "EmploymentEvent_status_effectiveOn_idx" ON "EmploymentEvent"("status", "effectiveOn");

-- CreateIndex
CREATE INDEX "EmploymentEvent_employeeId_effectiveOn_idx" ON "EmploymentEvent"("employeeId", "effectiveOn");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeePrivateProfile_employeeId_key" ON "EmployeePrivateProfile"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "LaborContract_code_key" ON "LaborContract"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LaborContract_previousContractId_key" ON "LaborContract"("previousContractId");

-- CreateIndex
CREATE INDEX "LaborContract_departmentId_status_endsOn_idx" ON "LaborContract"("departmentId", "status", "endsOn");

-- CreateIndex
CREATE INDEX "EmploymentHandover_departmentId_status_idx" ON "EmploymentHandover"("departmentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PersonnelMutation_actorId_requestKey_key" ON "PersonnelMutation"("actorId", "requestKey");

-- CreateIndex
CREATE INDEX "PersonnelAuditEvent_employeeId_createdAt_idx" ON "PersonnelAuditEvent"("employeeId", "createdAt");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_laborContractId_fkey" FOREIGN KEY ("laborContractId") REFERENCES "LaborContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentAssignment" ADD CONSTRAINT "EmploymentAssignment_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentAssignment" ADD CONSTRAINT "EmploymentAssignment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentAssignment" ADD CONSTRAINT "EmploymentAssignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EmploymentEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentAssignment" ADD CONSTRAINT "EmploymentAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_targetPositionId_fkey" FOREIGN KEY ("targetPositionId") REFERENCES "Position"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_targetDepartmentId_fkey" FOREIGN KEY ("targetDepartmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePrivateProfile" ADD CONSTRAINT "EmployeePrivateProfile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeePrivateProfile" ADD CONSTRAINT "EmployeePrivateProfile_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_previousContractId_fkey" FOREIGN KEY ("previousContractId") REFERENCES "LaborContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LaborContract" ADD CONSTRAINT "LaborContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_capaId_fkey" FOREIGN KEY ("capaId") REFERENCES "CorrectiveAction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BusinessDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "WorkOrderOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "EmployeeTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmploymentHandover" ADD CONSTRAINT "EmploymentHandover_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EmploymentEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelMutation" ADD CONSTRAINT "PersonnelMutation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelAuditEvent" ADD CONSTRAINT "PersonnelAuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelAuditEvent" ADD CONSTRAINT "PersonnelAuditEvent_handoverId_fkey" FOREIGN KEY ("handoverId") REFERENCES "EmploymentHandover"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelAuditEvent" ADD CONSTRAINT "PersonnelAuditEvent_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "LaborContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelAuditEvent" ADD CONSTRAINT "PersonnelAuditEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EmploymentEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonnelAuditEvent" ADD CONSTRAINT "PersonnelAuditEvent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
