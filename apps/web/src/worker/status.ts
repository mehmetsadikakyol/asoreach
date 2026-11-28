export const readStatus = async (env: Env, key: string) =>
	(await env.DB.prepare("SELECT value FROM system_status WHERE key = ?").bind(key).first<{ value: string }>())?.value ?? null;

export const saveStatus = (env: Env, key: string, value: string) =>
	env.DB.prepare(
		"INSERT INTO system_status (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
	)
		.bind(key, value, Date.now())
		.run();
