CREATE TABLE keyword_popularity (
	term TEXT NOT NULL,
	country TEXT NOT NULL,
	popularity INTEGER NOT NULL,
	fetched_at INTEGER NOT NULL,
	PRIMARY KEY (term, country)
);
CREATE INDEX keyword_popularity_age ON keyword_popularity (fetched_at);

CREATE TABLE system_status (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
