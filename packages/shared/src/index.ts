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
	country: Market;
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

export const AD_TRACKING_COUNTRIES: Market[] = ["us"];

export const STOREFRONTS = {
	us: 143441,
	cn: 143465,
	jp: 143462,
	gb: 143444,
	de: 143443,
	kr: 143466,
	fr: 143442,
	ca: 143455,
	au: 143460,
	tw: 143470,
	br: 143503,
	in: 143467,
	it: 143450,
	es: 143454,
	mx: 143468,
	tr: 143480,
	id: 143476,
	sa: 143479,
	nl: 143452,
	hk: 143463,
	ru: 143469,
} as const;

export type Market = keyof typeof STOREFRONTS;

export const isMarket = (value: string): value is Market => value in STOREFRONTS;

export const MARKETS = Object.keys(STOREFRONTS) as Market[];

export type Chart = "free" | "paid" | "grossing";

export const isChart = (value: string): value is Chart => value === "free" || value === "paid" || value === "grossing";

export const ALL_APPS_GENRE = 36;

export const GENRES: Record<number, string> = {
	36: "All Apps",
	6000: "Business",
	6001: "Weather",
	6002: "Utilities",
	6003: "Travel",
	6004: "Sports",
	6005: "Social Networking",
	6006: "Reference",
	6007: "Productivity",
	6008: "Photo & Video",
	6009: "News",
	6010: "Navigation",
	6011: "Music",
	6012: "Lifestyle",
	6013: "Health & Fitness",
	6014: "Games",
	6015: "Finance",
	6016: "Entertainment",
	6017: "Education",
	6018: "Books",
	6020: "Medical",
	6023: "Food & Drink",
	6024: "Shopping",
	6026: "Developer Tools",
	6027: "Graphics & Design",
	7001: "Action Games",
	7002: "Adventure Games",
	7003: "Casual Games",
	7004: "Board Games",
	7005: "Card Games",
	7006: "Casino Games",
	7009: "Family Games",
	7011: "Music Games",
	7012: "Puzzle Games",
	7013: "Racing Games",
	7014: "Role Playing Games",
	7015: "Simulation Games",
	7016: "Sports Games",
	7017: "Strategy Games",
	7018: "Trivia Games",
	7019: "Word Games",
};

export interface ChartRank {
	country: Market;
	chart: Chart;
	genre: number;
	rank: number;
}

export interface Estimate {
	daily: number;
	basis: "chart" | "ratings" | "revenue" | "downloads" | "below-chart";
	countries: number;
}

export interface AppEstimates {
	date: string | null;
	ranks: ChartRank[];
	downloads: Estimate | null;
	revenue: Estimate | null;
}

export interface CountryRatings {
	country: Market;
	total: number;
	rating: number;
	week: number;
	month: number;
}

export interface DailyRatings {
	date: string;
	added: number;
}

export interface AppRatings {
	since: string | null;
	total: number;
	week: number;
	month: number;
	daily: DailyRatings[];
	countries: CountryRatings[];
}

export const MAX_SEARCH_RANK = 250;
export const RANK_HISTORY_RANGES = [30, 90, 180, 365];

export interface RankPoint {
	date: string;
	rank: number | null;
}

export interface TrackedKeyword {
	term: string;
	popularity: number | null;
	rank: number | null;
	change: number | null;
	best: number | null;
	scannedAt: string | null;
	added: boolean;
	pool: boolean;
}

export interface KeywordTracking {
	poolSize: number;
	keywords: TrackedKeyword[];
}

export interface ScannedCard {
	name: string;
	ad: boolean;
}

export interface AdJob {
	term: string;
	country: Market;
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

export interface AppAdKeyword {
	term: string;
	popularity: number | null;
	scans7d: number;
	scans30d: number;
	week: AdShare;
	month: AdShare;
	lastSeen: number;
}

export interface AppSearchAds {
	country: Market;
	scannedKeywords: number;
	keywords: AppAdKeyword[];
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
	country: Market;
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

export interface ChartStanding {
	overall: number | null;
	category: number | null;
}

const DIFFICULTY_SLOTS = 10;
const DAY_MS = 86_400_000;

const nameMatch = (words: string[], name: string) => {
	const tokens = name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
	const matched = words.filter((w) => tokens.some((t) => t === w || t === `${w}s` || w === `${t}s`)).length;
	return matched === words.length ? 1 : matched > 0 ? 0.8 : 0.6;
};

const freshness = (updated: string) => {
	const days = (Date.now() - Date.parse(updated)) / DAY_MS;
	return days <= 90 ? 1 : days <= 365 ? 0.85 : 0.65;
};

const chartStrength = (standing: ChartStanding | undefined) => {
	if (standing?.overall) return 1 - (standing.overall - 1) / 400;
	if (standing?.category) return 0.7 - (standing.category - 1) / 400;
	return 0;
};

export function difficulty(term: string, top: AppDetails[], charts: Record<number, ChartStanding>): number {
	const words = normalizeTerm(term).split(" ");
	const weight = (i: number) => 1 / Math.sqrt(i + 1);
	const total = Array.from({ length: DIFFICULTY_SLOTS }, (_, i) => weight(i)).reduce((a, b) => a + b, 0);
	const score = top.slice(0, DIFFICULTY_SLOTS).reduce((sum, app, i) => {
		const size = Math.max(Math.min(1, Math.log10(app.ratingCount + 1) / 6), chartStrength(charts[app.id]));
		const quality = app.ratingCount > 0 && app.rating < 3.5 ? 0.85 : 1;
		return sum + weight(i) * size * quality * freshness(app.updated) * nameMatch(words, app.name);
	}, 0);
	return Math.round((100 * score) / total);
}

export interface User {
	id: string;
	email: string;
	name: string | null;
}

export interface TrackedApp {
	country: Market;
	app: AppSummary;
	estimates: AppEstimates;
	trackedAt: number;
}

export const MIN_PASSWORD_LENGTH = 8;

export const normalizeEmail = (value: string) => {
	const email = value.trim().toLowerCase();
	return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
};
