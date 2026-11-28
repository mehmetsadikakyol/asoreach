import { isMarket, MARKETS, type Market } from "@asoreach/shared";
import { useLocation, useSearchParams } from "react-router";

export const flag = (country: string) =>
	String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export const countryName = (country: Market) => regionNames.of(country.toUpperCase()) ?? country;

export const MARKET_OPTIONS = [...MARKETS].sort((a, b) => countryName(a).localeCompare(countryName(b)));

export function useCountry(): Market {
	const [params] = useSearchParams();
	const { pathname } = useLocation();
	const fromPath = pathname.match(/^\/app\/(\w+)\//)?.[1];
	const value = fromPath ?? params.get("country") ?? localStorage.getItem("country") ?? "us";
	return isMarket(value) ? value : "us";
}
