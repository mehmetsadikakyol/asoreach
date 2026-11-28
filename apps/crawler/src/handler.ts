import { isMarket, type Chart, type Market } from "@asoreach/shared";
import { adActivity } from "./adRepository";
import { AppleAdsSessionExpired, keywordPopularity } from "./appleAds";
import { analyzeKeyword, chartApps, hintsBatch, keywordSearch, lookupApps, ratings, searchApps, searchBatch, searchHints, topCharts } from "./apple";

interface FunctionUrlEvent {
	rawPath: string;
	headers: Record<string, string | undefined>;
	queryStringParameters?: Record<string, string | undefined>;
}

const json = (statusCode: number, body: unknown) => ({
	statusCode,
	headers: { "content-type": "application/json" },
	body: JSON.stringify(body),
});

const routes: Record<string, (q: Record<string, string | undefined>, country: Market) => Promise<unknown>> = {
	"/apps/search": (q, country) => searchApps(q.term ?? "", country),
	"/apps/lookup": (q, country) => lookupApps((q.ids ?? "").split(",").map(Number), country),
	"/apps/ratings": (q, country) => ratings((q.ids ?? "").split(",").map(Number), country),
	"/charts": (_q, country) => topCharts(country),
	"/charts/top": (q, country) => chartApps(country, Number(q.genre), q.chart as Chart),
	"/keywords/search": (q, country) => keywordSearch(q.term ?? "", country),
	"/keywords/search-batch": (q, country) => searchBatch((q.terms ?? "").split("\n").filter(Boolean), country),
	"/keywords/hints": (q, country) => searchHints(q.term ?? "", country),
	"/keywords/hints-batch": (q, country) => hintsBatch((q.prefixes ?? "").split("\n"), country, Number(q.concurrency ?? 10)),
	"/keywords/analyze": (q, country) => analyzeKeyword(q.term ?? "", country),
	"/ads/activity": (q) => adActivity(Number(q.id)),
	"/keywords/popularity": (q, country) => keywordPopularity((q.terms ?? "").split("\n").filter(Boolean), country),
};

export async function handler(event: FunctionUrlEvent) {
	if (event.headers["x-crawler-secret"] !== process.env.CRAWLER_SECRET) return json(401, { error: "unauthorized" });

	const route = routes[event.rawPath];
	if (!route) return json(404, { error: "not found" });

	const q = event.queryStringParameters ?? {};
	const country = q.country ?? "us";
	if (!isMarket(country)) return json(400, { error: "unsupported country" });

	try {
		return json(200, await route(q, country));
	} catch (err) {
		if (err instanceof AppleAdsSessionExpired) return json(503, { error: "apple_ads_session_expired", detail: err.message });
		return json(502, { error: (err as Error).message });
	}
}
