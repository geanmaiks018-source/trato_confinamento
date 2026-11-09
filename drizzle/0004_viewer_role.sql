ALTER TABLE `users` MODIFY COLUMN `role` ENUM('user','admin','viewer') NOT NULL DEFAULT 'user';
