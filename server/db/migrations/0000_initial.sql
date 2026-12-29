CREATE TABLE `achievements` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `collectibles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`location` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `endings` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`is_escape` integer NOT NULL,
	CONSTRAINT "endings_is_escape_check" CHECK(is_escape IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `puzzle_attempts` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_id` integer NOT NULL,
	`puzzle_id` text NOT NULL,
	`is_correct` integer NOT NULL,
	`attempted_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`puzzle_id`) REFERENCES `puzzles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "puzzle_attempts_is_correct_check" CHECK(is_correct IN (0, 1))
);
--> statement-breakpoint
CREATE INDEX `idx_attempts_run` ON `puzzle_attempts` (`run_id`,`puzzle_id`);--> statement-breakpoint
CREATE TABLE `puzzles` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `run_collectibles` (
	`run_id` integer NOT NULL,
	`collectible_id` text NOT NULL,
	PRIMARY KEY(`run_id`, `collectible_id`),
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`collectible_id`) REFERENCES `collectibles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`ending_id` text,
	`escape_minutes` integer,
	`battery_left` real,
	`started_at` integer NOT NULL,
	`puzzle_seed` integer DEFAULT 0 NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ending_id`) REFERENCES `endings`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "runs_status_check" CHECK(status IN ('active', 'finished', 'abandoned')),
	CONSTRAINT "runs_escape_minutes_check" CHECK(escape_minutes BETWEEN 0 AND 360),
	CONSTRAINT "runs_battery_left_check" CHECK(battery_left BETWEEN 0 AND 15),
	CONSTRAINT "runs_finished_check" CHECK(status <> 'finished' OR (ending_id IS NOT NULL AND escape_minutes IS NOT NULL AND battery_left IS NOT NULL AND finished_at IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_runs_one_active` ON `runs` (user_id) WHERE status = 'active';--> statement-breakpoint
CREATE INDEX `idx_runs_leaderboard` ON `runs` (status,escape_minutes);--> statement-breakpoint
CREATE TABLE `saved_games` (
	`run_id` integer PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "saved_games_state_check" CHECK(json_valid(state))
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_user` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `story_choices` (
	`run_id` integer NOT NULL,
	`scene_id` text NOT NULL,
	`choice_id` text NOT NULL,
	PRIMARY KEY(`run_id`, `scene_id`),
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_achievements` (
	`user_id` integer NOT NULL,
	`achievement_id` text NOT NULL,
	`unlocked_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `achievement_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`achievement_id`) REFERENCES `achievements`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY NOT NULL,
	`username` text COLLATE NOCASE NOT NULL,
	`email` text COLLATE NOCASE NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'player' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "users_role_check" CHECK(role IN ('player', 'admin')),
	CONSTRAINT "users_is_active_check" CHECK(is_active IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);