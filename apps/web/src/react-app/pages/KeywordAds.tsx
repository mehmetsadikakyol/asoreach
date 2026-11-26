import type { Country, KeywordAds as KeywordAdsData, ResolvedCard } from "@asoreach/shared";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ago } from "../keywordAds";

const SECONDS_PER_SCAN = 15;

export function AdsStatus({ data, refresh }: { data: KeywordAdsData; refresh: () => void }) {
	if (!data.supported) return <span className="update">Search Ads tracking: US only</span>;
	if (data.queuePosition !== null)
		return (
			<span className="update">
				Scanning App Store · queue position {data.queuePosition} · ~
				{Math.max(1, Math.ceil((data.queuePosition * SECONDS_PER_SCAN) / 60))} min
			</span>
		);
	return (
		<span className="update">
			{data.lastScannedAt && <>Ads updated {ago(data.lastScannedAt)}</>}
			<button
				onClick={refresh}
				disabled={!data.canRefresh}
				title={data.canRefresh ? "Refresh from App Store" : "Updated less than 15 minutes ago"}
			>
				↻
			</button>
		</span>
	);
}

export function AdRow({ card, country }: { card: ResolvedCard; country: Country }) {
	const body = (
		<>
			<span className="ad-tag">Ad</span>
			{card.icon ? <img src={card.icon} alt="" className="icon" /> : <span className="icon" />}
			<div className="grow">
				<strong>{card.name}</strong>
				<span className="muted">{card.developer}</span>
			</div>
			<span className="muted">Apple Search Ads</span>
		</>
	);
	return card.appId ? (
		<Link to={`/app/${country}/${card.appId}`} className="app-row ad-row">
			{body}
		</Link>
	) : (
		<div className="app-row ad-row">{body}</div>
	);
}

export function WithAds<T>({
	organic,
	latest,
	country,
	render,
}: {
	organic: T[];
	latest: ResolvedCard[];
	country: Country;
	render: (item: T, rank: number) => ReactNode;
}) {
	const rows: ReactNode[] = [];
	let next = 0;
	for (const card of latest) {
		if (card.ad) rows.push(<AdRow key={`ad-${card.position}`} card={card} country={country} />);
		else if (next < organic.length) rows.push(render(organic[next], ++next));
	}
	while (next < organic.length) rows.push(render(organic[next], ++next));
	return <>{rows}</>;
}

const LOW_SAMPLE = 20;

function Share({ value, scans }: { value: number; scans: number }) {
	if (scans === 0) return <td className="muted">–</td>;
	return (
		<td>
			{Math.round((value / scans) * 100)}% <span className="muted">{value}/{scans}</span>
		</td>
	);
}

export function ShareOfVoice({ data, country }: { data: KeywordAdsData; country: Country }) {
	if (!data.supported) return null;
	return (
		<div className="card">
			<h2>Search Ads share of voice</h2>
			<p className="muted">
				Share of App Store scans where the app appeared as an ad · {data.scans7d} scans in 7 days, {data.scans30d} in 30 days
				{data.scans7d < LOW_SAMPLE && " · low sample, estimates firm up as scans accumulate"}
			</p>
			{data.bidders.length === 0 ? (
				<p className="muted">{data.lastScannedAt ? "No ads seen for this keyword yet." : "Waiting for the first App Store scan."}</p>
			) : (
				<table className="table">
					<thead>
						<tr>
							<th>App</th>
							<th>Top slot · 7d</th>
							<th>Any slot · 7d</th>
							<th>Top slot · 30d</th>
							<th>Any slot · 30d</th>
							<th>Last seen</th>
						</tr>
					</thead>
					<tbody>
						{data.bidders.map((b) => (
							<tr key={b.appId}>
								<td>
									<Link to={`/app/${country}/${b.appId}`} className="bidder">
										<img src={b.icon} alt="" className="icon-sm" />
										<span>
											<strong>{b.name}</strong>
											<br />
											<span className="muted">{b.developer}</span>
										</span>
									</Link>
								</td>
								<Share value={b.week.top} scans={data.scans7d} />
								<Share value={b.week.seen} scans={data.scans7d} />
								<Share value={b.month.top} scans={data.scans30d} />
								<Share value={b.month.seen} scans={data.scans30d} />
								<td>{ago(b.lastSeen)}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}
