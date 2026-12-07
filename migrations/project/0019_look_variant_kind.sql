ALTER TABLE `look` ADD `variant_kind` text CONSTRAINT "look_variant_kind_check" CHECK(`variant_kind` IS NULL OR `variant_kind` IN ('outfit', 'age', 'condition'));
