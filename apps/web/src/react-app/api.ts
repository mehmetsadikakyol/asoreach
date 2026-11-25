import { useEffect, useState } from "react";

export function useApi<T>(url: string | null) {
	const [state, setState] = useState<{ url: string | null; data?: T; error?: string }>({ url: null });

	useEffect(() => {
		if (!url) return;
		const controller = new AbortController();
		fetch(url, { signal: controller.signal })
			.then(async (res) => {
				const body = await res.json();
				setState(res.ok ? { url, data: body as T } : { url, error: (body as { error: string }).error });
			})
			.catch((err: Error) => {
				if (err.name !== "AbortError") setState({ url, error: err.message });
			});
		return () => controller.abort();
	}, [url]);

	const current = state.url === url;
	return {
		data: current ? state.data : undefined,
		error: current ? state.error : undefined,
		loading: url !== null && !current,
	};
}
