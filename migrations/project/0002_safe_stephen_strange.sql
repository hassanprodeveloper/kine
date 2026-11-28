-- 0002 (S2-T05): node set, scene and card links. project.db v2 -> v3.
-- Only `node` is rebuilt (new type CHECK); every other change is ADD COLUMN. The runner switches
-- foreign keys off around migrate() and runs foreign_key_check afterwards (S2-T05a), so the PRAGMAs
-- drizzle-kit would emit are not needed here.
ALTER TABLE `scene` ADD `script_version_id` text REFERENCES script_version(id);--> statement-breakpoint
ALTER TABLE `scene` ADD `text` text;--> statement-breakpoint
ALTER TABLE `scene_subject` ADD `look_id` text REFERENCES look(id);--> statement-breakpoint
-- Every scene is cut from the project's approved script: the locked version, else the approved one, else NULL.
UPDATE `scene` SET `script_version_id` = COALESCE(
	(SELECT sv.`id` FROM `project` p JOIN `script_version` sv ON sv.`id` = p.`script_locked_version_id` LIMIT 1),
	(SELECT `id` FROM `script_version` WHERE `approved_at` IS NOT NULL LIMIT 1)
);--> statement-breakpoint
-- A Shots node exists only after its scene is approved: backfill approved_at from that node's created_at.
UPDATE `scene` SET `approved_at` = COALESCE(`approved_at`, (SELECT n.`created_at` FROM `node` n WHERE n.`id` = `scene`.`shots_node_id`))
WHERE `shots_node_id` IS NOT NULL AND EXISTS (SELECT 1 FROM `node` n WHERE n.`id` = `scene`.`shots_node_id`);--> statement-breakpoint
-- Freeze scene_subject.look_id for the backfilled scenes (rule A-6): the subject's first locked look by look.id (ULID order).
UPDATE `scene_subject` SET `look_id` = (
	SELECT l.`id` FROM `look` l WHERE l.`subject_id` = `scene_subject`.`subject_id` AND l.`locked_sheet_asset_id` IS NOT NULL ORDER BY l.`id` LIMIT 1
)
WHERE `look_id` IS NULL AND `scene_id` IN (SELECT `id` FROM `scene` WHERE `shots_node_id` IS NOT NULL AND `approved_at` IS NOT NULL);--> statement-breakpoint
-- Re-point cards of legacy `shot` nodes at their scene's Shots node.
UPDATE `card` SET `node_id` = COALESCE(
	(SELECT s.`shots_node_id` FROM `shot` sh JOIN `scene` s ON s.`id` = sh.`scene_id` WHERE sh.`id` = `card`.`shot_id`),
	(SELECT s.`shots_node_id` FROM `node` n JOIN `scene` s ON n.`canvas` = 'scene:' || s.`id` WHERE n.`id` = `card`.`node_id`)
)
WHERE `node_id` IN (SELECT `id` FROM `node` WHERE `type` = 'shot')
AND COALESCE(
	(SELECT s.`shots_node_id` FROM `shot` sh JOIN `scene` s ON s.`id` = sh.`scene_id` WHERE sh.`id` = `card`.`shot_id`),
	(SELECT s.`shots_node_id` FROM `node` n JOIN `scene` s ON n.`canvas` = 'scene:' || s.`id` WHERE n.`id` = `card`.`node_id`)
) IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_node` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`canvas` text NOT NULL,
	`ref_id` text,
	`idem_key` text NOT NULL,
	`state` text NOT NULL,
	`state_reason_json` text,
	`approval` text DEFAULT 'none' NOT NULL,
	`x` real DEFAULT 0 NOT NULL,
	`y` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "node_type_check" CHECK("__new_node"."type" IN ('idea', 'script', 'sheet', 'scenes', 'shots', 'film', 'editor', 'studio')),
	CONSTRAINT "node_state_check" CHECK("__new_node"."state" IN ('preparing', 'working', 'ready', 'failed', 'interrupted', 'paused')),
	CONSTRAINT "node_approval_check" CHECK("__new_node"."approval" IN ('none', 'approved', 'locked'))
);
--> statement-breakpoint
-- Drops `style` and `shot` rows; moves nodes at their old default positions to the W8 columns (A-13).
-- Old defaults: Script (0,0), Scenes (600,0), Sheet i (600+380i,-560), Shots i (1300,260i).
-- New: Script (380,0), Scenes (1160,0), Sheet i (800,150+334i), Shots i (1640,382i).
INSERT INTO `__new_node`("id", "type", "canvas", "ref_id", "idem_key", "state", "state_reason_json", "approval", "x", "y", "created_at", "updated_at")
SELECT "id", "type", "canvas", "ref_id", "idem_key", "state", "state_reason_json", "approval",
	CASE
		WHEN "canvas" = 'root' AND "type" = 'script' AND "x" = 0 AND "y" = 0 THEN 380
		WHEN "canvas" = 'root' AND "type" = 'scenes' AND "x" = 600 AND "y" = 0 THEN 1160
		WHEN "canvas" = 'root' AND "type" = 'sheet' AND "y" = -560 AND "x" >= 600 AND "x" = CAST("x" AS INTEGER) AND ("x" - 600) % 380 = 0 THEN 800
		WHEN "canvas" = 'root' AND "type" = 'shots' AND "x" = 1300 AND "y" >= 0 AND "y" = CAST("y" AS INTEGER) AND "y" % 260 = 0 THEN 1640
		ELSE "x"
	END,
	CASE
		WHEN "canvas" = 'root' AND "type" = 'sheet' AND "y" = -560 AND "x" >= 600 AND "x" = CAST("x" AS INTEGER) AND ("x" - 600) % 380 = 0 THEN 150 + (("x" - 600) / 380) * 334
		WHEN "canvas" = 'root' AND "type" = 'shots' AND "x" = 1300 AND "y" >= 0 AND "y" = CAST("y" AS INTEGER) AND "y" % 260 = 0 THEN ("y" / 260) * 382
		ELSE "y"
	END,
	"created_at", "updated_at"
FROM `node` WHERE `type` NOT IN ('style', 'shot');--> statement-breakpoint
DROP TABLE `node`;--> statement-breakpoint
ALTER TABLE `__new_node` RENAME TO `node`;--> statement-breakpoint
CREATE UNIQUE INDEX `node_idem_key_unique` ON `node` (`idem_key`);--> statement-breakpoint
CREATE INDEX `node_canvas_idx` ON `node` (`canvas`);
