import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A Strange Knight's Feat in the Attack window (actions/strange-knights.js):
 * what ticking it does to the dice rolled, and when its cost is paid.
 */

let offer;
let plan;
let formulas;

vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn(async () => null) }));
vi.mock("../../module/chat/cards.js", async (importOriginal) => ({
	...(await importOriginal()),
	postCard: vi.fn(async () => ({ id: "message-1" }))
}));
vi.mock("../../module/chat/gambit-marks.js", () => ({ combatPlace: () => null, marksOn: vi.fn(() => []) }));
vi.mock("../../module/actions/attack-fx.js", () => ({ chatIsPublic: () => true, playBlowFx: vi.fn() }));
vi.mock("../../module/actions/items.js", () => ({ alternateText: () => "" }));
vi.mock("../../module/actions/attack-memory.js", async (importOriginal) => ({
	...(await importOriginal()),
	recallAttack: vi.fn(() => null),
	rememberAttack: vi.fn(async () => {})
}));
vi.mock("../../module/actions/duel.js", () => ({ knockedDownIn: vi.fn(() => null), openDuelFor: vi.fn(() => null), saveDuelChange: vi.fn() }));
vi.mock("../../module/actions/feats.js", () => ({ canDenyAttack: () => false, featContext: vi.fn(), payFeat: vi.fn(async () => {}), postFeat: vi.fn(async () => {}), rollFeat: vi.fn(async () => null) }));
vi.mock("../../module/actions/leading.js", () => ({ leaderCandidates: vi.fn(() => []) }));
vi.mock("../../module/actions/lasting-dice.js", async (importOriginal) => ({
	...(await importOriginal()),
	combatantOf: () => null,
	placesInCombat: () => [],
	dropSpentDice: vi.fn(async () => {}),
	keepLastingDice: vi.fn(async () => true),
	lastingDiceOf: vi.fn(() => []),
	lastingDieLabel: (die) => die.label
}));
vi.mock("../../module/actions/strange-knights.js", () => ({
	planStrangeFeat: vi.fn(async () => plan),
	strangeAttackOffer: vi.fn(() => offer),
	strangeBlast: (_actor, choice) => Boolean(choice?.strange) && Boolean(plan?.blast)
}));

const { inputDialog } = await import("../../module/apps/ui.js");
const { postCard } = await import("../../module/chat/cards.js");
const { marksOn } = await import("../../module/chat/gambit-marks.js");
const { dropSpentDice, lastingDiceOf } = await import("../../module/actions/lasting-dice.js");
const { planStrangeFeat } = await import("../../module/actions/strange-knights.js");
const { attack } = await import("../../module/actions/attack.js");

const weapon = (id, name, damage, extra = {}) => ({ id, name, type: "weapon", system: { equipped: true, damage, ...extra } });

function combatant({ uuid, name, type = "npc", items = [] }) {
	return {
		uuid,
		name,
		type,
		isOwner: true,
		items,
		getActiveTokens: () => [],
		update: vi.fn(async () => {}),
		updateEmbeddedDocuments: vi.fn(async () => []),
		system: { scale: "individual", wields: "", conditions: {}, knowsFeat: () => false }
	};
}

let tokens;

function target(...actors) {
	game.user.targets = new Set(actors.map((each) => {
		const uuid = `Scene.s.Token.${each.name}`;
		tokens[uuid] = { actor: each };
		return { document: { uuid, name: each.name } };
	}));
}

const tal = () => combatant({ uuid: "Actor.tal", name: "Tal", type: "knight", items: [weapon("sword", "Sword", "d8")] });
const foe = (name) => combatant({ uuid: `Actor.${name}`, name, type: "knight" });

beforeEach(() => {
	tokens = {};
	formulas = [];
	offer = { label: "Rampage", hint: "Fatigued after", disabled: false };
	plan = null;
	marksOn.mockReturnValue([]);
	lastingDiceOf.mockReturnValue([]);
	globalThis.fromUuidSync = (uuid) => tokens[uuid] ?? null;
	globalThis.game = { user: { targets: new Set() }, users: [], i18n: { localize: (key) => key, format: (key) => key } };
	globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn() } };
	globalThis.foundry = {
		utils: {
			randomID: () => "attack-1",
			expandObject: (flat) => {
				const out = {};
				for (const [key, value] of Object.entries(flat)) {
					const parts = key.split(".");
					const last = parts.pop();
					parts.reduce((node, part) => (node[part] ??= {}), out)[last] = value;
				}
				return out;
			}
		}
	};
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			formulas.push(formula);
		}

		async evaluate() {
			this.dice = this.formula.split(" + ").map((term) => ({ total: Number(term.slice(2)) }));
			return this;
		}

		toJSON() {
			return { class: "Roll", formula: this.formula, evaluated: true };
		}
	};
});

afterEach(() => {
	for (const key of ["fromUuidSync", "game", "ui", "foundry", "Roll"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("a Strange Knight's Feat in the Attack window", () => {
	it("is offered where the world has them, and leaves the blow alone while it's unticked", async () => {
		target(foe("Moss"));
		inputDialog.mockResolvedValue({ "source.sword": true });
		await attack(tal());
		expect(inputDialog.mock.calls[0][0].context.strangeFeat).toEqual(offer);
		expect(planStrangeFeat).not.toHaveBeenCalled();
		expect(formulas).toEqual(["1d8"]);
	});

	it("adds its die, and is paid for as the Attack is made", async () => {
		target(foe("Moss"));
		plan = { name: "Rampage", die: 12, blast: true, doubles: false, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValue({ "source.sword": true, strange: true });
		await attack(tal());
		expect(formulas).toEqual(["1d8 + 1d12"]);
		expect(plan.pay).toHaveBeenCalledOnce();
		expect(JSON.stringify(postCard.mock.calls)).toContain("Rampage");
	});

	it("makes the blow a Blast, rolled at each of several targets apart", async () => {
		target(foe("Moss"), foe("Wren"));
		plan = { name: "Rampage", die: 12, blast: true, doubles: false, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValue({ "source.sword": true, strange: true });
		await attack(tal());
		expect(ui.notifications.warn).not.toHaveBeenCalled();
		expect(formulas).toEqual(["1d8 + 1d12", "1d8 + 1d12"]);
		expect(plan.pay).toHaveBeenCalledOnce();
	});

	it("rolls every die twice over for a Feat that doubles them", async () => {
		target(foe("Moss"));
		plan = { name: "Strike", die: null, blast: false, doubles: true, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValue({ "source.sword": true, strange: true, bonus: "d6" });
		await attack(tal());
		expect(formulas).toEqual(["1d8 + 1d6 + 1d8 + 1d6"]);
	});

	it("still costs what its d6 took where the Feat was lost, with nothing added", async () => {
		target(foe("Moss"));
		plan = { name: "Strike", die: null, blast: false, doubles: false, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValue({ "source.sword": true, strange: true });
		await attack(tal());
		expect(formulas).toEqual(["1d8"]);
		expect(plan.pay).toHaveBeenCalledOnce();
	});

	it("is no use to an Impaired Attack, which costs nothing for it", async () => {
		target(foe("Moss"));
		marksOn.mockReturnValue([{ key: "impair", weapon: null, hint: "Impaired" }]);
		plan = { name: "Rampage", die: 12, blast: true, doubles: false, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValue({ "source.sword": true, strange: true });
		await attack(tal());
		expect(planStrangeFeat).not.toHaveBeenCalled();
		expect(formulas).toEqual(["1d4"]);
	});

	it("gives a Smite with a Sceptre both its d12 and its Blast, or a blow that strikes past Armour", async () => {
		const { rollFeat } = await import("../../module/actions/feats.js");
		const { SYSTEM_ID } = await import("../../module/system-id.js");
		const sceptre = (key) => Object.assign(weapon("sceptre", "Sceptre", "d10", { long: true }), { flags: { [SYSTEM_ID]: { sceptre: key } } });
		const wielding = (key) => combatant({ uuid: "Actor.tal", name: "Tal", type: "knight", items: [sceptre(key)] });
		vi.mocked(rollFeat).mockResolvedValue({ passed: true, roll: { total: 4, toJSON: () => ({}) }, value: 10, virtue: "vig" });
		let sceptres = true;
		game.settings = { get: (_scope, key) => (key === "sceptres" ? sceptres : undefined) };
		// Smiting for the Blast, the first of them has the d12 as well, at each of two targets.
		target(foe("Moss"), foe("Wren"));
		inputDialog.mockResolvedValue({ "source.sceptre": true, smite: "blast" });
		await attack(wielding("bludgeon"));
		expect(ui.notifications.warn).not.toHaveBeenCalled();
		expect(formulas).toEqual(["1d10 + 1d12", "1d10 + 1d12"]);
		// The second strikes as if its target wore no Armour.
		formulas.length = 0;
		postCard.mockClear();
		target(foe("Moss"));
		inputDialog.mockResolvedValue({ "source.sceptre": true, smite: "d12" });
		await attack(wielding("deathsHead"));
		expect(formulas).toEqual(["1d10 + 1d12"]);
		expect(JSON.stringify(postCard.mock.calls)).toContain('"ignoresArmour":true');
		// With no Smite, a Sceptre is a weapon like any other.
		formulas.length = 0;
		postCard.mockClear();
		inputDialog.mockResolvedValue({ "source.sceptre": true });
		await attack(wielding("deathsHead"));
		expect(formulas).toEqual(["1d10"]);
		expect(JSON.stringify(postCard.mock.calls)).not.toContain('"ignoresArmour":true');
		// Nor does it better a Smite once the Sceptres are turned off.
		sceptres = false;
		postCard.mockClear();
		inputDialog.mockResolvedValue({ "source.sceptre": true, smite: "d12" });
		await attack(wielding("deathsHead"));
		expect(JSON.stringify(postCard.mock.calls)).not.toContain('"ignoresArmour":true');
		vi.mocked(rollFeat).mockResolvedValue(null);
	});

	it("offers a Knight who paid to Exert one Strong Gambit, and spends that with the blow", async () => {
		target(foe("Moss"));
		const knight = tal();
		let exerted = true;
		let grind = true;
		game.settings = { get: (_scope, key) => (key === "knightlyGrind" ? grind : undefined) };
		const { SYSTEM_ID } = await import("../../module/system-id.js");
		knight.flags = { [SYSTEM_ID]: { get exerted() { return exerted; } } };
		const spent = `flags.${SYSTEM_ID}.-=exerted`;
		knight.update = vi.fn(async (changes) => { if (spent in changes) exerted = false; });
		const offered = () => inputDialog.mock.calls.at(-1)[0].context.exerted;
		const rolledState = () => postCard.mock.calls.at(-1)[3].flags[SYSTEM_ID].attack;
		// Unticked again by hand, the Exert is kept for a later blow.
		inputDialog.mockResolvedValue({ "source.sword": true });
		await attack(knight);
		expect(offered()).toBe(true);
		expect(rolledState().exerted).toBe(false);
		expect(exerted).toBe(true);
		// Nor is it had while the Knightly Grind is off, however they paid for it.
		inputDialog.mockResolvedValue({ "source.sword": true, exert: true });
		grind = false;
		await attack(knight);
		expect(offered()).toBe(false);
		expect(rolledState().exerted).toBe(false);
		expect(exerted).toBe(true);
		grind = true;
		await attack(knight);
		// One of its Gambits, rather than every one as an Ability's grant is.
		expect(rolledState()).toMatchObject({ exerted: true, strongGambits: false });
		expect(knight.update).toHaveBeenCalledWith(expect.objectContaining({ [spent]: null }));
		await attack(knight);
		expect(offered()).toBe(false);
		expect(rolledState().exerted).toBe(false);
	});

	it("keeps the Exert and a die for one blow until a Pack card is rolled, so calling it off loses neither", async () => {
		const { SYSTEM_ID } = await import("../../module/system-id.js");
		const { spendAttack } = await import("../../module/actions/attack.js");
		vi.mocked(dropSpentDice).mockClear();
		target(foe("Moss"));
		const knight = tal();
		knight.flags = { [SYSTEM_ID]: { exerted: true } };
		game.settings = { get: (_scope, key) => (key === "knightlyGrind" ? true : undefined) };
		const grudge = { faces: 12, label: "Hate", once: true };
		lastingDiceOf.mockReturnValue([grudge]);
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.0": true, exert: true, wait: true });
		await attack(knight);
		lastingDiceOf.mockReturnValue([]);
		const [, template, , { flags }] = postCard.mock.calls.at(-1);
		expect(template).toBe("pack");
		expect(knight.update).not.toHaveBeenCalled();
		expect(dropSpentDice).not.toHaveBeenCalled();
		const { spend } = flags[SYSTEM_ID].pack.shares[0];
		expect(spend).toMatchObject({ once: [grudge], exert: true });
		await spendAttack(knight, spend);
		expect(knight.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.-=exerted`]: null });
		expect(dropSpentDice).toHaveBeenCalledWith(knight, [grudge]);
	});

	it("offers neither again while a Pack card holds them, and leaves an Exert paid for since alone", async () => {
		const { SYSTEM_ID } = await import("../../module/system-id.js");
		const { spendAttack } = await import("../../module/actions/attack.js");
		target(foe("Moss"));
		const knight = tal();
		knight.flags = { [SYSTEM_ID]: { exerted: "paid-1" } };
		game.settings = { get: (_scope, key) => (key === "knightlyGrind" ? true : undefined) };
		lastingDiceOf.mockReturnValue([{ faces: 12, label: "Hate", once: true }, { faces: 6, label: "Fury" }]);
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.0": true, exert: true, wait: true });
		await attack(knight);
		const [, , , { flags }] = postCard.mock.calls.at(-1);
		const { spend } = flags[SYSTEM_ID].pack.shares[0];
		expect(spend.exert).toBe("paid-1");
		game.messages = [{ flags }];
		const opened = () => inputDialog.mock.calls.at(-1)[0].context;
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.0": true, exert: true });
		await attack(knight);
		expect(opened().lasting.map(({ label }) => label)).toEqual(["Fury"]);
		expect(opened().exerted).toBe(false);
		expect(opened().marks).toContain("bastionland.attack.heldByPack");
		expect(formulas).toEqual(["1d8 + 1d6"]);
		expect(postCard.mock.calls.at(-1)[3].flags[SYSTEM_ID].attack.exerted).toBe(false);
		expect(dropSpentDice).not.toHaveBeenCalled();
		// Paid for again, that one is theirs to have, and the Pack's roll doesn't take it.
		knight.flags[SYSTEM_ID].exerted = "paid-2";
		inputDialog.mockResolvedValue({ "source.sword": true });
		await attack(knight);
		expect(opened().exerted).toBe(true);
		knight.update.mockClear();
		await spendAttack(knight, spend);
		expect(knight.update).not.toHaveBeenCalled();
		// Called off, the first Pack gives its die back.
		flags[SYSTEM_ID].pack.calledOff = true;
		await attack(knight);
		expect(opened().lasting).toHaveLength(2);
	});

	it("is paid for once its cost is rolled, though the Join Dice window is closed or its Blast was lost", async () => {
		const { joinAttack } = await import("../../module/actions/attack.js");
		const { payFeat, postFeat, rollFeat } = await import("../../module/actions/feats.js");
		target(foe("Moss"));
		const knight = tal();
		knight.system.knowsFeat = () => true;
		knight.items.push({ id: "pack", name: "Pack Tactics", type: "ability", system: { grants: { combine: true } } });
		const card = { attacker: "Actor.kay", attackerName: "Kay", targets: [{ uuid: "Scene.s.Token.Moss", name: "Moss" }], dice: [], gambits: [], feats: [], appliedTo: [] };
		plan = { name: "Strike", die: null, blast: false, doubles: true, pay: vi.fn(async () => {}) };
		inputDialog.mockResolvedValueOnce({ "source.sword": true, strange: true, "ability.pack": true }).mockResolvedValueOnce(null);
		expect(await joinAttack(knight, card)).toBeNull();
		expect(plan.pay).toHaveBeenCalledOnce();
		// A Smite's Save is paid for and shown too, with no Attack card to say it.
		const save = { passed: false, roll: { total: 19, toJSON: () => ({}) }, value: 10, virtue: "vig" };
		vi.mocked(rollFeat).mockResolvedValueOnce(save);
		inputDialog.mockResolvedValueOnce({ "source.sword": true, smite: "d12", "ability.pack": true }).mockResolvedValueOnce(null);
		expect(await joinAttack(knight, card)).toBeNull();
		expect(postFeat).toHaveBeenCalledWith(knight, "smite", save);
		expect(payFeat).toHaveBeenCalledWith(knight, save, "smite");
		// A Blast lost on its d6 can't be made at two, and would otherwise be rolled again for nothing.
		target(foe("Moss"), foe("Wren"));
		plan = { name: "Rampage", die: 12, blast: true, doubles: false, pay: vi.fn(async () => {}) };
		planStrangeFeat.mockImplementationOnce(async () => ({ ...plan, die: null, blast: false }));
		inputDialog.mockResolvedValueOnce({ "source.sword": true, strange: true });
		expect(await attack(tal())).toBeNull();
		expect(plan.pay).toHaveBeenCalledOnce();
	});

	it("adds a d6 for each ally's Roar over them, ticked", async () => {
		target(foe("Moss"));
		marksOn.mockReturnValue([{ key: "roar", by: "Isolde", hint: "Roar" }, { key: "roar", by: "Kay", hint: "Roar" }]);
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.0": true, "lasting.1": true });
		await attack(tal());
		expect(inputDialog.mock.calls.at(-1)[0].context.lasting).toHaveLength(2);
		expect(formulas).toEqual(["1d8 + 1d6 + 1d6"]);
		marksOn.mockReturnValue([]);
	});

	it("drops a die kept for one blow once that blow has had it, and keeps one left unticked", async () => {
		const moss = foe("Moss");
		target(moss);
		const grudge = { faces: 12, label: "Hate", against: "Actor.Moss", againstName: "Moss", once: true };
		lastingDiceOf.mockReturnValue([grudge, { faces: 6, label: "Fury" }]);
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.0": true, "lasting.1": true });
		const knight = tal();
		await attack(knight);
		expect(formulas).toEqual(["1d8 + 1d12 + 1d6"]);
		expect(dropSpentDice).toHaveBeenCalledWith(knight, [grudge]);
		vi.mocked(dropSpentDice).mockClear();
		inputDialog.mockResolvedValue({ "source.sword": true, "lasting.1": true });
		await attack(knight);
		expect(dropSpentDice).not.toHaveBeenCalled();
	});
});
