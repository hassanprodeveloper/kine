CREATE TABLE `export_job` (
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
	CONSTRAINT "export_job_kind_check" CHECK("export_job"."kind" IN ('clips', 'edl', 'fcpxml')),
	CONSTRAINT "export_job_state_check" CHECK("export_job"."state" IN ('queued', 'running', 'done', 'failed', 'cancelled')),
	CONSTRAINT "export_job_progress_check" CHECK("export_job"."progress" BETWEEN 0 AND 100)
);
