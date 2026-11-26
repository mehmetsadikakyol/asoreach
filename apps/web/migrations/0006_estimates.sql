CREATE TABLE chart_ranks (
	country TEXT NOT NULL,
	date TEXT NOT NULL,
	chart TEXT NOT NULL,
	genre INTEGER NOT NULL,
	rank INTEGER NOT NULL,
	app_id INTEGER NOT NULL,
	PRIMARY KEY (country, date, chart, genre, rank)
);
CREATE INDEX chart_ranks_app ON chart_ranks (app_id, country, date);

CREATE TABLE app_ratings (
	country TEXT NOT NULL,
	app_id INTEGER NOT NULL,
	date TEXT NOT NULL,
	rating_count INTEGER NOT NULL,
	rating REAL NOT NULL,
	PRIMARY KEY (country, app_id, date)
);
