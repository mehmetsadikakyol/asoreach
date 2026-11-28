import {
	ALL_APPS_GENRE,
	GENRES,
	MARKETS,
	type AppEstimates,
	type Chart,
	type ChartRank,
	type ChartStanding,
	type Estimate,
	type Market,
} from "@asoreach/shared";
import { Hono } from "hono";
import { topChartsJson } from "./crawler";
import { saveStatus } from "./status";
import { daysAgo, dailyRates, ratingGains, recentRatings, RATINGS_WINDOW_DAYS, snapshotRatings, type RatingRow } from "./ratings";

const CURVES: Record<Chart, { a: number; b: number; categoryB: number }> = {
	free: { a: 200_000, b: 0.6, categoryB: 0.6 },
	paid: { a: 6_000, b: 0.7, categoryB: 0.7 },
	grossing: { a: 4_500_000, b: 0.9, categoryB: 1.3 },
};

const MARKET_SIZE: Record<Market, { downloads: number; revenue: number }> = {
	us: { downloads: 1, revenue: 1 },
	cn: { downloads: 1.6, revenue: 0.8 },
	jp: { downloads: 0.35, revenue: 0.45 },
	gb: { downloads: 0.22, revenue: 0.12 },
	de: { downloads: 0.17, revenue: 0.1 },
	kr: { downloads: 0.1, revenue: 0.12 },
	fr: { downloads: 0.16, revenue: 0.07 },
	ca: { downloads: 0.13, revenue: 0.08 },
	au: { downloads: 0.09, revenue: 0.07 },
	tw: { downloads: 0.06, revenue: 0.06 },
	br: { downloads: 0.07, revenue: 0.04 },
	in: { downloads: 0.12, revenue: 0.03 },
	it: { downloads: 0.12, revenue: 0.04 },
	es: { downloads: 0.1, revenue: 0.035 },
	mx: { downloads: 0.08, revenue: 0.03 },
	tr: { downloads: 0.05, revenue: 0.02 },
	id: { downloads: 0.05, revenue: 0.015 },
	sa: { downloads: 0.07, revenue: 0.04 },
	nl: { downloads: 0.05, revenue: 0.03 },
	hk: { downloads: 0.04, revenue: 0.04 },
	ru: { downloads: 0.15, revenue: 0.02 },
};

const RATINGS_MARKET: Market = "us";
const CHART_DEPTH = 200;
const HISTORY_DAYS = 400;
const FOREIGN_HISTORY_DAYS = 35;
const MISSING_MARKETS_PER_RUN = 4;
const DOWNLOADS_PER_RATING_KEY = "downloads_per_rating";
const REVENUE_PER_DOWNLOAD_KEY = "revenue_per_download";
const REVENUE_PER_DOWNLOAD_HIGH_KEY = "revenue_per_download_high";
const NON_CHARTING_RPD_QUANTILE = 0.1;
const CHARTING_RPD_QUANTILE = 0.8;

type ScaledRank = ChartRank & { scale: number };

const baseScale = (country: Market, chart: Chart) =>
	CURVES[chart].a * (chart === "grossing" ? MARKET_SIZE[country].revenue : MARKET_SIZE[country].downloads);
const exponent = (chart: Chart, genre: number) => (genre === ALL_APPS_GENRE ? CURVES[chart].b : CURVES[chart].categoryB);
const valueAt = (scale: number, chart: Chart, genre: number, rank: number) => scale * rank ** -exponent(chart, genre);

const quantile = (values: number[], q: number) => values.toSorted((a, b) => a - b)[Math.floor(values.length * q)];
const median = (values: number[]) => quantile(values, 0.5);

async function ingestMarket(env: Env, country: Market, date: string) {
	await env.DB.prepare(
		`INSERT OR REPLACE INTO chart_ranks (country, date, chart, genre, rank, app_id)
		SELECT ?1, ?2, value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?3) WHERE ?1 = ?4 OR value ->> 0 != 'paid'`,
	)
		.bind(country, date, await topChartsJson(env, country), RATINGS_MARKET)
		.run();

	const { results: rows } = await env.DB.prepare("SELECT chart, genre, rank, app_id FROM chart_ranks WHERE country = ? AND date = ?")
		.bind(country, date)
		.all<{ chart: Chart; genre: number; rank: number; app_id: number }>();
	const overall = new Map(rows.filter((r) => r.genre === ALL_APPS_GENRE).map((r) => [`${r.chart}:${r.app_id}`, r.rank]));
	const implied = new Map<string, number[]>();
	for (const { chart, genre, rank, app_id } of rows) {
		const key = `${chart}:${genre}`;
		const overallRank = overall.get(`${chart}:${app_id}`);
		if (!implied.has(key)) implied.set(key, []);
		if (genre !== ALL_APPS_GENRE && overallRank) implied.get(key)!.push(valueAt(baseScale(country, chart), chart, ALL_APPS_GENRE, overallRank) * rank ** exponent(chart, genre));
	}
	const scales = [...implied].map(([key, values]) => {
		const [chart, genre] = key.split(":") as [Chart, string];
		const base = baseScale(country, chart);
		return [chart, Number(genre), Number(genre) === ALL_APPS_GENRE ? base : values.length ? median(values) : valueAt(base, chart, ALL_APPS_GENRE, CHART_DEPTH)];
	});
	await env.DB.prepare(
		`INSERT OR REPLACE INTO chart_scales (country, date, chart, genre, scale)
		SELECT ?1, ?2, value ->> 0, value ->> 1, value ->> 2 FROM json_each(?3)`,
	)
		.bind(country, date, JSON.stringify(scales))
		.run();
}

const scaledRanks = (env: Env, date: string, appIds: number[]) =>
	env.DB.prepare(
		`SELECT r.app_id AS appId, r.country, r.chart, r.genre, r.rank, s.scale FROM chart_ranks r INDEXED BY chart_ranks_app
		CROSS JOIN chart_scales s ON s.date = r.date AND s.chart = r.chart AND s.genre = r.genre AND s.country = r.country
		WHERE r.date = ?1 AND r.app_id IN (SELECT value FROM json_each(?2))
		ORDER BY r.rank, r.genre`,
	)
		.bind(date, JSON.stringify(appIds))
		.all<ScaledRank & { appId: number }>();

function sumOverMarkets(ranks: ScaledRank[], charts: Chart[]): Estimate | null {
	const best = new Map<Market, number>();
	for (const rank of ranks.filter((r) => charts.includes(r.chart))) {
		best.set(rank.country, Math.max(best.get(rank.country) ?? 0, valueAt(rank.scale, rank.chart, rank.genre, rank.rank)));
	}
	return best.size ? { daily: [...best.values()].reduce((a, b) => a + b, 0), basis: "chart", countries: best.size } : null;
}

async function storeRevenuePerDownload(env: Env, date: string) {
	const [ranks, scales] = await env.DB.batch<{ chart: Chart; genre: number; rank: number; app_id: number; scale: number }>([
		env.DB.prepare("SELECT chart, genre, rank, app_id FROM chart_ranks WHERE country = ? AND date = ? AND chart IN ('free', 'grossing')").bind(
			RATINGS_MARKET,
			date,
		),
		env.DB.prepare("SELECT chart, genre, scale FROM chart_scales WHERE date = ? AND country = ?").bind(date, RATINGS_MARKET),
	]);
	const scale = new Map(scales.results.map((s) => [`${s.chart}:${s.genre}`, s.scale]));
	const grossing = new Map(
		ranks.results.filter((r) => r.chart === "grossing").map((r) => [`${r.genre}:${r.app_id}`, valueAt(scale.get(`grossing:${r.genre}`)!, "grossing", r.genre, r.rank)]),
	);
	const byGenre = new Map<number, number[]>();
	for (const r of ranks.results.filter((r) => r.chart === "free")) {
		const revenue = grossing.get(`${r.genre}:${r.app_id}`);
		if (revenue) byGenre.set(r.genre, [...(byGenre.get(r.genre) ?? []), revenue / valueAt(scale.get(`free:${r.genre}`)!, "free", r.genre, r.rank)]);
	}
	const byQuantile = (q: number) => JSON.stringify(Object.fromEntries([...byGenre].map(([genre, ratios]) => [genre, quantile(ratios, q)])));
	await saveStatus(env, REVENUE_PER_DOWNLOAD_KEY, byQuantile(NON_CHARTING_RPD_QUANTILE));
	await saveStatus(env, REVENUE_PER_DOWNLOAD_HIGH_KEY, byQuantile(CHARTING_RPD_QUANTILE));
}

async function storeDownloadsPerRating(env: Env, top: { app_id: number; rank: number }[]) {
	const { results } = await env.DB.prepare(
		`SELECT country, app_id, date, rating_count, rating FROM app_ratings
		WHERE country = ?1 AND date >= ?2 AND app_id IN (SELECT value FROM json_each(?3))`,
	)
		.bind(RATINGS_MARKET, daysAgo(RATINGS_WINDOW_DAYS), JSON.stringify(top.map((r) => r.app_id)))
		.all<RatingRow>();
	const rates = dailyRates(ratingGains(results), (gain) => gain.app_id);
	const ratios = top.flatMap((r) => {
		const rate = rates.get(r.app_id);
		return rate ? [valueAt(baseScale(RATINGS_MARKET, "free"), "free", ALL_APPS_GENRE, r.rank) / rate] : [];
	});
	if (ratios.length) await saveStatus(env, DOWNLOADS_PER_RATING_KEY, String(median(ratios)));
}

export async function ingestCharts(env: Env) {
	const date = daysAgo(0);
	for (const country of MARKETS) await ingestMarket(env, country, date).catch((err: Error) => console.error(`charts ${country}: ${err.message}`));
	const { results: top } = await env.DB.prepare("SELECT app_id, rank FROM chart_ranks WHERE country = ? AND date = ? AND chart = 'free' AND genre = ?")
		.bind(RATINGS_MARKET, date, ALL_APPS_GENRE)
		.all<{ app_id: number; rank: number }>();
	await snapshotRatings(env, date, top.map((r) => r.app_id));
	await storeDownloadsPerRating(env, top);
	await storeRevenuePerDownload(env, date);
	await env.DB.batch([
		...MARKETS.map((country) =>
			env.DB.prepare("DELETE FROM chart_ranks WHERE country = ? AND date < ?").bind(
				country,
				daysAgo(country === RATINGS_MARKET ? HISTORY_DAYS : FOREIGN_HISTORY_DAYS),
			),
		),
		env.DB.prepare("DELETE FROM chart_scales WHERE date < ?").bind(daysAgo(HISTORY_DAYS)),
		env.DB.prepare("DELETE FROM app_ratings WHERE date < ?").bind(daysAgo(HISTORY_DAYS)),
	]);
}

export async function fillMissingMarkets(env: Env) {
	const date = daysAgo(0);
	const { results } = await env.DB.prepare("SELECT DISTINCT country FROM chart_scales WHERE date = ?").bind(date).all<{ country: Market }>();
	const done = new Set(results.map((r) => r.country));
	if (!done.has(RATINGS_MARKET)) return;
	for (const country of MARKETS.filter((m) => !done.has(m)).slice(0, MISSING_MARKETS_PER_RUN)) {
		await ingestMarket(env, country, date).catch((err: Error) => console.error(`charts ${country}: ${err.message}`));
	}
}

export async function chartStandings(env: Env, country: Market, ids: number[]) {
	const { results } = await env.DB.prepare(
		`SELECT app_id, MIN(CASE WHEN genre = ?2 THEN rank END) AS overall, MIN(CASE WHEN genre != ?2 THEN rank END) AS category
		FROM chart_ranks INDEXED BY chart_ranks_app
		WHERE country = ?1 AND date = (SELECT MAX(date) FROM chart_scales) AND chart IN ('free', 'paid')
			AND app_id IN (SELECT value FROM json_each(?3))
		GROUP BY app_id`,
	)
		.bind(country, ALL_APPS_GENRE, JSON.stringify(ids))
		.all<ChartStanding & { app_id: number }>();
	return Object.fromEntries(results.map(({ app_id, ...standing }) => [app_id, standing]));
}

async function belowDownloadCharts(env: Env, date: string, appId: number, genre: number, revenue: Estimate | null): Promise<Estimate | null> {
	const [ratings, scales, status] = await Promise.all([
		recentRatings(env, appId),
		env.DB.prepare("SELECT scale FROM chart_scales WHERE date = ? AND chart = 'free' AND genre = ?").bind(date, genre).all<{ scale: number }>(),
		env.DB.prepare("SELECT key, value FROM system_status WHERE key IN (?, ?)")
			.bind(DOWNLOADS_PER_RATING_KEY, REVENUE_PER_DOWNLOAD_HIGH_KEY)
			.all<{ key: string; value: string }>(),
	]);
	const settings = new Map(status.results.map((r) => [r.key, r.value]));
	const rates = dailyRates(ratingGains(ratings.results), (gain) => gain.country);
	const perRating = Number(settings.get(DOWNLOADS_PER_RATING_KEY));
	const perDownload = settings.has(REVENUE_PER_DOWNLOAD_HIGH_KEY) ? (JSON.parse(settings.get(REVENUE_PER_DOWNLOAD_HIGH_KEY)!) as Record<number, number>) : {};
	const rate = perDownload[genre] ?? perDownload[ALL_APPS_GENRE];
	const candidates: Estimate[] = [
		...(rates.size && perRating ? [{ daily: [...rates.values()].reduce((a, b) => a + b, 0) * perRating, basis: "ratings" as const, countries: rates.size }] : []),
		...(revenue && rate ? [{ daily: revenue.daily / rate, basis: "revenue" as const, countries: revenue.countries }] : []),
	];
	const best = candidates.toSorted((a, b) => b.daily - a.daily)[0];
	const ceiling = scales.results.reduce((sum, r) => sum + valueAt(r.scale, "free", genre, CHART_DEPTH), 0);
	return best ? { ...best, daily: scales.results.length ? Math.min(best.daily, ceiling) : best.daily } : null;
}

async function belowGrossingCharts(env: Env, date: string, genre: number, downloads: Estimate | null): Promise<Estimate | null> {
	if (!GENRES[genre]) return null;
	if (!downloads) return { daily: 0, basis: "below-chart", countries: MARKETS.length };
	const [scales, status] = await env.DB.batch<{ scale: number; value: string }>([
		env.DB.prepare("SELECT scale FROM chart_scales WHERE date = ? AND chart = 'grossing' AND genre = ?").bind(date, genre),
		env.DB.prepare("SELECT value FROM system_status WHERE key = ?").bind(REVENUE_PER_DOWNLOAD_KEY),
	]);
	const ceiling = scales.results.reduce((sum, r) => sum + valueAt(r.scale, "grossing", genre, CHART_DEPTH), 0);
	const perDownload = status.results[0] && (JSON.parse(status.results[0].value) as Record<number, number>);
	const rate = perDownload && (perDownload[genre] ?? perDownload[ALL_APPS_GENRE]);
	return rate ? { daily: Math.min(downloads.daily * rate, ceiling), basis: "downloads", countries: downloads.countries } : null;
}

export async function appEstimates(env: Env, appId: number, genre: number): Promise<AppEstimates> {
	const latest = await env.DB.prepare("SELECT MAX(date) AS date FROM chart_scales").first<{ date: string | null }>();
	const date = latest?.date ?? null;
	if (!date) return { date, ranks: [], downloads: null, revenue: null };

	const { results } = await scaledRanks(env, date, [appId]);
	const grossing = sumOverMarkets(results, ["grossing"]);
	const downloads = sumOverMarkets(results, ["free", "paid"]) ?? (await belowDownloadCharts(env, date, appId, genre, grossing));
	const revenue = grossing ?? (await belowGrossingCharts(env, date, genre, downloads));
	return { date, ranks: results.map(({ country, chart, genre, rank }) => ({ country, chart, genre, rank })), downloads, revenue };
}

const estimates = new Hono<{ Bindings: Env }>();

estimates.get("/api/estimates/:id", async (c) => {
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id)) return c.json({ error: "invalid app" }, 400);
	return c.json(await appEstimates(c.env, id, Number(c.req.query("genre"))));
});

estimates.post("/api/agent/charts", async (c) => {
	if (c.req.header("x-agent-secret") !== c.env.AGENT_SECRET) return c.json({ error: "unauthorized" }, 401);
	await ingestCharts(c.env);
	return c.json({ ok: true });
});

export default estimates;
