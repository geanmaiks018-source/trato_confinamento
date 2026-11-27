ALTER TABLE `feedings`
  ADD COLUMN `feedType` enum('adaptacao','crescimento','terminacao') NULL AFTER `feedPricePerKg`;
