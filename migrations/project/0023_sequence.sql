CREATE TABLE `sequence` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`ord` integer NOT NULL,
	`title` text NOT NULL,
	`act_label` text,
	`summary` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	CONSTRAINT "sequence_status_check" CHECK("sequence"."status" IN ('draft', 'approved'))
);
--> statement-breakpoint
INSERT INTO `sequence` (`id`, `project_id`, `ord`, `title`, `act_label`, `summary`, `status`) VALUES ('implicit_sequence', COALESCE((SELECT `id` FROM `project` LIMIT 1), ''), 0, COALESCE((SELECT `name` FROM `project` LIMIT 1), ''), NULL, '', CASE WHEN (SELECT COUNT(*) FROM `scene`) > 0 AND (SELECT COUNT(*) FROM `scene` WHERE `approved_at` IS NULL) = 0 THEN 'approved' ELSE 'draft' END);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_scene` (
	`id` text PRIMARY KEY NOT NULL,
	`order_key` text NOT NULL,
	`sequence_id` text DEFAULT 'implicit_sequence' NOT NULL,
	`folder_name` text NOT NULL,
	`slugline` text,
	`summary` text,
	`location_subject_id` text,
	`est_duration_sec` integer,
	`style_override_json` text,
	`approved_at` integer,
	`shots_node_id` text,
	`autopilot_json` text,
	`script_version_id` text,
	`text` text,
	`bible_json` text,
	`plan_json` text,
	`sound_json` text,
	FOREIGN KEY (`sequence_id`) REFERENCES `sequence`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`script_version_id`) REFERENCES `script_version`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_scene`(`id`, `order_key`, `sequence_id`, `folder_name`, `slugline`, `summary`, `location_subject_id`, `est_duration_sec`, `style_override_json`, `approved_at`, `shots_node_id`, `autopilot_json`, `script_version_id`, `text`, `bible_json`, `plan_json`, `sound_json`) SELECT `id`, `order_key`, 'implicit_sequence', `folder_name`, `slugline`, `summary`, `location_subject_id`, `est_duration_sec`, `style_override_json`, `approved_at`, `shots_node_id`, `autopilot_json`, `script_version_id`, `text`, `bible_json`, `plan_json`, `sound_json` FROM `scene`;--> statement-breakpoint
DROP TABLE `scene`;--> statement-breakpoint
ALTER TABLE `__new_scene` RENAME TO `scene`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `scene_folder_name_unique` ON `scene` (`folder_name`);--> statement-breakpoint
CREATE INDEX `scene_order_idx` ON `scene` (`order_key`);--> statement-breakpoint
CREATE INDEX `scene_sequence_idx` ON `scene` (`sequence_id`);
