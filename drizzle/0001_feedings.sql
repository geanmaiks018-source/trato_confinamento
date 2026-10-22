CREATE TABLE IF NOT EXISTS `feedings` (
  `id` int AUTO_INCREMENT NOT NULL,
  `date` varchar(10) NOT NULL,
  `time` varchar(5) NOT NULL,
  `baia` int NOT NULL,
  `initialWeight` double NOT NULL,
  `finalWeight` double NOT NULL,
  `feedAmount` double NOT NULL,
  `observation` text,
  `createdBy` int,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `feedings_id` PRIMARY KEY(`id`),
  INDEX `feedings_date_idx` (`date`),
  INDEX `feedings_baia_idx` (`baia`)
);
