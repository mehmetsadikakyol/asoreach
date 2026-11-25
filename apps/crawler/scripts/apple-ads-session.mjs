import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { GetParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";

const CURL_FILE = new URL("../../../config/apple-ads.curl", import.meta.url);
const PARAMETER = "/asoreach/apple-ads-session";

const curl = readFileSync(CURL_FILE, "utf8");
const request = curl.split(/^\s*curl /m).find((part) => part.includes("getKeywordPopularitiesGql"));
if (!request) throw new Error("No getKeywordPopularitiesGql request found in config/apple-ads.curl");

const arg = (flag) => [...request.matchAll(new RegExp(`${flag} \\$?'((?:[^'\\\\]|\\\\.)*)'`, "g"))].map((m) => m[1]);
const headers = Object.fromEntries(
	arg("-H").map((h) => {
		const i = h.indexOf(":");
		return [h.slice(0, i).trim().toLowerCase(), h.slice(i + 1).trim()];
	}),
);
const cookieHeader = arg("-b")[0] ?? headers.cookie;
const body = arg("--data-raw")[0];
const adamId = body.match(/"adamId":"(\d+)"/)?.[1];
if (!cookieHeader || !adamId) throw new Error("Cookie or adamId missing from the pasted request");

const cookies = Object.fromEntries(
	cookieHeader.split(";").map((pair) => {
		const i = pair.indexOf("=");
		return [pair.slice(0, i).trim(), pair.slice(i + 1).trim()];
	}),
);
if (!cookies.myacinfo) throw new Error("myacinfo cookie missing: copy the request again while signed in");

const ssm = new SSMClient({ region: process.env.AWS_REGION ?? "us-east-1" });
await ssm.send(
	new PutParameterCommand({
		Name: PARAMETER,
		Value: JSON.stringify({ adamId, userAgent: headers["user-agent"], cookies }),
		Type: "SecureString",
		Overwrite: true,
	}),
);
const { Parameter } = await ssm.send(new GetParameterCommand({ Name: PARAMETER }));
console.log(`Saved Apple Ads session (version ${Parameter.Version}, ${Object.keys(cookies).length} cookies, adamId ${adamId})`);

const env = Object.fromEntries(
	readFileSync(new URL("../.env", import.meta.url), "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => line.split("=")),
);
const url = execFileSync("aws", ["lambda", "get-function-url-config", "--function-name", "asoreach-crawler", "--query", "FunctionUrl", "--output", "text"])
	.toString()
	.trim();
const res = await fetch(`${url}keywords/popularity?${new URLSearchParams({ country: "us", terms: "video editor\nclip it" })}`, {
	headers: { "x-crawler-secret": env.CRAWLER_SECRET },
});
console.log(`Check from Lambda: ${res.status} ${await res.text()}`);
