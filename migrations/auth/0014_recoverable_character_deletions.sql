CREATE TABLE `character_deletion_records` (
	`id` text PRIMARY KEY NOT NULL,
	`character_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`campaign_id` text,
	`is_private` integer NOT NULL,
	`is_locked` integer NOT NULL,
	`current_version` integer NOT NULL,
	`create_idempotency_key` text NOT NULL,
	`character_created_at` integer NOT NULL,
	`character_updated_at` integer NOT NULL,
	`deleted_by` text NOT NULL,
	`deleted_at` integer NOT NULL,
	`reason` text NOT NULL,
	`compress_after` integer NOT NULL,
	`notify_after` integer NOT NULL,
	`purge_after` integer NOT NULL,
	`version_count` integer NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`restored_at` integer,
	`restored_by` text,
	`restored_campaign_id` text,
	`restore_reason` text,
	`restore_idempotency_key` text,
	FOREIGN KEY (`owner_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`deleted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`restored_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `character_deletion_private_valid` CHECK (`is_private` IN (0, 1)),
	CONSTRAINT `character_deletion_locked_valid` CHECK (`is_locked` IN (0, 1)),
	CONSTRAINT `character_deletion_version_positive` CHECK (`current_version` > 0),
	CONSTRAINT `character_deletion_reason_valid` CHECK (length(trim(`reason`)) BETWEEN 1 AND 500),
	CONSTRAINT `character_deletion_schedule_valid` CHECK (`deleted_at` < `compress_after` AND `compress_after` < `notify_after` AND `notify_after` < `purge_after`),
	CONSTRAINT `character_deletion_count_valid` CHECK (`version_count` > 0),
	CONSTRAINT `character_deletion_status_valid` CHECK (`status` IN ('active', 'recovered')),
	CONSTRAINT `character_deletion_recovery_state_valid` CHECK ((`status` = 'active' AND `restored_at` IS NULL AND `restored_by` IS NULL AND `restore_reason` IS NULL AND `restore_idempotency_key` IS NULL) OR (`status` = 'recovered' AND `restored_at` IS NOT NULL AND `restored_by` IS NOT NULL AND length(trim(`restore_reason`)) BETWEEN 1 AND 500 AND `restore_idempotency_key` IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `character_deletion_idempotency` ON `character_deletion_records` (`character_id`, `deleted_by`, `idempotency_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `character_deletion_one_active` ON `character_deletion_records` (`character_id`) WHERE `status` = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX `character_deletion_restore_idempotency` ON `character_deletion_records` (`restore_idempotency_key`) WHERE `restore_idempotency_key` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `character_deletion_retention` ON `character_deletion_records` (`status`, `compress_after`, `notify_after`, `purge_after`);
--> statement-breakpoint
CREATE TABLE `character_deletion_versions` (
	`deletion_id` text NOT NULL,
	`version` integer NOT NULL,
	`draft_json` text NOT NULL,
	`schema_version` integer NOT NULL,
	`edited_by` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY (`deletion_id`, `version`),
	FOREIGN KEY (`deletion_id`) REFERENCES `character_deletion_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`edited_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `character_deletion_version_positive` CHECK (`version` > 0),
	CONSTRAINT `character_deletion_version_schema_valid` CHECK (`schema_version` BETWEEN 1 AND 11),
	CONSTRAINT `character_deletion_version_json_valid` CHECK (json_valid(`draft_json`))
);
--> statement-breakpoint
CREATE TRIGGER `character_deletion_insert_guard` BEFORE INSERT ON `character_deletion_records`
WHEN NOT EXISTS (
  SELECT 1 FROM characters c WHERE c.id = NEW.character_id AND c.owner_id = NEW.owner_id
    AND c.campaign_id IS NEW.campaign_id AND c.is_private = NEW.is_private AND c.is_locked = NEW.is_locked
    AND c.current_version = NEW.current_version AND c.create_idempotency_key = NEW.create_idempotency_key
    AND c.created_at = NEW.character_created_at AND c.updated_at = NEW.character_updated_at
    AND c.current_version = NEW.version_count
    AND (SELECT count(*) FROM character_versions v WHERE v.character_id = c.id) = NEW.version_count
)
BEGIN SELECT RAISE(ABORT, 'Deletion record must snapshot the complete current character'); END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_audit_insert` AFTER INSERT ON `character_deletion_records` BEGIN
  INSERT INTO security_changes (id, operation_id, actor_id, entity, entity_id, change, occurred_at)
  VALUES (dxd_event_id(), dxd_operation_id(), dxd_actor_id(), 'character_deletion', NEW.id,
    'deleted;character=' || NEW.character_id || ';version=' || NEW.current_version, NEW.deleted_at);
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_update_guard` BEFORE UPDATE ON `character_deletion_records`
WHEN NEW.id IS NOT OLD.id OR NEW.character_id IS NOT OLD.character_id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.campaign_id IS NOT OLD.campaign_id OR NEW.is_private IS NOT OLD.is_private OR NEW.is_locked IS NOT OLD.is_locked
  OR NEW.current_version IS NOT OLD.current_version OR NEW.create_idempotency_key IS NOT OLD.create_idempotency_key
  OR NEW.character_created_at IS NOT OLD.character_created_at OR NEW.character_updated_at IS NOT OLD.character_updated_at
  OR NEW.deleted_by IS NOT OLD.deleted_by OR NEW.deleted_at IS NOT OLD.deleted_at OR NEW.reason IS NOT OLD.reason
  OR NEW.compress_after IS NOT OLD.compress_after OR NEW.notify_after IS NOT OLD.notify_after OR NEW.purge_after IS NOT OLD.purge_after
  OR NEW.version_count IS NOT OLD.version_count OR NEW.idempotency_key IS NOT OLD.idempotency_key
  OR OLD.status != 'active' OR NEW.status != 'recovered' OR NEW.restored_at IS NULL OR NEW.restored_by IS NULL
  OR NEW.restored_at < OLD.deleted_at OR NEW.restored_at >= OLD.purge_after OR NEW.restore_idempotency_key IS NULL
  OR NEW.restore_reason IS NULL OR length(trim(NEW.restore_reason)) NOT BETWEEN 1 AND 500
  OR NEW.restore_idempotency_key = ''
BEGIN SELECT RAISE(ABORT, 'Only a timely, one-time character recovery can resolve a deletion'); END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_audit_update` AFTER UPDATE ON `character_deletion_records` BEGIN
  INSERT INTO security_changes (id, operation_id, actor_id, entity, entity_id, change, occurred_at)
  VALUES (dxd_event_id(), dxd_operation_id(), dxd_actor_id(), 'character_deletion', NEW.id,
    'recovered;character=' || NEW.character_id || ';campaign=' || coalesce(NEW.restored_campaign_id, 'unassigned'), NEW.restored_at);
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_no_delete` BEFORE DELETE ON `character_deletion_records` BEGIN
  SELECT RAISE(ABORT, 'Deletion records are retained until the reviewed expiry process is enabled');
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_version_insert_guard` BEFORE INSERT ON `character_deletion_versions`
WHEN NOT EXISTS (
  SELECT 1 FROM character_deletion_records d JOIN character_versions v
    ON v.character_id = d.character_id AND v.version = NEW.version
  WHERE d.id = NEW.deletion_id AND v.draft_json = NEW.draft_json AND v.schema_version = NEW.schema_version
    AND v.edited_by = NEW.edited_by AND v.idempotency_key = NEW.idempotency_key AND v.created_at = NEW.created_at
)
BEGIN SELECT RAISE(ABORT, 'Deletion history must preserve an immutable source version'); END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_version_audit_insert` AFTER INSERT ON `character_deletion_versions` BEGIN
  INSERT INTO security_changes (id, operation_id, actor_id, entity, entity_id, change, occurred_at)
  SELECT dxd_event_id(), dxd_operation_id(), dxd_actor_id(), 'character_deletion_version', d.id,
    'version=' || NEW.version, NEW.created_at FROM character_deletion_records d WHERE d.id = NEW.deletion_id;
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_version_no_update` BEFORE UPDATE ON `character_deletion_versions` BEGIN
  SELECT RAISE(ABORT, 'Deletion version snapshots are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_version_no_delete` BEFORE DELETE ON `character_deletion_versions` BEGIN
  SELECT RAISE(ABORT, 'Deletion version snapshots require reviewed expiry');
END;
--> statement-breakpoint
CREATE TRIGGER `character_deletion_restore_guard` BEFORE UPDATE OF status ON `character_deletion_records`
WHEN NEW.status = 'recovered' AND (
  (SELECT count(*) FROM character_deletion_versions v WHERE v.deletion_id = OLD.id) != OLD.version_count
  OR NOT EXISTS (SELECT 1 FROM characters c WHERE c.id = OLD.character_id AND c.current_version = OLD.current_version
    AND c.owner_id = OLD.owner_id AND c.campaign_id IS OLD.campaign_id AND c.is_private = OLD.is_private AND c.is_locked = OLD.is_locked
    AND c.create_idempotency_key = OLD.create_idempotency_key AND c.created_at = OLD.character_created_at AND c.updated_at = OLD.character_updated_at)
)
BEGIN SELECT RAISE(ABORT, 'Character content no longer matches the recoverable snapshot'); END;
