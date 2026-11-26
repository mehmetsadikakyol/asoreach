import type { AppDetails, Market } from "@asoreach/shared";
import { lookupApps } from "./crawler";

const APP_TTL_MS = 6 * 60 * 60 * 1000;

export async function appDetails(env: Env, country: Market, id: number): Promise<AppDetails | null> {
	const row = await env.DB.prepare("SELECT data, fetched_at FROM apps WHERE id = ? AND country = ?")
		.bind(id, country)
		.first<{ data: string; fetched_at: number }>();
	if (row && Date.now() - row.fetched_at < APP_TTL_MS) return JSON.parse(row.data);

	const [details] = await lookupApps(env, [id], country);
	if (!details) return null;
	await env.DB.prepare(
		"INSERT INTO apps (id, country, data, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT (id, country) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at",
	)
		.bind(id, country, JSON.stringify(details), Date.now())
		.run();
	return details;
}
