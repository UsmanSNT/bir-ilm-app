-- Viktorina tartibi: ommaga ochiq/yopiq bayrog'i va «avval jamoaviy, keyin yakka» qoidasi.
-- Mavjud viktorinalar o'zgarmaydi: ular ochiq qoladi va eski yakka qoidasi bilan ishlaydi (team_required = 0).

ALTER TABLE `quizzes` ADD `is_public` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `quizzes` ADD `team_required` integer DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE `quizzes` SET `is_public` = 1, `team_required` = 0;--> statement-breakpoint
-- Ochilish vaqti endi yo'q: hali yopilmagan eski xonalar yopiladi (aks holda ular «jonli» holatda qolib ketadi).
UPDATE `quiz_sessions` SET `ended_at` = COALESCE(`finished_at`, `started_at`, `starts_at`) WHERE `ended_at` IS NULL;
