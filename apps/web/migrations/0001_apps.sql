CREATE TABLE apps (
	id INTEGER NOT NULL,
	country TEXT NOT NULL,
	data TEXT NOT NULL,
	fetched_at INTEGER NOT NULL,
	PRIMARY KEY (id, country)
);
