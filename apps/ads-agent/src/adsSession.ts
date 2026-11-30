import { execFileSync } from "node:child_process";
import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { chromium, type Page } from "playwright";

const PARAMETER = "/asoreach/apple-ads-session";
const PROFILE_DIR = new URL("../.apple-ads-profile", import.meta.url).pathname;
const KEYCHAIN_SERVICE = "asoreach-apple-ads";
const HOME_URL = "https://app-ads.apple.com/cm/app";
const GRAPHQL_URL = "https://app-ads.apple.com/reporting/graphql";
const POPULARITY_QUERY = `query getKeywordPopularitiesGql($adamId: String!, $storefronts: [String!]!, $keywordTerms: [String!]!) {
  recommendationV2 {
    getKeywordPopularities(adamId: $adamId, storefronts: $storefronts, keywordTerms: $keywordTerms) {
      name
      popularity
    }
  }
}`;
const REFRESH_MS = 15 * 60_000;
const LOGIN_TIMEOUT_MS = 10 * 60_000;
const interactive = process.argv.includes("--login");

interface Session {
	adamId: string;
	userAgent: string;
	cookies: Record<string, string>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);
const notify = (message: string) =>
	execFileSync("osascript", ["-e", `display notification ${JSON.stringify(message)} with title "ASOReach"`]);

const ssm = new SSMClient({ region: process.env.AWS_REGION ?? "us-east-1" });
const { Parameter } = await ssm.send(new GetParameterCommand({ Name: PARAMETER, WithDecryption: true }));
const session = JSON.parse(Parameter!.Value!) as Session;

function credentials() {
	const keychain = (...args: string[]) => execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, ...args]).toString();
	return { account: keychain().match(/"acct"<blob>="([^"]+)"/)![1], password: keychain("-w").trim() };
}

async function signIn(page: Page) {
	const { account, password } = credentials();
	const form = page.frameLocator('iframe[src*="appleauth"]');
	await form.locator("#account_name_text_field").fill(account);
	await form.locator("#sign-in").click();
	await form.locator("#password_text_field").fill(password);
	const remember = form.locator("#remember-me");
	if (await remember.isVisible()) await remember.check({ force: true });
	await form.locator("#sign-in").click();
	await page.waitForURL((url) => url.hostname === "app-ads.apple.com", { timeout: interactive ? LOGIN_TIMEOUT_MS : 60_000 });
}

const context = await chromium.launchPersistentContext(PROFILE_DIR, {
	channel: "chrome",
	headless: !interactive,
	userAgent: interactive ? undefined : session.userAgent,
});
const page = context.pages()[0] ?? (await context.newPage());

async function signedIn() {
	const res = await context.request.post(GRAPHQL_URL, {
		maxRedirects: 0,
		headers: { origin: "https://app-ads.apple.com" },
		data: {
			operationName: "getKeywordPopularitiesGql",
			variables: { adamId: session.adamId, storefronts: ["US"], keywordTerms: ["video editor"] },
			query: POPULARITY_QUERY,
		},
	});
	return res.ok() && Boolean(((await res.json()) as { data?: unknown }).data);
}

async function refresh() {
	await page.goto(HOME_URL);
	if (!(await signedIn())) await signIn(page);
	if (interactive) session.userAgent = await page.evaluate(() => navigator.userAgent);
	session.cookies = Object.fromEntries((await context.cookies(GRAPHQL_URL)).map((c) => [c.name, c.value]));
	await ssm.send(new PutParameterCommand({ Name: PARAMETER, Value: JSON.stringify(session), Type: "SecureString", Overwrite: true }));
	log(`session saved (${Object.keys(session.cookies).length} cookies)`);
}

if (interactive) {
	await refresh();
	await context.close();
} else
	while (true) {
		await refresh().catch((err: Error) => {
			log("refresh failed", err.message);
			notify("Apple Ads sign-in needs you: run npm run ads-session:login in apps/ads-agent");
		});
		await sleep(REFRESH_MS);
	}
