import {
	COUNTRIES,
	normalizeTerm,
	type AppDetails,
	type AppSummary,
	type Country,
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

const storeHeaders = (country: Country) => ({ "X-Apple-Store-Front": `${COUNTRIES[country].storefront},29` });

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

export async function searchApps(term: string, country: Country): Promise<AppSummary[]> {
	const { appIds } = await keywordSearch(term, country);
	return lookupOrdered(appIds.slice(0, 25), country);
}

async function lookupOrdered(ids: number[], country: Country): Promise<AppDetails[]> {
	if (ids.length === 0) return [];
	const byId = new Map((await lookupApps(ids, country)).map((app) => [app.id, app]));
	return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function lookupApps(ids: number[], country: Country): Promise<AppDetails[]> {
	const params = new URLSearchParams({ id: ids.join(","), country, entity: "software" });
	const data = await getJson<{ results: ITunesApp[] }>(`https://itunes.apple.com/lookup?${params}`);
	return data.results.map(toDetails);
}

export async function keywordSearch(term: string, country: Country): Promise<KeywordSearch> {
	const params = new URLSearchParams({ clientApplication: "Software", media: "software", term });
	const data = await getJson<{ pageData: { bubbles: { results: { id: string }[] }[] } }>(
		`https://search.itunes.apple.com/WebObjects/MZStore.woa/wa/search?${params}`,
		storeHeaders(country),
	);
	return { term, country, appIds: data.pageData.bubbles.flatMap((b) => b.results.map((r) => Number(r.id))) };
}

export async function searchHints(term: string, country: Country): Promise<string[]> {
	const params = new URLSearchParams({ clientApplication: "Software", term });
	const res = await fetch(`https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?${params}`, {
		headers: storeHeaders(country),
	});
	if (!res.ok) throw new Error(`Apple ${res.status} for hints`);
	const plist = await res.text();
	return [...plist.matchAll(/<key>term<\/key>\s*<string>([^<]*)<\/string>/g)].map((m) => decodeXml(m[1]));
}

export async function hintsBatch(prefixes: string[], country: Country, concurrency = 10) {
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

export async function hintHit(term: string, country: Country): Promise<HintHit | null> {
	const prefixes = Array.from({ length: Math.min(term.length, 40) }, (_, i) => term.slice(0, i + 1));
	const lists = await Promise.all(prefixes.map((p) => searchHints(p, country)));
	for (const [i, list] of lists.entries()) {
		const position = list.indexOf(term);
		if (position >= 0) return { prefixLength: i + 1, position };
	}
	return null;
}

export async function analyzeKeyword(rawTerm: string, country: Country): Promise<KeywordAnalysis> {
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

const decodeXml = (s: string) =>
	s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
