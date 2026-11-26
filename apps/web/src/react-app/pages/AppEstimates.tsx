import type { AppEstimates as AppEstimatesData, Estimate } from "@asoreach/shared";
import { Link } from "react-router";
import { useApi } from "../api";
import { basis, chartLink, downloadsRange, prioritizeUs, rankLabel, revenueRange } from "../format";

const MAX_RANKS = 12;

export default function AppEstimates({ appId, genre }: { appId: number; genre: number }) {
	const { data } = useApi<AppEstimatesData>(`/api/estimates/${appId}?genre=${genre}`);
	if (!data) return null;

	const metrics: [string, Estimate | null, (estimate: Estimate | null) => string][] = [
		["Downloads", data.downloads, downloadsRange],
		["Revenue", data.revenue, revenueRange],
	];

	return (
		<div className="card">
			<div className="card-head">
				<h2>Downloads & revenue</h2>
				<span className="muted">Worldwide · iPhone · monthly estimate{data.date && ` · charts of ${data.date}`}</span>
			</div>
			{data.date === null ? (
				<p className="muted">Waiting for the first daily chart snapshot.</p>
			) : (
				<>
					<div className="stats estimates-stats">
						{metrics.map(([label, estimate, range]) => (
							<div key={label}>
								<span className="muted">{label}</span>
								<strong>{range(estimate)}</strong>
								<small className="muted">{estimate ? basis(estimate) : "Not charting yet, collecting daily ratings"}</small>
							</div>
						))}
					</div>
					{data.ranks.length > 0 && (
						<div className="chips estimates-ranks">
							{prioritizeUs(data.ranks)
								.slice(0, MAX_RANKS)
								.map((rank) => (
									<Link key={`${rank.country}-${rank.chart}-${rank.genre}`} to={chartLink(rank)} className="chip">
										{rankLabel(rank)}
									</Link>
								))}
						</div>
					)}
					<p className="muted estimates-note">Revenue is gross App Store revenue before Apple's commission.</p>
				</>
			)}
		</div>
	);
}
