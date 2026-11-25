import type { AdActivity, AppDetails, AppSummary, Country, KeywordAnalysis } from "@asoreach/shared";

export class AppleAdsSessionExpired extends Error {}

async function crawl<T>(env: Env, path: string, params: Record<string, string>): Promise<T> {
	const res = await fetch(`${env.CRAWLER_URL}${path}?${new URLSearchParams(params)}`, {
		headers: { "x-crawler-secret": env.CRAWLER_SECRET },
	});
	if (res.status === 503) throw new AppleAdsSessionExpired(await res.text());
	if (!res.ok) throw new Error(`crawler ${res.status} on ${path}`);
	return res.json() as Promise<T>;
}

export const searchApps = (env: Env, term: string, country: Country) =>
	crawl<AppSummary[]>(env, "/apps/search", { term, country });

export const adActivity = (env: Env, appId: number) => crawl<AdActivity>(env, "/ads/activity", { id: String(appId) });

export const analyzeKeyword = (env: Env, term: string, country: Country) =>
	crawl<KeywordAnalysis>(env, "/keywords/analyze", { term, country });

export const lookupApps = (env: Env, ids: number[], country: Country) =>
	crawl<AppDetails[]>(env, "/apps/lookup", { ids: ids.join(","), country });

export const keywordPopularity = (env: Env, terms: string[], country: Country) =>
	crawl<Record<string, number>>(env, "/keywords/popularity", { terms: terms.join("\n"), country });
