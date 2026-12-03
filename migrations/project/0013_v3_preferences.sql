ALTER TABLE `project` ADD `video_type` text DEFAULT 'custom' NOT NULL CONSTRAINT "project_video_type_check" CHECK(`video_type` IN ('short_video', 'short_film', 'drama_episode', 'long_form_film', 'music_video', 'explainer_documentary', 'custom'));--> statement-breakpoint
ALTER TABLE `project` ADD `preferences_json` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `project` ADD `benchmark_json` text;--> statement-breakpoint
ALTER TABLE `project` ADD `style_policy_json` text DEFAULT '{"inAssetImages":true,"inVideoPrompts":true}' NOT NULL;--> statement-breakpoint
ALTER TABLE `project` ADD `style_lock_json` text;
