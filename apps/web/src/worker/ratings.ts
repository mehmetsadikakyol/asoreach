import { MARKETS, type AppRatings, type CountryRatings, type Market } from "@asoreach/shared";
import { Hono } from "hono";
import { ratingsJson } from "./crawler";

export const RATINGS_WINDOW_DAYS = 30;
const WEEK_DAYS = 7;
const RATINGS_BATCH = 1000;
const DAY_MS = 86_400_000;

export type RatingRow = { country: Market; app_id: number; date: string; rating_count: number; rating: number };
type RatingGain = RatingRow & { added: number; days: number };

export const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);

export function ratingGains(rows: RatingRow[]): RatingGain[] {
	const previous = new Map<string, RatingRow>();
	return rows
		.toSorted((a, b) => a.date.localeCompare(b.date))
		.flatMap((row) => {
			const key = `${row.country}:${row.app_id}`;
			const last = previous.get(key);
			previous.set(key, row);
			return last ? [{ ...row, added: Math.max(0, row.rating_count - last.rating_count), days: (Date.parse(row.date) - Date.parse(last.date)) / DAY_MS }] : [];
		});
}

export function dailyRates(gains: RatingGain[], keyOf: (gain: RatingGain) => string | number) {
	const totals = new Map<string | number, { added: number; days: number }>();
	for (const gain of gains) {
		const total = totals.get(keyOf(gain)) ?? { added: 0, days: 0 };
		totals.set(keyOf(gain), { added: total.added + gain.added, days: total.days + gain.days });
	}
	return new Map([...totals].map(([key, { added, days }]) => [key, added / days]));
}

export const recentRatings = (env: Env, appId: number) =>
	env.DB.prepare("SELECT country, app_id, date, rating_count, rating FROM app_ratings INDEXED BY app_ratings_app WHERE app_id = ? AND date >= ?")
		.bind(appId, daysAgo(RATINGS_WINDOW_DAYS))
		.all<RatingRow>();

export async function snapshotRatings(env: Env, date: string, extraUsIds: number[]) {
	const { results } = await env.DB.prepare("SELECT app_id FROM tracked_apps UNION SELECT id FROM apps").all<{ app_id: number }>();
	const watched = results.map((r) => r.app_id);
	for (const country of MARKETS) {
		const ids = country === "us" ? [...new Set([...watched, ...extraUsIds])] : watched;
		for (let i = 0; i < ids.length; i += RATINGS_BATCH) {
			await env.DB.prepare(
				`INSERT OR REPLACE INTO app_ratings (country, app_id, date, rating_count, rating)
				SELECT ?1, value ->> 0, ?2, value ->> 1, value ->> 2 FROM json_each(?3)`,
			)
				.bind(country, date, await ratingsJson(env, ids.slice(i, i + RATINGS_BATCH), country))
				.run()
				.catch((err: Error) => console.error(`ratings ${country}: ${err.message}`));
		}
	}
}

const ratings = new Hono<{ Bindings: Env }>();

ratings.get("/api/ratings/:id", async (c) => {
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id)) return c.json({ error: "invalid app" }, 400);
	const { results } = await recentRatings(c.env, id);
	const gains = ratingGains(results);
	const weekStart = daysAgo(WEEK_DAYS);
	const latest = new Map(results.toSorted((a, b) => a.date.localeCompare(b.date)).map((row) => [row.country, row]));
	const countries = [...latest.values()]
		.map(
			(row): CountryRatings => ({
				country: row.country,
				total: row.rating_count,
				rating: row.rating,
				week: gains.filter((g) => g.country === row.country && g.date > weekStart).reduce((sum, g) => sum + g.added, 0),
				month: gains.filter((g) => g.country === row.country).reduce((sum, g) => sum + g.added, 0),
			}),
		)
		.toSorted((a, b) => b.total - a.total);
	const daily = new Map<string, number>();
	for (const gain of gains) daily.set(gain.date, (daily.get(gain.date) ?? 0) + gain.added);
	return c.json<AppRatings>({
		since: results.reduce<string | null>((min, row) => (min === null || row.date < min ? row.date : min), null),
		total: countries.reduce((sum, r) => sum + r.total, 0),
		week: countries.reduce((sum, r) => sum + r.week, 0),
		month: countries.reduce((sum, r) => sum + r.month, 0),
		daily: [...daily].map(([date, added]) => ({ date, added })).toSorted((a, b) => a.date.localeCompare(b.date)),
		countries,
	});
});

export default ratings;
