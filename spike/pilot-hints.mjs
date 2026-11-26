import { existsSync, readFileSync, writeFileSync } from "node:fs";

const root = process.argv[2] ?? "v";
const MAX_DEPTH = 40;
const CHARS = [..."abcdefghijklmnopqrstuvwxyz0123456789", " "];
const STATE = `pilot-${root}-state.json`;

const secret = readFileSync(new URL("../apps/crawler/.env", import.meta.url), "utf8").match(/CRAWLER_SECRET=(\w+)/)[1];
const URL_BASE = "https://7exwovbblvvd3urbd57xikh6hq0ewvzo.lambda-url.us-east-1.on.aws";

const state = existsSync(STATE)
	? JSON.parse(readFileSync(STATE, "utf8"))
	: { queue: [root], terms: [], requests: 0, throttled: 0, full: 0, elapsedMs: 0 };
const terms = new Set(state.terms);
let concurrency = 5;
let cleanBatches = 0;
const started = Date.now() - state.elapsedMs;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function save() {
	writeFileSync(STATE, JSON.stringify({ ...state, terms: [...terms], elapsedMs: Date.now() - started }));
}

let lastLog = 0;
while (state.queue.length) {
	const prefixes = state.queue.splice(0, concurrency * 4);
	const result = await fetch(
		`${URL_BASE}/keywords/hints-batch?${new URLSearchParams({ country: "us", concurrency: String(concurrency), prefixes: prefixes.join("\n") })}`,
		{ headers: { "x-crawler-secret": secret }, signal: AbortSignal.timeout(60_000) },
	)
		.then((res) => (res.ok ? res.json() : {}))
		.catch(() => ({}));

	let failed = 0;
	for (const prefix of prefixes) {
		const hints = result[prefix];
		if (!hints) {
			failed++;
			state.queue.push(prefix);
			continue;
		}
		state.requests++;
		for (const term of hints) terms.add(term);
		if (hints.length >= 10 && prefix.length < MAX_DEPTH) {
			state.full++;
			for (const c of CHARS) if (!(c === " " && prefix.endsWith(" "))) state.queue.push(prefix + c);
		}
	}

	if (failed > 0) {
		state.throttled++;
		concurrency = Math.max(1, Math.floor(concurrency / 2));
		cleanBatches = 0;
		console.log(`throttled (${failed}/${prefixes.length}), concurrency=${concurrency}, pausing 60s`);
		save();
		await sleep(60_000);
	} else if (++cleanBatches >= 50 && concurrency < 8) {
		concurrency++;
		cleanBatches = 0;
	}

	if (Date.now() - lastLog > 30_000) {
		lastLog = Date.now();
		const secs = (Date.now() - started) / 1000;
		console.log(`${Math.round(secs)}s requests=${state.requests} rate=${(state.requests / secs).toFixed(1)}/s concurrency=${concurrency} queue=${state.queue.length} terms=${terms.size}`);
		save();
	}
}

save();
writeFileSync(`pilot-${root}-terms.txt`, [...terms].sort().join("\n"));
console.log(`DONE ${Math.round((Date.now() - started) / 1000)}s requests=${state.requests} throttles=${state.throttled} fullPrefixes=${state.full} terms=${terms.size}`);
