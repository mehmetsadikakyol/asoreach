import { normalizeTerm, type Market } from "@asoreach/shared";
import type { FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "./auth";
import { countryName, flag, MARKET_OPTIONS, useCountry } from "./country";

const NAV = [
	{ to: "/", label: "My Apps", ready: true },
	{ to: "/keywords", label: "Keyword Research", ready: true },
	{ to: "/charts/free", label: "Top Free", ready: true },
	{ to: "/charts/grossing", label: "Top Grossing", ready: true },
	{ to: "/tracking", label: "Keyword Tracking", ready: true },
	{ to: "/search-ads", label: "Search Ads", ready: false },
];

export default function Layout() {
	const navigate = useNavigate();
	const { user, logout } = useAuth();
	const { pathname } = useLocation();
	const [params] = useSearchParams();
	const country = useCountry();
	const term = pathname === "/keywords" ? (params.get("term") ?? "") : "";

	const changeCountry = (next: Market) => {
		localStorage.setItem("country", next);
		const appMatch = pathname.match(/^\/app\/\w+\/(\d+)/);
		if (appMatch) navigate(`/app/${next}/${appMatch[1]}`);
		else navigate(`${pathname}?${new URLSearchParams({ ...Object.fromEntries(params), country: next })}`);
	};

	const submit = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const value = normalizeTerm(String(new FormData(e.currentTarget).get("term")));
		if (/^\d{6,}$/.test(value)) navigate(`/app/${country}/${value}`);
		else if (value) navigate(`/keywords?${new URLSearchParams({ term: value, country })}`);
	};

	return (
		<div className="shell">
			<aside className="sidebar">
				<NavLink to="/" className="logo">
					<img src="/favicon.svg" alt="" />
					ASOReach
				</NavLink>
				<nav>
					{NAV.map((item) =>
						item.ready ? (
							<NavLink
								key={item.to}
								to={item.to}
								end={item.to === "/"}
								className={({ isActive }) =>
									isActive || (item.to === "/keywords" && pathname.startsWith("/app/")) ? "active" : ""
								}
							>
								{item.label}
							</NavLink>
						) : (
							<span key={item.to} className="soon">
								{item.label} <small>soon</small>
							</span>
						),
					)}
				</nav>
				<div className="account">
					<span className="muted">{user.email}</span>
					<button className="link-button" onClick={logout}>
						Sign out
					</button>
				</div>
			</aside>
			<div className="main">
				<header className="topbar">
					<form onSubmit={submit} className="searchbar">
						<select value={country} onChange={(e) => changeCountry(e.target.value as Market)} aria-label="Country">
							{MARKET_OPTIONS.map((market) => (
								<option key={market} value={market}>
									{flag(market)} {countryName(market)}
								</option>
							))}
						</select>
						<input key={term} name="term" defaultValue={term} placeholder="Search a keyword or App Store ID" />
						<button type="submit">Search</button>
					</form>
				</header>
				<main className="content">
					<Outlet />
				</main>
			</div>
		</div>
	);
}
