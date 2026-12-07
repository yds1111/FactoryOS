-- Clearing an operation link must not turn a historical operation report into a
-- legacy daily/work-order report and bypass its immutable measurement source.
CREATE FUNCTION production_report_origin_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."operationId" IS NOT NULL AND (NEW."operationId",NEW."measurementSource",NEW.kind,NEW."authorId",NEW."departmentId") IS DISTINCT FROM (OLD."operationId",OLD."measurementSource",OLD.kind,OLD."authorId",OLD."departmentId") THEN RAISE EXCEPTION 'Keep operation report origin and measurement identity'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER production_report_origin_guard BEFORE UPDATE ON "WorkReport" FOR EACH ROW EXECUTE FUNCTION production_report_origin_guard();
