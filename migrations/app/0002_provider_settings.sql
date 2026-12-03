CREATE TABLE `provider_settings` (
	`provider` text NOT NULL,
	`family` text NOT NULL,
	`concurrency` integer,
	`account_tier` text,
	`enabled` integer DEFAULT true NOT NULL,
	PRIMARY KEY(`provider`, `family`)
);
