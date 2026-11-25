import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import type { Country } from "@asoreach/shared";

export const SESSION_PARAMETER = "/asoreach/apple-ads-session";
const SAVE_INTERVAL_MS = 10 * 60 * 1000;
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
let session: Session | null = null;
let savedAt = 0;

async function load(): Promise<Session> {
	if (session) return session;
	const { Parameter } = await ssm.send(new GetParameterCommand({ Name: SESSION_PARAMETER, WithDecryption: true }));
	session = JSON.parse(Parameter!.Value!) as Session;
	savedAt = Date.now();
	return session;
}

async function absorbCookies(current: Session, res: Response) {
	let changed = false;
	for (const header of res.headers.getSetCookie()) {
		const [pair] = header.split(";");
		const eq = pair.indexOf("=");
		const name = pair.slice(0, eq).trim();
		const value = pair.slice(eq + 1).trim();
		if (current.cookies[name] !== value) {
			current.cookies[name] = value;
			changed = true;
		}
	}
	if (changed && Date.now() - savedAt > SAVE_INTERVAL_MS) {
		await ssm.send(
			new PutParameterCommand({ Name: SESSION_PARAMETER, Value: JSON.stringify(current), Type: "SecureString", Overwrite: true }),
		);
		savedAt = Date.now();
	}
}

async function fetchBatch(current: Session, terms: string[], country: Country) {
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
	if (res.status === 401 || res.status === 403 || (res.status >= 300 && res.status < 400)) {
		session = null;
		throw new AppleAdsSessionExpired(`Apple Ads session rejected (${res.status})`);
	}
	if (!res.ok) throw new Error(`Apple Ads ${res.status}`);
	await absorbCookies(current, res);

	const body = (await res.json()) as {
		data?: { recommendationV2: { getKeywordPopularities: { name: string; popularity: number }[] } };
		errors?: { message: string }[];
	};
	if (!body.data) throw new AppleAdsSessionExpired(`Apple Ads error: ${body.errors?.[0]?.message}`);
	return body.data.recommendationV2.getKeywordPopularities;
}

export async function keywordPopularity(terms: string[], country: Country): Promise<Record<string, number>> {
	const current = await load();
	const result: Record<string, number> = {};
	for (let i = 0; i < terms.length; i += BATCH_SIZE) {
		for (const { name, popularity } of await fetchBatch(current, terms.slice(i, i + BATCH_SIZE), country)) {
			result[name] = popularity;
		}
	}
	return result;
}
