import { ALL_APPS_GENRE, GENRES, isChart, isMarket, STOREFRONTS, type AppSummary, type Market } from "@asoreach/shared";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useApi } from "../api";
import { countryName, flag, useCountry } from "../country";
import { Stars } from "./AppPage";

const TITLES = { free: "Top Free", paid: "Top Paid", grossing: "Top Grossing" };

const MARKET_OPTIONS = (Object.keys(STOREFRONTS) as Market[]).sort((a, b) => countryName(a).localeCompare(countryName(b)));

const GENRE_OPTIONS = Object.entries(GENRES)
	.map(([id, name]) => ({ id: Number(id), name }))
	.sort((a, b) => (a.id === ALL_APPS_GENRE ? -1 : b.id === ALL_APPS_GENRE ? 1 : a.name.localeCompare(b.name)));

export default function Charts() {
	const { chart = "" } = useParams();
	const [params, setParams] = useSearchParams();
	const fallbackCountry = useCountry();
	const requested = params.get("country") ?? "";
	const country = isMarket(requested) ? requested : fallbackCountry;
	const genre = Number(params.get("genre") ?? ALL_APPS_GENRE);
	const { data, error, loading } = useApi<AppSummary[]>(
		isChart(chart) ? `/api/charts/${chart}?${new URLSearchParams({ country, genre: String(genre) })}` : null,
	);
	if (!isChart(chart)) return <Navigate to="/charts/free" replace />;

	return (
		<section>
			<div className="page-head charts-head">
				<div>
					<h1>{TITLES[chart]}</h1>
					<p className="muted">
						{flag(country)} {countryName(country)} · iPhone · live from the App Store
					</p>
				</div>
				<div className="chart-filters">
					<select
						value={country}
						onChange={(e) => setParams({ ...Object.fromEntries(params), country: e.target.value })}
						aria-label="Country"
						className="select"
					>
						{MARKET_OPTIONS.map((market) => (
							<option key={market} value={market}>
								{flag(market)} {countryName(market)}
							</option>
						))}
					</select>
					<select
						value={genre}
						onChange={(e) => setParams({ ...Object.fromEntries(params), genre: e.target.value })}
						aria-label="Category"
						className="select"
					>
						{GENRE_OPTIONS.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>
				</div>
			</div>
			<div className="card">
				{loading ? (
					<p className="muted">Loading chart…</p>
				) : error ? (
					<p className="error">{error}</p>
				) : (
					data?.map((app, i) => (
						<Link key={app.id} to={`/app/${country}/${app.id}`} className="app-row">
							<span className="rank">{i + 1}</span>
							<img src={app.icon} alt="" className="icon" loading="lazy" />
							<div className="grow">
								<strong>{app.name}</strong>
								<span className="muted">
									{app.developer} · {app.genre}
								</span>
							</div>
							<Stars rating={app.rating} count={app.ratingCount} />
						</Link>
					))
				)}
			</div>
		</section>
	);
}
