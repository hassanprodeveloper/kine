CREATE TABLE `stage_record` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`subject_type` text NOT NULL,
	`subject_id` text NOT NULL,
	`stage` text NOT NULL,
	`status` text NOT NULL,
	`reason` text,
	`updated_at` integer NOT NULL,
	`reopened_at` text,
	`reopen_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "stage_record_status_check" CHECK("stage_record"."status" IN ('draft', 'awaiting_confirmation', 'confirmed', 'generating', 'failed', 'needs_review', 'skipped')),
	CONSTRAINT "stage_record_subject_type_check" CHECK("stage_record"."subject_type" IN ('project', 'sequence', 'scene', 'shot')),
	CONSTRAINT "stage_record_reason_check" CHECK("stage_record"."reason" IN ('invalidated', 'reopened'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stage_record_subject_stage_uq` ON `stage_record` (`project_id`,`subject_type`,`subject_id`,`stage`);
--> statement-breakpoint
INSERT INTO `stage_record` (`id`, `project_id`, `subject_type`, `subject_id`, `stage`, `status`, `reason`, `updated_at`, `reopened_at`, `reopen_count`)
SELECT 'stg_scene_' || s.`id`, p.`id`, 'scene', s.`id`, 'scene',
  CASE WHEN s.`approved_at` IS NOT NULL THEN 'confirmed' ELSE 'draft' END,
  NULL, COALESCE(s.`approved_at`, p.`updated_at`), NULL, 0
FROM `scene` s CROSS JOIN (SELECT `id`, `updated_at` FROM `project` LIMIT 1) p;
