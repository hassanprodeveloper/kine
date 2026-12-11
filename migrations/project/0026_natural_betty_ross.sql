PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_asset` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`role` text NOT NULL,
	`rel_path` text NOT NULL,
	`state` text NOT NULL,
	`origin` text NOT NULL,
	`parent_asset_id` text,
	`mime` text,
	`codec` text,
	`container` text,
	`width` numeric,
	`height` numeric,
	`duration_ms` numeric,
	`fps` numeric,
	`size_bytes` integer,
	`sha256` text,
	`bytes_done` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT "asset_kind_check" CHECK("__new_asset"."kind" IN ('image', 'video', 'audio', 'text')),
	CONSTRAINT "asset_role_check" CHECK("__new_asset"."role" IN ('sheet', 'keyframe', 'take', 'voice_ref', 'import', 'proxy', 'poster', 'frame_sample', 'waveform', 'export')),
	CONSTRAINT "asset_state_check" CHECK("__new_asset"."state" IN ('pending', 'downloading', 'ready', 'failed', 'lost', 'deleted')),
	CONSTRAINT "asset_origin_check" CHECK("__new_asset"."origin" IN ('generated', 'imported', 'derived'))
);
--> statement-breakpoint
INSERT INTO `__new_asset`("id", "kind", "role", "rel_path", "state", "origin", "parent_asset_id", "mime", "codec", "container", "width", "height", "duration_ms", "fps", "size_bytes", "sha256", "bytes_done", "created_at") SELECT "id", "kind", "role", "rel_path", "state", "origin", "parent_asset_id", "mime", "codec", "container", "width", "height", "duration_ms", "fps", "size_bytes", "sha256", "bytes_done", "created_at" FROM `asset`;--> statement-breakpoint
DROP TABLE `asset`;--> statement-breakpoint
ALTER TABLE `__new_asset` RENAME TO `asset`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `asset_rel_path_unique` ON `asset` (`rel_path`);--> statement-breakpoint
CREATE INDEX `asset_parent_role_idx` ON `asset` (`parent_asset_id`,`role`);--> statement-breakpoint
CREATE INDEX `asset_role_state_idx` ON `asset` (`role`,`state`);