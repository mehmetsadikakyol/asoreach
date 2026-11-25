const APPIUM_URL = process.env.APPIUM_URL ?? "http://127.0.0.1:4723";

interface Element {
	"element-6066-11e4-a23e-4bf2-929b-49b4e49bd2c7": string;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
	const res = await fetch(`${APPIUM_URL}${path}`, {
		method,
		headers: { "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const data = (await res.json()) as { value: T & { error?: string; message?: string } };
	if (!res.ok) throw new Error(`${method} ${path}: ${data.value.error} ${data.value.message}`);
	return data.value;
}

export class Session {
	private constructor(readonly id: string) {}

	static async create(capabilities: Record<string, unknown>) {
		const value = await call<{ sessionId: string }>("POST", "/session", {
			capabilities: { alwaysMatch: capabilities, firstMatch: [{}] },
		});
		return new Session(value.sessionId);
	}

	execute<T>(script: string, args: Record<string, unknown> = {}) {
		return call<T>("POST", `/session/${this.id}/execute/sync`, { script, args: [args] });
	}

	source() {
		return call<string>("GET", `/session/${this.id}/source`);
	}

	async find(using: "-ios predicate string" | "-ios class chain" | "accessibility id", value: string) {
		const elements = await call<Element[]>("POST", `/session/${this.id}/elements`, { using, value });
		return elements.map((e) => Object.values(e)[0]);
	}

	click(elementId: string) {
		return call("POST", `/session/${this.id}/element/${elementId}/click`, {});
	}

	type(elementId: string, text: string) {
		return call("POST", `/session/${this.id}/element/${elementId}/value`, { text });
	}

	clear(elementId: string) {
		return call("POST", `/session/${this.id}/element/${elementId}/clear`, {});
	}

	delete() {
		return call("DELETE", `/session/${this.id}`);
	}
}
