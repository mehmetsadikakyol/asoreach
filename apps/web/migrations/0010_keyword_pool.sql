DROP TABLE keyword_popularity;

CREATE TABLE keyword_pool (
	country TEXT NOT NULL,
	term TEXT NOT NULL,
	popularity INTEGER,
	source TEXT,
	fetched_at INTEGER,
	official_week TEXT,
	origin TEXT NOT NULL,
	bucket INTEGER NOT NULL DEFAULT (abs(random()) % 7),
	added_at INTEGER NOT NULL,
	PRIMARY KEY (country, term)
);

CREATE INDEX keyword_pool_bucket ON keyword_pool (country, bucket);

CREATE TABLE tracked_keywords (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	country TEXT NOT NULL,
	app_id INTEGER NOT NULL,
	term TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, country, app_id, term)
);

CREATE TABLE keyword_scans (
	country TEXT NOT NULL,
	date TEXT NOT NULL,
	term TEXT NOT NULL,
	results INTEGER NOT NULL,
	PRIMARY KEY (country, date, term)
);

CREATE TABLE keyword_ranks (
	country TEXT NOT NULL,
	app_id INTEGER NOT NULL,
	term TEXT NOT NULL,
	date TEXT NOT NULL,
	rank INTEGER NOT NULL,
	PRIMARY KEY (country, app_id, term, date)
);

CREATE INDEX keyword_ranks_date ON keyword_ranks (date);
