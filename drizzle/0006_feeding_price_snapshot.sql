ALTER TABLE `feedings`
  ADD COLUMN `feedPricePerKg` double NOT NULL DEFAULT 0 AFTER `feedAmount`;
