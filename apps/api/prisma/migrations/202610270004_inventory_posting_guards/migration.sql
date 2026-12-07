INSERT INTO "Permission" (code,name) VALUES ('inventory.source.read','选择库存来源单据（不含金额）') ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("roleId","permissionCode","scopeOverride") SELECT id,'inventory.source.read',CASE WHEN code='ADMIN' THEN 'ALL'::"DataScope" ELSE 'DEPARTMENT'::"DataScope" END FROM "Role" WHERE "builtIn" AND code IN ('ADMIN','WAREHOUSE') ON CONFLICT DO NOTHING;
CREATE FUNCTION inventory_outbox_complete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.status='POSTED' AND NOT EXISTS(SELECT 1 FROM "InventoryOutbox" WHERE "documentId"=NEW.id AND "eventKey"='inventory.posted:'||NEW.id AND "eventType"='inventory.posted') THEN RAISE EXCEPTION 'Posted inventory needs transactional outbox event'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER inventory_outbox_complete AFTER UPDATE ON "InventoryDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION inventory_outbox_complete();
