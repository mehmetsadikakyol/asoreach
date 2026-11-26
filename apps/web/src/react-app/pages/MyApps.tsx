import { STOREFRONTS, type AppSummary, type Market, type TrackedApp } from "@asoreach/shared";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useApi } from "../api";
import { countryName, flag, useCountry } from "../country";
import { chartLink, downloadsRange, prioritizeUs, rankLabel, revenueRange } from "../format";
import { setTracked } from "../tracking";

const MARKETS = (Object.keys(STOREFRONTS) as Market[]).sort((a, b) => countryName(a).localeCompare(countryName(b)));

export default function MyApps() {
	const [version, setVersion] = useState(0);
	const { data: apps, error, loading } = useApi<TrackedApp[]>(`/api/tracked?v=${version}`);
	const reload = () => setVersion((v) => v + 1);

	return (
		<section>
			<div className="page-head">
				<h1>My Apps</h1>
				<p className="muted">Apps you track, with monthly worldwide download and revenue estimates.</p>
			</div>
			<AddApp tracked={apps ?? []} onAdded={reload} />
			<div className="card">
				{loading && !apps ? (
					<p className="muted">Loading…</p>
				) : error ? (
					<p className="error">{error}</p>
				) : apps?.length === 0 ? (
					<p className="muted">You aren't tracking any apps yet. Search for one above to start.</p>
				) : (
					<table className="table">
						<thead>
							<tr>
								<th>App</th>
								<th>Downloads / month</th>
								<th>Revenue / month</th>
								<th>Best chart rank</th>
								<th />
							</tr>
						</thead>
						<tbody>
							{apps?.map(({ country, app, estimates }) => (
								<tr key={`${country}-${app.id}`}>
									<td>
										<Link to={`/app/${country}/${app.id}`} className="bidder">
											<img src={app.icon} alt="" className="icon-sm" />
											<span>
												<strong>{app.name}</strong>
												<br />
												<span className="muted">
													{flag(country)} {app.developer}
												</span>
											</span>
										</Link>
									</td>
									<td>{downloadsRange(estimates.downloads)}</td>
									<td>{revenueRange(estimates.revenue)}</td>
									<td className="muted">
										<BestRank ranks={estimates.ranks} />
									</td>
									<td>
										<button className="link-button" onClick={() => setTracked(country, app.id, false).then(reload)}>
											Remove
										</button>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				)}
			</div>
		</section>
	);
}

function BestRank({ ranks }: { ranks: TrackedApp["estimates"]["ranks"] }) {
	const [best] = prioritizeUs(ranks);
	return best ? (
		<Link to={chartLink(best)} className="rank-link">
			{rankLabel(best)}
		</Link>
	) : (
		"Not charting"
	);
}

function AddApp({ tracked, onAdded }: { tracked: TrackedApp[]; onAdded: () => void }) {
	const initialCountry = useCountry();
	const [country, setCountry] = useState<Market>(initialCountry);
	const [query, setQuery] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const url = query === null ? null : /^\d{6,}$/.test(query) ? `/api/apps/${country}/${query}` : `/api/apps/search?${new URLSearchParams({ term: query, country })}`;
	const { data, loading } = useApi<AppSummary[] | AppSummary>(url);
	const results = data === undefined ? [] : Array.isArray(data) ? data.slice(0, 8) : [data];

	const search = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		setQuery(String(new FormData(e.currentTarget).get("query")).trim() || null);
	};

	const add = (app: AppSummary) =>
		setTracked(country, app.id, true)
			.then(() => {
				setError(null);
				onAdded();
			})
			.catch((err: Error) => setError(err.message));

	return (
		<div className="card">
			<h2>Add an app</h2>
			<form onSubmit={search} className="searchbar add-app">
				<select value={country} onChange={(e) => setCountry(e.target.value as Market)} aria-label="Country">
					{MARKETS.map((market) => (
						<option key={market} value={market}>
							{flag(market)} {countryName(market)}
						</option>
					))}
				</select>
				<input name="query" placeholder="App name or App Store ID" />
				<button type="submit">Search</button>
			</form>
			{error && <p className="error">{error}</p>}
			{loading && <p className="muted">Searching…</p>}
			{results.map((app) => {
				const isTracked = tracked.some((t) => t.country === country && t.app.id === app.id);
				return (
					<div key={app.id} className="app-row">
						<img src={app.icon} alt="" className="icon" />
						<div className="grow">
							<strong>{app.name}</strong>
							<span className="muted">{app.developer}</span>
						</div>
						<button className={isTracked ? "button-outline tracked" : "button-primary"} disabled={isTracked} onClick={() => add(app)}>
							{isTracked ? "✓ Tracking" : "+ Track"}
						</button>
					</div>
				);
			})}
		</div>
	);
}
