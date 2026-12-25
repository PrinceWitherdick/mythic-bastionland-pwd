import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What a Gallop's card (p18) calls each steed, and where it puts a Squire's,
 * with the Company's window, the dice and the chat stood in for. The words are
 * the real ones, as the names are built from them.
 */

const WORDS = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland;

/** Who the Company's window ticked, and every actor a link could lead to. */
let company;
let actors;

vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(async () => ({})),
	statLabels: () => ({}),
	t: (key, data = {}) => {
		const text = key.split(".").reduce((node, part) => node?.[part], WORDS) ?? key;
		return text.replace(/\{(\w+)\}/g, (blank, name) => (name in data ? data[name] : blank));
	}
}));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company.map((actor) => ({ actor }))) }));
vi.mock("../../module/actions/belonging.js", () => ({
	linkedActor: (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null,
	madeOwnership: () => ({}),
	shareMade: async () => {},
	sharedOwnership: () => ({})
}));

const { gallop } = await import("../../module/actions/steeds.js");
const { postCard } = await import("../../module/chat/cards.js");

/** A steed with VIG to lose. */
const steed = (name, vig = 10) => ({ id: name, uuid: `Actor.${name}`, name, type: "npc", system: { virtues: { vig: { value: vig } } } });

/** A Knight or, serving one, a Squire, on their steed. */
function rider(name, mount, serves) {
	return {
		id: name,
		uuid: `Actor.${name}`,
		name,
		type: "knight",
		system: { steed: mount.uuid, isSquire: Boolean(serves), serves: serves?.uuid ?? "" }
	};
}

/** Gallop with these riders, each steed losing 2 VIG, and give back the card's entries. */
async function entriesFor(riders, steeds) {
	company = riders;
	actors = [...riders, ...steeds];
	await gallop();
	return postCard.mock.calls.at(-1)[2].entries;
}

beforeEach(() => {
	postCard.mockClear();
	globalThis.game = { user: { isGM: true } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
	globalThis.Roll = class {
		async evaluate() {
			this.total = 2;
			return this;
		}
	};
	globalThis.Actor = { implementation: { updateDocuments: vi.fn(async () => []) } };
});

afterEach(() => {
	for (const name of ["game", "ui", "Roll", "Actor"]) delete globalThis[name];
});

describe("a Gallop's card", () => {
	it("tells a Squire's pony under their Knight's steed, as the Squire's, whatever they were called when it was made", async () => {
		const [helmed, pony] = [steed("Helmed steed", 14), steed("Squire to Thurstan’s Pony", 7)];
		const thurstan = rider("Thurstan", helmed);
		const noel = rider("Noel", pony, thurstan);
		// The Squire was ticked first: they still follow their Knight.
		expect(await entriesFor([noel, thurstan], [helmed, pony])).toEqual([{
			name: "Helmed steed",
			lines: ["Thurstan’s steed loses 2 VIG, 14 → 12."],
			under: [{ name: "Squire Noel’s Pony", lines: ["Noel’s steed loses 2 VIG, 7 → 5."] }]
		}]);
	});

	it("keeps the name a Squire's steed was given, and says whose it is in the line under it", async () => {
		const [helmed, bramble] = [steed("Helmed steed"), steed("Bramble")];
		const thurstan = rider("Thurstan", helmed);
		const [entry] = await entriesFor([thurstan, rider("Noel", bramble, thurstan)], [helmed, bramble]);
		expect(entry.under).toEqual([{ name: "Bramble", lines: ["Squire Noel’s steed loses 2 VIG, 10 → 8."] }]);
	});

	it("calls a Squire nobody has named their Knight's Squire", async () => {
		const [helmed, pony, bramble] = [steed("Helmed steed"), steed("Squire to Thurstan’s Pony"), steed("Bramble")];
		const thurstan = rider("Thurstan", helmed);
		const [unnamed] = await entriesFor([thurstan, rider("Squire to Thurstan", pony, thurstan)], [helmed, pony]);
		expect(unnamed.under[0].name).toBe("Thurstan’s Squire’s Pony");
		const [named] = await entriesFor([thurstan, rider("Squire to Thurstan", bramble, thurstan)], [helmed, bramble]);
		expect(named.under[0].lines).toEqual(["Thurstan’s Squire’s steed loses 2 VIG, 10 → 8."]);
	});

	it("calls a Squire nobody has named by the Knight in their name, once that Knight is gone", async () => {
		const pony = steed("Squire to Thurstan’s Pony");
		const [entry] = await entriesFor([rider("Squire to Thurstan", pony, { uuid: "Actor.gone" })], [pony]);
		expect(entry.name).toBe("Thurstan’s Squire’s Pony");
	});

	it("lets a Squire stand alone when their Knight isn't galloping", async () => {
		const [helmed, pony] = [steed("Helmed steed"), steed("Noel’s Pony")];
		const thurstan = rider("Thurstan", helmed);
		const entries = await entriesFor([rider("Noel", pony, thurstan)], [helmed, pony]);
		expect(entries).toEqual([{ name: "Squire Noel’s Pony", lines: ["Noel’s steed loses 2 VIG, 10 → 8."], under: [] }]);
	});

	it("names an Exhausted pony as its heading does", async () => {
		const [helmed, pony] = [steed("Helmed steed"), steed("Noel’s Pony", 1)];
		const thurstan = rider("Thurstan", helmed);
		const [entry] = await entriesFor([thurstan, rider("Noel", pony, thurstan)], [helmed, pony]);
		expect(entry.under[0].lines[1]).toBe("Squire Noel’s Pony is Exhausted, and can’t Gallop again until its VIG is restored.");
	});
});
