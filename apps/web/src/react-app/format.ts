import { GENRES, type ChartRank, type Estimate } from "@asoreach/shared";
import { flag } from "./country";

const DAYS_PER_MONTH = 30;
const DOWNLOAD_BUCKETS = [1e3, 5e3, 1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7, 5e7, 1e8];
const REVENUE_BUCKETS = [1e4, 5e4, 1e5, 5e5, 1e6, 5e6, 1e7, 5e7, 1e8];

const CHART_NAMES = { free: "Top Free", paid: "Top Paid", grossing: "Top Grossing" };

const count = new Intl.NumberFormat("en", { notation: "compact" });
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD", notation: "compact" });

export const chartLink = (rank: ChartRank) => `/charts/${rank.chart}?${new URLSearchParams({ country: rank.country, genre: String(rank.genre) })}`;

export const prioritizeUs = (ranks: ChartRank[]) => [...ranks.filter((r) => r.country === "us"), ...ranks.filter((r) => r.country !== "us")];

export const rankLabel = (rank: ChartRank) => `${flag(rank.country)} ${CHART_NAMES[rank.chart]} #${rank.rank} · ${GENRES[rank.genre]}`;

export function basis(estimate: Estimate) {
	const countries = `${estimate.countries} ${estimate.countries === 1 ? "country" : "countries"}`;
	if (estimate.basis === "ratings") return `From new ratings in ${countries}`;
	if (estimate.basis === "revenue") return "From revenue ÷ category revenue per download";
	if (estimate.basis === "downloads") return "From downloads × category revenue per download";
	if (estimate.basis === "below-chart") return `Not in Top Grossing 200 in ${countries}`;
	return `From charts in ${countries}`;
}

function monthlyRange(estimate: Estimate | null, format: Intl.NumberFormat, buckets: number[]) {
	if (!estimate) return "—";
	const monthly = estimate.daily * DAYS_PER_MONTH;
	const upper = buckets.findIndex((edge) => monthly < edge);
	if (upper === -1) return `${format.format(buckets[buckets.length - 1])}+`;
	if (upper === 0) return `< ${format.format(buckets[upper])}`;
	return `${format.format(buckets[upper - 1])}–${format.format(buckets[upper])}`;
}

export const downloadsRange = (estimate: Estimate | null) => monthlyRange(estimate, count, DOWNLOAD_BUCKETS);
export const revenueRange = (estimate: Estimate | null) => monthlyRange(estimate, money, REVENUE_BUCKETS);
