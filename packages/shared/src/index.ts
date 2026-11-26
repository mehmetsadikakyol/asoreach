export const COUNTRIES = {
	us: { name: "United States", storefront: 143441 },
	tr: { name: "Türkiye", storefront: 143480 },
	gb: { name: "United Kingdom", storefront: 143444 },
	de: { name: "Germany", storefront: 143443 },
} as const;

export type Country = keyof typeof COUNTRIES;

export const isCountry = (value: string): value is Country => value in COUNTRIES;

export interface AppSummary {
	id: number;
	name: string;
	developer: string;
	icon: string;
	rating: number;
	ratingCount: number;
	price: string;
	genre: string;
}

export interface AppDetails extends AppSummary {
	bundleId: string;
	developerId: number;
	genreId: number;
	url: string;
	description: string;
	releaseNotes: string;
	version: string;
	released: string;
	updated: string;
	contentRating: string;
	sizeBytes: number;
	languages: string[];
	screenshots: string[];
	ipadScreenshots: string[];
}

export interface KeywordSearch {
	term: string;
	country: Country;
	appIds: number[];
}

export interface HintHit {
	prefixLength: number;
	position: number;
}

export interface KeywordAnalysis extends KeywordSearch {
	hint: HintHit | null;
	suggestions: string[];
	top: AppDetails[];
}

export type PopularitySource = "apple" | "estimate";

export interface KeywordReport extends KeywordAnalysis {
	popularity: number;
	popularitySource: PopularitySource;
	suggestionPopularity: Record<string, number>;
	difficulty: number;
	fetchedAt: number;
}

export type AdPlacement = "APPSTORE_SEARCH_RESULTS" | "APPSTORE_TODAY_TAB" | "APPSTORE_SEARCH_TAB";

export interface AdCountryActivity {
	country: string;
	placements: AdPlacement[];
	ads: number;
	first: string;
	last: string;
}

export interface AdCreative {
	format: string;
	pictureUrl: string | null;
	videoUrl: string | null;
	orientation: string;
	countries: string[];
	first: string;
	last: string;
}

export type AdPeriod = "LAST_90_DAYS" | "LAST_YEAR";

export interface AdActivity {
	appId: number;
	period: AdPeriod;
	dataStart: string;
	dataEnd: string;
	totalAds: number;
	countries: AdCountryActivity[];
	creatives: AdCreative[];
	targeting: { age: boolean; gender: boolean; location: boolean; customerType: boolean };
}

export const AD_TRACKING_COUNTRIES: Country[] = ["us"];

export interface ScannedCard {
	name: string;
	ad: boolean;
}

export interface AdJob {
	term: string;
	country: Country;
}

export interface AdScanResult extends AdJob {
	device: string;
	cards: ScannedCard[];
}

export interface ResolvedCard extends ScannedCard {
	position: number;
	appId: number | null;
	developer: string | null;
	icon: string | null;
}

export interface AdShare {
	seen: number;
	top: number;
}

export interface Bidder {
	appId: number;
	name: string;
	developer: string;
	icon: string;
	week: AdShare;
	month: AdShare;
	firstSeen: number;
	lastSeen: number;
}

export interface KeywordAds {
	term: string;
	country: Country;
	supported: boolean;
	lastScannedAt: number | null;
	canRefresh: boolean;
	queuePosition: number | null;
	scans7d: number;
	scans30d: number;
	latest: ResolvedCard[];
	bidders: Bidder[];
}

export const normalizeTerm = (term: string) => term.trim().toLowerCase().replace(/\s+/g, " ");

export function popularity(hint: HintHit | null): number {
	if (!hint) return 5;
	const hintRank = (hint.prefixLength - 1) * 10 + hint.position;
	return Math.round(5 + 95 * Math.exp(-hintRank / 43));
}

export function difficulty(term: string, top: AppDetails[]): number {
	if (top.length === 0) return 0;
	const words = normalizeTerm(term).split(" ");
	const scores = top.slice(0, 10).map((app) => {
		const strength = Math.min(1, Math.log10(app.ratingCount + 1) / 6);
		const name = app.name.toLowerCase();
		return strength * (words.every((w) => name.includes(w)) ? 1 : 0.6);
	});
	return Math.round((100 * scores.reduce((a, b) => a + b, 0)) / 10);
}
