-- 0001 (S5-T02): app.db v1 -> v2. Registry kind for the Studio library (spec 16 §4). ADD COLUMN only.

ALTER TABLE `projects` ADD `kind` text DEFAULT 'project' NOT NULL;
