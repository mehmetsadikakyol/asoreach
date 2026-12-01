import { AD_TRACKING_COUNTRIES, type AppAdKeyword, type AppSearchAds } from "@asoreach/shared";
import { Hono } from "hono";
import type { AuthEnv } from "./auth";

const DAY_MS = 24 * 60 * 60 * 1000;

interface AdKeywordRow {
	term: string;
	popularity: number | null;
	scans_week: number;
	scans_month: number;
	seen_week: number;
	top_week: number;
	seen_month: number;
	top_month: number;
	last_seen: number;
}

const searchAds = new Hono<AuthEnv>();

searchAds.get("/api/search-ads/:id", async (c) => {
	const appId = Number(c.req.param("id"));
	const tracked = await c.env.DB.prepare("SELECT 1 FROM tracked_apps WHERE user_id = ? AND app_id = ?").bind(c.get("user").id, appId).first();
	if (!tracked) return c.json({ error: "track this app first" }, 404);

	const [country] = AD_TRACKING_COUNTRIES;
	const now = Date.now();
	const [rows, scanned] = await c.env.DB.batch<AdKeywordRow & { n: number }>([
		c.env.DB.prepare(
			`WITH seen AS (
				SELECT term,
					COUNT(DISTINCT CASE WHEN scanned_at > ?1 THEN scanned_at END) AS seen_week,
					COUNT(DISTINCT CASE WHEN scanned_at > ?1 AND position = 1 THEN scanned_at END) AS top_week,
					COUNT(DISTINCT scanned_at) AS seen_month,
					COUNT(DISTINCT CASE WHEN position = 1 THEN scanned_at END) AS top_month,
					MAX(scanned_at) AS last_seen
				FROM ad_observations WHERE app_id = ?3 AND country = ?4 AND scanned_at > ?2 GROUP BY term
			),
			scans AS (
				SELECT term, SUM(scanned_at > ?1) AS scans_week, COUNT(*) AS scans_month
				FROM ad_scans WHERE country = ?4 AND scanned_at > ?2 AND term IN (SELECT term FROM seen) GROUP BY term
			)
			SELECT seen.*, scans.scans_week, scans.scans_month, p.popularity
			FROM seen JOIN scans USING (term) LEFT JOIN keyword_pool p ON p.country = ?4 AND p.term = seen.term`,
		).bind(now - 7 * DAY_MS, now - 30 * DAY_MS, appId, country),
		c.env.DB.prepare("SELECT COUNT(DISTINCT term) AS n FROM ad_scans WHERE country = ? AND scanned_at > ?").bind(country, now - 30 * DAY_MS),
	]);

	return c.json<AppSearchAds>({
		country,
		scannedKeywords: scanned.results[0].n,
		keywords: rows.results.map(
			(r): AppAdKeyword => ({
				term: r.term,
				popularity: r.popularity,
				scans7d: r.scans_week,
				scans30d: r.scans_month,
				week: { seen: r.seen_week, top: r.top_week },
				month: { seen: r.seen_month, top: r.top_month },
				lastSeen: r.last_seen,
			}),
		),
	});
});

export default searchAds;
