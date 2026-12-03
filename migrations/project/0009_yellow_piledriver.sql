CREATE TABLE `issue` (
	`id` text PRIMARY KEY NOT NULL,
	`take_id` text NOT NULL,
	`card_kind` text NOT NULL,
	`model_id` text,
	`subject_ids_json` text DEFAULT '[]' NOT NULL,
	`category` text,
	`severity` text,
	`description` text,
	`fix_instruction` text,
	`likely_cause` text,
	`source` text NOT NULL,
	`note` text,
	`pin_json` text,
	`resolved_by_take_id` text,
	`lesson_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`take_id`) REFERENCES `take`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "issue_category_check" CHECK("issue"."category" IN ('character_inconsistency', 'outfit_or_prop_drift', 'missing_object', 'extra_object', 'composition', 'camera_motion', 'anatomy_artifact', 'visual_artifact', 'style_drift', 'text_or_watermark', 'prompt_ambiguity', 'model_limit')),
	CONSTRAINT "issue_severity_check" CHECK("issue"."severity" IN ('low', 'medium', 'high')),
	CONSTRAINT "issue_likely_cause_check" CHECK("issue"."likely_cause" IN ('prompt', 'reference', 'model_limit', 'random')),
	CONSTRAINT "issue_source_check" CHECK("issue"."source" IN ('user', 'inspect', 'review'))
);
--> statement-breakpoint
CREATE INDEX `issue_take_idx` ON `issue` (`take_id`);