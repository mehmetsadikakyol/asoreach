import { MIN_PASSWORD_LENGTH } from "@asoreach/shared";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { postJson } from "../auth";
import { AuthCard } from "./Login";

export default function Reset({ onSignedIn }: { onSignedIn: () => void }) {
	const [params] = useSearchParams();
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const submit = async (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		try {
			await postJson("/api/auth/reset", { token: params.get("token"), password: String(new FormData(e.currentTarget).get("password")) });
			onSignedIn();
		} catch (err) {
			setError((err as Error).message);
		} finally {
			setBusy(false);
		}
	};

	return (
		<AuthCard title="Choose a new password">
			<form onSubmit={submit} className="auth-form">
				<label>
					New password
					<input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
				</label>
				{error && <p className="error">{error}</p>}
				<button type="submit" disabled={busy}>
					Save and sign in
				</button>
			</form>
			<p className="auth-links muted">
				<Link to="/forgot">Request a new link</Link>
			</p>
		</AuthCard>
	);
}
