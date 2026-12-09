CREATE TABLE `skill_index` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`plugin_name` text,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`path` text NOT NULL,
	`sha256` text NOT NULL,
	`mtime` text NOT NULL,
	`relevance` text DEFAULT 'pending' NOT NULL,
	`reason` text,
	`triaged_sha` text,
	`override` text,
	`triaged_at` text,
	CONSTRAINT "skill_index_relevance_check" CHECK("skill_index"."relevance" in ('pending','relevant','hidden')),
	CONSTRAINT "skill_index_override_check" CHECK("skill_index"."override" is null or "skill_index"."override" in ('show','hide'))
);
