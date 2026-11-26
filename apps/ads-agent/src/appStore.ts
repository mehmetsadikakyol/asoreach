import type { ScannedCard } from "@asoreach/shared";
import { Session } from "./webdriver";

const APP_STORE = "com.apple.AppStore";
const SWIPES = 1;
const RESULTS_SETTLE_MS = 1500;
const LAUNCH_ATTEMPTS = 10;

const decode = (s: string) =>
	s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function readCards(source: string): ScannedCard[] {
	return [...source.matchAll(/<XCUIElementTypeButton [^>]*label="([^"]+)"/g)]
		.map((m) => decode(m[1]))
		.filter((label) => / stars?, [\d.,KM]+ ratings?$/.test(label) || label.startsWith("Advertisement, "))
		.map((label) => {
			const ad = label.startsWith("Advertisement, ");
			return { name: (ad ? label.slice("Advertisement, ".length) : label).split(", ")[0], ad };
		});
}

export class AppStore {
	private constructor(private session: Session) {}

	static async open(udid: string, teamId: string) {
		const session = await Session.create({
			platformName: "iOS",
			"appium:automationName": "XCUITest",
			"appium:udid": udid,
			"appium:xcodeOrgId": teamId,
			"appium:xcodeSigningId": "Apple Development",
			"appium:updatedWDABundleId": "com.asoreach.WebDriverAgentRunner",
			"appium:bundleId": APP_STORE,
			"appium:noReset": true,
			"appium:newCommandTimeout": 0,
			"appium:waitForIdleTimeout": 2,
		});
		const store = new AppStore(session);
		await store.restart();
		return store;
	}

	async restart() {
		await this.session.execute("mobile: terminateApp", { bundleId: APP_STORE });
		await this.session.execute("mobile: launchApp", { bundleId: APP_STORE });
		await this.openSearchTab();
	}

	private async openSearchTab() {
		for (let attempt = 0; attempt < LAUNCH_ATTEMPTS; attempt++) {
			const [tab] = await this.session.find("accessibility id", "AppStore.tabBar.search");
			if (tab) return this.session.click(tab);
			await new Promise((r) => setTimeout(r, RESULTS_SETTLE_MS));
		}
		throw new Error("App Store search tab not found");
	}

	async search(term: string): Promise<ScannedCard[]> {
		const [field] = await this.session.find("-ios class chain", "**/XCUIElementTypeSearchField");
		await this.session.click(field);
		await this.session.clear(field);
		await this.session.type(field, `${term}\n`);
		await new Promise((r) => setTimeout(r, RESULTS_SETTLE_MS));

		const cards: ScannedCard[] = [];
		for (let i = 0; i <= SWIPES; i++) {
			for (const card of readCards(await this.session.source())) {
				if (!cards.some((c) => c.name === card.name && c.ad === card.ad)) cards.push(card);
			}
			if (i < SWIPES) await this.session.execute("mobile: swipe", { direction: "up" });
		}
		if (cards.length === 0) throw new Error(`no result cards for "${term}"`);
		return cards;
	}

	close() {
		return this.session.delete();
	}
}
