import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type { Market } from "@asoreach/shared";

export const SESSION_PARAMETER = "/asoreach/apple-ads-session";
const BATCH_SIZE = 50;

const QUERY = `query getKeywordPopularitiesGql($adamId: String!, $storefronts: [String!]!, $keywordTerms: [String!]!) {
  recommendationV2 {
    getKeywordPopularities(adamId: $adamId, storefronts: $storefronts, keywordTerms: $keywordTerms) {
      name
      popularity
    }
  }
}`;

interface Session {
	adamId: string;
	userAgent: string;
	cookies: Record<string, string>;
}

export class AppleAdsSessionExpired extends Error {}

const ssm = new SSMClient({});

async function load(): Promise<Session> {
	const { Parameter } = await ssm.send(new GetParameterCommand({ Name: SESSION_PARAMETER, WithDecryption: true }));
	return JSON.parse(Parameter!.Value!) as Session;
}

function absorbCookies(current: Session, res: Response) {
	for (const header of res.headers.getSetCookie()) {
		const [pair] = header.split(";");
		const eq = pair.indexOf("=");
		current.cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
	}
}

async function fetchBatch(current: Session, terms: string[], country: Market) {
	const res = await fetch("https://app-ads.apple.com/reporting/graphql", {
		method: "POST",
		redirect: "manual",
		headers: {
			accept: "application/json, text/plain, */*",
			"content-type": "application/json",
			origin: "https://app-ads.apple.com",
			"user-agent": current.userAgent,
			cookie: Object.entries(current.cookies)
				.map(([k, v]) => `${k}=${v}`)
				.join("; "),
		},
		body: JSON.stringify({
			operationName: "getKeywordPopularitiesGql",
			variables: { adamId: current.adamId, storefronts: [country.toUpperCase()], keywordTerms: terms },
			query: QUERY,
		}),
	});
	if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400))
		throw new AppleAdsSessionExpired(`Apple Ads session rejected (${res.status})`);
	if (!res.ok) throw new Error(`Apple Ads ${res.status}`);
	absorbCookies(current, res);

	const body = (await res.json()) as {
		data?: { recommendationV2: { getKeywordPopularities: { name: string; popularity: number }[] } };
		errors?: { message: string }[];
	};
	if (!body.data) throw new AppleAdsSessionExpired(`Apple Ads error: ${body.errors?.[0]?.message}`);
	return body.data.recommendationV2.getKeywordPopularities;
}

export async function keywordPopularity(terms: string[], country: Market): Promise<Record<string, number>> {
	const current = await load();
	const result: Record<string, number> = {};
	for (let i = 0; i < terms.length; i += BATCH_SIZE) {
		for (const { name, popularity } of await fetchBatch(current, terms.slice(i, i + BATCH_SIZE), country)) {
			result[name] = popularity;
		}
	}
	return result;
}
