import { MIN_PASSWORD_LENGTH } from "@asoreach/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { postJson } from "../auth";

type Mode = "login" | "signup" | "forgot";

const ERRORS: Record<string, string> = {
	link_expired: "That link has expired or was already used. Sign in or request a new one.",
	google_failed: "Google sign-in didn't complete. Please try again.",
};

const COPY: Record<Mode, { title: string; submit: string }> = {
	login: { title: "Sign in to ASOReach", submit: "Sign in" },
	signup: { title: "Create your account", submit: "Create account" },
	forgot: { title: "Reset your password", submit: "Send reset link" },
};

export default function Login({ mode, onSignedIn }: { mode: Mode; onSignedIn: () => void }) {
	const [params] = useSearchParams();
	const [error, setError] = useState<string | null>(ERRORS[params.get("error") ?? ""] ?? null);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const submit = async (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const form = new FormData(e.currentTarget);
		const body = { email: String(form.get("email")), password: String(form.get("password") ?? "") };
		setBusy(true);
		setError(null);
		try {
			await postJson(`/api/auth/${mode}`, body);
			if (mode === "login") onSignedIn();
			else
				setNotice(
					mode === "signup"
						? `We sent a confirmation link to ${body.email}. Open it to finish creating your account.`
						: `If an account exists for ${body.email}, a reset link is on its way.`,
				);
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<AuthCard title={COPY[mode].title}>
			{notice ? (
				<p className="notice">{notice}</p>
			) : (
				<>
					{mode !== "forgot" && (
						<>
							<a href="/api/auth/google" className="google-button">
								<GoogleLogo /> Continue with Google
							</a>
							<div className="divider">or</div>
						</>
					)}
					<form onSubmit={submit} className="auth-form">
						<label>
							Email
							<input name="email" type="email" autoComplete="email" required />
						</label>
						{mode !== "forgot" && (
							<label>
								Password
								<input
									name="password"
									type="password"
									autoComplete={mode === "signup" ? "new-password" : "current-password"}
									minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : undefined}
									required
								/>
							</label>
						)}
						{error && <p className="error">{error}</p>}
						<button type="submit" disabled={busy}>
							{COPY[mode].submit}
						</button>
					</form>
				</>
			)}
			<p className="auth-links muted">
				{mode === "login" ? (
					<>
						<Link to="/forgot">Forgot password?</Link> · No account? <Link to="/signup">Sign up</Link>
					</>
				) : (
					<>
						Already have an account? <Link to="/">Sign in</Link>
					</>
				)}
			</p>
		</AuthCard>
	);
}

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="auth-page">
			<div className="auth-card">
				<div className="logo">
					<img src="/favicon.svg" alt="" />
					ASOReach
				</div>
				<h1>{title}</h1>
				{children}
			</div>
			<p className="muted auth-tagline">Keyword research, download & revenue estimates and Apple Search Ads intelligence.</p>
		</div>
	);
}

function GoogleLogo() {
	return (
		<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
			<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
			<path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
			<path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z" />
			<path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.7l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
		</svg>
	);
}
