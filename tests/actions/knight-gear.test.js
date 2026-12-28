import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SYSTEM = "mythic-bastionland";

const index = {
	knights: [
		{ roll: "1-05", name: "The Moss Knight", property: [], ability: { name: "Mosstongue", text: "Speak with stones." }, passion: { name: "Naturality", text: "Sleep outdoors." } },
		{ roll: "1-01", name: "The Lantern Knight", property: [], ability: { name: "Lantern", text: "Light the way." }, passion: null }
	]
};

/** Whether the Referee's choice is refused, as the duplicate guard refuses a Knight another character is. */
let refused = false;
/** The steeds made so far, each from the gear of the Knight set at the time. */
let steeds = 0;
const clearCompanions = vi.fn(async (actor) => (actor.system.steed ? [actor.system.steed] : []));
const makeCompanions = vi.fn(async () => ({ made: [], steed: `Actor.steed${++steeds}`, gone: new Set() }));

vi.mock("../../module/system-id.js", () => ({ SYSTEM_ID: "mythic-bastionland" }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/abilities.js", () => ({ kitWeaponNames: () => ({}) }));
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => index }));
vi.mock("../../module/book-art/myth-tables.js", () => ({ knightWithLists: async (_index, knight) => knight }));
vi.mock("../../module/actions/knight-index.js", () => ({
	knightEntries: (read) => ({ book: (read?.knights ?? []).map((knight) => ({ roll: knight.roll, knight })), own: [] })
}));
vi.mock("../../module/actions/property.js", () => ({
	clearCompanions: (...args) => clearCompanions(...args),
	makeCompanions: (...args) => makeCompanions(...args),
	knightOwner: (actor) => ({ folder: "f1", ownership: actor.ownership, id: actor.id })
}));
vi.mock("../../module/actions/new-knight.js", () => ({
	presetKnight: async (actor, knightType) => {
		if (refused) return false;
		actor.system.knightType = knightType.replace(/^The | Knight$/g, "");
		return true;
	},
	presetTypeOf: (actor) => (actor.flags.unchosen ? actor.system.knightType : "")
}));

const { GEAR_OF_FLAG, hasGearOf, setTheirKnight } = await import("../../module/actions/knight-gear.js");
const { knightTypeKey } = await import("../../module/rules/creation.js");

const root = join(import.meta.dirname, "..", "..");
const chooser = readFileSync(join(root, "module/apps/KnightChooser.js"), "utf8");
const sheet = readFileSync(join(root, "module/sheets/KnightSheet.js"), "utf8");

/** A blank Knight, keeping what's written to them as Foundry would. */
function blank({ unchosen = true } = {}) {
	let made = 0;
	const actor = {
		id: "k1",
		name: "Dan",
		type: "knight",
		ownership: { default: 0 },
		system: { isSquire: false, knightType: "", steed: "" },
		flags: { unchosen },
		items: [],
		getFlag: (scope, key) => (scope === SYSTEM ? actor.flags[key] : undefined),
		update: vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) {
				if (path === "system.steed") actor.system.steed = value;
				else if (path === `flags.${SYSTEM}.${GEAR_OF_FLAG}`) actor.flags[GEAR_OF_FLAG] = value;
				else if (path === `flags.${SYSTEM}.-=${GEAR_OF_FLAG}`) delete actor.flags[GEAR_OF_FLAG];
				else throw new Error(`unexpected ${path}`);
			}
		}),
		deleteEmbeddedDocuments: vi.fn(async (_type, ids) => {
			actor.items = actor.items.filter((item) => !ids.includes(item.id));
		}),
		createEmbeddedDocuments: vi.fn(async (_type, data) => {
			actor.items.push(...data.map((item) => ({ id: `i${++made}`, ...item })));
		})
	};
	return actor;
}

const named = (actor, type) => actor.items.filter((item) => item.type === type).map((item) => item.name);

beforeEach(() => {
	refused = false;
	steeds = 0;
});

afterEach(() => {
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

describe("saying which Knight a blank Knight is gives them that Knight's Property", () => {
	it("makes their steed and their items there and then, and remembers whose they are", async () => {
		const actor = blank();
		expect(await setTheirKnight(actor, "The Moss Knight")).toBe(true);
		expect(makeCompanions).toHaveBeenCalledTimes(1);
		// In their folder, owned as they are, and marked as theirs.
		expect(makeCompanions.mock.calls[0][1]).toEqual({ folder: "f1", ownership: actor.ownership, id: "k1" });
		expect(actor.system.steed).toBe("Actor.steed1");
		expect(named(actor, "ability")).toEqual(["Mosstongue"]);
		expect(named(actor, "passion")).toEqual(["Naturality"]);
		expect(actor.flags[GEAR_OF_FLAG]).toBe(knightTypeKey("Moss"));
		// Whose gear it is is said last, once all of it is theirs.
		expect(actor.update).toHaveBeenLastCalledWith({ [`flags.${SYSTEM}.${GEAR_OF_FLAG}`]: knightTypeKey("Moss") });
		expect(actor.update.mock.invocationCallOrder.at(-1)).toBeGreaterThan(actor.createEmbeddedDocuments.mock.invocationCallOrder[0]);
	});

	it("gives nothing twice where they're set to be the same Knight again", async () => {
		const actor = blank();
		await setTheirKnight(actor, "The Moss Knight");
		await setTheirKnight(actor, "The Moss Knight");
		expect(makeCompanions).toHaveBeenCalledTimes(1);
		expect(named(actor, "ability")).toEqual(["Mosstongue"]);
	});

	it("swaps one Knight's Property for another's, steed and all", async () => {
		const actor = blank();
		await setTheirKnight(actor, "The Moss Knight");
		await setTheirKnight(actor, "The Lantern Knight");
		expect(clearCompanions).toHaveBeenCalledTimes(2);
		expect(actor.system.steed).toBe("Actor.steed2");
		expect(named(actor, "ability")).toEqual(["Lantern"]);
		expect(named(actor, "passion")).toEqual([]);
		expect(actor.flags[GEAR_OF_FLAG]).toBe(knightTypeKey("Lantern"));
	});

	it("takes it back where the choice is the player's again", async () => {
		const actor = blank();
		await setTheirKnight(actor, "The Moss Knight");
		makeCompanions.mockResolvedValueOnce({ made: [], steed: null, gone: new Set() });
		expect(await setTheirKnight(actor, "")).toBe(true);
		expect(actor.items).toEqual([]);
		expect(actor.system.steed).toBe("");
		expect(GEAR_OF_FLAG in actor.flags).toBe(false);
	});

	it("gives nothing where the Knight was refused, or isn't one with a page", async () => {
		refused = true;
		const actor = blank();
		expect(await setTheirKnight(actor, "The Moss Knight")).toBe(false);
		refused = false;
		expect(await setTheirKnight(actor, "The Thimble Knight")).toBe(true);
		expect(makeCompanions).not.toHaveBeenCalled();
		expect(actor.update).not.toHaveBeenCalled();
	});

	it("takes two picks made in quick succession one at a time, so only the last one's steed is left", async () => {
		const actor = blank();
		const both = [setTheirKnight(actor, "The Moss Knight"), setTheirKnight(actor, "The Lantern Knight")];
		expect(await Promise.all(both)).toEqual([true, true]);
		expect(actor.system.steed).toBe("Actor.steed2");
		expect(named(actor, "ability")).toEqual(["Lantern"]);
	});

	it("still sets them where the Property couldn't be given, leaving it to the chooser", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		makeCompanions.mockRejectedValueOnce(new Error("no room"));
		const actor = blank();
		expect(await setTheirKnight(actor, "The Moss Knight")).toBe(true);
		expect(GEAR_OF_FLAG in actor.flags).toBe(false);
		expect(hasGearOf(actor, { name: "The Moss Knight" })).toBe(false);
	});
});

describe("a blank Knight whose Property was only part given", () => {
	beforeEach(() => {
		vi.spyOn(console, "error").mockImplementation(() => {});
	});

	it("is left to the chooser, and given it all where they're set to be that Knight again", async () => {
		const actor = blank();
		actor.createEmbeddedDocuments.mockRejectedValueOnce(new Error("lost connection"));
		expect(await setTheirKnight(actor, "The Moss Knight")).toBe(true);
		expect(hasGearOf(actor, { name: "The Moss Knight" })).toBe(false);
		await setTheirKnight(actor, "The Moss Knight");
		expect(named(actor, "ability")).toEqual(["Mosstongue"]);
		expect(hasGearOf(actor, { name: "The Moss Knight" })).toBe(true);
	});

	it("no longer counts as having the Property that went to make room for it", async () => {
		const actor = blank();
		await setTheirKnight(actor, "The Moss Knight");
		actor.createEmbeddedDocuments.mockRejectedValueOnce(new Error("lost connection"));
		await setTheirKnight(actor, "The Lantern Knight");
		expect(actor.items).toEqual([]);
		for (const name of ["The Moss Knight", "The Lantern Knight"]) expect(hasGearOf(actor, { name }), name).toBe(false);
		await setTheirKnight(actor, "The Moss Knight");
		expect(named(actor, "ability")).toEqual(["Mosstongue"]);
	});
});

describe("whether a blank Knight already has a Knight's Property", () => {
	it("is so only for the Knight the Referee set, and only until they're chosen", async () => {
		const actor = blank();
		await setTheirKnight(actor, "The Moss Knight");
		expect(hasGearOf(actor, { name: "The Moss Knight" })).toBe(true);
		expect(hasGearOf(actor, { name: "The Lantern Knight" })).toBe(false);
		expect(hasGearOf(actor, null)).toBe(false);
		actor.flags.unchosen = false;
		expect(hasGearOf(actor, { name: "The Moss Knight" })).toBe(false);
	});
});

describe("the chooser, for a Knight the Referee already gave their Property", () => {
	it("keeps that Property and steed as they stand, and makes neither again", () => {
		expect(chooser).toContain("const given = hasGearOf(actor, entry.knight);");
		expect(chooser).toContain("const swap = given ? null : await swapCompanions(actor, await bookKnightItems(this.index, entry.knight));");
		expect(chooser).toContain("if (swap) await swapItems(actor, swap);");
		// Once chosen, whose Property it was is forgotten.
		expect(chooser).toContain("Object.assign(update, gearOfForgotten(actor));");
	});

	it("is reached from the sheet's Their Knight list", () => {
		expect(sheet).toContain("if (!(await setTheirKnight(this.actor, event.currentTarget.value))) this.render();");
	});
});
