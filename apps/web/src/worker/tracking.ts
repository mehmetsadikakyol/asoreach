import { isMarket, type AppDetails, type AppSummary, type Market, type TrackedApp } from "@asoreach/shared";
import { Hono } from "hono";
import { appDetails } from "./apps";
import type { AuthEnv } from "./auth";
import { appEstimates } from "./estimates";

const MAX_TRACKED = 50;

const summary = ({ id, name, developer, icon, rating, ratingCount, price, genre }: AppDetails): AppSummary => ({
	id,
	name,
	developer,
	icon,
	rating,
	ratingCount,
	price,
	genre,
});

const tracking = new Hono<AuthEnv>();

tracking.get("/api/tracked", async (c) => {
	const { results } = await c.env.DB.prepare(
		"SELECT country, app_id, created_at FROM tracked_apps WHERE user_id = ? ORDER BY created_at DESC",
	)
		.bind(c.get("user").id)
		.all<{ country: Market; app_id: number; created_at: number }>();
	const apps = await Promise.all(
		results.map(async (row) => {
			const details = await appDetails(c.env, row.country, row.app_id);
			if (!details) return [];
			const estimates = await appEstimates(c.env, row.app_id, details.genreId);
			return [{ country: row.country, app: summary(details), estimates, trackedAt: row.created_at } satisfies TrackedApp];
		}),
	);
	return c.json(apps.flat());
});

tracking.get("/api/tracked/ids", async (c) => {
	const { results } = await c.env.DB.prepare("SELECT country, app_id AS appId FROM tracked_apps WHERE user_id = ?")
		.bind(c.get("user").id)
		.all<{ country: Market; appId: number }>();
	return c.json(results);
});

tracking.post("/api/tracked", async (c) => {
	const { country, appId } = await c.req.json<{ country?: string; appId?: number }>();
	if (!country || !isMarket(country) || !Number.isInteger(appId)) return c.json({ error: "invalid app" }, 400);
	const userId = c.get("user").id;
	const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM tracked_apps WHERE user_id = ?").bind(userId).first<{ n: number }>();
	if (count!.n >= MAX_TRACKED) return c.json({ error: `You can track up to ${MAX_TRACKED} apps.` }, 400);
	if (!(await appDetails(c.env, country, appId!))) return c.json({ error: "app not found in this country" }, 404);
	await c.env.DB.prepare("INSERT OR IGNORE INTO tracked_apps (user_id, country, app_id, created_at) VALUES (?, ?, ?, ?)")
		.bind(userId, country, appId, Date.now())
		.run();
	return c.json({ ok: true });
});

tracking.delete("/api/tracked/:country/:id", async (c) => {
	const key = [c.get("user").id, c.req.param("country"), Number(c.req.param("id"))];
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM tracked_apps WHERE user_id = ? AND country = ? AND app_id = ?").bind(...key),
		c.env.DB.prepare(
			"DELETE FROM tracked_keywords WHERE user_id = ?1 AND app_id = ?3 AND NOT EXISTS (SELECT 1 FROM tracked_apps WHERE user_id = ?1 AND app_id = ?3)",
		).bind(...key),
	]);
	return c.json({ ok: true });
});

export default tracking;
