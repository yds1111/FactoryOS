ALTER TABLE "RdProject" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);

ALTER TABLE "EngineeringProject"
    ADD COLUMN "completedAt" TIMESTAMPTZ(3),
    ADD COLUMN "deletedAt" TIMESTAMPTZ(3),
    ADD CONSTRAINT "EngineeringProject_terminal_inactive"
        CHECK (NOT active OR ("completedAt" IS NULL AND "deletedAt" IS NULL));

CREATE INDEX "AuditLog_targetId_createdAt_idx" ON "AuditLog"("targetId", "createdAt");
