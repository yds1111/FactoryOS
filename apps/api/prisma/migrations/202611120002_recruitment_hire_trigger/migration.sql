CREATE OR REPLACE FUNCTION recruitment_hire_source() RETURNS trigger LANGUAGE plpgsql AS $$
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
  SELECT h.* INTO plan FROM "HeadcountPlan" h JOIN "HeadcountPlan" source_plan ON source_plan.id=opening."planId"
    WHERE h."departmentId"=source_plan."departmentId" AND h."positionId"=source_plan."positionId" AND h.status='APPROVED';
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

