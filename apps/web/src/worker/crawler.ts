import type { AdActivity, AppDetails, AppSummary, Chart, KeywordAnalysis, Market } from "@asoreach/shared";

export class AppleAdsSessionExpired extends Error {}

async function request(env: Env, path: string, params: Record<string, string>) {
	const res = await fetch(`${env.CRAWLER_URL}${path}?${new URLSearchParams(params)}`, {
		headers: { "x-crawler-secret": env.CRAWLER_SECRET },
	});
	if (res.status === 503) throw new AppleAdsSessionExpired(await res.text());
	if (!res.ok) throw new Error(`crawler ${res.status} on ${path}`);
	return res;
}

const crawl = async <T>(env: Env, path: string, params: Record<string, string>) =>
	(await request(env, path, params)).json() as Promise<T>;

export const searchApps = (env: Env, term: string, country: Market) =>
	crawl<AppSummary[]>(env, "/apps/search", { term, country });

export const adActivity = (env: Env, appId: number) => crawl<AdActivity>(env, "/ads/activity", { id: String(appId) });

export const analyzeKeyword = (env: Env, term: string, country: Market) =>
	crawl<KeywordAnalysis>(env, "/keywords/analyze", { term, country });

export const lookupApps = (env: Env, ids: number[], country: Market) =>
	crawl<AppDetails[]>(env, "/apps/lookup", { ids: ids.join(","), country });

export const keywordPopularity = (env: Env, terms: string[], country: Market) =>
	crawl<Record<string, number>>(env, "/keywords/popularity", { terms: terms.join("\n"), country });

export const topChartsJson = async (env: Env, country: Market) => (await request(env, "/charts", { country })).text();

export const ratingsJson = async (env: Env, ids: number[], country: Market) =>
	(await request(env, "/apps/ratings", { ids: ids.join(","), country })).text();

export const searchBatch = (env: Env, terms: string[], country: Market) =>
	crawl<Record<string, number[] | null>>(env, "/keywords/search-batch", { country, terms: terms.join("\n") });

export const chartApps = (env: Env, country: Market, genre: number, chart: Chart) =>
	crawl<AppSummary[]>(env, "/charts/top", { country, genre: String(genre), chart });
