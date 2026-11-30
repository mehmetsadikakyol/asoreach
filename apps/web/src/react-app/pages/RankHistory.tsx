import { MAX_SEARCH_RANK, RANK_HISTORY_RANGES, type Market, type RankPoint } from "@asoreach/shared";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useApi } from "../api";

const WIDTH = 720;
const HEIGHT = 280;
const PAD = { top: 16, right: 16, bottom: 28, left: 44 };
const DAY_MS = 86_400_000;
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100];

const formatDate = (date: string) => new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const rangeLabel = (days: number) => (days === 365 ? "Last year" : `Last ${days} days`);

export default function RankHistory({ country, appId, term, onClose }: { country: Market; appId: number; term: string; onClose: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [days, setDays] = useState(RANK_HISTORY_RANGES[0]);
	const { data, error } = useApi<RankPoint[]>(`/api/keyword-tracking/${country}/${appId}/history?${new URLSearchParams({ term, days: String(days) })}`);

	useEffect(() => dialog.current?.showModal(), []);

	return (
		<dialog ref={dialog} className="rank-history" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
			<div className="rank-history-head">
				<h2>
					Ranking trend for <span className="accent">{term}</span>
				</h2>
				<button className="link-button" onClick={() => dialog.current?.close()} aria-label="Close">
					✕
				</button>
			</div>
			<div className="tabs">
				{RANK_HISTORY_RANGES.map((range) => (
					<button key={range} className={days === range ? "active" : ""} onClick={() => setDays(range)}>
						{rangeLabel(range)}
					</button>
				))}
			</div>
			{error ? <p className="error">{error}</p> : !data ? <p className="muted">Loading…</p> : <RankChart points={data} days={days} />}
		</dialog>
	);
}

function RankChart({ points, days }: { points: RankPoint[]; days: number }) {
	const [hover, setHover] = useState<RankPoint | null>(null);
	const ranked = points.filter((p) => p.rank !== null);
	if (ranked.length === 0)
		return <p className="muted rank-empty">{points.length ? `Not in the top ${MAX_SEARCH_RANK} in this period.` : "No rank history yet."}</p>;

	const end = Date.parse(points[points.length - 1].date);
	const start = end - (days - 1) * DAY_MS;
	const step = STEPS.find((s) => s * 4 >= Math.max(...ranked.map((p) => p.rank!)))!;
	const bottom = step * 4;
	const ticks = [1, step, step * 2, step * 3, bottom].filter((t, i, all) => all.indexOf(t) === i);
	const x = (date: string) => PAD.left + ((Date.parse(date) - start) / (end - start || 1)) * (WIDTH - PAD.left - PAD.right);
	const y = (rank: number) => PAD.top + ((rank - 1) / (bottom - 1)) * (HEIGHT - PAD.top - PAD.bottom);
	const segments = points
		.reduce<RankPoint[][]>((all, p) => (p.rank === null ? [...all, []] : [...all.slice(0, -1), [...all[all.length - 1], p]]), [[]])
		.filter((segment) => segment.length);
	const labels = Array.from({ length: 5 }, (_, i) => new Date(start + ((end - start) * i) / 4).toISOString().slice(0, 10));

	const track = (e: MouseEvent<SVGRectElement>) => {
		const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
		const at = ((e.clientX - box.left) / box.width) * WIDTH;
		setHover(points.reduce((best, p) => (Math.abs(x(p.date) - at) < Math.abs(x(best.date) - at) ? p : best)));
	};

	return (
		<div className="rank-chart">
			<svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Search rank over time">
				{ticks.map((t) => (
					<g key={t}>
						<line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
						<text x={PAD.left - 8} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
							{t}
						</text>
					</g>
				))}
				{labels.map((date, i) => (
					<text key={date} x={x(date)} y={HEIGHT - 8} className="axis" textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>
						{formatDate(date)}
					</text>
				))}
				{segments.map((segment) =>
					segment.length === 1 ? (
						<circle key={segment[0].date} cx={x(segment[0].date)} cy={y(segment[0].rank!)} r={3} className="dot" />
					) : (
						<polyline key={segment[0].date} points={segment.map((p) => `${x(p.date)},${y(p.rank!)}`).join(" ")} className="line" />
					),
				)}
				{hover && (
					<g>
						<line x1={x(hover.date)} x2={x(hover.date)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="crosshair" />
						{hover.rank && <circle cx={x(hover.date)} cy={y(hover.rank)} r={5} className="dot" />}
					</g>
				)}
				<rect
					x={PAD.left}
					y={0}
					width={WIDTH - PAD.left - PAD.right}
					height={HEIGHT}
					fill="transparent"
					onMouseMove={track}
					onMouseLeave={() => setHover(null)}
				/>
			</svg>
			{hover && (
				<div className="rank-tip" style={{ left: `${(x(hover.date) / WIDTH) * 100}%` }}>
					{formatDate(hover.date)} · <strong>{hover.rank ? `#${hover.rank}` : `> ${MAX_SEARCH_RANK}`}</strong>
				</div>
			)}
		</div>
	);
}
