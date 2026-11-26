import type { KeywordReport } from "@asoreach/shared";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useApi } from "../api";
import { useCountry } from "../country";
import { useKeywordAds } from "../keywordAds";
import { Stars } from "./AppPage";
import { AdsStatus, ShareOfVoice, WithAds } from "./KeywordAds";

function Score({ label, value, hint, invert }: { label: string; value: number; hint: string; invert?: boolean }) {
	const level = invert ? 100 - value : value;
	const tone = level >= 60 ? "good" : level >= 35 ? "mid" : "low";
	return (
		<div className="card metric">
			<span className="muted">{label}</span>
			<strong>{value}</strong>
			<div className="bar">
				<div className={`fill ${tone}`} style={{ width: `${value}%` }} />
			</div>
			<small className="muted">{hint}</small>
		</div>
	);
}

export default function Keywords() {
	const [params] = useSearchParams();
	const navigate = useNavigate();
	const country = useCountry();
	const term = params.get("term") ?? "";
	const { data, error, loading } = useApi<KeywordReport>(
		term ? `/api/keywords?${new URLSearchParams({ term, country })}` : null,
	);
	const ads = useKeywordAds(term, country);

	const open = (value: string) => navigate(`/keywords?${new URLSearchParams({ term: value, country })}`);

	return (
		<section>
			<h1 className="page-title">{term ? `“${term}”` : "Keyword Research"}</h1>

			{!term && (
				<p className="muted">
					Search a keyword in the bar above. Popularity is estimated from App Store search suggestions (5–100). Difficulty reflects how established
					the top 10 ranking apps are and whether they target the keyword in their title.
				</p>
			)}
			{loading && <p className="muted">Analyzing “{term}”…</p>}
			{error && <p className="error">{error}</p>}

			{data && (
				<>
					<div className="metrics">
						<Score
							label="Popularity"
							value={data.popularity}
							hint={data.popularitySource === "apple" ? "Apple Search Ads popularity" : "Estimated from search suggestions"}
						/>
						<Score label="Difficulty" value={data.difficulty} hint="Strength of top 10 apps" invert />
						<div className="card metric">
							<span className="muted">Search results</span>
							<strong>{data.appIds.length}</strong>
							<small className="muted">Updated {new Date(data.fetchedAt).toLocaleString()}</small>
						</div>
					</div>

					{data.suggestions.length > 0 && (
						<div className="card">
							<h2>Related searches</h2>
							<div className="chips">
								{data.suggestions.map((s) => (
									<button key={s} onClick={() => open(s)}>
										{s}
										{data.suggestionPopularity[s] !== undefined && <span className="chip-score">{data.suggestionPopularity[s]}</span>}
									</button>
								))}
							</div>
						</div>
					)}

					<div className="card list">
						<div className="card-head list-title">
							<h2>Top 10 for “{data.term}”</h2>
							{ads.data && <AdsStatus data={ads.data} refresh={ads.refresh} />}
						</div>
						{ads.error && <p className="error list-title">{ads.error}</p>}
						<WithAds
							organic={data.top}
							latest={ads.data?.latest ?? []}
							country={country}
							render={(app, rank) => (
								<Link key={app.id} to={`/app/${country}/${app.id}`} className="app-row">
									<span className="rank">{rank}</span>
									<img src={app.icon} alt="" className="icon" />
									<div className="grow">
										<strong>{app.name}</strong>
										<span className="muted">{app.developer}</span>
									</div>
									<span className="muted">{app.genre}</span>
									<Stars rating={app.rating} count={app.ratingCount} />
								</Link>
							)}
						/>
					</div>

					{ads.data && <ShareOfVoice data={ads.data} country={country} />}
				</>
			)}
		</section>
	);
}
