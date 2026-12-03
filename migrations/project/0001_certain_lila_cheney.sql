CREATE TABLE `dialogue_line` (
	`id` text PRIMARY KEY NOT NULL,
	`scene_id` text NOT NULL,
	`shot_id` text,
	`speaker_subject_id` text NOT NULL,
	`order_key` text NOT NULL,
	`text` text NOT NULL,
	`parenthetical` text,
	FOREIGN KEY (`scene_id`) REFERENCES `scene`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shot_id`) REFERENCES `shot`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`speaker_subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `identity` (
	`id` text PRIMARY KEY NOT NULL,
	`look_id` text NOT NULL,
	`provider` text NOT NULL,
	`kind` text NOT NULL,
	`external_id` text,
	`external_group_id` text,
	`status` text NOT NULL,
	`source_asset_id` text NOT NULL,
	`error_json` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`look_id`) REFERENCES `look`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "identity_provider_check" CHECK("identity"."provider" IN ('byteplus', 'kling')),
	CONSTRAINT "identity_kind_check" CHECK("identity"."kind" IN ('byteplus_asset', 'kling_element')),
	CONSTRAINT "identity_status_check" CHECK("identity"."status" IN ('pending', 'processing', 'active', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `identity_look_provider_kind_uq` ON `identity` (`look_id`,`provider`,`kind`);--> statement-breakpoint
CREATE TABLE `look` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_id` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`locked_sheet_asset_id` text,
	`locked_at` integer,
	`voice_ref_asset_id` text,
	`derived_from_look_id` text,
	`panel_crops_json` text,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`locked_sheet_asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `scene_subject` (
	`scene_id` text NOT NULL,
	`subject_id` text NOT NULL,
	PRIMARY KEY(`scene_id`, `subject_id`),
	FOREIGN KEY (`scene_id`) REFERENCES `scene`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `shot_look` (
	`shot_id` text NOT NULL,
	`subject_id` text NOT NULL,
	`look_id` text NOT NULL,
	PRIMARY KEY(`shot_id`, `subject_id`),
	FOREIGN KEY (`shot_id`) REFERENCES `shot`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `subject`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`look_id`) REFERENCES `look`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `subject` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`fields_json` text DEFAULT '{}' NOT NULL,
	`node_id` text NOT NULL,
	`deleted_at` integer,
	CONSTRAINT "subject_kind_check" CHECK("subject"."kind" IN ('character', 'prop', 'location'))
);
