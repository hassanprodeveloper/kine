CREATE TABLE `shot_cut` (
	`id` text PRIMARY KEY NOT NULL,
	`shot_id` text NOT NULL,
	`ord` integer NOT NULL,
	`start_sec` real NOT NULL,
	`end_sec` real NOT NULL,
	`framing` text,
	`angle` text,
	`move` text,
	`action` text NOT NULL,
	`dialogue` text,
	`refs_json` text NOT NULL,
	FOREIGN KEY (`shot_id`) REFERENCES `shot`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shot_cut_shot_ord_uq` ON `shot_cut` (`shot_id`,`ord`);
--> statement-breakpoint
INSERT INTO `shot_cut` (`id`, `shot_id`, `ord`, `start_sec`, `end_sec`, `framing`, `angle`, `move`, `action`, `dialogue`, `refs_json`)
SELECT
	`id` || ':1', `id`, 1, 0, `duration_sec`,
	CASE WHEN json_valid(`spec_json`) THEN json_extract(`spec_json`, '$.shotSize') END,
	CASE WHEN json_valid(`spec_json`) THEN json_extract(`spec_json`, '$.cameraAngle') END,
	CASE WHEN json_valid(`spec_json`) THEN json_extract(`spec_json`, '$.cameraMovement') END,
	COALESCE(NULLIF(CASE WHEN json_valid(`spec_json`) THEN json_extract(`spec_json`, '$.subjectAction') END, ''), `prompt_override`, ''),
	NULL,
	COALESCE(CASE WHEN json_valid(`spec_json`) THEN json_extract(`spec_json`, '$.references') END, '[]')
FROM `shot`;
