CREATE UNIQUE INDEX "PlanningRuleVersion_departmentId_name_version_key" ON "PlanningRuleVersion"("departmentId",name,version);
CREATE UNIQUE INDEX "MpsVersion_departmentId_name_version_key" ON "MpsVersion"("departmentId",name,version);
CREATE INDEX "Pegging_runId_supplyKey_idx" ON "Pegging"("runId","supplyKey");
CREATE INDEX "PlannedOrder_runId_status_idx" ON "PlannedOrder"("runId",status);
