import { isCountry, type Country } from "@asoreach/shared";
import { useLocation, useSearchParams } from "react-router";

export const flag = (country: string) =>
	String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

export function useCountry(): Country {
	const [params] = useSearchParams();
	const { pathname } = useLocation();
	const fromPath = pathname.match(/^\/app\/(\w+)\//)?.[1];
	const value = fromPath ?? params.get("country") ?? localStorage.getItem("country") ?? "us";
	return isCountry(value) ? value : "us";
}
