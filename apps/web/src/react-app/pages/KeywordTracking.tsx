import { MAX_SEARCH_RANK, type KeywordTracking as KeywordTrackingData, type Market, type TrackedApp, type TrackedKeyword } from "@asoreach/shared";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi } from "../api";
import { countryName, flag } from "../country";

const appKey = (app: TrackedApp) => `${app.country}:${app.app.id}`;

export default function KeywordTracking() {
	const [params, setParams] = useSearchParams();
	const { data: apps, error } = useApi<TrackedApp[]>("/api/tracked");

	if (error) return <p className="error">{error}</p>;
	if (!apps) return <p className="muted">Loading…</p>;

	const selected = apps.find((app) => appKey(app) === params.get("app")) ?? apps[0];

	return (
		<section>
			<div className="page-head">
				<h1>Keyword Tracking</h1>
				<p className="muted">Daily App Store search ranks, top {MAX_SEARCH_RANK}, for the apps you track.</p>
			</div>
			{!selected ? (
				<div className="card">
					<p className="muted">
						Track an app on <Link to="/">My Apps</Link> to start tracking its keywords.
					</p>
				</div>
			) : (
				<>
					<div className="card tracking-app">
						<img src={selected.app.icon} alt="" className="icon-sm" />
						<select className="select" value={appKey(selected)} onChange={(e) => setParams({ app: e.target.value })} aria-label="App">
							{apps.map((app) => (
								<option key={appKey(app)} value={appKey(app)}>
									{flag(app.country)} {app.app.name}
								</option>
							))}
						</select>
						<span className="muted">
							{countryName(selected.country)} App Store · <Link to={`/app/${selected.country}/${selected.app.id}`}>App details</Link>
						</span>
					</div>
					<AppKeywords key={appKey(selected)} country={selected.country} appId={selected.app.id} />
				</>
			)}
		</section>
	);
}

function AppKeywords({ country, appId }: { country: Market; appId: number }) {
	const [version, setVersion] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const base = `/api/keyword-tracking/${country}/${appId}`;
	const { data, loading } = useApi<KeywordTrackingData>(`${base}?v=${version}`);
	const reload = () => setVersion((v) => v + 1);

	const add = async (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const form = e.currentTarget;
		const term = String(new FormData(form).get("term")).trim();
		if (!term) return;
		setAdding(true);
		const res = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ term }) });
		setAdding(false);
		if (!res.ok) return setError(((await res.json()) as { error: string }).error);
		setError(null);
		form.reset();
		reload();
	};

	const remove = (term: string) => fetch(`${base}/${encodeURIComponent(term)}`, { method: "DELETE" }).then(reload);

	return (
		<div className="card">
			<form onSubmit={add} className="searchbar add-app">
				<input name="term" placeholder="Add a keyword to track" />
				<button disabled={adding}>{adding ? "Adding…" : "Add"}</button>
			</form>
			{error && <p className="error">{error}</p>}
			{data && (
				<p className="muted tracking-note">
					Keywords from our {data.poolSize.toLocaleString()}-keyword {countryName(country)} pool where this app ranks in the top {MAX_SEARCH_RANK} are added
					automatically. The whole pool is scanned once a week; tracked keywords are checked every day.
				</p>
			)}
			{loading && !data ? (
				<p className="muted">Loading…</p>
			) : data?.keywords.length === 0 ? (
				<p className="muted">No keywords yet. Add one above, or wait for this week's pool scan to find the ones this app ranks for.</p>
			) : (
				<table className="table">
					<thead>
						<tr>
							<th>Keyword</th>
							<th>Popularity</th>
							<th>Rank</th>
							<th>7-day change</th>
							<th>Best (30 days)</th>
							<th />
						</tr>
					</thead>
					<tbody>
						{data?.keywords.map((keyword) => (
							<tr key={keyword.term}>
								<td>
									<Link to={`/keywords?${new URLSearchParams({ term: keyword.term, country })}`}>{keyword.term}</Link>
									{keyword.added && <span className="badge">Added</span>}
								</td>
								<td>{keyword.popularity ?? "—"}</td>
								<td>
									<Rank keyword={keyword} />
								</td>
								<td>
									<Change change={keyword.change} />
								</td>
								<td>{keyword.best ? `#${keyword.best}` : "—"}</td>
								<td>
									{keyword.added && (
										<button className="link-button" onClick={() => remove(keyword.term)}>
											Remove
										</button>
									)}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}

function Rank({ keyword }: { keyword: TrackedKeyword }) {
	if (keyword.rank) return <strong>#{keyword.rank}</strong>;
	return <span className="muted">{keyword.scannedAt ? `> ${MAX_SEARCH_RANK}` : "Scanning…"}</span>;
}

function Change({ change }: { change: number | null }) {
	if (!change) return <span className="muted">—</span>;
	return <span className={change > 0 ? "delta-up" : "delta-down"}>{change > 0 ? `▲ ${change}` : `▼ ${-change}`}</span>;
}
