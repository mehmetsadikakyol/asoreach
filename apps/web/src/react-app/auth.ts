import type { User } from "@asoreach/shared";
import { createContext, useContext, useEffect, useState } from "react";

export const AuthContext = createContext<{ user: User; logout: () => Promise<void> } | null>(null);

export const useAuth = () => useContext(AuthContext)!;

export function useSession() {
	const [user, setUser] = useState<User | null | undefined>(undefined);
	const [version, setVersion] = useState(0);

	useEffect(() => {
		fetch("/api/auth/me")
			.then((res) => (res.ok ? (res.json() as Promise<User>) : null))
			.then(setUser);
	}, [version]);

	const logout = async () => {
		await fetch("/api/auth/logout", { method: "POST" });
		setUser(null);
	};

	return { user, refresh: () => setVersion((v) => v + 1), logout };
}

export async function postJson(url: string, body: unknown) {
	const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	if (!res.ok) throw new Error(((await res.json()) as { error: string }).error);
}
