CREATE TABLE `site_donation` (
	`id` text PRIMARY KEY NOT NULL,
	`card_number` text,
	`card_holder` text,
	`click_url` text,
	`payme_url` text,
	`note` text,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL
);
