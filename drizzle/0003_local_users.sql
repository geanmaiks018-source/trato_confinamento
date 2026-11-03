ALTER TABLE `users`
  ADD COLUMN `username` varchar(64) NULL,
  ADD COLUMN `passwordHash` varchar(255) NULL;
