import type { Country } from "@asoreach/shared";
import { AppleAdsSessionExpired, keywordPopularity } from "./crawler";

const STALE_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_LIMIT = 500;
const BATCH_SIZE = 100;

async function setSessionStatus(env: Env, value: "ok" | "expired", detail = "") {
	await env.DB.prepare(
		`INSERT INTO system_status (key, value, updated_at) VALUES ('apple_ads_session', ?, ?)
		ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
	)
		.bind(detail ? `${value}: ${detail}` : value, Date.now())
		.run();
}

async function fetchAndStore(env: Env, terms: string[], country: Country) {
	try {
		const values = await keywordPopularity(env, terms, country);
		const now = Date.now();
		const rows = Object.entries(values);
		if (rows.length)
			await env.DB.batch(
				rows.map(([term, popularity]) =>
					env.DB.prepare(
						`INSERT INTO keyword_popularity (term, country, popularity, fetched_at) VALUES (?, ?, ?, ?)
						ON CONFLICT (term, country) DO UPDATE SET popularity = excluded.popularity, fetched_at = excluded.fetched_at`,
					).bind(term, country, popularity, now),
				),
			);
		await setSessionStatus(env, "ok");
		return values;
	} catch (err) {
		if (!(err instanceof AppleAdsSessionExpired)) throw err;
		console.error("Apple Ads session expired", err.message);
		await setSessionStatus(env, "expired", err.message);
		return {};
	}
}

export async function getPopularity(env: Env, terms: string[], country: Country): Promise<Record<string, number>> {
	const { results } = await env.DB.prepare(
		`SELECT term, popularity, fetched_at FROM keyword_popularity WHERE country = ? AND term IN (${terms.map(() => "?").join(",")})`,
	)
		.bind(country, ...terms)
		.all<{ term: string; popularity: number; fetched_at: number }>();
	const known = Object.fromEntries(results.map((r) => [r.term, r.popularity]));
	const stale = terms.filter((term) => !results.some((r) => r.term === term && Date.now() - r.fetched_at < STALE_MS));
	return stale.length ? { ...known, ...(await fetchAndStore(env, stale, country)) } : known;
}

export async function refreshStalePopularity(env: Env) {
	const { results } = await env.DB.prepare(
		`SELECT term, country FROM (
			SELECT term, country FROM keyword_popularity WHERE fetched_at < ?1
			UNION SELECT k.term, k.country FROM keywords k
				LEFT JOIN keyword_popularity p ON p.term = k.term AND p.country = k.country WHERE p.term IS NULL
		) LIMIT ?2`,
	)
		.bind(Date.now() - STALE_MS, REFRESH_LIMIT)
		.all<{ term: string; country: Country }>();

	const byCountry = new Map<Country, string[]>();
	for (const { term, country } of results) byCountry.set(country, [...(byCountry.get(country) ?? []), term]);
	if (byCountry.size === 0) byCountry.set("us", ["video editor"]);
	for (const [country, terms] of byCountry)
		for (let i = 0; i < terms.length; i += BATCH_SIZE) await fetchAndStore(env, terms.slice(i, i + BATCH_SIZE), country);
}
