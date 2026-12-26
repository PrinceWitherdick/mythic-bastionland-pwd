import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The art index Import PDF wrote. */
let index;

vi.mock("../../module/book-art/art-index.js", () => ({
	loadArtIndex: async () => index,
	findByRoll: (list, roll) => list?.find((entry) => entry.roll === roll) ?? null,
	seerEntry: (_index, seer) => ({ name: `Seer ${seer.d6}-${seer.d12}` })
}));
vi.mock("../../module/actions/knight-index.js", () => ({ knightIndex: async () => index }));
vi.mock("../../module/actions/realm.js", () => ({ getRealm: (scene) => ({ realm: scene }) }));
vi.mock("../../module/actions/wilderness.js", () => ({ companyRealm: () => realm }));

/** The Realm the Company rides, or none. */
let realm = null;
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/actions/npc-knights.js", () => ({ npcFolder: async () => ({ id: "npcs" }) }));

const { knownSeers, makeSeer, seerFor } = await import("../../module/actions/seers.js");
const { SEER_FLAG, seerActor } = await import("../../module/rules/seer-npcs.js");
const { warn } = await import("../../module/chat/cards.js");

const stats = { vig: 10, cla: 15, spi: 12, guard: 3, armour: 0, attacks: [] };
const created = [];

beforeEach(() => {
	created.length = 0;
	vi.mocked(warn).mockClear();
	index = {
		seers: [{ roll: "3-07", d6: 3, d12: 7, name: "The Weaver", page: 80, stats, lines: [] }, { roll: "1-01", d6: 1, d12: 1, name: "The Absent", page: 28 }],
		knights: [{ roll: "3-07", name: "The Loom Knight" }]
	};
	const render = vi.fn();
	globalThis.game = { user: { isGM: true }, actors: [] };
	globalThis.Actor = {
		implementation: {
			create: vi.fn(async (data) => {
				const actor = { ...data, sheet: { render }, getFlag: (_scope, key) => data.flags[SYSTEM_ID]?.[key] };
				created.push(actor);
				game.actors.push(actor);
				return actor;
			})
		}
	};
});

describe("knownSeers", () => {
	it("names whoever knighted them, and those whose Sanctums have been found, each once", async () => {
		realm = null;
		await expect(knownSeers({ system: { seer: "The Weaver" } })).resolves.toEqual(["The Weaver"]);
		realm = { landmarks: [
			{ type: "sanctum", seer: { d6: 1, d12: 2 }, revealed: true },
			{ type: "sanctum", seer: { d6: 3, d12: 4 }, revealed: false },
			{ type: "ruin", revealed: true }
		] };
		await expect(knownSeers({ system: { seer: "" } })).resolves.toEqual(["Seer 1-2"]);
		await expect(knownSeers({ system: { seer: "Seer 1-2" } })).resolves.toEqual(["Seer 1-2"]);
	});
});

describe("seerFor", () => {
	it("finds a Seer by roll, or as a Knight's sheet names them", () => {
		expect(seerFor(index, { roll: "3-07" }).name).toBe("The Weaver");
		expect(seerFor(index, { knight: { seer: "weaver" } }).roll).toBe("3-07");
		expect(seerFor(index, { knight: { seer: "", knightType: "The Loom Knight" } }).roll).toBe("3-07");
		expect(seerFor(index, { knight: { seer: "Nobody" } })).toBeNull();
	});
});

describe("makeSeer", () => {
	it("makes the Seer once, filed with the NPCs and marked by their roll", async () => {
		const seer = await makeSeer({ roll: "3-07" });
		expect(seer).toMatchObject({ name: "The Weaver", folder: "npcs" });
		expect(seer.getFlag(SYSTEM_ID, SEER_FLAG)).toBe("3-07");
		expect(seer).not.toHaveProperty("sort");
		expect(await makeSeer({ knight: { seer: "The Weaver" } })).toBe(seer);
		expect(created).toHaveLength(1);
	});

	it("opens the Seer brought in from the compendium rather than making a second", async () => {
		const words = { folder: () => "", knighted: () => "", attackName: "Attack" };
		const fromPack = await Actor.implementation.create(seerActor(index.seers[0], null, words));
		created.length = 0;
		expect(await makeSeer({ roll: "3-07" })).toBe(fromPack);
		expect(created).toHaveLength(0);
	});

	it("says so of a Seer the book gives no stat block, and lets players make none", async () => {
		expect(await makeSeer({ roll: "1-01" })).toBeNull();
		expect(warn).toHaveBeenCalledWith("seer.noStatBlock");
		game.user.isGM = false;
		expect(await makeSeer({ roll: "3-07" })).toBeNull();
		expect(created).toHaveLength(0);
	});
});
