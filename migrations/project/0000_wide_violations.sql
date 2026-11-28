CREATE TABLE `asset` (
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
	CONSTRAINT "asset_kind_check" CHECK("asset"."kind" IN ('image', 'video', 'audio', 'text')),
	CONSTRAINT "asset_role_check" CHECK("asset"."role" IN ('sheet', 'keyframe', 'take', 'voice_ref', 'import', 'proxy', 'poster', 'frame_sample', 'export')),
	CONSTRAINT "asset_state_check" CHECK("asset"."state" IN ('pending', 'downloading', 'ready', 'failed', 'lost', 'deleted')),
	CONSTRAINT "asset_origin_check" CHECK("asset"."origin" IN ('generated', 'imported', 'derived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `asset_rel_path_unique` ON `asset` (`rel_path`);--> statement-breakpoint
CREATE INDEX `asset_parent_role_idx` ON `asset` (`parent_asset_id`,`role`);--> statement-breakpoint
CREATE INDEX `asset_role_state_idx` ON `asset` (`role`,`state`);--> statement-breakpoint
CREATE TABLE `attempt` (
	`id` text PRIMARY KEY NOT NULL,
	`take_id` text NOT NULL,
	`number` integer NOT NULL,
	`trigger` text NOT NULL,
	`state` text NOT NULL,
	`pause_reason` text,
	`request_json` text,
	`error_json` text,
	`auto_retry_count` integer DEFAULT 0 NOT NULL,
	`next_retry_at` integer,
	`created_at` integer NOT NULL,
	`submitted_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`take_id`) REFERENCES `take`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attempt_trigger_check" CHECK("attempt"."trigger" IN ('user', 'auto_retry', 'resume')),
	CONSTRAINT "attempt_state_check" CHECK("attempt"."state" IN ('waiting', 'submitting', 'generating', 'downloading', 'ready', 'failed', 'paused', 'unknown', 'cancelled', 'lost')),
	CONSTRAINT "attempt_pause_reason_check" CHECK("attempt"."pause_reason" IN ('offline', 'provider_paused', 'disk_full', 'blocked_chain', 'limiter')),
	CONSTRAINT "attempt_auto_retry_check" CHECK("attempt"."auto_retry_count" BETWEEN 0 AND 3)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempt_take_number_uq` ON `attempt` (`take_id`,`number`);--> statement-breakpoint
CREATE INDEX `attempt_active_state_idx` ON `attempt` (`state`) WHERE "attempt"."state" IN ('waiting','submitting','generating','downloading','paused','unknown');--> statement-breakpoint
CREATE TABLE `card` (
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
	CONSTRAINT "card_kind_check" CHECK("card"."kind" IN ('sheet', 'keyframe_start', 'keyframe_end', 'shot_video'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_shot_uq` ON `card` (`kind`,`shot_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_look_uq` ON `card` (`kind`,`look_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `card_node_idx` ON `card` (`node_id`);--> statement-breakpoint
CREATE INDEX `card_shot_idx` ON `card` (`shot_id`);--> statement-breakpoint
CREATE INDEX `card_look_idx` ON `card` (`look_id`);--> statement-breakpoint
CREATE TABLE `command_log` (
	`command_id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`type` text NOT NULL,
	`received_at` integer NOT NULL,
	`result_json` text
);
--> statement-breakpoint
CREATE TABLE `event` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ts` integer NOT NULL,
	`type` text NOT NULL,
	`entity_id` text,
	`payload_json` text NOT NULL,
	`command_id` text
);
--> statement-breakpoint
CREATE TABLE `film_context_rev` (
	`id` text PRIMARY KEY NOT NULL,
	`rel_path` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "film_context_rev_source_check" CHECK("film_context_rev"."source" IN ('llm', 'user'))
);
--> statement-breakpoint
CREATE TABLE `job` (
	`id` text PRIMARY KEY NOT NULL,
	`attempt_id` text NOT NULL,
	`provider` text NOT NULL,
	`model_id` text NOT NULL,
	`idem_key` text NOT NULL,
	`provider_job_id` text,
	`mode` text NOT NULL,
	`provider_status` text,
	`submit_started_at` integer NOT NULL,
	`expected_done_at` integer,
	`next_poll_at` integer,
	`result_url_expires_at` integer,
	`provider_expires_at` integer,
	`poll_count` integer DEFAULT 0 NOT NULL,
	`terminal` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`attempt_id`) REFERENCES `attempt`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "job_mode_check" CHECK("job"."mode" IN ('async', 'sync'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `job_attempt_id_unique` ON `job` (`attempt_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `job_idem_key_unique` ON `job` (`idem_key`);--> statement-breakpoint
CREATE INDEX `job_poll_idx` ON `job` (`provider`,`next_poll_at`) WHERE "job"."terminal" = 0;--> statement-breakpoint
CREATE INDEX `job_provider_job_idx` ON `job` (`provider_job_id`);--> statement-breakpoint
CREATE TABLE `kv` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `lesson` (
	`id` text PRIMARY KEY NOT NULL,
	`take_id` text,
	`text` text NOT NULL,
	`status` text DEFAULT 'proposed' NOT NULL,
	CONSTRAINT "lesson_status_check" CHECK("lesson"."status" IN ('proposed', 'approved', 'dismissed'))
);
--> statement-breakpoint
CREATE TABLE `llm_run` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text,
	`step` text NOT NULL,
	`backend` text NOT NULL,
	`backend_version` text,
	`model` text,
	`status` text NOT NULL,
	`input_hash` text,
	`skills_json` text,
	`session_id` text,
	`result_rel_path` text,
	`error_json` text,
	`cost_estimate_usd` real,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`attempt` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `llm_run_node_started_idx` ON `llm_run` (`node_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `node` (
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
	CONSTRAINT "node_type_check" CHECK("node"."type" IN ('idea', 'script', 'scenes', 'sheet', 'style', 'shots', 'shot')),
	CONSTRAINT "node_state_check" CHECK("node"."state" IN ('preparing', 'working', 'ready', 'failed', 'interrupted', 'paused')),
	CONSTRAINT "node_approval_check" CHECK("node"."approval" IN ('none', 'approved', 'locked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `node_idem_key_unique` ON `node` (`idem_key`);--> statement-breakpoint
CREATE INDEX `node_canvas_idx` ON `node` (`canvas`);--> statement-breakpoint
CREATE TABLE `project` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`schema_version` integer NOT NULL,
	`settings_json` text DEFAULT '{}' NOT NULL,
	`style_json` text DEFAULT '{}' NOT NULL,
	`script_locked_version_id` text,
	`paused_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scene` (
	`id` text PRIMARY KEY NOT NULL,
	`order_key` text NOT NULL,
	`folder_name` text NOT NULL,
	`slugline` text,
	`summary` text,
	`location_subject_id` text,
	`est_duration_sec` integer,
	`style_override_json` text,
	`approved_at` integer,
	`shots_node_id` text,
	`autopilot_json` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `scene_folder_name_unique` ON `scene` (`folder_name`);--> statement-breakpoint
CREATE INDEX `scene_order_idx` ON `scene` (`order_key`);--> statement-breakpoint
CREATE TABLE `script_version` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`source` text NOT NULL,
	`rel_path` text NOT NULL,
	`sha256` text NOT NULL,
	`llm_run_id` text,
	`created_at` integer NOT NULL,
	`approved_at` integer,
	CONSTRAINT "script_version_source_check" CHECK("script_version"."source" IN ('pasted', 'generated', 'edited'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `script_version_version_unique` ON `script_version` (`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `script_version_one_approved_uq` ON `script_version` ((1)) WHERE "script_version"."approved_at" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `shot` (
	`id` text PRIMARY KEY NOT NULL,
	`scene_id` text NOT NULL,
	`order_key` text NOT NULL,
	`folder_name` text NOT NULL,
	`duration_sec` real NOT NULL,
	`model_id` text,
	`settings_json` text DEFAULT '{}' NOT NULL,
	`spec_json` text NOT NULL,
	`prompt_override` text,
	`chain_prev` integer DEFAULT false NOT NULL,
	`stale_chain_at` integer,
	`status` text DEFAULT 'draft_spec' NOT NULL,
	`approved_at` integer,
	FOREIGN KEY (`scene_id`) REFERENCES `scene`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "shot_status_check" CHECK("shot"."status" IN ('draft_spec', 'ready_to_generate', 'generating', 'in_review', 'final_pending', 'approved', 'blocked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shot_scene_folder_uq` ON `shot` (`scene_id`,`folder_name`);--> statement-breakpoint
CREATE INDEX `shot_scene_order_idx` ON `shot` (`scene_id`,`order_key`);--> statement-breakpoint
CREATE TABLE `take` (
	`id` text PRIMARY KEY NOT NULL,
	`card_id` text NOT NULL,
	`number` integer NOT NULL,
	`variant_index` integer DEFAULT 0 NOT NULL,
	`kind` text NOT NULL,
	`parent_take_id` text,
	`model_id` text,
	`provider` text,
	`request_json` text NOT NULL,
	`status` text NOT NULL,
	`output_asset_id` text,
	`review_json` text,
	`reject_reason` text,
	`approved_at` integer,
	`usage_json` text,
	`created_at` integer NOT NULL,
	`finished_at` integer,
	`deleted_at` integer,
	FOREIGN KEY (`card_id`) REFERENCES `card`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "take_kind_check" CHECK("take"."kind" IN ('draft', 'final', 'standard')),
	CONSTRAINT "take_status_check" CHECK("take"."status" IN ('waiting', 'submitting', 'generating', 'downloading', 'ready', 'failed', 'paused', 'unknown', 'cancelled', 'lost'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `take_card_number_uq` ON `take` (`card_id`,`number`);--> statement-breakpoint
CREATE INDEX `take_card_created_idx` ON `take` (`card_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `take_active_status_idx` ON `take` (`status`) WHERE "take"."status" NOT IN ('ready','failed','cancelled','lost');