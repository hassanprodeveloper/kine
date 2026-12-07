CREATE TABLE `idea` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`premise` text DEFAULT '' NOT NULL,
	`genre` text,
	`tone` text,
	`target_length_min` integer,
	`audience` text,
	`logline` text,
	`synopsis` text,
	`acts_json` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`node_id`) REFERENCES `node`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idea_node_id_unique` ON `idea` (`node_id`);