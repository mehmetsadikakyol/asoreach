import {
	ALL_APPS_GENRE,
	difficulty,
	GENRES,
	isChart,
	isMarket,
	normalizeTerm,
	popularity,
	type AdActivity,
	type Market,
	type KeywordAnalysis,
	type KeywordReport,
} from "@asoreach/shared";
import { Hono } from "hono";
import ads from "./ads";
import searchAds from "./searchAds";
import estimates, { chartStandings, fillMissingMarkets, ingestCharts } from "./estimates";
import ratings from "./ratings";
import tracking from "./tracking";
import keywordTracking, { pruneKeywordHistory, scanKeywordRanks } from "./keywordTracking";
import { addToPool, getPopularity, ingestOfficialPool, refreshStalePopularity } from "./popularity";
import { appDetails } from "./apps";
import auth, { requireUser, type AuthEnv } from "./auth";
import { adActivity, analyzeKeyword, chartApps, searchApps } from "./crawler";

const KEYWORD_TTL_MS = 24 * 60 * 60 * 1000;
const AD_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_TTL_S = 60 * 60;
const CHART_TTL_S = 60 * 60;
const CHARTS_CRON = "30 6 * * *";
const KEYWORD_SCAN_CRON = "*/20 * * * *";

const PUBLIC_API = ["/api/auth/", "/api/agent/"];

const app = new Hono<AuthEnv>();

app.onError((err, c) => {
	console.error(err);
	return c.json({ error: "Data source is temporarily unavailable, please try again." }, 502);
});

app.use("/api/*", (c, next) => (PUBLIC_API.some((prefix) => c.req.path.startsWith(prefix)) ? next() : requireUser(c, next)));

const countryOf = (value: string | undefined): Market | null => {
	const country = value ?? "us";
	return isMarket(country) ? country : null;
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

app.get("/api/charts/:chart", async (c) => {
	const chart = c.req.param("chart");
	const country = c.req.query("country") ?? "";
	const genre = Number(c.req.query("genre") ?? ALL_APPS_GENRE);
	if (!isChart(chart) || !isMarket(country) || !GENRES[genre]) return c.json({ error: "unknown chart" }, 400);

	const cacheKey = new Request(`https://cache.asoreach/charts/${chart}?country=${country}&genre=${genre}`);
	const cached = await caches.default.match(cacheKey);
	if (cached) return cached;

	const res = c.json(await chartApps(c.env, country, genre, chart));
	res.headers.set("cache-control", `public, max-age=${CHART_TTL_S}`);
	c.executionCtx.waitUntil(caches.default.put(cacheKey, res.clone()));
	return res;
});

app.get("/api/apps/:country/:id", async (c) => {
	const country = c.req.param("country");
	const id = Number(c.req.param("id"));
	if (!isMarket(country) || !Number.isInteger(id)) return c.json({ error: "invalid app" }, 400);

	const details = await appDetails(c.env, country, id);
	return details ? c.json(details) : c.json({ error: "app not found in this country" }, 404);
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

	await addToPool(c.env, country, term);
	const [known, charts] = await Promise.all([
		getPopularity(c.env, [term, ...analysis.suggestions], country),
		chartStandings(c.env, country, analysis.top.map((app) => app.id)),
	]);
	const { [term]: applePopularity, ...suggestionPopularity } = known;
	return c.json<KeywordReport>({
		...analysis,
		popularity: applePopularity ?? popularity(analysis.hint),
		popularitySource: applePopularity === undefined ? "estimate" : "apple",
		suggestionPopularity,
		difficulty: difficulty(term, analysis.top, charts),
		fetchedAt,
	});
});

app.post("/api/agent/keyword-pool", async (c) => {
	if (c.req.header("x-agent-secret") !== c.env.AGENT_SECRET) return c.json({ error: "unauthorized" }, 401);
	await ingestOfficialPool(c.env);
	await scanKeywordRanks(c.env);
	return c.json({ ok: true });
});

app.get("/search", (c) => c.redirect(`/keywords${new URL(c.req.url).search}`, 301));

app.route("/", auth);
app.route("/", tracking);
app.route("/", ads);
app.route("/", estimates);
app.route("/", ratings);
app.route("/", keywordTracking);
app.route("/", searchAds);

export default {
	fetch: app.fetch,
	scheduled: async (controller, env, ctx) =>
		ctx.waitUntil(
			controller.cron === CHARTS_CRON
				? Promise.all([ingestCharts(env), pruneKeywordHistory(env)])
				: controller.cron === KEYWORD_SCAN_CRON
					? scanKeywordRanks(env)
					: Promise.all([refreshStalePopularity(env), fillMissingMarkets(env), ingestOfficialPool(env)]),
		),
} satisfies ExportedHandler<Env>;
