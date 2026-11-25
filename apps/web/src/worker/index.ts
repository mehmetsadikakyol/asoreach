import {
	difficulty,
	isCountry,
	normalizeTerm,
	popularity,
	type AdActivity,
	type AppDetails,
	type Country,
	type KeywordAnalysis,
	type KeywordReport,
} from "@asoreach/shared";
import { Hono } from "hono";
import ads from "./ads";
import { getPopularity, refreshStalePopularity } from "./popularity";
import { adActivity, analyzeKeyword, lookupApps, searchApps } from "./crawler";

const APP_TTL_MS = 6 * 60 * 60 * 1000;
const KEYWORD_TTL_MS = 24 * 60 * 60 * 1000;
const AD_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_TTL_S = 60 * 60;

const app = new Hono<{ Bindings: Env }>();

app.onError((err, c) => {
	console.error(err);
	return c.json({ error: "Data source is temporarily unavailable, please try again." }, 502);
});

const countryOf = (value: string | undefined): Country | null => {
	const country = value ?? "us";
	return isCountry(country) ? country : null;
};

app.get("/api/apps/search", async (c) => {
	const term = c.req.query("term")?.trim();
	const country = countryOf(c.req.query("country"));
	if (!term || !country) return c.json({ error: "term and a supported country are required" }, 400);

	const cacheKey = new Request(`https://cache.asoreach/apps/search/v2?country=${country}&term=${encodeURIComponent(term.toLowerCase())}`);
	const cached = await caches.default.match(cacheKey);
	if (cached) return cached;

	const res = c.json(await searchApps(c.env, term, country));
	res.headers.set("cache-control", `public, max-age=${SEARCH_TTL_S}`);
	c.executionCtx.waitUntil(caches.default.put(cacheKey, res.clone()));
	return res;
});

app.get("/api/apps/:country/:id", async (c) => {
	const country = countryOf(c.req.param("country"));
	const id = Number(c.req.param("id"));
	if (!country || !Number.isInteger(id)) return c.json({ error: "invalid app" }, 400);

	const row = await c.env.DB.prepare("SELECT data, fetched_at FROM apps WHERE id = ? AND country = ?")
		.bind(id, country)
		.first<{ data: string; fetched_at: number }>();
	if (row && Date.now() - row.fetched_at < APP_TTL_MS) return c.json(JSON.parse(row.data) as AppDetails);

	const [details] = await lookupApps(c.env, [id], country);
	if (!details) return c.json({ error: "app not found in this country" }, 404);

	await c.env.DB.prepare(
		"INSERT INTO apps (id, country, data, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT (id, country) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at",
	)
		.bind(id, country, JSON.stringify(details), Date.now())
		.run();
	return c.json(details);
});

app.get("/api/ads/:id", async (c) => {
	const id = Number(c.req.param("id"));
	if (!Number.isInteger(id)) return c.json({ error: "invalid app" }, 400);

	const row = await c.env.DB.prepare("SELECT data, fetched_at FROM ad_activity WHERE app_id = ?")
		.bind(id)
		.first<{ data: string; fetched_at: number }>();
	if (row && Date.now() - row.fetched_at < AD_TTL_MS) return c.json(JSON.parse(row.data) as AdActivity);

	const activity = await adActivity(c.env, id);
	await c.env.DB.prepare(
		"INSERT INTO ad_activity (app_id, data, fetched_at) VALUES (?, ?, ?) ON CONFLICT (app_id) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at",
	)
		.bind(id, JSON.stringify(activity), Date.now())
		.run();
	return c.json(activity);
});

app.get("/api/keywords", async (c) => {
	const term = normalizeTerm(c.req.query("term") ?? "");
	const country = countryOf(c.req.query("country"));
	if (!term || term.length > 100 || !country) return c.json({ error: "term and a supported country are required" }, 400);

	const row = await c.env.DB.prepare("SELECT data, fetched_at FROM keywords WHERE term = ? AND country = ?")
		.bind(term, country)
		.first<{ data: string; fetched_at: number }>();

	let analysis: KeywordAnalysis;
	let fetchedAt: number;
	if (row && Date.now() - row.fetched_at < KEYWORD_TTL_MS) {
		analysis = JSON.parse(row.data);
		fetchedAt = row.fetched_at;
	} else {
		analysis = await analyzeKeyword(c.env, term, country);
		fetchedAt = Date.now();
		await c.env.DB.prepare(
			"INSERT INTO keywords (term, country, data, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT (term, country) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at",
		)
			.bind(term, country, JSON.stringify(analysis), fetchedAt)
			.run();
	}

	const known = await getPopularity(c.env, [term, ...analysis.suggestions], country);
	const { [term]: applePopularity, ...suggestionPopularity } = known;
	return c.json<KeywordReport>({
		...analysis,
		popularity: applePopularity ?? popularity(analysis.hint),
		popularitySource: applePopularity === undefined ? "estimate" : "apple",
		suggestionPopularity,
		difficulty: difficulty(term, analysis.top),
		fetchedAt,
	});
});

app.get("/search", (c) => c.redirect(`/keywords${new URL(c.req.url).search}`, 301));

app.route("/", ads);

export default {
	fetch: app.fetch,
	scheduled: async (_controller, env, ctx) => ctx.waitUntil(refreshStalePopularity(env)),
} satisfies ExportedHandler<Env>;
