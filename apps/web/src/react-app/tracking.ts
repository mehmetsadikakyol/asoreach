import type { Market } from "@asoreach/shared";
import { useEffect, useState } from "react";

export function useTrackedIds() {
	const [ids, setIds] = useState<{ country: Market; appId: number }[] | null>(null);
	const [version, setVersion] = useState(0);

	useEffect(() => {
		fetch("/api/tracked/ids")
			.then((res) => res.json() as Promise<{ country: Market; appId: number }[]>)
			.then(setIds);
	}, [version]);

	return { ids, refresh: () => setVersion((v) => v + 1) };
}

export async function setTracked(country: Market, appId: number, tracked: boolean) {
	const res = await fetch(tracked ? "/api/tracked" : `/api/tracked/${country}/${appId}`, {
		method: tracked ? "POST" : "DELETE",
		headers: { "content-type": "application/json" },
		body: tracked ? JSON.stringify({ country, appId }) : undefined,
	});
	if (!res.ok) throw new Error(((await res.json()) as { error: string }).error);
}
