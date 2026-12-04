CREATE TABLE `credit_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`source` text,
	`licence` text,
	`ownership` text NOT NULL,
	`asset_id` text,
	`model_id` text,
	`cleared` integer DEFAULT 0 NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`asset_id`) REFERENCES `asset`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "credit_entry_kind_check" CHECK("credit_entry"."kind" IN ('model', 'asset', 'music', 'voice', 'font', 'other')),
	CONSTRAINT "credit_entry_ownership_check" CHECK("credit_entry"."ownership" IN ('user_owned', 'third_party', 'generated')),
	CONSTRAINT "credit_entry_cleared_check" CHECK("credit_entry"."cleared" IN (0, 1))
);
