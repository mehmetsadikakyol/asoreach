import type { AdJob, AdScanResult } from "@asoreach/shared";
import { AppStore } from "./appStore";

const { API_URL, AGENT_SECRET, DEVICE_UDID, XCODE_TEAM_ID } = process.env as Record<string, string>;
const IDLE_MS = 15_000;
const RESTART_EVERY = 200;
const SLOW_SCAN_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);

async function api<T>(path: string, body?: unknown): Promise<T> {
	const res = await fetch(`${API_URL}${path}`, {
		method: "POST",
		headers: { "content-type": "application/json", "x-agent-secret": AGENT_SECRET },
		body: JSON.stringify(body ?? {}),
	});
	if (!res.ok) throw new Error(`${path} ${res.status}: ${await res.text()}`);
	return res.json() as Promise<T>;
}

let store: AppStore | null = null;
let scanned = 0;
let backoff = 5_000;

while (true) {
	try {
		store ??= await AppStore.open(DEVICE_UDID, XCODE_TEAM_ID);
		const job = await api<AdJob | null>("/api/agent/claim");
		if (!job) {
			await sleep(IDLE_MS);
			continue;
		}

		const started = Date.now();
		const cards = await store.search(job.term);
		const result = await api<{ unresolved: string[] }>("/api/agent/results", {
			...job,
			device: DEVICE_UDID,
			cards,
		} satisfies AdScanResult);
		const elapsed = Date.now() - started;
		log(`"${job.term}" ${cards.filter((c) => c.ad).length} ads, ${cards.length} cards, ${elapsed}ms`, result.unresolved.length ? `unresolved: ${result.unresolved.join(", ")}` : "");

		backoff = 5_000;
		if (++scanned % RESTART_EVERY === 0 || elapsed > SLOW_SCAN_MS) await store.restart();
	} catch (err) {
		log("error:", (err as Error).message, `retrying in ${backoff / 1000}s`);
		await store?.close().catch(() => {});
		store = null;
		await sleep(backoff);
		backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
	}
}
