import { MIN_PASSWORD_LENGTH, normalizeEmail, type User } from "@asoreach/shared";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";

const SESSION_COOKIE = "session";
const OAUTH_COOKIE = "oauth";
const SESSION_TTL_S = 30 * 24 * 60 * 60;
const OAUTH_TTL_S = 10 * 60;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100_000;
const SENDER = { email: "noreply@asoreach.com", name: "ASOReach" };

type Purpose = "verify" | "reset";
export type AuthEnv = { Bindings: Env; Variables: { user: User } };

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (value: string) => Uint8Array.from(value.match(/../g)!, (b) => parseInt(b, 16));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const base64Url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
	return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

async function hashPassword(password: string) {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	return `${PBKDF2_ITERATIONS}$${hex(salt)}$${hex(await pbkdf2(password, salt, PBKDF2_ITERATIONS))}`;
}

async function verifyPassword(password: string, stored: string) {
	const [iterations, salt, hash] = stored.split("$");
	const expected = fromHex(hash);
	const actual = await pbkdf2(password, fromHex(salt), Number(iterations));
	return crypto.subtle.timingSafeEqual(actual, expected);
}

async function startSession(c: Context<AuthEnv>, userId: string) {
	const token = randomToken();
	await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
		.bind(await sha256(token), userId, Date.now() + SESSION_TTL_S * 1000)
		.run();
	setCookie(c, SESSION_COOKIE, token, { prefix: "host", path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: SESSION_TTL_S });
}

async function issueEmailToken(env: Env, userId: string, purpose: Purpose) {
	const token = randomToken();
	await env.DB.batch([
		env.DB.prepare("DELETE FROM email_tokens WHERE user_id = ? AND purpose = ?").bind(userId, purpose),
		env.DB.prepare("INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)").bind(
			await sha256(token),
			userId,
			purpose,
			Date.now() + (purpose === "verify" ? VERIFY_TTL_MS : RESET_TTL_MS),
		),
	]);
	return token;
}

async function consumeEmailToken(env: Env, token: string, purpose: Purpose) {
	const row = await env.DB.prepare("DELETE FROM email_tokens WHERE token_hash = ? AND purpose = ? RETURNING user_id, expires_at")
		.bind(await sha256(token), purpose)
		.first<{ user_id: string; expires_at: number }>();
	return row && row.expires_at > Date.now() ? row.user_id : null;
}

async function sendLinkEmail(env: Env, to: string, purpose: Purpose, token: string) {
	const link =
		purpose === "verify"
			? `${env.APP_URL}/api/auth/verify?${new URLSearchParams({ token })}`
			: `${env.APP_URL}/reset?${new URLSearchParams({ token })}`;
	const [subject, intro, action] =
		purpose === "verify"
			? ["Confirm your ASOReach account", "Confirm your email address to finish creating your ASOReach account.", "Confirm email"]
			: ["Reset your ASOReach password", "Someone asked to reset the password for your ASOReach account. If it was you, choose a new password below. The link expires in 1 hour.", "Reset password"];
	await env.EMAIL.send({
		from: SENDER,
		to,
		subject,
		text: `${intro}\n\n${action}: ${link}\n\nIf you didn't request this, you can ignore this email.`,
		html: `<p>${intro}</p><p><a href="${link}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;border-radius:8px;text-decoration:none">${action}</a></p><p style="color:#6b7280">If you didn't request this, you can ignore this email.</p>`,
	});
}

async function allowed(c: Context<AuthEnv>, action: string, email: string) {
	const { success } = await c.env.AUTH_LIMITER.limit({ key: `${action}:${email}` });
	return success;
}

export const currentUser = async (c: Context<AuthEnv>) => {
	const token = getCookie(c, SESSION_COOKIE, "host");
	if (!token) return null;
	return c.env.DB.prepare(
		"SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
	)
		.bind(await sha256(token), Date.now())
		.first<User>();
};

export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
	const user = await currentUser(c);
	if (!user) return c.json({ error: "Please sign in." }, 401);
	c.set("user", user);
	await next();
});

const auth = new Hono<AuthEnv>();

auth.get("/api/auth/me", async (c) => {
	const user = await currentUser(c);
	return user ? c.json(user) : c.json({ error: "Please sign in." }, 401);
});

auth.post("/api/auth/signup", async (c) => {
	const body = await c.req.json<{ email?: string; password?: string }>();
	const email = normalizeEmail(body.email ?? "");
	const password = body.password ?? "";
	if (!email) return c.json({ error: "Enter a valid email address." }, 400);
	if (password.length < MIN_PASSWORD_LENGTH) return c.json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` }, 400);
	if (!(await allowed(c, "signup", email))) return c.json({ error: "Too many attempts, try again in a minute." }, 429);

	const existing = await c.env.DB.prepare("SELECT id, email_verified_at FROM users WHERE email = ?")
		.bind(email)
		.first<{ id: string; email_verified_at: number | null }>();
	if (existing?.email_verified_at) return c.json({ error: "An account with this email already exists. Sign in instead." }, 409);

	const id = existing?.id ?? crypto.randomUUID();
	await c.env.DB.prepare(
		`INSERT INTO users (id, email, password_hash, created_at) VALUES (?1, ?2, ?3, ?4)
		ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash`,
	)
		.bind(id, email, await hashPassword(password), Date.now())
		.run();
	await sendLinkEmail(c.env, email, "verify", await issueEmailToken(c.env, id, "verify"));
	return c.json({ ok: true });
});

auth.get("/api/auth/verify", async (c) => {
	const userId = await consumeEmailToken(c.env, c.req.query("token") ?? "", "verify");
	if (!userId) return c.redirect("/?error=link_expired");
	await c.env.DB.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").bind(Date.now(), userId).run();
	await startSession(c, userId);
	return c.redirect("/");
});

auth.post("/api/auth/login", async (c) => {
	const body = await c.req.json<{ email?: string; password?: string }>();
	const email = normalizeEmail(body.email ?? "");
	if (!(await allowed(c, "login", email))) return c.json({ error: "Too many attempts, try again in a minute." }, 429);

	const user = await c.env.DB.prepare("SELECT id, password_hash, email_verified_at FROM users WHERE email = ?")
		.bind(email)
		.first<{ id: string; password_hash: string | null; email_verified_at: number | null }>();
	if (!user?.password_hash || !(await verifyPassword(body.password ?? "", user.password_hash)))
		return c.json({ error: "Wrong email or password." }, 401);
	if (!user.email_verified_at) {
		await sendLinkEmail(c.env, email, "verify", await issueEmailToken(c.env, user.id, "verify"));
		return c.json({ error: "Confirm your email first. We just sent you a new link." }, 403);
	}
	await startSession(c, user.id);
	return c.json({ ok: true });
});

auth.post("/api/auth/forgot", async (c) => {
	const email = normalizeEmail((await c.req.json<{ email?: string }>()).email ?? "");
	if (!(await allowed(c, "forgot", email))) return c.json({ error: "Too many attempts, try again in a minute." }, 429);
	const user = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
	if (user) await sendLinkEmail(c.env, email, "reset", await issueEmailToken(c.env, user.id, "reset"));
	return c.json({ ok: true });
});

auth.post("/api/auth/reset", async (c) => {
	const { token, password } = await c.req.json<{ token?: string; password?: string }>();
	if ((password ?? "").length < MIN_PASSWORD_LENGTH) return c.json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` }, 400);
	const userId = await consumeEmailToken(c.env, token ?? "", "reset");
	if (!userId) return c.json({ error: "This reset link has expired. Request a new one." }, 400);
	await c.env.DB.batch([
		c.env.DB.prepare("UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").bind(
			await hashPassword(password ?? ""),
			Date.now(),
			userId,
		),
		c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
	]);
	await startSession(c, userId);
	return c.json({ ok: true });
});

auth.post("/api/auth/logout", async (c) => {
	const token = getCookie(c, SESSION_COOKIE, "host");
	if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
	deleteCookie(c, SESSION_COOKIE, { prefix: "host", path: "/", secure: true });
	return c.json({ ok: true });
});

auth.get("/api/auth/google", async (c) => {
	const state = randomToken();
	const verifier = randomToken();
	setCookie(c, OAUTH_COOKIE, `${state}.${verifier}`, { prefix: "host", path: "/", httpOnly: true, secure: true, sameSite: "Lax", maxAge: OAUTH_TTL_S });
	const params = new URLSearchParams({
		client_id: c.env.GOOGLE_CLIENT_ID,
		redirect_uri: `${c.env.APP_URL}/api/auth/google/callback`,
		response_type: "code",
		scope: "openid email profile",
		state,
		code_challenge: base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
		code_challenge_method: "S256",
		prompt: "select_account",
	});
	return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

interface GoogleClaims {
	iss: string;
	aud: string;
	sub: string;
	email: string;
	email_verified: boolean;
	name?: string;
}

auth.get("/api/auth/google/callback", async (c) => {
	const [state, verifier] = (getCookie(c, OAUTH_COOKIE, "host") ?? "").split(".");
	deleteCookie(c, OAUTH_COOKIE, { prefix: "host", path: "/", secure: true });
	const code = c.req.query("code");
	if (!code || !state || c.req.query("state") !== state) return c.redirect("/?error=google_failed");

	const res = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		body: new URLSearchParams({
			code,
			client_id: c.env.GOOGLE_CLIENT_ID,
			client_secret: c.env.GOOGLE_CLIENT_SECRET,
			redirect_uri: `${c.env.APP_URL}/api/auth/google/callback`,
			grant_type: "authorization_code",
			code_verifier: verifier,
		}),
	});
	if (!res.ok) return c.redirect("/?error=google_failed");
	const { id_token } = await res.json<{ id_token: string }>();
	const claims = JSON.parse(atob(id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as GoogleClaims;
	if (claims.aud !== c.env.GOOGLE_CLIENT_ID || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) || !claims.email_verified)
		return c.redirect("/?error=google_failed");

	const email = normalizeEmail(claims.email);
	const now = Date.now();
	const user = await c.env.DB.prepare(
		`INSERT INTO users (id, email, name, google_sub, email_verified_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
		ON CONFLICT (email) DO UPDATE SET google_sub = excluded.google_sub, name = COALESCE(users.name, excluded.name),
			password_hash = CASE WHEN users.email_verified_at IS NULL THEN NULL ELSE users.password_hash END,
			email_verified_at = COALESCE(users.email_verified_at, excluded.email_verified_at)
		RETURNING id`,
	)
		.bind(crypto.randomUUID(), email, claims.name ?? null, claims.sub, now)
		.first<{ id: string }>();
	await startSession(c, user!.id);
	return c.redirect("/");
});

export default auth;
