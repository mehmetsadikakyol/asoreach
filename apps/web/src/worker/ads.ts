import {
	AD_TRACKING_COUNTRIES,
	isCountry,
	normalizeTerm,
	type AdJob,
	type AdScanResult,
	type Bidder,
	type Country,
	type KeywordAds,
	type ResolvedCard,
} from "@asoreach/shared";
import { Hono } from "hono";
import { searchApps } from "./crawler";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const LEASE_MS = 2 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 15 * 60 * 1000;
const ACTIVE_WINDOW_MS = 7 * DAY_MS;
const ACTIVE_SCAN_INTERVAL_MS = 2 * HOUR_MS;

const ads = new Hono<{ Bindings: Env }>();

ads.use("/api/agent/*", async (c, next) => {
	if (c.req.header("x-agent-secret") !== c.env.AGENT_SECRET) return c.json({ error: "unauthorized" }, 401);
	await next();
});

ads.post("/api/agent/claim", async (c) => {
	const now = Date.now();
	const job = await c.env.DB.prepare(
		`UPDATE ad_keywords SET lease_until = ?1 WHERE rowid = (
			SELECT rowid FROM ad_keywords
			WHERE (lease_until IS NULL OR lease_until < ?2)
				AND (requested_at IS NOT NULL OR last_scanned_at IS NULL
					OR last_scanned_at < CASE WHEN last_viewed_at > ?3 THEN ?4 ELSE ?5 END)
			ORDER BY requested_at IS NULL, requested_at, last_scanned_at IS NOT NULL, last_scanned_at
			LIMIT 1
		) RETURNING term, country`,
	)
		.bind(now + LEASE_MS, now, now - ACTIVE_WINDOW_MS, now - ACTIVE_SCAN_INTERVAL_MS, now - DAY_MS)
		.first<AdJob>();
	return c.json(job);
});

ads.post("/api/agent/results", async (c) => {
	const { term, country, device, cards } = await c.req.json<AdScanResult>();
	const now = Date.now();
	const resolved = await resolveCards(c.env, country, cards);

	await c.env.DB.batch([
		c.env.DB.prepare("INSERT INTO ad_scans (term, country, device, scanned_at, cards) VALUES (?, ?, ?, ?, ?)").bind(
			term,
			country,
			device,
			now,
			JSON.stringify(resolved),
		),
		...resolved
			.filter((card) => card.ad && card.appId)
			.map((card) =>
				c.env.DB.prepare(
					"INSERT INTO ad_observations (term, country, app_id, position, scanned_at) VALUES (?, ?, ?, ?, ?)",
				).bind(term, country, card.appId, card.position, now),
			),
		c.env.DB.prepare(
			"UPDATE ad_keywords SET last_scanned_at = ?, requested_at = NULL, lease_until = NULL WHERE term = ? AND country = ?",
		).bind(now, term, country),
	]);
	return c.json({ ok: true, unresolved: resolved.filter((card) => !card.appId).map((card) => card.name) });
});

interface BidderRow {
	app_id: number;
	seen_week: number;
	top_week: number;
	seen_month: number;
	top_month: number;
	first_seen: number;
	last_seen: number;
	name: string;
	developer: string;
	icon: string;
}

async function resolveCards(env: Env, country: Country, cards: AdScanResult["cards"]): Promise<ResolvedCard[]> {
	if (cards.length === 0) return [];
	const names = [...new Set(cards.map((card) => card.name))];
	const { results } = await env.DB.prepare(
		`SELECT name, app_id, developer, icon FROM store_apps WHERE country = ? AND name IN (${names.map(() => "?").join(",")})`,
	)
		.bind(country, ...names)
		.all<{ name: string; app_id: number; developer: string; icon: string }>();
	const known = new Map(results.map((r) => [r.name, r]));

	const missing = names.filter((name) => !known.has(name));
	const found = await Promise.all(
		missing.map(async (name) => {
			const candidates = await searchApps(env, name, country);
			const match = candidates.find((app) => app.name.toLowerCase() === name.toLowerCase()) ?? candidates[0];
			return match && { name, app_id: match.id, developer: match.developer, icon: match.icon };
		}),
	);
	const fresh = found.filter((row) => row !== undefined);
	if (fresh.length)
		await env.DB.batch(
			fresh.map((row) =>
				env.DB.prepare(
					"INSERT OR REPLACE INTO store_apps (country, name, app_id, developer, icon) VALUES (?, ?, ?, ?, ?)",
				).bind(country, row.name, row.app_id, row.developer, row.icon),
			),
		);
	for (const row of fresh) known.set(row.name, row);

	return cards.map((card, i) => {
		const app = known.get(card.name);
		return { ...card, position: i + 1, appId: app?.app_id ?? null, developer: app?.developer ?? null, icon: app?.icon ?? null };
	});
}

const parseJob = (term: string | undefined, country: string | undefined) => {
	const normalized = normalizeTerm(term ?? "");
	return normalized && country && isCountry(country) ? { term: normalized, country } : null;
};

ads.get("/api/keyword-ads", async (c) => {
	const job = parseJob(c.req.query("term"), c.req.query("country") ?? "us");
	if (!job) return c.json({ error: "term and a supported country are required" }, 400);
	const { term, country } = job;
	const empty: KeywordAds = { term, country, supported: false, lastScannedAt: null, canRefresh: false, queuePosition: null, scans7d: 0, scans30d: 0, latest: [], bidders: [] };
	if (!AD_TRACKING_COUNTRIES.includes(country)) return c.json(empty);

	const now = Date.now();
	await c.env.DB.prepare(
		`INSERT INTO ad_keywords (term, country, created_at, last_viewed_at, requested_at) VALUES (?1, ?2, ?3, ?3, ?3)
		ON CONFLICT (term, country) DO UPDATE SET last_viewed_at = excluded.last_viewed_at`,
	)
		.bind(term, country, now)
		.run();

	const week = now - 7 * DAY_MS;
	const month = now - 30 * DAY_MS;
	const [keyword, latest, scans, bidders] = await c.env.DB.batch([
		c.env.DB.prepare(
			`SELECT last_scanned_at, requested_at,
				(SELECT COUNT(*) FROM ad_keywords q WHERE q.requested_at IS NOT NULL AND q.requested_at <= k.requested_at) AS queue_position
			FROM ad_keywords k WHERE term = ? AND country = ?`,
		).bind(term, country),
		c.env.DB.prepare("SELECT cards FROM ad_scans WHERE term = ? AND country = ? ORDER BY scanned_at DESC LIMIT 1").bind(term, country),
		c.env.DB.prepare(
			"SELECT COUNT(*) AS month, SUM(scanned_at > ?1) AS week FROM ad_scans WHERE term = ?2 AND country = ?3 AND scanned_at > ?4",
		).bind(week, term, country, month),
		c.env.DB.prepare(
			`SELECT o.app_id,
				COUNT(DISTINCT CASE WHEN o.scanned_at > ?1 THEN o.scanned_at END) AS seen_week,
				COUNT(DISTINCT CASE WHEN o.scanned_at > ?1 AND o.position = 1 THEN o.scanned_at END) AS top_week,
				COUNT(DISTINCT o.scanned_at) AS seen_month,
				COUNT(DISTINCT CASE WHEN o.position = 1 THEN o.scanned_at END) AS top_month,
				MIN(o.scanned_at) AS first_seen, MAX(o.scanned_at) AS last_seen,
				s.name, s.developer, s.icon
			FROM ad_observations o JOIN store_apps s ON s.app_id = o.app_id AND s.country = o.country
			WHERE o.term = ?2 AND o.country = ?3 AND o.scanned_at > ?4
			GROUP BY o.app_id ORDER BY seen_week DESC, seen_month DESC, last_seen DESC`,
		).bind(week, term, country, month),
	]);

	const k = keyword.results[0] as { last_scanned_at: number | null; requested_at: number | null; queue_position: number };
	const counts = scans.results[0] as { week: number | null; month: number };
	const latestRow = latest.results[0] as { cards: string } | undefined;
	return c.json<KeywordAds>({
		...empty,
		supported: true,
		lastScannedAt: k.last_scanned_at,
		canRefresh: k.requested_at === null && (k.last_scanned_at === null || k.last_scanned_at < now - REFRESH_COOLDOWN_MS),
		queuePosition: k.requested_at === null ? null : k.queue_position,
		scans7d: counts.week ?? 0,
		scans30d: counts.month,
		latest: latestRow ? JSON.parse(latestRow.cards) : [],
		bidders: (bidders.results as BidderRow[]).map(
			(r): Bidder => ({
				appId: r.app_id,
				name: r.name,
				developer: r.developer,
				icon: r.icon,
				week: { seen: r.seen_week, top: r.top_week },
				month: { seen: r.seen_month, top: r.top_month },
				firstSeen: r.first_seen,
				lastSeen: r.last_seen,
			}),
		),
	});
});

ads.post("/api/keyword-ads/refresh", async (c) => {
	const body = await c.req.json<{ term?: string; country?: string }>();
	const job = parseJob(body.term, body.country);
	if (!job || !AD_TRACKING_COUNTRIES.includes(job.country)) return c.json({ error: "unsupported keyword" }, 400);

	const now = Date.now();
	const updated = await c.env.DB.prepare(
		`UPDATE ad_keywords SET requested_at = COALESCE(requested_at, ?1)
		WHERE term = ?2 AND country = ?3 AND (last_scanned_at IS NULL OR last_scanned_at < ?4)
		RETURNING requested_at`,
	)
		.bind(now, job.term, job.country, now - REFRESH_COOLDOWN_MS)
		.first();
	if (!updated) return c.json({ error: "This keyword was refreshed less than 15 minutes ago." }, 429);
	return c.json({ ok: true });
});

export default ads;
