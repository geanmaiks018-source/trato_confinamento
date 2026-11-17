CREATE TABLE IF NOT EXISTS `app_settings` (
  `id` int NOT NULL,
  `feedPricePerKg` double NOT NULL DEFAULT 0,
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
);
