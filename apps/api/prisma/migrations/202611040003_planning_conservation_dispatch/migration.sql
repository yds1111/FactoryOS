CREATE OR REPLACE FUNCTION planning_pegging_conservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d "MrpDemand"; supplied numeric; cap numeric; used numeric; snap jsonb;
BEGIN
 IF TG_TABLE_NAME='MrpDemand' THEN SELECT * INTO STRICT d FROM "MrpDemand" WHERE id=NEW.id; ELSE SELECT * INTO STRICT d FROM "MrpDemand" WHERE id=NEW."demandId"; END IF;
 SELECT COALESCE(sum(quantity),0) INTO supplied FROM "Pegging" WHERE "demandId"=d.id;
 IF supplied<>d."fulfilledQuantity" THEN RAISE EXCEPTION 'Demand pegging must conserve fulfilled quantity'; END IF;
 IF TG_TABLE_NAME='Pegging' THEN
  SELECT "inputSnapshot"::jsonb INTO snap FROM "MrpRun" WHERE id=NEW."runId";
  IF NEW.kind='PLANNED' THEN SELECT p.quantity-md."netQuantity" INTO STRICT cap FROM "PlannedOrder" p JOIN "MrpDemand" md ON md.id=p."demandId" WHERE p.id=NEW."plannedOrderId" AND p."runId"=NEW."runId";
  ELSE SELECT (x->>'quantity')::numeric INTO STRICT cap FROM jsonb_array_elements(snap->'supplies') x WHERE x->>'key'=NEW."supplyKey"; END IF;
  SELECT sum("supplyQuantity") INTO used FROM "Pegging" WHERE "runId"=NEW."runId" AND "supplyKey"=NEW."supplyKey";
  IF used>cap THEN RAISE EXCEPTION 'Supply cannot be allocated twice'; END IF;
  IF NEW."balanceId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "StockBalance" b JOIN "Lot" l ON l.id=b."lotId" JOIN "StockOwner" o ON o.id=l."ownerId" JOIN "Location" loc ON loc.id=b."locationId" JOIN "Warehouse" w ON w.id=loc."warehouseId" JOIN "MrpRun" r ON r.id=NEW."runId" WHERE b.id=NEW."balanceId" AND l."productVersionId"=NEW."supplyProductVersionId" AND w."departmentId"=r."departmentId" AND b.quality='RELEASED' AND (o.kind='COMPANY' OR d."useCustomerMaterial" AND o."customerId"=d."customerId")) THEN RAISE EXCEPTION 'Pegging ownership, quality or department mismatch'; END IF;
 END IF;
 RETURN NULL;
END $$;
