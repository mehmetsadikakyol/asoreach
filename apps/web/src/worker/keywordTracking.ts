import {
	AD_TRACKING_COUNTRIES,
	isMarket,
	MAX_SEARCH_RANK,
	normalizeTerm,
	RANK_HISTORY_RANGES,
	type KeywordTracking,
	type Market,
	type RankPoint,
	type TrackedKeyword,
} from "@asoreach/shared";
import { Hono, type Context } from "hono";
import type { AuthEnv } from "./auth";
import { searchBatch } from "./crawler";
import { addToPool, getPopularity } from "./popularity";
import { daysAgo } from "./ratings";

const SCAN_LIMIT = 300;
const SCAN_BATCH = 50;
const AUTO_WINDOW_DAYS = 8;
const DISCOVERY_DAYS = 7;
const CHANGE_DAYS = 7;
const HISTORY_DAYS = 30;
const SCAN_HISTORY_DAYS = 35;
const RANK_HISTORY_DAYS = 400;
const MAX_ADDED = 200;
const DAY_MS = 86_400_000;

const shiftDate = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

async function recordScans(env: Env, country: Market, date: string, found: Record<string, number[] | null>) {
	const { results } = await env.DB.prepare("SELECT DISTINCT app_id FROM tracked_apps").all<{ app_id: number }>();
	const tracked = new Set(results.map((r) => r.app_id));
	const scanned = Object.entries(found).flatMap(([term, ids]) => (ids ? [{ term, ids: ids.slice(0, MAX_SEARCH_RANK) }] : []));
	const ranks = scanned.flatMap(({ term, ids }) => ids.flatMap((id, i) => (tracked.has(id) ? [[id, term, i + 1]] : [])));
	await env.DB.batch([
		env.DB.prepare(
			"INSERT OR REPLACE INTO keyword_scans (country, date, term, results) SELECT ?1, ?2, value ->> 0, value ->> 1 FROM json_each(?3)",
		).bind(country, date, JSON.stringify(scanned.map(({ term, ids }) => [term, ids.length]))),
		env.DB.prepare(
			"INSERT OR REPLACE INTO keyword_ranks (country, app_id, term, date, rank) SELECT ?1, value ->> 0, value ->> 1, ?2, value ->> 2 FROM json_each(?3)",
		).bind(country, date, JSON.stringify(ranks)),
	]);
}

export async function scanKeywordRanks(env: Env) {
	const date = daysAgo(0);
	const { results } = await env.DB.prepare(
		`WITH markets AS (SELECT country FROM tracked_apps UNION SELECT country FROM tracked_keywords),
		wanted AS (
			SELECT country, term, 0 AS priority FROM tracked_keywords
			UNION ALL SELECT country, term, 1 FROM keyword_ranks WHERE date >= ?2
			UNION ALL SELECT p.country, p.term, 2 FROM keyword_pool p JOIN markets m ON m.country = p.country
				WHERE p.origin != 'cache' AND NOT EXISTS (SELECT 1 FROM keyword_scans s WHERE s.country = p.country AND s.term = p.term AND s.date >= ?3)
		)
		SELECT w.country, w.term FROM wanted w
		LEFT JOIN keyword_pool p ON p.country = w.country AND p.term = w.term
		WHERE w.country IN (SELECT country FROM markets)
			AND NOT EXISTS (SELECT 1 FROM keyword_scans s WHERE s.country = w.country AND s.date = ?1 AND s.term = w.term)
		GROUP BY w.country, w.term
		ORDER BY MIN(w.priority), p.popularity DESC
		LIMIT ?4`,
	)
		.bind(date, daysAgo(AUTO_WINDOW_DAYS), daysAgo(DISCOVERY_DAYS), SCAN_LIMIT)
		.all<{ country: Market; term: string }>();
	const byCountry = new Map<Market, string[]>();
	for (const { country, term } of results) byCountry.set(country, [...(byCountry.get(country) ?? []), term]);
	for (const [country, terms] of byCountry)
		for (let i = 0; i < terms.length; i += SCAN_BATCH) {
			const batch = terms.slice(i, i + SCAN_BATCH);
			await searchBatch(env, batch, country)
				.then((found) => recordScans(env, country, date, found))
				.catch((err: Error) => console.error(`keyword scan ${country}: ${err.message}`));
		}
}

export const pruneKeywordHistory = (env: Env) =>
	env.DB.batch([
		env.DB.prepare("DELETE FROM keyword_scans WHERE date < ?").bind(daysAgo(SCAN_HISTORY_DAYS)),
		env.DB.prepare("DELETE FROM keyword_ranks WHERE date < ?").bind(daysAgo(RANK_HISTORY_DAYS)),
	]);

async function trackedApp(c: Context<AuthEnv>) {
	const country = c.req.param("country") ?? "";
	const appId = Number(c.req.param("id"));
	if (!isMarket(country) || !Number.isInteger(appId)) return null;
	const row = await c.env.DB.prepare("SELECT 1 FROM tracked_apps WHERE user_id = ? AND app_id = ?")
		.bind(c.get("user").id, appId)
		.first();
	return row ? { country, appId } : null;
}

const keywordTracking = new Hono<AuthEnv>();

keywordTracking.get("/api/keyword-tracking/:country/:id", async (c) => {
	const app = await trackedApp(c);
	if (!app) return c.json({ error: "track this app first" }, 404);
	const [added, ranks, pool] = await c.env.DB.batch<{ term: string; date: string; rank: number; n: number }>([
		c.env.DB.prepare("SELECT term FROM tracked_keywords WHERE user_id = ? AND country = ? AND app_id = ?").bind(c.get("user").id, app.country, app.appId),
		c.env.DB.prepare("SELECT term, date, rank FROM keyword_ranks WHERE country = ? AND app_id = ? AND date >= ?").bind(
			app.country,
			app.appId,
			daysAgo(HISTORY_DAYS),
		),
		c.env.DB.prepare("SELECT COUNT(*) AS n FROM keyword_pool WHERE country = ? AND origin != 'cache'").bind(app.country),
	]);
	const addedTerms = new Set(added.results.map((r) => r.term));
	const autoSince = daysAgo(AUTO_WINDOW_DAYS);
	const rankedTerms = new Set(ranks.results.filter((r) => r.date >= autoSince).map((r) => r.term));
	const terms = [...new Set([...addedTerms, ...rankedTerms])];
	const [scans, pooled] = await c.env.DB.batch<{ term: string; date: string; popularity: number | null; official_week: string | null }>([
		c.env.DB.prepare(
			"SELECT term, MAX(date) AS date FROM keyword_scans WHERE country = ? AND date >= ? AND term IN (SELECT value FROM json_each(?)) GROUP BY term",
		).bind(app.country, autoSince, JSON.stringify(terms)),
		c.env.DB.prepare("SELECT term, popularity, official_week FROM keyword_pool WHERE country = ? AND term IN (SELECT value FROM json_each(?))").bind(
			app.country,
			JSON.stringify(terms),
		),
	]);
	const lastScan = new Map(scans.results.map((r) => [r.term, r.date]));
	const poolRow = new Map(pooled.results.map((r) => [r.term, r]));
	const history = new Map<string, Map<string, number>>();
	for (const r of ranks.results) history.set(r.term, (history.get(r.term) ?? new Map<string, number>()).set(r.date, r.rank));

	const keywords = terms.map((term): TrackedKeyword => {
		const scannedAt = lastScan.get(term) ?? null;
		const ranked = history.get(term);
		const rank = scannedAt ? (ranked?.get(scannedAt) ?? null) : null;
		const previous = scannedAt ? (ranked?.get(shiftDate(scannedAt, -CHANGE_DAYS)) ?? null) : null;
		return {
			term,
			popularity: poolRow.get(term)?.popularity ?? null,
			rank,
			change: rank && previous ? previous - rank : null,
			best: ranked ? Math.min(...ranked.values()) : null,
			scannedAt,
			added: addedTerms.has(term),
			pool: rankedTerms.has(term) && Boolean(poolRow.get(term)?.official_week),
		};
	});
	return c.json<KeywordTracking>({
		poolSize: pool.results[0].n,
		keywords: keywords.toSorted((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || (b.popularity ?? 0) - (a.popularity ?? 0)),
	});
});

keywordTracking.get("/api/keyword-tracking/:country/:id/history", async (c) => {
	const app = await trackedApp(c);
	if (!app) return c.json({ error: "track this app first" }, 404);
	const days = Number(c.req.query("days"));
	if (!RANK_HISTORY_RANGES.includes(days)) return c.json({ error: "unsupported range" }, 400);
	const term = c.req.query("term") ?? "";
	const since = daysAgo(days);
	const [ranks, scans] = await c.env.DB.batch<{ date: string; rank: number }>([
		c.env.DB.prepare("SELECT date, rank FROM keyword_ranks WHERE country = ? AND app_id = ? AND term = ? AND date >= ?").bind(
			app.country,
			app.appId,
			term,
			since,
		),
		c.env.DB.prepare("SELECT date FROM keyword_scans WHERE country = ? AND term = ? AND date >= ?").bind(app.country, term, since),
	]);
	const rankOn = new Map(ranks.results.map((r) => [r.date, r.rank]));
	const dates = [...new Set([...scans.results, ...ranks.results].map((r) => r.date))].sort();
	return c.json<RankPoint[]>(dates.map((date) => ({ date, rank: rankOn.get(date) ?? null })));
});

keywordTracking.post("/api/keyword-tracking/:country/:id", async (c) => {
	const app = await trackedApp(c);
	if (!app) return c.json({ error: "track this app first" }, 404);
	const { term: raw } = await c.req.json<{ term?: string }>();
	const term = normalizeTerm(raw ?? "");
	if (!term || term.length > 100) return c.json({ error: "enter a keyword" }, 400);
	const userId = c.get("user").id;
	const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM tracked_keywords WHERE user_id = ? AND country = ? AND app_id = ?")
		.bind(userId, app.country, app.appId)
		.first<{ n: number }>();
	if (count!.n >= MAX_ADDED) return c.json({ error: `You can add up to ${MAX_ADDED} keywords per app.` }, 400);
	await c.env.DB.prepare("INSERT OR IGNORE INTO tracked_keywords (user_id, country, app_id, term, created_at) VALUES (?, ?, ?, ?, ?)")
		.bind(userId, app.country, app.appId, term, Date.now())
		.run();
	await addToPool(c.env, app.country, term);
	if (AD_TRACKING_COUNTRIES.includes(app.country))
		await c.env.DB.prepare(
			`INSERT INTO ad_keywords (term, country, created_at, last_viewed_at, requested_at) VALUES (?1, ?2, ?3, ?3, ?3)
			ON CONFLICT (term, country) DO UPDATE SET last_viewed_at = excluded.last_viewed_at`,
		)
			.bind(term, app.country, Date.now())
			.run();
	await Promise.all([
		getPopularity(c.env, [term], app.country),
		searchBatch(c.env, [term], app.country).then((found) => recordScans(c.env, app.country, daysAgo(0), found)),
	]);
	return c.json({ ok: true });
});

keywordTracking.delete("/api/keyword-tracking/:country/:id/:term", async (c) => {
	const app = await trackedApp(c);
	if (!app) return c.json({ error: "track this app first" }, 404);
	await c.env.DB.prepare("DELETE FROM tracked_keywords WHERE user_id = ? AND country = ? AND app_id = ? AND term = ?")
		.bind(c.get("user").id, app.country, app.appId, c.req.param("term"))
		.run();
	return c.json({ ok: true });
});

export default keywordTracking;
