import type { AppRatings as AppRatingsData } from "@asoreach/shared";
import { useApi } from "../api";
import { countryName, flag } from "../country";

const MAX_COUNTRIES = 10;

export default function AppRatings({ appId }: { appId: number }) {
	const { data } = useApi<AppRatingsData>(`/api/ratings/${appId}`);
	if (!data) return null;

	const peak = Math.max(1, ...data.daily.map((d) => d.added));
	const stats = [
		["Total ratings", data.total],
		["New · last 7 days", data.week],
		["New · last 30 days", data.month],
	] as const;

	return (
		<div className="card">
			<div className="card-head">
				<h2>Ratings</h2>
				{data.since && (
					<span className="muted">
						{data.countries.length} countries · tracked since {data.since}
					</span>
				)}
			</div>
			{data.daily.length === 0 ? (
				<p className="muted">Collecting daily rating counts. New ratings show up after the second daily snapshot.</p>
			) : (
				<>
					<div className="stats ratings-stats">
						{stats.map(([label, value]) => (
							<div key={label}>
								<span className="muted">{label}</span>
								<strong>{value.toLocaleString()}</strong>
							</div>
						))}
					</div>
					<div className="rating-chart">
						<span className="muted">New ratings per day · peak {peak.toLocaleString()}</span>
						<div className="rating-bars">
							{data.daily.map((day) => (
								<div key={day.date} className="rating-bar" data-tip={`${day.date} · ${day.added.toLocaleString()} new`}>
									<span style={{ height: `${(day.added / peak) * 100}%` }} />
								</div>
							))}
						</div>
						<div className="rating-axis muted">
							<span>{data.daily[0].date}</span>
							<span>{data.daily[data.daily.length - 1].date}</span>
						</div>
					</div>
					<table className="table">
						<thead>
							<tr>
								<th>Market</th>
								<th>Rating</th>
								<th>Total ratings</th>
								<th>New · 7 days</th>
								<th>New · 30 days</th>
							</tr>
						</thead>
						<tbody>
							{data.countries.slice(0, MAX_COUNTRIES).map((c) => (
								<tr key={c.country}>
									<td>
										{flag(c.country)} {countryName(c.country)}
									</td>
									<td>{c.rating.toFixed(2)} ★</td>
									<td>{c.total.toLocaleString()}</td>
									<td>{c.week.toLocaleString()}</td>
									<td>{c.month.toLocaleString()}</td>
								</tr>
							))}
						</tbody>
					</table>
					<p className="muted estimates-note">Rating removals by Apple are ignored, so new ratings never go negative.</p>
				</>
			)}
		</div>
	);
}
