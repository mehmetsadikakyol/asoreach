import type { Market } from "@asoreach/shared";

const TOKEN_URL = "https://appleid.apple.com/auth/oauth2/token";
const API_URL = "https://api.ads.apple.com/v1";
const CLIENT_SECRET_TTL_S = 300;
const TOKEN_MARGIN_MS = 60_000;
const PAGE_SIZE = 5000;

export interface Week {
	start: string;
	end: string;
}

export interface OfficialPopularity {
	searchTerm: string;
	searchPopularity1to100: number;
}

let token: { value: string; expiresAt: number } | null = null;

const base64url = (data: string | ArrayBuffer) =>
	btoa(String.fromCharCode(...(typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data))))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

async function clientSecret(env: Env) {
	const der = Uint8Array.from(atob(env.APPLE_ADS_PRIVATE_KEY.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
	const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
	const now = Math.floor(Date.now() / 1000);
	const unsigned = `${base64url(JSON.stringify({ alg: "ES256", kid: env.APPLE_ADS_KEY_ID }))}.${base64url(
		JSON.stringify({ sub: env.APPLE_ADS_CLIENT_ID, iss: env.APPLE_ADS_CLIENT_ID, aud: "https://appleid.apple.com", iat: now, exp: now + CLIENT_SECRET_TTL_S }),
	)}`;
	const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
	return `${unsigned}.${base64url(signature)}`;
}

async function accessToken(env: Env) {
	if (token && Date.now() < token.expiresAt - TOKEN_MARGIN_MS) return token.value;
	const res = await fetch(TOKEN_URL, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "client_credentials",
			client_id: env.APPLE_ADS_CLIENT_ID,
			client_secret: await clientSecret(env),
			scope: "searchadsorg",
		}),
	});
	if (!res.ok) throw new Error(`Apple Ads token ${res.status}: ${await res.text()}`);
	const body = await res.json<{ access_token: string; expires_in: number }>();
	token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
	return token.value;
}

export async function officialPopularity(env: Env, country: Market, week: Week): Promise<OfficialPopularity[]> {
	const rows: OfficialPopularity[] = [];
	for (let offset = 0; ; offset += PAGE_SIZE) {
		const res = await fetch(`${API_URL}/insights/apps/search-term-popularity/query`, {
			method: "POST",
			headers: {
				authorization: `Bearer ${await accessToken(env)}`,
				"content-type": "application/json",
				"X-AP-Context": `adAccountId=${env.APPLE_ADS_ACCOUNT_ID}`,
			},
			body: JSON.stringify({
				filters: [{ field: "countryOrRegion", operator: "EQUALS", value: [country.toUpperCase()] }],
				timeRange: { ...week, granularity: "WEEKLY_SUN_SAT" },
				pagination: { offset, pageSize: PAGE_SIZE },
			}),
		});
		if (!res.ok) throw new Error(`Apple Ads popularity ${country} ${res.status}: ${await res.text()}`);
		const page = (await res.json<{ result: { rows: OfficialPopularity[] } }>()).result.rows;
		rows.push(...page);
		if (page.length < PAGE_SIZE) return rows;
	}
}
