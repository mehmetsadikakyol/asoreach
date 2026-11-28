import type { AppDetails, Market } from "@asoreach/shared";
import { useState } from "react";
import { useParams } from "react-router";
import { useApi } from "../api";
import { countryName, flag } from "../country";
import AppAds from "./AppAds";
import AppEstimates from "./AppEstimates";
import AppRatings from "./AppRatings";
import TrackButton from "./TrackButton";

const compact = new Intl.NumberFormat("en", { notation: "compact" });
const date = (iso: string) => new Date(iso).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });

export function Stars({ rating, count }: { rating: number; count: number }) {
	return (
		<span className="stars" title={`${rating.toFixed(2)} from ${count} ratings`}>
			★ {rating.toFixed(1)} <span className="muted">({compact.format(count)})</span>
		</span>
	);
}

export default function AppPage() {
	const { country, id } = useParams() as { country: Market; id: string };
	const { data: app, error, loading } = useApi<AppDetails>(`/api/apps/${country}/${id}`);
	const [device, setDevice] = useState<"iphone" | "ipad">("iphone");

	if (loading) return <p className="muted">Loading…</p>;
	if (error || !app) return <p className="error">{error}</p>;

	const shots = device === "iphone" || app.ipadScreenshots.length === 0 ? app.screenshots : app.ipadScreenshots;
	const stats = [
		["App ID", String(app.id)],
		["Rating", `${app.rating.toFixed(2)} ★`, `${app.ratingCount.toLocaleString()} ratings`],
		["Price", app.price],
		["Category", app.genre],
		["Languages", String(app.languages.length)],
		["Size", `${Math.round(app.sizeBytes / 1e6)} MB`],
		["Version", app.version, date(app.updated)],
		["Released", date(app.released)],
	];

	return (
		<section>
			<div className="card app-header">
				<img src={app.icon} alt="" className="icon-lg" />
				<div className="grow">
					<h1>{app.name}</h1>
					<p className="muted">{app.developer}</p>
					<p className="meta">
						{flag(country)} {countryName(country)} · {app.contentRating} · {app.bundleId}
					</p>
				</div>
				<div className="header-actions">
					<TrackButton country={country} appId={app.id} />
					<a href={app.url} target="_blank" rel="noreferrer" className="button-outline">
						View on App Store ↗
					</a>
				</div>
			</div>

			<div className="card stats">
				{stats.map(([label, value, sub]) => (
					<div key={label}>
						<span className="muted">{label}</span>
						<strong>{value}</strong>
						{sub && <small className="muted">{sub}</small>}
					</div>
				))}
			</div>

			<AppEstimates appId={app.id} genre={app.genreId} />
			<AppRatings appId={app.id} />

			<div className="card">
				<div className="card-head">
					<h2>Screenshots</h2>
					{app.ipadScreenshots.length > 0 && (
						<div className="tabs">
							<button className={device === "iphone" ? "active" : ""} onClick={() => setDevice("iphone")}>
								iPhone
							</button>
							<button className={device === "ipad" ? "active" : ""} onClick={() => setDevice("ipad")}>
								iPad
							</button>
						</div>
					)}
				</div>
				<div className="shots">
					{shots.map((src) => (
						<img key={src} src={src} alt="" loading="lazy" />
					))}
				</div>
			</div>

			<AppAds appId={app.id} />

			<div className="two-col">
				<div className="card">
					<h2>Description</h2>
					<p className="prose">{app.description}</p>
				</div>
				<div className="card">
					<h2>What's new in {app.version}</h2>
					<p className="prose">{app.releaseNotes || "—"}</p>
				</div>
			</div>
		</section>
	);
}
