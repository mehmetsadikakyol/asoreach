import type { AdActivity, AdCountryActivity, AdCreative, AdPeriod, AdPlacement } from "@asoreach/shared";

interface RepositoryAd {
	placement: AdPlacement;
	format: string;
	countryOrRegion: string;
	firstImpressionDate: string;
	lastImpressionDate: string;
	audienceRefinement: { ageTarget: boolean; genderTarget: boolean; locationTarget: boolean; customerTypeTarget: boolean };
	adAssets: { pictureUrl: string | null; videoUrl: string | null; orientation: string }[];
}

interface RepositoryPage {
	data: RepositoryAd[];
	dataStartDate: string;
	dataEndDate: string;
	pagination: { totalResults: number };
}

const PAGE_SIZE = 100;
const MAX_PAGES = 10;

async function fetchPage(appId: number, period: AdPeriod, page: number): Promise<RepositoryPage> {
	const params = new URLSearchParams({
		ql: `type==APP;id==${appId};datePreset==${period}`,
		limit: String(PAGE_SIZE),
		offset: String(page),
	});
	const res = await fetch(`https://adrepository.apple.com/api/v1/ad-repository-ads?${params}`, {
		headers: { Accept: "application/json" },
	});
	if (!res.ok) throw new Error(`Ad Repository ${res.status}`);
	return res.json() as Promise<RepositoryPage>;
}

const day = (date: string) => date.slice(0, 10);

export async function adActivity(appId: number): Promise<AdActivity> {
	let period: AdPeriod = "LAST_90_DAYS";
	let first = await fetchPage(appId, period, 0);
	if (first.pagination.totalResults === 0) {
		period = "LAST_YEAR";
		first = await fetchPage(appId, period, 0);
	}
	const pages = Math.min(Math.ceil(first.pagination.totalResults / PAGE_SIZE), MAX_PAGES);
	const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => fetchPage(appId, period, i + 1)));
	const ads = [first, ...rest].flatMap((p) => p.data);

	const countries = new Map<string, AdCountryActivity>();
	const creatives = new Map<string, AdCreative>();
	for (const ad of ads) {
		const firstSeen = day(ad.firstImpressionDate);
		const lastSeen = day(ad.lastImpressionDate);

		const c = countries.get(ad.countryOrRegion) ?? {
			country: ad.countryOrRegion,
			placements: [],
			ads: 0,
			first: firstSeen,
			last: lastSeen,
		};
		c.ads++;
		if (!c.placements.includes(ad.placement)) c.placements.push(ad.placement);
		if (firstSeen < c.first) c.first = firstSeen;
		if (lastSeen > c.last) c.last = lastSeen;
		countries.set(ad.countryOrRegion, c);

		const asset = ad.adAssets[0];
		if (!asset) continue;
		const key = asset.videoUrl ?? asset.pictureUrl ?? "";
		const creative = creatives.get(key) ?? {
			format: ad.format,
			pictureUrl: asset.pictureUrl,
			videoUrl: asset.videoUrl,
			orientation: asset.orientation,
			countries: [],
			first: firstSeen,
			last: lastSeen,
		};
		if (!creative.countries.includes(ad.countryOrRegion)) creative.countries.push(ad.countryOrRegion);
		if (firstSeen < creative.first) creative.first = firstSeen;
		if (lastSeen > creative.last) creative.last = lastSeen;
		creatives.set(key, creative);
	}

	return {
		appId,
		period,
		dataStart: day(first.dataStartDate),
		dataEnd: day(first.dataEndDate),
		totalAds: first.pagination.totalResults,
		countries: [...countries.values()].sort((a, b) => b.last.localeCompare(a.last) || b.ads - a.ads),
		creatives: [...creatives.values()].sort((a, b) => b.last.localeCompare(a.last)),
		targeting: {
			age: ads.some((a) => a.audienceRefinement.ageTarget),
			gender: ads.some((a) => a.audienceRefinement.genderTarget),
			location: ads.some((a) => a.audienceRefinement.locationTarget),
			customerType: ads.some((a) => a.audienceRefinement.customerTypeTarget),
		},
	};
}
