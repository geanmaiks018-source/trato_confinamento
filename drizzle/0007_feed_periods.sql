CREATE TABLE IF NOT EXISTS `feed_periods` (
  `id` int NOT NULL AUTO_INCREMENT,
  `type` enum('adaptacao','crescimento','terminacao') NOT NULL,
  `startDate` varchar(10) NOT NULL,
  `endDate` varchar(10) NOT NULL,
  `feedPricePerKg` double NOT NULL DEFAULT 0,
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `feed_periods_type_unique` (`type`)
);
