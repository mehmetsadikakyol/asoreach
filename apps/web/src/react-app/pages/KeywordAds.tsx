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

export function Bidders({ data, country }: { data: KeywordAdsData; country: Country }) {
	if (!data.supported) return null;
	return (
		<div className="card">
			<h2>Apps bidding in the last 30 days</h2>
			{data.bidders.length === 0 ? (
				<p className="muted">{data.lastScannedAt ? "No ads seen for this keyword yet." : "Waiting for the first App Store scan."}</p>
			) : (
				<table className="table">
					<thead>
						<tr>
							<th>App</th>
							<th>Ad share</th>
							<th>Best slot</th>
							<th>First seen</th>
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
								<td>
									{Math.round(b.share * 100)}% <span className="muted">({b.seen}/{data.scans30d} scans)</span>
								</td>
								<td>#{b.bestPosition}</td>
								<td>{ago(b.firstSeen)}</td>
								<td>{ago(b.lastSeen)}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	);
}
