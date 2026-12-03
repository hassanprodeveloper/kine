-- V2-T13: stage ledger backfill for films made before the commands wrote it (insert only; existing rows are never touched).
INSERT OR IGNORE INTO `stage_record` (`id`, `project_id`, `subject_type`, `subject_id`, `stage`, `status`, `reason`, `updated_at`, `reopened_at`, `reopen_count`)
SELECT 'stg_script_' || p.`id`, p.`id`, 'project', p.`id`, 'script',
  CASE WHEN p.`script_locked_version_id` IS NOT NULL THEN 'confirmed' ELSE 'draft' END,
  NULL, p.`updated_at`, NULL, 0
FROM `project` p
WHERE p.`script_locked_version_id` IS NOT NULL OR EXISTS (SELECT 1 FROM `script_version`);
--> statement-breakpoint
INSERT OR IGNORE INTO `stage_record` (`id`, `project_id`, `subject_type`, `subject_id`, `stage`, `status`, `reason`, `updated_at`, `reopened_at`, `reopen_count`)
SELECT 'stg_scene_' || s.`id`, p.`id`, 'scene', s.`id`, 'scene',
  CASE WHEN s.`approved_at` IS NOT NULL THEN 'confirmed' ELSE 'draft' END,
  NULL, COALESCE(s.`approved_at`, p.`updated_at`), NULL, 0
FROM `scene` s CROSS JOIN (SELECT `id`, `updated_at` FROM `project` LIMIT 1) p;
--> statement-breakpoint
INSERT OR IGNORE INTO `stage_record` (`id`, `project_id`, `subject_type`, `subject_id`, `stage`, `status`, `reason`, `updated_at`, `reopened_at`, `reopen_count`)
SELECT 'stg_scenes_' || p.`id`, p.`id`, 'project', p.`id`, 'scenes',
  CASE WHEN NOT EXISTS (SELECT 1 FROM `scene` WHERE `approved_at` IS NULL) THEN 'confirmed' ELSE 'draft' END,
  NULL, p.`updated_at`, NULL, 0
FROM (SELECT `id`, `updated_at` FROM `project` LIMIT 1) p
WHERE EXISTS (SELECT 1 FROM `scene`);
--> statement-breakpoint
INSERT OR IGNORE INTO `stage_record` (`id`, `project_id`, `subject_type`, `subject_id`, `stage`, `status`, `reason`, `updated_at`, `reopened_at`, `reopen_count`)
SELECT 'stg_shot_' || sh.`id`, p.`id`, 'shot', sh.`id`, 'shot',
  CASE
    WHEN sh.`approved_at` IS NOT NULL THEN 'confirmed'
    WHEN EXISTS (SELECT 1 FROM `take` t JOIN `card` c ON c.`id` = t.`card_id` WHERE c.`shot_id` = sh.`id` AND c.`kind` = 'shot_video' AND c.`deleted_at` IS NULL AND t.`deleted_at` IS NULL AND t.`status` IN ('waiting', 'submitting', 'generating', 'downloading', 'paused')) THEN 'generating'
    WHEN EXISTS (SELECT 1 FROM `take` t JOIN `card` c ON c.`id` = t.`card_id` WHERE c.`shot_id` = sh.`id` AND c.`kind` = 'shot_video' AND c.`deleted_at` IS NULL AND t.`deleted_at` IS NULL AND t.`status` = 'ready') THEN 'awaiting_confirmation'
    WHEN (SELECT t.`status` FROM `take` t JOIN `card` c ON c.`id` = t.`card_id` WHERE c.`shot_id` = sh.`id` AND c.`kind` = 'shot_video' AND c.`deleted_at` IS NULL AND t.`deleted_at` IS NULL ORDER BY t.`number` DESC LIMIT 1) IN ('failed', 'lost', 'unknown') THEN 'failed'
    ELSE 'draft'
  END,
  NULL, COALESCE(sh.`approved_at`, p.`updated_at`), NULL, 0
FROM `shot` sh CROSS JOIN (SELECT `id`, `updated_at` FROM `project` LIMIT 1) p;
