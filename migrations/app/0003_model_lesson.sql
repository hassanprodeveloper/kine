CREATE TABLE `model_lesson` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`text` text NOT NULL,
	`source_project_id` text NOT NULL,
	`source_lesson_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
