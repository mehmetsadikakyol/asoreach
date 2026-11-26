CREATE TABLE chart_scales (
	country TEXT NOT NULL,
	date TEXT NOT NULL,
	chart TEXT NOT NULL,
	genre INTEGER NOT NULL,
	scale REAL NOT NULL,
	PRIMARY KEY (date, chart, genre, country)
);
