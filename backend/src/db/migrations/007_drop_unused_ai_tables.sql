-- The first version of the insight engine copied hourly sales into its own
-- snapshot tables. It now reads the orders table directly, so they are unused.
DROP TABLE IF EXISTS ai_hourly_snapshots;
DROP TABLE IF EXISTS ai_historical_averages;
