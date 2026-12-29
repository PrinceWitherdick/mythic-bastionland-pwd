import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A Knight's page of the book: which picture is theirs, and the window it opens in. */

const instances = new Map();
const rendered = [];
globalThis.foundry = {
	applications: {
		instances,
		apps: {
			ImagePopout: class {
				constructor(options) {
					this.options = options;
				}
				async _preFirstRender(_context, options) {
					// As Foundry's does, to show the picture whole.
					Object.assign(options.position, { width: 640, height: 830 });
				}
				render(options) {
					instances.set(this.options.id, this);
					rendered.push([this, options]);
				}
			}
		}
	}
};
globalThis.game = { i18n: { localize: (key) => key, format: (key) => key }, release: { generation: 14 } };

const loadArtIndex = vi.fn();
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: () => loadArtIndex() }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/book-art/files.js", () => ({ canBrowseFiles: () => true, pickImageInto: vi.fn() }));
vi.mock("../../module/apps/PortraitFrame.js", () => ({ openPortraitFrame: vi.fn() }));

const { KnightPage, knightPageOf, openKnightPage } = await import("../../module/apps/KnightPage.js");

const src = "mythic-bastionland-art/knight-pages/1-01-lantern-knight.webp";

beforeEach(() => {
	loadArtIndex.mockResolvedValue({ knights: [{ name: "The Lantern Knight", pagePicture: src }, { name: "The Reed Knight", pagePicture: null }] });
});

afterEach(() => {
	instances.clear();
	rendered.length = 0;
	delete globalThis.window;
});

describe("knightPageOf", () => {
	it("finds the page by the name they're known by, however it's typed", async () => {
		const page = { src, title: "The Lantern Knight" };
		expect(await knightPageOf({ knightType: "Lantern" })).toEqual(page);
		expect(await knightPageOf({ knightType: " the lantern Knight " })).toEqual(page);
	});

	it("has none for a Squire, a Knight not chosen yet, or one the book doesn't have", async () => {
		expect(await knightPageOf({ isSquire: true, knightType: "Lantern" })).toBeNull();
		expect(await knightPageOf({ knightType: "" })).toBeNull();
		expect(await knightPageOf({ knightType: "Homebrew" })).toBeNull();
	});

	it("has none before Import PDF, or from an import that saved no page", async () => {
		expect(await knightPageOf({ knightType: "Reed" })).toBeNull();
		loadArtIndex.mockResolvedValue(null);
		expect(await knightPageOf({ knightType: "Lantern" })).toBeNull();
	});
});

describe("the window", () => {
	it("opens once for each page, and is brought forward after", () => {
		const first = openKnightPage({ src, title: "The Lantern Knight" });
		expect(openKnightPage({ src, title: "The Lantern Knight" })).toBe(first);
		expect(openKnightPage({ src: "other.webp", title: "The Reed Knight" })).not.toBe(first);
		expect(first.options).toMatchObject({ src, window: { title: "The Lantern Knight" } });
		expect(rendered.map(([, options]) => options)).toEqual([{ force: true }, { force: true }, { force: true }]);
	});

	it.each([
		["a wide screen, at the sheet's width", 1920, 1300, { width: 860, height: 1113 }],
		["a short screen, scrolling the rest", 1920, 900, { width: 860, height: 820 }],
		["a narrow screen", 600, 900, { width: 560, height: 725 }]
	])("fits %s", async (_name, innerWidth, innerHeight, expected) => {
		globalThis.window = { innerWidth, innerHeight };
		const options = { position: {} };
		await new KnightPage({ id: "page", src })._preFirstRender({}, options);
		expect(options.position).toEqual(expected);
	});
});
