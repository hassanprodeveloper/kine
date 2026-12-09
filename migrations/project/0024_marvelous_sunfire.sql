CREATE TABLE `editor_project` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`doc_json` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "editor_project_id_check" CHECK("editor_project"."id" = 'editor')
);
