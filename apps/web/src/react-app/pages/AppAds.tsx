import type { AdActivity, AdPlacement } from "@asoreach/shared";
import { useApi } from "../api";
import { flag } from "../country";

const PLACEMENTS: Record<AdPlacement, string> = {
	APPSTORE_SEARCH_RESULTS: "Search results",
	APPSTORE_TODAY_TAB: "Today tab",
	APPSTORE_SEARCH_TAB: "Search tab",
};

const EU_STOREFRONTS = 25;
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
const date = (day: string) => new Date(day).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });

export default function AppAds({ appId }: { appId: number }) {
	const { data, error, loading } = useApi<AdActivity>(`/api/ads/${appId}`);

	if (loading) return <div className="card muted">Loading ad activity…</div>;
	if (error || !data) return <div className="card error">{error}</div>;

	const header = (
		<>
			<div className="card-head">
				<h2>Apple Search Ads · EU</h2>
				<small className="muted">
					Apple Ad Repository · {date(data.dataStart)} – {date(data.dataEnd)} (7-day delay)
				</small>
			</div>
			<p className="notice">
				Covers the {EU_STOREFRONTS} EU storefronts Apple publishes ads for. Ads in the US, Türkiye, the UK and other
				storefronts are not included.
				{data.period === "LAST_YEAR" && data.totalAds > 0 && " No EU ads in the last 90 days — showing the past year."}
			</p>
		</>
	);

	if (data.totalAds === 0)
		return (
			<div className="card">
				{header}
				<p className="muted">No ads delivered in EU storefronts in the past year.</p>
			</div>
		);

	const lastSeen = data.countries.reduce((max, c) => (c.last > max ? c.last : max), "");
	const targeting = Object.entries(data.targeting)
		.filter(([, on]) => on)
		.map(([key]) => ({ age: "Age", gender: "Gender", location: "Location", customerType: "Customer type" })[key]);

	return (
		<div className="card">
			{header}
			<div className="ad-summary">
				<span className={`badge ${lastSeen >= data.dataEnd ? "live" : ""}`}>
					{lastSeen >= data.dataEnd ? "Running" : `Last seen ${date(lastSeen)}`}
				</span>
				<span>
					<strong>{data.totalAds}</strong> ads
				</span>
				<span>
					<strong>{data.countries.length}</strong> countries
				</span>
				<span>
					<strong>{data.creatives.length}</strong> creatives
				</span>
				{targeting.length > 0 && <span className="muted">Audience refinement: {targeting.join(", ")}</span>}
			</div>

			<table className="table">
				<thead>
					<tr>
						<th>Country</th>
						<th>Placements</th>
						<th>Ads</th>
						<th>First seen</th>
						<th>Last seen</th>
					</tr>
				</thead>
				<tbody>
					{data.countries.map((c) => (
						<tr key={c.country}>
							<td>
								{flag(c.country)} {regionName.of(c.country)}
							</td>
							<td>{c.placements.map((p) => PLACEMENTS[p]).join(", ")}</td>
							<td>{c.ads}</td>
							<td>{date(c.first)}</td>
							<td>{date(c.last)}</td>
						</tr>
					))}
				</tbody>
			</table>

			{data.creatives.length > 0 && (
				<>
					<h2 className="section-gap">Ad creatives</h2>
					<div className="creatives">
						{data.creatives.slice(0, 12).map((cr) => (
							<figure key={cr.videoUrl ?? cr.pictureUrl}>
								{cr.pictureUrl && <img src={cr.pictureUrl} alt="" loading="lazy" className={cr.orientation.toLowerCase()} />}
								<figcaption>
									{cr.videoUrl ? "Video" : "Image"} · {cr.countries.length} {cr.countries.length === 1 ? "country" : "countries"}
									<br />
									<span className="muted">
										{date(cr.first)} – {date(cr.last)}
									</span>
								</figcaption>
							</figure>
						))}
					</div>
				</>
			)}
		</div>
	);
}
