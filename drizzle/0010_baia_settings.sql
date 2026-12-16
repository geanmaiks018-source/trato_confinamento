CREATE TABLE IF NOT EXISTS `baia_settings` (
  `baia` int NOT NULL,
  `headCount` int NOT NULL DEFAULT 0,
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`baia`)
);
