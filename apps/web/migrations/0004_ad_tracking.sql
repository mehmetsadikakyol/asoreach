CREATE TABLE ad_keywords (
	term TEXT NOT NULL,
	country TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	last_viewed_at INTEGER NOT NULL,
	requested_at INTEGER,
	last_scanned_at INTEGER,
	lease_until INTEGER,
	PRIMARY KEY (term, country)
);
CREATE INDEX ad_keywords_queue ON ad_keywords (country, requested_at, last_scanned_at);

CREATE TABLE ad_scans (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	term TEXT NOT NULL,
	country TEXT NOT NULL,
	device TEXT NOT NULL,
	scanned_at INTEGER NOT NULL,
	cards TEXT NOT NULL
);
CREATE INDEX ad_scans_term ON ad_scans (term, country, scanned_at);

CREATE TABLE ad_observations (
	term TEXT NOT NULL,
	country TEXT NOT NULL,
	app_id INTEGER NOT NULL,
	position INTEGER NOT NULL,
	scanned_at INTEGER NOT NULL
);
CREATE INDEX ad_observations_term ON ad_observations (term, country, scanned_at);
CREATE INDEX ad_observations_app ON ad_observations (app_id, country, scanned_at);

CREATE TABLE store_apps (
	country TEXT NOT NULL,
	name TEXT NOT NULL,
	app_id INTEGER NOT NULL,
	developer TEXT NOT NULL,
	icon TEXT NOT NULL,
	PRIMARY KEY (country, name)
);
CREATE INDEX store_apps_id ON store_apps (app_id);
