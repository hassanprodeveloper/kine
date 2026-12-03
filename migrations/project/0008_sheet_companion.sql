PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_card` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`kind` text NOT NULL,
	`look_id` text,
	`shot_id` text,
	`selected_take_id` text,
	`current_take_id` text,
	`take_count` integer DEFAULT 0 NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`node_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "card_kind_check" CHECK("__new_card"."kind" IN ('sheet', 'sheet_companion', 'keyframe_start', 'keyframe_end', 'shot_video', 'studio'))
);
--> statement-breakpoint
INSERT INTO `__new_card`("id", "node_id", "kind", "look_id", "shot_id", "selected_take_id", "current_take_id", "take_count", "deleted_at") SELECT "id", "node_id", "kind", "look_id", "shot_id", "selected_take_id", "current_take_id", "take_count", "deleted_at" FROM `card`;--> statement-breakpoint
DROP TABLE `card`;--> statement-breakpoint
ALTER TABLE `__new_card` RENAME TO `card`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_shot_uq` ON `card` (`kind`,`shot_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `card_kind_look_uq` ON `card` (`kind`,`look_id`) WHERE "card"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `card_node_idx` ON `card` (`node_id`);--> statement-breakpoint
CREATE INDEX `card_shot_idx` ON `card` (`shot_id`);--> statement-breakpoint
CREATE INDEX `card_look_idx` ON `card` (`look_id`);