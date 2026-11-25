import type { Country, KeywordAds } from "@asoreach/shared";
import { useEffect, useState } from "react";

const POLL_MS = 10_000;

export const ago = (ms: number) => {
	const minutes = Math.round((Date.now() - ms) / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
};

export function useKeywordAds(term: string, country: Country) {
	const [data, setData] = useState<KeywordAds | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [version, setVersion] = useState(0);

	useEffect(() => {
		if (!term) return;
		const controller = new AbortController();
		fetch(`/api/keyword-ads?${new URLSearchParams({ term, country })}`, { signal: controller.signal })
			.then((res) => res.json())
			.then((body: KeywordAds) => setData(body))
			.catch((err: Error) => err.name !== "AbortError" && setError(err.message));
		return () => controller.abort();
	}, [term, country, version]);

	const queued = data?.queuePosition != null;
	useEffect(() => {
		if (!queued) return;
		const timer = setTimeout(() => setVersion((v) => v + 1), POLL_MS);
		return () => clearTimeout(timer);
	}, [queued, data]);

	const refresh = async () => {
		const res = await fetch("/api/keyword-ads/refresh", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ term, country }),
		});
		setError(res.ok ? null : ((await res.json()) as { error: string }).error);
		setVersion((v) => v + 1);
	};

	return { data, error, refresh };
}
