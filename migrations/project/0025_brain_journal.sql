CREATE TABLE `brain_session` (
	`id` text PRIMARY KEY NOT NULL,
	`backend` text NOT NULL,
	`native_id` text NOT NULL,
	`model` text,
	`effort` text,
	`backend_version` text,
	`pack_hash` text NOT NULL,
	`est_tokens` integer DEFAULT 0 NOT NULL,
	`turns` integer DEFAULT 0 NOT NULL,
	`state` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_turn_at` integer,
	CONSTRAINT "brain_session_state_check" CHECK("brain_session"."state" IN ('warm', 'stale', 'reset'))
);
--> statement-breakpoint
CREATE TABLE `brain_turn` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text,
	`run_id` text,
	`step` text NOT NULL,
	`role` text NOT NULL,
	`content_rel_path` text NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`cache_read_tokens` integer,
	`cache_write_tokens` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `brain_session`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`run_id`) REFERENCES `llm_run`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "brain_turn_role_check" CHECK("brain_turn"."role" IN ('user', 'assistant'))
);
--> statement-breakpoint
CREATE INDEX `brain_turn_session_created_idx` ON `brain_turn` (`session_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `llm_run` ADD `context_mode` text CHECK(`context_mode` IS NULL OR `context_mode` IN ('session', 'replay', 'fresh'));--> statement-breakpoint
ALTER TABLE `llm_run` ADD `input_tokens` integer;--> statement-breakpoint
ALTER TABLE `llm_run` ADD `output_tokens` integer;--> statement-breakpoint
ALTER TABLE `llm_run` ADD `cache_read_tokens` integer;--> statement-breakpoint
ALTER TABLE `llm_run` ADD `cache_write_tokens` integer;
