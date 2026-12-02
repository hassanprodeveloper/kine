PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_lesson` (
	`id` text PRIMARY KEY NOT NULL,
	`take_id` text,
	`text` text NOT NULL,
	`status` text DEFAULT 'proposed' NOT NULL,
	`category` text DEFAULT 'prompt_ambiguity' NOT NULL,
	`scope_kind` text DEFAULT 'film' NOT NULL,
	`scope_id` text,
	`model_id` text,
	`card_kind` text,
	`evidence_count` integer DEFAULT 0 NOT NULL,
	`applied_count` integer DEFAULT 0 NOT NULL,
	`regress_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL,
	`last_applied_at` integer,
	CONSTRAINT "lesson_status_check" CHECK("__new_lesson"."status" IN ('proposed', 'approved', 'dismissed', 'retired')),
	CONSTRAINT "lesson_category_check" CHECK("__new_lesson"."category" IN ('character_inconsistency', 'outfit_or_prop_drift', 'missing_object', 'extra_object', 'composition', 'camera_motion', 'anatomy_artifact', 'visual_artifact', 'style_drift', 'text_or_watermark', 'prompt_ambiguity', 'model_limit')),
	CONSTRAINT "lesson_scope_kind_check" CHECK("__new_lesson"."scope_kind" IN ('film', 'subject', 'look', 'model', 'card_kind'))
);
--> statement-breakpoint
INSERT INTO `__new_lesson`("id", "take_id", "text", "status") SELECT "id", "take_id", "text", "status" FROM `lesson`;--> statement-breakpoint
DROP TABLE `lesson`;--> statement-breakpoint
ALTER TABLE `__new_lesson` RENAME TO `lesson`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `llm_run` ADD `lessons_json` text;