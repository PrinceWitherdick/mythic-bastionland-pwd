import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOKIE_VIRTUES, UNLIMITED_GAMBITS, gambitBar, gambitsElsewhere, isNaturalWeapon, onlyNaturalWeapons, secondAttackDie } from "../../module/rules/gambit-limits.js";

/**
 * The limits for big Companies, from the author's blog: which Gambits each
 * bars, what counts as a natural weapon, and what the settings do to a new
 * Knight's dice.
 */

let on;

vi.mock("../../module/chat/cards.js", async (importOriginal) => ({ ...(await importOriginal()), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (on.includes(key) ? true : fallback) }));

const { giveSecondAttack, limitGambits, registerBigCompanies, rookieStart } = await import("../../module/actions/big-companies.js");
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
		expect(gambitBar("impair", { standing })).toBe(false);
		for (const key of UNLIMITED_GAMBITS) expect(gambitBar(key, { standing, elsewhere: [key] }, { oneEach: true, noStacking: true })).toBe(false);
	});

	it("lets a Rookie Knight's Attack aim one Gambit at its foe, whatever its kind", () => {
		expect(gambitBar("stop", { standing }, { oneEach: true })).toBe(true);
		expect(gambitBar("stop", { standing: [{ key: "bolster" }, { key: "move" }] }, { oneEach: true })).toBe(false);
	});

	it("lets each kind be tried at a foe once a turn, on this card or another", () => {
		expect(gambitBar("impair", { standing }, { noStacking: true })).toBe(true);
		expect(gambitBar("stop", { standing }, { noStacking: true })).toBe(false);
		expect(gambitBar("stop", { standing, elsewhere: ["stop"] }, { noStacking: true })).toBe(true);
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
		const others = vi.fn(() => []);
		const limited = () => limitGambits(attack, ["impair", "stop", "bolster"], { foes: [], others });
		expect(limited()).toEqual({ offered: ["impair", "stop", "bolster"], note: "" });
		// The other cards are read only for the limit that counts them.
		expect(others).not.toHaveBeenCalled();
		on = ["noGambitStacking"];
		expect(limited()).toEqual({ offered: ["stop", "bolster"], note: 'bigCompanies.notOffered {"gambits":"gambits.names.impair"}' });
		expect(others).toHaveBeenCalledOnce();
		on = ["rookieKnights"];
		expect(limited().offered).toEqual(["bolster"]);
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
	});

	it("are read off a foe's sheet, counting only what they fight with", () => {
		const attack = { place: null, targets: [], gambits: [] };
		const foe = (wields, ...weapons) => ({ system: { wields }, items: weapons.map(([name, system = {}]) => ({ name, system: { equipped: true, damage: "d8", ...system } })) });
		const against = (...foes) => limitGambits(attack, ["impair", "stop"], { foes, others: () => [] });
		const wolf = foe("", ["Bite"], ["Spear", { equipped: false }], ["Collar", { damage: "" }]);
		expect(against(wolf)).toEqual({ offered: ["impair", "stop"], note: "" });
		on = ["naturalWeaponsResist"];
		expect(against(wolf)).toEqual({ offered: ["stop"], note: "bigCompanies.naturalNote" });
		expect(against(foe("free", ["Lash"])).offered).toEqual(["stop"]);
		expect(against(foe("", ["Rush", { trample: true }])).offered).toEqual(["stop"]);
		expect(against(foe("", ["Axe"], ["Kick"])).offered).toEqual(["impair", "stop"]);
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
		globalThis.Hooks = { on: vi.fn() };
		on = ["blogRulesPreview"];
		registerBigCompanies();
		delete globalThis.Hooks;
		const registered = vi.mocked(game.settings.register).mock.calls.map(([, key, data]) => [key, data.default, data.scope]);
		expect(registered).toEqual([["noGambitStacking", false, "world"], ["naturalWeaponsResist", false, "world"], ["uncertainInitiative", false, "world"], ["rookieKnights", false, "world"]]);
		for (const [key] of registered) expect([words[key].name, words[key].hint]).toEqual([expect.stringContaining("(Blog)"), expect.any(String)]);
	});
});

describe("a lone great foe's second attack", () => {
	it("is a d8 slam, or weaker than a main attack that isn't much itself", () => {
		expect([[12], [10], [8, 8], [8], [6], [4]].map((faces) => secondAttackDie(faces))).toEqual(["d8", "d8", "d8", "d6", "d4", "d4"]);
	});

	it("is given only to an individual with a single attack, by the Referee", async () => {
		globalThis.game = { user: { isGM: true } };
		globalThis.ui = { notifications: { info: vi.fn() } };
		const beast = (weapons, system = {}) => ({ type: "npc", name: "Wyrm", system, items: weapons.map((damage) => ({ type: "weapon", system: { damage } })), createEmbeddedDocuments: vi.fn(async (_type, data) => data) });
		const wyrm = beast(["d12"]);
		await expect(giveSecondAttack(wyrm)).resolves.toMatchObject({ type: "weapon", system: { damage: "d8", equipped: true } });
		for (const other of [beast(["d12", "d6"]), beast([]), beast(["d12"], { scale: "warband" })]) await expect(giveSecondAttack(other)).resolves.toBeNull();
		game.user.isGM = false;
		await expect(giveSecondAttack(wyrm)).resolves.toBeNull();
		delete globalThis.game;
		delete globalThis.ui;
	});
});
