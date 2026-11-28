import { MARKETS, normalizeTerm, type Market } from "@asoreach/shared";
import { officialPopularity, type Week } from "./appleAdsApi";
import { AppleAdsSessionExpired, keywordPopularity } from "./crawler";
import { daysAgo } from "./ratings";
import { readStatus, saveStatus } from "./status";

const ADS_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const OFFICIAL_STALE_MS = 10 * 24 * 60 * 60 * 1000;
const REFRESH_LIMIT = 500;
const BATCH_SIZE = 100;
const POOL_INSERT_BATCH = 1000;
const POOL_WEEK_KEY = "keyword_pool_week";
const OFFICIAL_MARKETS = MARKETS.filter((market) => market !== "ru");

type PoolRow = { term: string; popularity: number | null; source: "official" | "ads" | null; fetched_at: number | null };

const isFresh = (row: PoolRow) =>
	row.popularity !== null && Date.now() - row.fetched_at! < (row.source === "official" ? OFFICIAL_STALE_MS : ADS_STALE_MS);

async function setSessionStatus(env: Env, value: "ok" | "expired", detail = "") {
	await saveStatus(env, "apple_ads_session", detail ? `${value}: ${detail}` : value);
}

async function fetchAndStore(env: Env, terms: string[], country: Market) {
	try {
		const values = await keywordPopularity(env, terms, country);
		const now = Date.now();
		const rows = Object.entries(values);
		if (rows.length)
			await env.DB.batch(
				rows.map(([term, popularity]) =>
					env.DB.prepare(
						`INSERT INTO keyword_pool (country, term, popularity, source, fetched_at, origin, added_at) VALUES (?1, ?2, ?3, 'ads', ?4, 'cache', ?4)
						ON CONFLICT (country, term) DO UPDATE SET popularity = excluded.popularity, source = 'ads', fetched_at = excluded.fetched_at`,
					).bind(country, term, popularity, now),
				),
			);
		await setSessionStatus(env, "ok");
		return values;
	} catch (err) {
		if (!(err instanceof AppleAdsSessionExpired)) {
			console.error(`popularity ${country}: ${(err as Error).message}`);
			return {};
		}
		console.error("Apple Ads session expired", err.message);
		await setSessionStatus(env, "expired", err.message);
		return {};
	}
}

export async function getPopularity(env: Env, terms: string[], country: Market): Promise<Record<string, number>> {
	const { results } = await env.DB.prepare(
		"SELECT term, popularity, source, fetched_at FROM keyword_pool WHERE country = ? AND term IN (SELECT value FROM json_each(?))",
	)
		.bind(country, JSON.stringify(terms))
		.all<PoolRow>();
	const known = Object.fromEntries(results.filter((r) => r.popularity !== null).map((r) => [r.term, r.popularity!]));
	const stale = terms.filter((term) => !results.some((r) => r.term === term && isFresh(r)));
	return stale.length ? { ...known, ...(await fetchAndStore(env, stale, country)) } : known;
}

export const addToPool = (env: Env, country: Market, term: string) =>
	env.DB.prepare(
		`INSERT INTO keyword_pool (country, term, origin, added_at) VALUES (?, ?, 'user', ?)
		ON CONFLICT (country, term) DO UPDATE SET origin = 'user' WHERE keyword_pool.origin = 'cache'`,
	)
		.bind(country, term, Date.now())
		.run();

export async function refreshStalePopularity(env: Env) {
	const { results } = await env.DB.prepare(
		`SELECT term, country FROM keyword_pool
		WHERE origin = 'user' AND (popularity IS NULL OR (source = 'ads' AND fetched_at < ?1) OR (source = 'official' AND fetched_at < ?2))
		LIMIT ?3`,
	)
		.bind(Date.now() - ADS_STALE_MS, Date.now() - OFFICIAL_STALE_MS, REFRESH_LIMIT)
		.all<{ term: string; country: Market }>();

	const byCountry = new Map<Market, string[]>();
	for (const { term, country } of results) byCountry.set(country, [...(byCountry.get(country) ?? []), term]);
	if (byCountry.size === 0) byCountry.set("us", ["video editor"]);
	for (const [country, terms] of byCountry)
		for (let i = 0; i < terms.length; i += BATCH_SIZE) await fetchAndStore(env, terms.slice(i, i + BATCH_SIZE), country);
}

const latestWeek = (): Week => {
	const weekday = new Date().getUTCDay();
	return { start: daysAgo(weekday + 7), end: daysAgo(weekday + 1) };
};

export async function ingestOfficialPool(env: Env) {
	const week = latestWeek();
	if ((await readStatus(env, POOL_WEEK_KEY)) === week.start) return;
	let ingested = 0;
	for (const country of OFFICIAL_MARKETS) {
		const rows = await officialPopularity(env, country, week);
		const now = Date.now();
		for (let i = 0; i < rows.length; i += POOL_INSERT_BATCH) {
			await env.DB.prepare(
				`INSERT INTO keyword_pool (country, term, popularity, source, fetched_at, official_week, origin, added_at)
				SELECT ?1, value ->> 0, value ->> 1, 'official', ?2, ?3, 'official', ?2 FROM json_each(?4) WHERE true
				ON CONFLICT (country, term) DO UPDATE SET popularity = excluded.popularity, source = 'official', fetched_at = excluded.fetched_at,
					official_week = excluded.official_week, origin = CASE WHEN keyword_pool.origin = 'cache' THEN 'official' ELSE keyword_pool.origin END`,
			)
				.bind(country, now, week.start, JSON.stringify(rows.slice(i, i + POOL_INSERT_BATCH).map((r) => [normalizeTerm(r.searchTerm), r.searchPopularity1to100])))
				.run();
		}
		ingested += rows.length;
	}
	if (ingested) await saveStatus(env, POOL_WEEK_KEY, week.start);
}
