CREATE TABLE `guide_rev` (
	`id` text PRIMARY KEY NOT NULL,
	`rel_path` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "guide_rev_source_check" CHECK("guide_rev"."source" IN ('template', 'llm', 'user'))
);
