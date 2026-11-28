DROP INDEX keyword_pool_bucket;
ALTER TABLE keyword_pool DROP COLUMN bucket;
CREATE INDEX keyword_scans_term ON keyword_scans (country, term, date);
