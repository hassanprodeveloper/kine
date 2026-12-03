PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_node` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`canvas` text NOT NULL,
	`ref_id` text,
	`idem_key` text NOT NULL,
	`state` text NOT NULL,
	`state_reason_json` text,
	`approval` text DEFAULT 'none' NOT NULL,
	`x` real DEFAULT 0 NOT NULL,
	`y` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "node_type_check" CHECK("__new_node"."type" IN ('idea', 'script', 'sheet', 'elements', 'scenes', 'shots', 'film', 'editor', 'studio')),
	CONSTRAINT "node_state_check" CHECK("__new_node"."state" IN ('preparing', 'working', 'ready', 'failed', 'interrupted', 'paused')),
	CONSTRAINT "node_approval_check" CHECK("__new_node"."approval" IN ('none', 'approved', 'locked'))
);
--> statement-breakpoint
INSERT INTO `__new_node`("id", "type", "canvas", "ref_id", "idem_key", "state", "state_reason_json", "approval", "x", "y", "created_at", "updated_at") SELECT "id", "type", "canvas", "ref_id", "idem_key", "state", "state_reason_json", "approval", "x", "y", "created_at", "updated_at" FROM `node`;--> statement-breakpoint
DROP TABLE `node`;--> statement-breakpoint
ALTER TABLE `__new_node` RENAME TO `node`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `node_idem_key_unique` ON `node` (`idem_key`);--> statement-breakpoint
CREATE INDEX `node_canvas_idx` ON `node` (`canvas`);