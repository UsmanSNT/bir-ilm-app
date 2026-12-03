-- Viktorina o'tkazishlari: har sessiyaning nechinchi marta o'tkazilgani (run_count) va jamoaviy natijaning o'tkazish raqami (run).
-- Har bir o'tkazishning natijalari alohida saqlanadi; reytingda birinchi natija hisoblanadi, shuning uchun
-- keyingi o'tkazish reytingni o'zgartirmaydi, faqat tarixda qoladi. Mavjud natijalar 1-o'tkazishga tegishli.

DROP INDEX `uniq_quiz_results_team`;--> statement-breakpoint
ALTER TABLE `quiz_results` ADD `run` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_quiz_results_team_run` ON `quiz_results` (`session_id`,`run`,`user_id`) WHERE "quiz_results"."session_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE `quiz_sessions` ADD `run_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `quiz_sessions` SET `run_count` = 1 WHERE `id` IN (SELECT `session_id` FROM `quiz_results` WHERE `session_id` IS NOT NULL);
