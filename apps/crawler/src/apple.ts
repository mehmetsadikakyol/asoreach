import {
	GENRES,
	normalizeTerm,
	STOREFRONTS,
	type AppDetails,
	type AppSummary,
	type Chart,
	type Market,
	type HintHit,
	type KeywordAnalysis,
	type KeywordSearch,
} from "@asoreach/shared";

interface ITunesApp {
	trackId: number;
	trackName: string;
	sellerName: string;
	artistId: number;
	artworkUrl512: string;
	averageUserRating?: number;
	userRatingCount?: number;
	formattedPrice?: string;
	primaryGenreName: string;
	primaryGenreId: number;
	bundleId: string;
	trackViewUrl: string;
	description: string;
	releaseNotes?: string;
	version: string;
	releaseDate: string;
	currentVersionReleaseDate: string;
	trackContentRating: string;
	fileSizeBytes: string;
	languageCodesISO2A: string[];
	screenshotUrls: string[];
	ipadScreenshotUrls: string[];
}

interface ViewTop {
	pageData: { segmentedControl: { segments: { pageData: { topCharts: { id: string; adamIds: string[] }[] } }[] } };
}

const CHART_IDS: Record<string, Chart> = { "27": "free", "30": "paid", "38": "grossing" };
const CHART_DEPTH = 200;
const CHART_CONCURRENCY = 3;
const CHART_RETRIES = 4;
const RETRY_BASE_MS = 2000;
const LOOKUP_CHUNK = 150;
const SEARCH_DELAY_MS = 1000;

const storeHeaders = (country: Market) => ({ "X-Apple-Store-Front": `${STOREFRONTS[country]},29` });

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T> {
	const res = await fetch(url, { headers });
	if (!res.ok) throw new Error(`Apple ${res.status} for ${url}`);
	return res.json() as Promise<T>;
}

const toSummary = (app: ITunesApp): AppSummary => ({
	id: app.trackId,
	name: app.trackName,
	developer: app.sellerName,
	icon: app.artworkUrl512,
	rating: app.averageUserRating ?? 0,
	ratingCount: app.userRatingCount ?? 0,
	price: app.formattedPrice ?? "Free",
	genre: app.primaryGenreName,
});

const toDetails = (app: ITunesApp): AppDetails => ({
	...toSummary(app),
	bundleId: app.bundleId,
	developerId: app.artistId,
	genreId: app.primaryGenreId,
	url: app.trackViewUrl,
	description: app.description,
	releaseNotes: app.releaseNotes ?? "",
	version: app.version,
	released: app.releaseDate,
	updated: app.currentVersionReleaseDate,
	contentRating: app.trackContentRating,
	sizeBytes: Number(app.fileSizeBytes),
	languages: app.languageCodesISO2A,
	screenshots: app.screenshotUrls,
	ipadScreenshots: app.ipadScreenshotUrls,
});

export async function searchApps(term: string, country: Market): Promise<AppSummary[]> {
	const { appIds } = await keywordSearch(term, country);
	return lookupOrdered(appIds.slice(0, 25), country);
}

async function lookupOrdered(ids: number[], country: Market): Promise<AppDetails[]> {
	if (ids.length === 0) return [];
	const byId = new Map((await lookupApps(ids, country)).map((app) => [app.id, app]));
	return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function lookupApps(ids: number[], country: Market): Promise<AppDetails[]> {
	const params = new URLSearchParams({ id: ids.join(","), country, entity: "software" });
	const data = await getJson<{ results: ITunesApp[] }>(`https://itunes.apple.com/lookup?${params}`);
	return data.results.map(toDetails);
}

export async function keywordSearch(term: string, country: Market): Promise<KeywordSearch> {
	const params = new URLSearchParams({ clientApplication: "Software", media: "software", term });
	const data = await getJson<{ pageData: { bubbles: { results: { id: string }[] }[] } }>(
		`https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?${params}`,
		storeHeaders(country),
	);
	return { term, country, appIds: data.pageData.bubbles.flatMap((b) => b.results.map((r) => Number(r.id))) };
}

export async function searchBatch(terms: string[], country: Market) {
	const result: Record<string, number[] | null> = {};
	for (const term of terms) {
		const found = await keywordSearch(term, country).catch(() => null);
		if (!found) break;
		result[term] = found.appIds;
		await new Promise((r) => setTimeout(r, SEARCH_DELAY_MS));
	}
	return result;
}

export async function searchHints(term: string, country: Market): Promise<string[]> {
	const params = new URLSearchParams({ clientApplication: "Software", term });
	const res = await fetch(`https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?${params}`, {
		headers: storeHeaders(country),
	});
	if (!res.ok) throw new Error(`Apple ${res.status} for hints`);
	const plist = await res.text();
	return [...plist.matchAll(/<key>term<\/key>\s*<string>([^<]*)<\/string>/g)].map((m) => decodeXml(m[1]));
}

export async function hintsBatch(prefixes: string[], country: Market, concurrency = 10) {
	const result: Record<string, string[] | null> = {};
	let next = 0;
	await Promise.all(
		Array.from({ length: concurrency }, async () => {
			while (next < prefixes.length) {
				const prefix = prefixes[next++];
				result[prefix] = await searchHints(prefix, country).catch(() => null);
			}
		}),
	);
	return result;
}

export async function hintHit(term: string, country: Market): Promise<HintHit | null> {
	const prefixes = Array.from({ length: Math.min(term.length, 40) }, (_, i) => term.slice(0, i + 1));
	const lists = await Promise.all(prefixes.map((p) => searchHints(p, country)));
	for (const [i, list] of lists.entries()) {
		const position = list.indexOf(term);
		if (position >= 0) return { prefixLength: i + 1, position };
	}
	return null;
}

export async function analyzeKeyword(rawTerm: string, country: Market): Promise<KeywordAnalysis> {
	const term = normalizeTerm(rawTerm);
	const [search, hint, suggestions, spaced] = await Promise.all([
		keywordSearch(term, country),
		hintHit(term, country),
		searchHints(term, country),
		searchHints(`${term} `, country),
	]);
	return {
		...search,
		hint,
		suggestions: [...new Set([...suggestions, ...spaced])].filter((s) => s !== term),
		top: await lookupOrdered(search.appIds.slice(0, 10), country),
	};
}

async function viewTop(country: Market, genre: number) {
	const url = `https://itunes.apple.com/WebObjects/MZStore.woa/wa/viewTop?genreId=${genre}&popId=27`;
	for (let attempt = 1; ; attempt++) {
		const res = await fetch(url, { headers: storeHeaders(country) });
		if (res.ok) return ((await res.json()) as ViewTop).pageData.segmentedControl.segments[0].pageData.topCharts;
		if (attempt === CHART_RETRIES || (res.status !== 403 && res.status !== 429)) throw new Error(`Apple ${res.status} for ${url}`);
		await new Promise((r) => setTimeout(r, RETRY_BASE_MS * 2 ** attempt));
	}
}

export async function chartApps(country: Market, genre: number, chart: Chart): Promise<AppSummary[]> {
	const ids = ((await viewTop(country, genre)).find((c) => CHART_IDS[c.id] === chart)?.adamIds ?? [])
		.slice(0, CHART_DEPTH)
		.map(Number);
	const chunks = Array.from({ length: Math.ceil(ids.length / LOOKUP_CHUNK) }, (_, i) => ids.slice(i * LOOKUP_CHUNK, (i + 1) * LOOKUP_CHUNK));
	const byId = new Map((await Promise.all(chunks.map((chunk) => lookupApps(chunk, country)))).flat().map((app) => [app.id, app]));
	return ids.flatMap((id) => {
		const app = byId.get(id);
		return app
			? [{ id, name: app.name, developer: app.developer, icon: app.icon, rating: app.rating, ratingCount: app.ratingCount, price: app.price, genre: app.genre }]
			: [];
	});
}

export async function topCharts(country: Market) {
	const rows: [Chart, number, number, number][] = [];
	const genres = Object.keys(GENRES).map(Number);
	let next = 0;
	await Promise.all(
		Array.from({ length: CHART_CONCURRENCY }, async () => {
			while (next < genres.length) {
				const genre = genres[next++];
				for (const { id: chartId, adamIds } of await viewTop(country, genre)) {
					adamIds.slice(0, CHART_DEPTH).forEach((id, i) => rows.push([CHART_IDS[chartId], genre, i + 1, Number(id)]));
				}
			}
		}),
	);
	return rows;
}

export async function ratings(ids: number[], country: Market) {
	const rows: [number, number, number][] = [];
	for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
		for (const app of await lookupApps(ids.slice(i, i + LOOKUP_CHUNK), country)) rows.push([app.id, app.ratingCount, app.rating]);
	}
	return rows;
}

const decodeXml = (s: string) =>
	s
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'");
