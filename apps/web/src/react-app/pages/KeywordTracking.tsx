import { isMarket, MAX_SEARCH_RANK, type KeywordTracking as KeywordTrackingData, type Market, type TrackedApp, type TrackedKeyword } from "@asoreach/shared";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi } from "../api";
import { countryName, flag, MARKET_OPTIONS } from "../country";
import RankHistory from "./RankHistory";

type SortKey = "popularity" | "rank";
type Source = "all" | "added" | "pool";
type Bound = { op: ">" | "<"; value: string };

const SOURCES: { value: Source; label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "added", label: "Added" },
	{ value: "pool", label: "From pool" },
];

const withinBound = (value: number | null, { op, value: limit }: Bound) =>
	limit === "" || (value !== null && (op === ">" ? value > Number(limit) : value < Number(limit)));

export default function KeywordTracking() {
	const [params, setParams] = useSearchParams();
	const { data: apps, error } = useApi<TrackedApp[]>("/api/tracked");

	if (error) return <p className="error">{error}</p>;
	if (!apps) return <p className="muted">Loading…</p>;

	const selected = apps.find((app) => String(app.app.id) === params.get("app")) ?? apps[0];
	const requested = params.get("country") ?? "";
	const country: Market = isMarket(requested) ? requested : (selected?.country ?? "us");
	const uniqueApps = apps.filter((app, i) => apps.findIndex((other) => other.app.id === app.app.id) === i);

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
						<select className="select" value={selected.app.id} onChange={(e) => setParams({ app: e.target.value })} aria-label="App">
							{uniqueApps.map((app) => (
								<option key={app.app.id} value={app.app.id}>
									{app.app.name}
								</option>
							))}
						</select>
						<select
							className="select"
							value={country}
							onChange={(e) => setParams({ app: String(selected.app.id), country: e.target.value })}
							aria-label="Country"
						>
							{MARKET_OPTIONS.map((market) => (
								<option key={market} value={market}>
									{flag(market)} {countryName(market)}
								</option>
							))}
						</select>
						<Link to={`/app/${country}/${selected.app.id}`} className="muted">
							App details
						</Link>
					</div>
					<AppKeywords key={`${country}:${selected.app.id}`} country={country} appId={selected.app.id} />
				</>
			)}
		</section>
	);
}

function AppKeywords({ country, appId }: { country: Market; appId: number }) {
	const [version, setVersion] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "rank", dir: 1 });
	const [source, setSource] = useState<Source>("all");
	const [popularity, setPopularity] = useState<Bound>({ op: ">", value: "" });
	const [rank, setRank] = useState<Bound>({ op: "<", value: "" });
	const [history, setHistory] = useState<string | null>(null);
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

	const toggleSort = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : key === "rank" ? 1 : -1 }));
	const all = data?.keywords ?? [];
	const keywords = all
		.filter(
			(k) =>
				(source === "all" || k[source]) &&
				withinBound(k.popularity, popularity) &&
				withinBound(k.scannedAt && !k.rank ? MAX_SEARCH_RANK + 1 : k.rank, rank),
		)
		.sort((a, b) => {
			const x = a[sort.key];
			const y = b[sort.key];
			return x === null || y === null ? Number(x === null) - Number(y === null) : (x - y) * sort.dir;
		});
	const sortHeader = (key: SortKey, label: string) => (
		<th aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
			<button className="sort-button" onClick={() => toggleSort(key)}>
				{label} {sort.key === key && (sort.dir === 1 ? "▲" : "▼")}
			</button>
		</th>
	);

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
			{all.length > 0 && (
				<div className="tracking-filters">
					<div className="tabs">
						{SOURCES.map(({ value, label }) => (
							<button key={value} className={source === value ? "active" : ""} onClick={() => setSource(value)}>
								{label}
							</button>
						))}
					</div>
					<BoundFilter label="Popularity" bound={popularity} onChange={setPopularity} max={100} />
					<BoundFilter label="Rank" bound={rank} onChange={setRank} max={MAX_SEARCH_RANK} />
					<span className="muted">
						{keywords.length} of {all.length} keywords
					</span>
				</div>
			)}
			{loading && !data ? (
				<p className="muted">Loading…</p>
			) : data?.keywords.length === 0 ? (
				<p className="muted">No keywords yet in {countryName(country)}. Add one above, or wait for this week's pool scan to find the ones this app ranks for.</p>
			) : (
				<table className="table">
					<thead>
						<tr>
							<th>Keyword</th>
							{sortHeader("popularity", "Popularity")}
							{sortHeader("rank", "Rank")}
							<th>7-day change</th>
							<th>Best (30 days)</th>
							<th />
						</tr>
					</thead>
					<tbody>
						{keywords.map((keyword) => (
							<tr key={keyword.term}>
								<td>
									<Link to={`/keywords?${new URLSearchParams({ term: keyword.term, country })}`}>{keyword.term}</Link>
									{keyword.added && <span className="badge">Added</span>}
								</td>
								<td>{keyword.popularity ?? "—"}</td>
								<td>
									{keyword.scannedAt ? (
										<button className="rank-button" onClick={() => setHistory(keyword.term)} title="Show ranking trend">
											<Rank keyword={keyword} />
										</button>
									) : (
										<Rank keyword={keyword} />
									)}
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
			{history && <RankHistory country={country} appId={appId} term={history} onClose={() => setHistory(null)} />}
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

function BoundFilter({ label, bound, onChange, max }: { label: string; bound: Bound; onChange: (bound: Bound) => void; max: number }) {
	return (
		<label className="bound-filter">
			{label}
			<select value={bound.op} onChange={(e) => onChange({ ...bound, op: e.target.value as Bound["op"] })}>
				<option value=">">&gt;</option>
				<option value="<">&lt;</option>
			</select>
			<input type="number" min={1} max={max} value={bound.value} placeholder="any" onChange={(e) => onChange({ ...bound, value: e.target.value })} />
		</label>
	);
}
