import type { AdShare, AppAdKeyword, AppSearchAds, TrackedApp } from "@asoreach/shared";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useApi } from "../api";
import { countryName, flag } from "../country";

type SortKey = "popularity" | "week" | "month";

const share = (part: number, scans: number) => (scans ? part / scans : null);
const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const sortValue = (k: AppAdKeyword, key: SortKey) => (key === "popularity" ? k.popularity : share(k[key].seen, key === "week" ? k.scans7d : k.scans30d));
const ago = (time: number) => {
	const hours = Math.round((Date.now() - time) / 3_600_000);
	return hours < 1 ? "Just now" : hours < 24 ? `${hours}h ago` : `${Math.round(hours / 24)}d ago`;
};

export default function SearchAds() {
	const [params, setParams] = useSearchParams();
	const { data: apps, error } = useApi<TrackedApp[]>("/api/tracked");

	if (error) return <p className="error">{error}</p>;
	if (!apps) return <p className="muted">Loading…</p>;

	const uniqueApps = apps.filter((app, i) => apps.findIndex((other) => other.app.id === app.app.id) === i);
	const selected = uniqueApps.find((app) => String(app.app.id) === params.get("app")) ?? uniqueApps[0];

	return (
		<section>
			<div className="page-head">
				<h1>Search Ads</h1>
				<p className="muted">Apple Search Ads seen on App Store search results for the apps you track.</p>
			</div>
			{!selected ? (
				<div className="card">
					<p className="muted">
						Track an app on <Link to="/">My Apps</Link> to see the keywords it advertises on.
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
						<Link to={`/app/${selected.country}/${selected.app.id}`} className="muted">
							App details
						</Link>
					</div>
					<AppAdKeywords key={selected.app.id} appId={selected.app.id} />
				</>
			)}
		</section>
	);
}

function AppAdKeywords({ appId }: { appId: number }) {
	const { data, error } = useApi<AppSearchAds>(`/api/search-ads/${appId}`);
	const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "week", dir: -1 });

	if (error) return <div className="card error">{error}</div>;
	if (!data) return <div className="card muted">Loading…</div>;

	const keywords = [...data.keywords].sort((a, b) => {
		const x = sortValue(a, sort.key);
		const y = sortValue(b, sort.key);
		return x === null || y === null ? Number(x === null) - Number(y === null) : (x - y) * sort.dir || b.lastSeen - a.lastSeen;
	});
	const sortHeader = (key: SortKey, label: string) => (
		<th aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
			<button className="sort-button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : -1 }))}>
				{label} {sort.key === key && (sort.dir === 1 ? "▲" : "▼")}
			</button>
		</th>
	);

	return (
		<div className="card">
			<p className="muted tracking-note">
				{flag(data.country)} {countryName(data.country)} only. Share of voice is the share of our searches for a keyword where this app's ad
				appeared; top slot is the share where it held the first ad slot. Based on {data.scannedKeywords} keywords scanned in the last 30 days.
			</p>
			{keywords.length === 0 ? (
				<p className="muted">No ads from this app seen in the last 30 days.</p>
			) : (
				<table className="table">
					<thead>
						<tr>
							<th>Keyword</th>
							{sortHeader("popularity", "Popularity")}
							{sortHeader("week", "Share of voice (7d)")}
							<th>Top slot (7d)</th>
							{sortHeader("month", "Share of voice (30d)")}
							<th>Last seen</th>
						</tr>
					</thead>
					<tbody>
						{keywords.map((k) => (
							<tr key={k.term}>
								<td>
									<Link to={`/keywords?${new URLSearchParams({ term: k.term, country: data.country })}`}>{k.term}</Link>
								</td>
								<td>{k.popularity ?? "—"}</td>
								<td>
									<ShareCell share={k.week} scans={k.scans7d} />
								</td>
								<td>{percent(share(k.week.top, k.scans7d))}</td>
								<td>
									<ShareCell share={k.month} scans={k.scans30d} />
								</td>
								<td className="muted">{ago(k.lastSeen)}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}

function ShareCell({ share: { seen }, scans }: { share: AdShare; scans: number }) {
	const value = share(seen, scans);
	return (
		<span className="sov" title={`${seen} of ${scans} searches`}>
			<span className="sov-bar">
				<span style={{ width: `${(value ?? 0) * 100}%` }} />
			</span>
			<strong>{percent(value)}</strong>
		</span>
	);
}
