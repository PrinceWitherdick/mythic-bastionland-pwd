import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOKIE_VIRTUES, UNLIMITED_GAMBITS, gambitBar, gambitsElsewhere, isNaturalWeapon, onlyNaturalWeapons } from "../../module/rules/gambit-limits.js";

/**
 * The limits for big Companies, from the author's blog: which Gambits each
 * bars, what counts as a natural weapon, and what the settings do to a new
 * Knight's dice.
 */

let on;

vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (on.includes(key) ? true : fallback) }));

const { gambitBars, impairResisted, registerBigCompanies, rookieStart } = await import("../../module/actions/big-companies.js");
const { rollStartScores } = await import("../../module/actions/new-knight.js");
const { startFor } = await import("../../module/rules/creation.js");

const words = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland.bigCompanies;

beforeEach(() => {
	on = [];
	globalThis.game = { settings: { register: vi.fn() } };
});

afterEach(() => {
	for (const key of ["game", "Roll"]) delete globalThis[key];
});

describe("which Gambits a limit bars", () => {
	const standing = [{ key: "bolster" }, { key: "impair" }];

	it("bars nothing while no limit is in use, and never Bolster or Move", () => {
		expect(gambitBar("impair", { standing })).toBeNull();
		for (const key of UNLIMITED_GAMBITS) expect(gambitBar(key, { standing, elsewhere: [key] }, { oneEach: true, noStacking: true })).toBeNull();
	});

	it("lets a Rookie Knight's Attack aim one Gambit at its foe, whatever its kind", () => {
		expect(gambitBar("stop", { standing }, { oneEach: true })).toBe("oneEach");
		expect(gambitBar("stop", { standing: [{ key: "bolster" }, { key: "move" }] }, { oneEach: true })).toBeNull();
	});

	it("lets each kind be tried at a foe once a turn, on this card or another", () => {
		expect(gambitBar("impair", { standing }, { noStacking: true })).toBe("noStacking");
		expect(gambitBar("stop", { standing }, { noStacking: true })).toBeNull();
		expect(gambitBar("stop", { standing, elsewhere: ["stop"] }, { noStacking: true })).toBe("noStacking");
	});

	it("counts the Gambits of other Attacks at the same foe in the same round of the same Combat", () => {
		const attack = { place: { combat: "c1", round: 2 }, targets: [{ uuid: "wolf" }], gambits: [] };
		const others = [
			attack,
			{ place: { combat: "c1", round: 2 }, targets: [{ uuid: "wolf" }, { uuid: "boar" }], gambits: [{ key: "stop" }, { key: "bolster" }] },
			{ place: { combat: "c1", round: 1 }, targets: [{ uuid: "wolf" }], gambits: [{ key: "trap" }] },
			{ place: { combat: "c1", round: 2 }, targets: [{ uuid: "boar" }], gambits: [{ key: "repel" }] },
			{ place: { combat: "c2", round: 2 }, targets: [{ uuid: "wolf" }], gambits: [{ key: "impair" }] },
			{ place: null, targets: [{ uuid: "wolf" }], gambits: [{ key: "dismount" }] }
		];
		expect(gambitsElsewhere(attack, others)).toEqual(["stop", "bolster"]);
		// Outside a Combat there's no turn to count by.
		expect(gambitsElsewhere({ ...attack, place: null }, others)).toEqual([]);
	});

	it("reads the world's settings for an Attack card as it stands", () => {
		const attack = { place: { combat: "c1", round: 1 }, targets: [{ uuid: "wolf" }], gambits: [{ key: "impair" }] };
		expect(gambitBars(attack, [])("impair")).toBeNull();
		on = ["noGambitStacking"];
		expect([gambitBars(attack, [])("impair"), gambitBars(attack, [])("stop")]).toEqual(["noStacking", null]);
		on = ["rookieKnights"];
		expect([gambitBars(attack, [])("stop"), gambitBars(attack, [])("bolster")]).toEqual(["oneEach", null]);
	});
});

describe("natural weapons", () => {
	it("are a trample, or a weapon named for a part of the body", () => {
		expect(["Bite", "Claws and Teeth", "Gore", "Tail swipe", "Horns", "Trample"].map((name) => isNaturalWeapon({ name }))).toEqual([true, true, true, true, true, true]);
		expect(["Longsword", "Hornpipe", "Spear", "Detail work", ""].map((name) => isNaturalWeapon({ name }))).toEqual([false, false, false, false, false]);
		expect(isNaturalWeapon({ name: "Charge", trample: true })).toBe(true);
	});

	it("put the Impair Gambit beyond a foe only where every weapon of theirs is one, and the lever is pulled", () => {
		const wolf = { free: false, weapons: [{ name: "Bite" }] };
		const brigand = { free: false, weapons: [{ name: "Axe" }, { name: "Kick" }] };
		const thing = { free: true, weapons: [{ name: "Lash" }] };
		expect([onlyNaturalWeapons([wolf]), onlyNaturalWeapons([wolf, thing]), onlyNaturalWeapons([wolf, brigand]), onlyNaturalWeapons([])]).toEqual([true, true, false, false]);
		// Somebody with nothing to fight with has nothing natural either.
		expect(onlyNaturalWeapons([{ free: true, weapons: [] }])).toBe(false);
		expect(impairResisted([wolf])).toBe(false);
		on = ["naturalWeaponsResist"];
		expect([impairResisted([wolf]), impairResisted([brigand])]).toEqual([true, false]);
	});
});

describe("Rookie Knights", () => {
	it("roll a Young Knight's Virtues on 2d6 where the world has them, and leave every other Start alone", async () => {
		const formulas = [];
		globalThis.Roll = class {
			constructor(formula) {
				this.formula = formula;
				formulas.push(formula);
				this.total = 7;
			}

			async evaluate() {
				return this;
			}
		};
		const young = startFor("wanderer");
		expect(rookieStart(young)).toBe(young);
		await rollStartScores(young);
		expect(formulas).toEqual([young.virtues, young.virtues, young.virtues, young.guard]);
		on = ["rookieKnights"];
		formulas.length = 0;
		await rollStartScores(young);
		expect(formulas).toEqual([ROOKIE_VIRTUES, ROOKIE_VIRTUES, ROOKIE_VIRTUES, young.guard]);
		expect(rookieStart(startFor("courtier"))).toBe(startFor("courtier"));
	});
});

describe("the settings", () => {
	it("are four, each off until the Referee turns it on, each with its words", () => {
		registerBigCompanies();
		const registered = vi.mocked(game.settings.register).mock.calls.map(([, key, data]) => [key, data.default, data.scope]);
		expect(registered).toEqual([["noGambitStacking", false, "world"], ["naturalWeaponsResist", false, "world"], ["uncertainInitiative", false, "world"], ["rookieKnights", false, "world"]]);
		for (const [key] of registered) expect([words[key].name, words[key].hint]).toEqual([expect.stringContaining("(Blog)"), expect.any(String)]);
	});
});
