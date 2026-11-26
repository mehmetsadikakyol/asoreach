import type { Market } from "@asoreach/shared";
import { useState } from "react";
import { setTracked, useTrackedIds } from "../tracking";

export default function TrackButton({ country, appId }: { country: Market; appId: number }) {
	const { ids, refresh } = useTrackedIds();
	const [error, setError] = useState<string | null>(null);
	if (!ids) return null;
	const tracked = ids.some((t) => t.country === country && t.appId === appId);

	const toggle = () =>
		setTracked(country, appId, !tracked)
			.then(() => setError(null))
			.catch((err: Error) => setError(err.message))
			.finally(refresh);

	return (
		<>
			<button onClick={toggle} className={tracked ? "button-outline tracked" : "button-primary"}>
				{tracked ? "✓ Tracking" : "+ Track app"}
			</button>
			{error && <span className="error">{error}</span>}
		</>
	);
}
