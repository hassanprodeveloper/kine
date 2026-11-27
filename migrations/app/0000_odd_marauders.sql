CREATE TABLE `command_log` (
	`command_id` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`type` text NOT NULL,
	`received_at` integer NOT NULL,
	`result_json` text
);
--> statement-breakpoint
CREATE TABLE `credentials` (
	`provider` text NOT NULL,
	`kind` text NOT NULL,
	`ciphertext` blob NOT NULL,
	`last4` text NOT NULL,
	`status` text DEFAULT 'untested' NOT NULL,
	`tested_at` integer,
	PRIMARY KEY(`provider`, `kind`)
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
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`abs_path` text NOT NULL,
	`last_opened_at` integer,
	`thumbnail_rel` text,
	`progress_json` text,
	`paused_reason` text,
	`missing` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL
);
