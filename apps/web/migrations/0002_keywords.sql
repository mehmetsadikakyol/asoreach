CREATE TABLE keywords (
	term TEXT NOT NULL,
	country TEXT NOT NULL,
	data TEXT NOT NULL,
	fetched_at INTEGER NOT NULL,
	PRIMARY KEY (term, country)
);
