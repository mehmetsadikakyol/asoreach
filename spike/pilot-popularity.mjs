import { readFileSync, writeFileSync } from "node:fs";

const root = process.argv[2] ?? "v";
const PER_CALL = 200;
const PARALLEL = 2;

const secret = readFileSync(new URL("../apps/crawler/.env", import.meta.url), "utf8").match(/CRAWLER_SECRET=(\w+)/)[1];
const URL_BASE = "https://7exwovbblvvd3urbd57xikh6hq0ewvzo.lambda-url.us-east-1.on.aws";

const terms = readFileSync(`pilot-${root}-terms.txt`, "utf8").split("\n").filter(Boolean);
const popularity = {};
const started = Date.now();

async function fetchChunk(chunk) {
	const res = await fetch(`${URL_BASE}/keywords/popularity?${new URLSearchParams({ country: "us", terms: chunk.join("\n") })}`, {
		headers: { "x-crawler-secret": secret },
	});
	if (!res.ok) throw new Error(`lambda ${res.status}: ${await res.text()}`);
	Object.assign(popularity, await res.json());
}

for (let i = 0; i < terms.length; i += PER_CALL * PARALLEL) {
	const chunks = Array.from({ length: PARALLEL }, (_, j) => terms.slice(i + j * PER_CALL, i + (j + 1) * PER_CALL)).filter((c) => c.length);
	await Promise.all(chunks.map(fetchChunk));
	if ((i / (PER_CALL * PARALLEL)) % 25 === 0) console.log(`${Math.round((Date.now() - started) / 1000)}s ${Object.keys(popularity).length}/${terms.length}`);
}

writeFileSync(`pilot-${root}-popularity.json`, JSON.stringify(popularity));
const values = Object.values(popularity);
const bucket = (lo, hi) => values.filter((v) => v >= lo && v <= hi).length;
console.log(`DONE ${Math.round((Date.now() - started) / 1000)}s terms=${terms.length} scored=${values.length}`);
console.log(`  =5: ${bucket(5, 5)}  6-19: ${bucket(6, 19)}  20-39: ${bucket(20, 39)}  40-59: ${bucket(40, 59)}  60+: ${bucket(60, 100)}`);
