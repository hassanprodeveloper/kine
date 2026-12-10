PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_export_job` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`params_json` text NOT NULL,
	`state` text NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`out_dir` text,
	`tmp_rel_path` text NOT NULL,
	`out_rel_path` text,
	`error_json` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`finished_at` integer,
	CONSTRAINT "export_job_kind_check" CHECK("__new_export_job"."kind" IN ('clips', 'edl', 'fcpxml', 'editor')),
	CONSTRAINT "export_job_state_check" CHECK("__new_export_job"."state" IN ('queued', 'running', 'done', 'failed', 'cancelled')),
	CONSTRAINT "export_job_progress_check" CHECK("__new_export_job"."progress" BETWEEN 0 AND 100)
);
--> statement-breakpoint
INSERT INTO `__new_export_job`("id", "kind", "params_json", "state", "progress", "out_dir", "tmp_rel_path", "out_rel_path", "error_json", "created_at", "updated_at", "finished_at") SELECT "id", "kind", "params_json", "state", "progress", "out_dir", "tmp_rel_path", "out_rel_path", "error_json", "created_at", "updated_at", "finished_at" FROM `export_job`;--> statement-breakpoint
DROP TABLE `export_job`;--> statement-breakpoint
ALTER TABLE `__new_export_job` RENAME TO `export_job`;--> statement-breakpoint
PRAGMA foreign_keys=ON;