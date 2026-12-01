-- 0003 (S5-T02): Studio storage (spec 16 §4). project.db v3 -> v4.
-- Only `card` is rebuilt (card_kind_check adds 'studio'); take.favorite is ADD COLUMN. The runner switches foreign
-- keys off around migrate() and runs foreign_key_check afterwards (S2-T05a), so no PRAGMAs here.
CREATE TABLE `studio_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`modality` text NOT NULL,
	`model_id` text NOT NULL,
	`user_prompt` text NOT NULL,
	`refine` integer DEFAULT 0 NOT NULL,
	`refine_state` text DEFAULT 'pending' NOT NULL,
	`refine_note` text,
	`refined_prompt` text,
	`llm_run_id` text,
	`options_json` text NOT NULL,
	`attachments_json` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`card_id`) REFERENCES `card`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "studio_submission_modality_check" CHECK("studio_submission"."modality" IN ('image', 'video')),
	CONSTRAINT "studio_submission_refine_state_check" CHECK("studio_submission"."refine_state" IN ('pending', 'running', 'done', 'skipped', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `studio_submission_card_id_unique` ON `studio_submission` (`card_id`);--> statement-breakpoint
CREATE INDEX `studio_submission_created_idx` ON `studio_submission` ("created_at" DESC);--> statement-breakpoint
CREATE INDEX `studio_submission_modality_created_idx` ON `studio_submission` (`modality`,"created_at" DESC);--> statement-breakpoint
CREATE TABLE `__new_card` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`kind` text NOT NULL,
	`look_id` text,
	`shot_id` text,
	`selected_take_id` text,
	`current_take_id` text,
	`take_count` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`node_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "card_kind_check" CHECK("__new_card"."kind" IN ('sheet', 'keyframe_start', 'keyframe_end', 'shot_video', 'studio'))
);
--> statement-breakpoint
INSERT INTO `__new_card`("id", "node_id", "kind", "look_id", "shot_id", "selected_take_id", "current_take_id", "take_count", "deleted_at") SELECT "id", "node_id", "kind", "look_id", "shot_id", "selected_take_id", "current_take_id", "take_count", "deleted_at" FROM `card`;--> statement-breakpoint
DROP TABLE `card`;--> statement-breakpoint
ALTER TABLE `__new_card` RENAME TO `card`;--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_shot_uq` ON `card` (`kind`,`shot_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_look_uq` ON `card` (`kind`,`look_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `card_node_idx` ON `card` (`node_id`);--> statement-breakpoint
CREATE INDEX `card_shot_idx` ON `card` (`shot_id`);--> statement-breakpoint
CREATE INDEX `card_look_idx` ON `card` (`look_id`);--> statement-breakpoint
ALTER TABLE `take` ADD `favorite` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `take_favorite_idx` ON `take` (`favorite`) WHERE "take"."favorite" = 1;