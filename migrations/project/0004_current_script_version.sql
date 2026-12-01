DROP INDEX `script_version_one_approved_uq`;--> statement-breakpoint
ALTER TABLE `project` ADD `script_current_version_id` text;--> statement-breakpoint
UPDATE `project` SET `script_current_version_id` = COALESCE(`script_locked_version_id`, (SELECT `id` FROM `script_version` WHERE `approved_at` IS NOT NULL ORDER BY `version` DESC LIMIT 1), (SELECT `id` FROM `script_version` ORDER BY `version` DESC LIMIT 1));
