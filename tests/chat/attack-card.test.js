import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { createDuel } from "../../module/rules/duel.js";

vi.mock("../../module/actions/attack.js", () => ({
	joinAttack: vi.fn(async () => null),
	showRolls: vi.fn()
}));
vi.mock("../../module/actions/attack-holders.js", async (importOriginal) => {
	const { offersFocus } = await importOriginal();
	const { attackersOf } = await import("../../module/rules/attack.js");
	const poolRerollers = vi.fn(() => []);
	const sigilHolders = vi.fn(() => []);
	// As the real ones find them: among those this user owns, where asked.
	const found = (list, options) => list.some(({ actor }) => !options?.owned || actor.isOwner);
	return {
		offersFocus,
		attackingActors: (attack, options) => attackersOf(attack).map((uuid) => fromUuidSync(uuid)).filter(Boolean).filter((actor) => !options?.owned || actor.isOwner),
		poolRerollers,
		sigilHolders,
		hasPoolReroller: vi.fn((attack, options) => found(poolRerollers(attack, options), options)),
		hasSigilHolder: vi.fn((attack, options) => found(sigilHolders(attack, options), options))
	};
});
vi.mock("../../module/chat/attack-view.js", () => ({
	renderAttackCard: vi.fn(async () => "<section></section>"),
	dieLabel: (die) => die.label,
	cardTarget: () => ({})
}));
vi.mock("../../module/actions/damage.js", async (importOriginal) => ({ ...(await importOriginal()), takeAttack: vi.fn(async () => true) }));
vi.mock("../../module/actions/saves.js", () => ({ rollSave: vi.fn() }));
vi.mock("../../module/apps/ui.js", () => ({
	confirmDialog: vi.fn(async () => false),
	inputDialog: vi.fn(async () => null)
}));
// Only the Save, its Fatigue and the chat card are stubbed: whether somebody may Deny is the rule under test.
vi.mock("../../module/actions/feats.js", async (importOriginal) => ({
	...(await importOriginal()),
	rollFeat: vi.fn(async () => ({ passed: false, value: 10, roll: { total: 14 } })),
	payFeat: vi.fn(async () => {}),
	postFeat: vi.fn(async () => {})
}));

vi.mock("../../module/actions/sceptres.js", async (importOriginal) => ({ ...(await importOriginal()), sceptreFeat: vi.fn(() => []), tellSceptreDeny: vi.fn(async () => []) }));

const { confirmDialog, inputDialog } = await import("../../module/apps/ui.js");
const { payFeat, postFeat, rollFeat } = await import("../../module/actions/feats.js");
const { joinAttack, showRolls } = await import("../../module/actions/attack.js");
const { hasSigilHolder, poolRerollers, sigilHolders } = await import("../../module/actions/attack-holders.js");
const { rollSave } = await import("../../module/actions/saves.js");
const { takeAttack } = await import("../../module/actions/damage.js");
const { tellSceptreDeny } = await import("../../module/actions/sceptres.js");
const { registerAttackCards, saveChange } = await import("../../module/chat/attack-card.js");

/** A Knight or a foe, owned by this user unless said otherwise. */
const actor = ({ uuid, name, fatigued = false, isOwner = true, knows = true }) => ({
	uuid,
	name,
	isOwner,
	system: { virtues: { vig: {}, cla: {}, spi: {} }, fatigued, knowsFeat: () => knows }
});

/** The Attack card's state: a foe's d8 and d6 rolled at one Knight. */
const attackState = (extra = {}) => ({
	attackId: "attack-1",
	attacker: "Actor.foe",
	targets: [{ uuid: "Scene.s.Token.k", name: "Ser Kay" }],
	dice: [
		{ faces: 8, result: 6, label: "d8", deniedBy: null },
		{ faces: 6, result: 3, label: "d6", deniedBy: null }
	],
	melee: true,
	impaired: false,
	gambits: [],
	feats: [],
	appliedTo: [],
	...extra
});

let hooks;
let warnings;
let tokens;

beforeEach(() => {
	hooks = {};
	warnings = [];
	tokens = {};
	globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
	globalThis.CONFIG = { queries: {} };
	globalThis.canvas = { tokens: { controlled: [] } };
	globalThis.ui = { notifications: { warn: (text) => warnings.push(text) } };
	globalThis.fromUuidSync = (uuid) => tokens[uuid] ?? null;
	globalThis.game = {
		user: { character: null, targets: new Set() },
		messages: [],
		users: { activeGM: null },
		i18n: { localize: (key) => key, format: (key) => key }
	};
});

afterEach(() => {
	for (const key of ["Hooks", "CONFIG", "canvas", "ui", "fromUuidSync", "game"]) delete globalThis[key];
	vi.clearAllMocks();
});

/**
 * Draw the card for this user and hand back its Deny button and a way to click
 * any of them, as `renderChatMessageHTML` does in the chat log.
 */
function renderCard(state, dataset = {}) {
	const message = {
		id: "message-1",
		isOwner: true,
		flags: { [SYSTEM_ID]: { attack: state } },
		update: vi.fn(async () => {})
	};
	game.messages = [message];
	game.messages.get = () => message;

	const data = { "gambit-save": { gambit: "0" }, gambit: { die: "0" }, greater: { gambit: "0" } };
	const buttons = ["deny", "focus", "apply", "gambit-save", "gambit", "join", "greater", "reroll", "sigil"].map((action) => ({
		dataset: { attackAction: action, ...data[action], ...dataset[action] },
		disabled: false,
		hidden: false,
		closest: () => null
	}));
	for (const button of buttons) button.closest = () => button;
	const listeners = {};
	const card = {
		querySelectorAll: () => buttons,
		addEventListener: (type, fn) => { listeners[type] = fn; }
	};
	registerAttackCards();
	hooks.renderChatMessageHTML(message, { querySelector: () => card });

	const find = (action) => buttons.find((button) => button.dataset.attackAction === action);
	return {
		message,
		deny: find("deny"),
		focus: find("focus"),
		gambit: find("gambit"),
		join: find("join"),
		reroll: find("reroll"),
		sigil: find("sigil"),
		greater: find("greater"),
		apply: find("apply"),
		hover: () => listeners.pointerenter?.(),
		click: (action) => listeners.click?.({ target: find(action), preventDefault() {} })
	};
}

describe("a Blast's cards, where its attacker Exerted", () => {
	it("let one Strong Gambit be had among them all, and again once it's taken back", async () => {
		const make = (id, attackId = "blast-1") => {
			const message = { id, isOwner: true, flags: { [SYSTEM_ID]: { attack: attackState({ attackId, exerted: true, melee: false }) } } };
			message.update = vi.fn(async (changes) => {
				message.flags[SYSTEM_ID].attack = changes[`flags.${SYSTEM_ID}.attack`];
				await hooks.updateChatMessage(message, { flags: { [SYSTEM_ID]: { attack: {} } } });
			});
			return message;
		};
		const [one, two, other] = [make("m1"), make("m2"), make("m3", "another")];
		const stateOf = (message) => message.flags[SYSTEM_ID].attack;
		game.messages = Object.assign([one, two, other], { get: (id) => [one, two, other].find((message) => message.id === id) });
		registerAttackCards();
		expect(await saveChange(one, { type: "gambit", die: 0, key: "repel", strong: "noSave" })).toBe(true);
		expect(stateOf(one).gambits[0]).toMatchObject({ strong: "noSave", exerted: "Actor.foe" });
		expect([one, two, other].map((message) => Boolean(stateOf(message).exertHad))).toEqual([false, true, false]);
		await saveChange(two, { type: "gambit", die: 0, key: "repel", strong: "noSave" });
		expect(stateOf(two).gambits[0].strong).toBeNull();
		await saveChange(one, { type: "withdraw", die: 0 });
		expect(stateOf(two).exertHad).toBe(false);
		expect(warnings).toEqual([]);
	});
});

describe("a Sceptre's Deny", () => {
	it("weighs the blow of whoever rolled the die, not whoever opened the Attack or shares its ids", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		// Two Tokens of one Actor, each with a sword of the same id.
		const bandit = (uuid, name) => ({ ...actor({ uuid, name, isOwner: false }), items: new Map([["sword", { type: "weapon", id: "sword", uuid: `${uuid}.sword` }]]) });
		tokens["Actor.foe"] = bandit("Actor.foe", "Bandit");
		tokens["Actor.foe2"] = bandit("Actor.foe2", "Bandit 2");
		const joint = (melee) => attackState({
			attackerName: "Bandit",
			melee: !melee,
			dice: [
				{ faces: 8, result: 6, label: "d8", item: "sword", deniedBy: null },
				{ faces: 6, result: 3, label: "d6", item: "sword", actor: "Actor.foe2", melee, deniedBy: null }
			],
			joined: [{ actor: "Actor.foe2", name: "Bandit 2" }]
		});
		for (const melee of [true, false]) {
			inputDialog.mockResolvedValueOnce({ denier: "Actor.k", die: "1" });
			await renderCard(joint(melee)).click("deny");
			await vi.waitFor(() => expect(tellSceptreDeny).toHaveBeenCalled());
			expect(tellSceptreDeny).toHaveBeenCalledWith(expect.objectContaining({ uuid: "Actor.k" }), { melee, attackerName: "Bandit 2", weapon: expect.objectContaining({ uuid: "Actor.foe2.sword" }) });
			tellSceptreDeny.mockClear();
		}
	});
});

describe("the Deny button", () => {
	it("is live for a target this user owns, and says nothing about it", () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		const { deny } = renderCard(attackState());
		expect(deny.disabled).toBe(false);
		expect(deny.dataset.tooltip).toBeUndefined();
	});

	it("is refused, with the reason, while the only Knight who could Deny is Fatigued", () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		const { deny } = renderCard(attackState());
		expect(deny.disabled).toBe(true);
		expect(deny.dataset.tooltip).toBe("bastionland.attack.cantDeny");
	});

	it("is refused once that Knight has already Denied a die of this Attack", () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		const denied = attackState({
			dice: [
				{ faces: 8, result: 6, label: "d8", deniedBy: "Ser Kay" },
				{ faces: 6, result: 3, label: "d6", deniedBy: null }
			],
			feats: [{ key: "deny", actor: "Actor.k" }]
		});
		expect(renderCard(denied).deny.disabled).toBe(true);
	});

	it("stays hidden from a player with nobody to Deny with", () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", isOwner: false }) };
		const { deny } = renderCard(attackState());
		expect(deny.hidden).toBe(true);
		expect(deny.disabled).toBe(true);
	});

	it("asks a Referee with nobody to Deny with for a Token", () => {
		game.user.isGM = true;
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", isOwner: false }) };
		const { deny } = renderCard(attackState());
		expect(deny.hidden).toBe(false);
		expect(deny.disabled).toBe(true);
		expect(deny.dataset.tooltip).toBe("bastionland.attack.noDenier");
	});

	it("weighs itself again as the pointer arrives, since a Token is selected after the card is drawn", () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", isOwner: false }) };
		const card = renderCard(attackState());
		expect(card.deny.disabled).toBe(true);

		canvas.tokens.controlled = [{ actor: actor({ uuid: "Actor.ally", name: "Ser Ban" }) }];
		card.hover();
		expect(card.deny.hidden).toBe(false);
		expect(card.deny.disabled).toBe(false);
	});
});

describe("the Focus button", () => {
	/** Somebody making the Attack, who knows Focus or doesn't. */
	const attacker = (uuid, knows, isOwner = true) => (tokens[uuid] = actor({ uuid, name: uuid, knows, isOwner }));
	const joint = (extra = {}) => attackState({ joined: [{ actor: "Actor.ally", name: "Ally" }], ...extra });

	it("shows for an attacker who knows Focus, Fatigued or not", () => {
		attacker("Actor.foe", true).system.fatigued = true;
		expect(renderCard(attackState()).focus.hidden).toBe(false);
	});

	it("is left out where the attacker doesn't know it, as with a Sceptre that bars it or a Strange Knight", () => {
		attacker("Actor.foe", false);
		expect(renderCard(attackState()).focus.hidden).toBe(true);
		// Nor has a structure's Attack any Feats.
		tokens["Actor.foe"] = { uuid: "Actor.foe", isOwner: true, system: {} };
		expect(renderCard(attackState()).focus.hidden).toBe(true);
	});

	it("weighs itself again as the pointer arrives, since what they wield changes after the card is drawn", () => {
		let barred = true;
		attacker("Actor.foe", true).system.knowsFeat = () => !barred;
		const card = renderCard(attackState());
		expect(card.focus.hidden).toBe(true);
		barred = false;
		card.hover();
		expect(card.focus.hidden).toBe(false);
	});

	it("goes by whoever is this user's own in a joint Attack, less anybody Impaired", () => {
		attacker("Actor.foe", false);
		attacker("Actor.ally", true);
		expect(renderCard(joint()).focus.hidden).toBe(false);
		expect(renderCard(joint({ joined: [{ actor: "Actor.ally", name: "Ally", impaired: true }] })).focus.hidden).toBe(true);
		attacker("Actor.ally", true, false);
		expect(renderCard(joint()).focus.hidden).toBe(true);
	});

	it("goes by anybody making it for somebody who only watches", () => {
		attacker("Actor.foe", true, false);
		expect(renderCard(attackState()).focus.hidden).toBe(false);
	});
});

describe("the Gambit's Save", () => {
	const twoTargets = () => attackState({
		targets: [{ uuid: "Scene.s.Token.k", name: "Ser Kay" }, { uuid: "Scene.s.Token.b", name: "Ser Ban" }],
		gambits: [{ key: "dismount", save: null }]
	});

	beforeEach(() => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		tokens["Scene.s.Token.b"] = { actor: actor({ uuid: "Actor.b", name: "Ser Ban" }) };
	});

	it("rolls nothing when the window asking who Saves is closed", async () => {
		inputDialog.mockResolvedValueOnce(null);
		const card = renderCard(twoTargets());
		await card.click("gambit-save");
		expect(inputDialog).toHaveBeenCalledOnce();
		expect(rollSave).not.toHaveBeenCalled();
		expect(card.message.update).not.toHaveBeenCalled();
	});

	it("rolls for whoever was picked", async () => {
		inputDialog.mockResolvedValueOnce({ choice: "1" });
		rollSave.mockResolvedValue({ roll: { total: 9 }, value: 12, passed: true });
		const card = renderCard(twoTargets());
		await card.click("gambit-save");
		expect(rollSave).toHaveBeenCalledWith(tokens["Scene.s.Token.b"].actor, "vig");
	});

	it("asks nobody when only one could Save", async () => {
		rollSave.mockResolvedValue({ roll: { total: 9 }, value: 12, passed: true });
		const card = renderCard(attackState({ gambits: [{ key: "dismount", save: null }] }));
		await card.click("gambit-save");
		expect(inputDialog).not.toHaveBeenCalled();
		expect(rollSave).toHaveBeenCalledWith(tokens["Scene.s.Token.k"].actor, "vig");
	});

	it("rolls the Virtue the Gambit was declared with, as a CLA Save to dodge a stab (p187)", async () => {
		rollSave.mockResolvedValue({ roll: { total: 9 }, value: 12, passed: true });
		const card = renderCard(attackState({ gambits: [{ key: "impair", save: null, saveIn: "cla" }] }));
		await card.click("gambit-save");
		expect(rollSave).toHaveBeenCalledWith(tokens["Scene.s.Token.k"].actor, "cla");
	});
});

describe("applying the Damage", () => {
	beforeEach(() => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
	});

	it("says a target could still Deny before the Damage lands", async () => {
		const card = renderCard(attackState());
		await card.click("apply");
		expect(confirmDialog).toHaveBeenCalledOnce();
		expect(confirmDialog.mock.calls[0][0].message).toEqual([
			"bastionland.attack.deniableDice",
			"bastionland.attack.applyAnyway"
		]);
		expect(takeAttack).not.toHaveBeenCalled();
	});

	it("doesn't count the die dealing the Damage as one left to spend on a Gambit", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		const dice = [
			{ faces: 10, result: 9, label: "d10", deniedBy: null },
			{ faces: 8, result: 7, label: "d8", deniedBy: null },
			{ faces: 6, result: 6, label: "d6", deniedBy: null }
		];
		const both = renderCard(attackState({ dice, gambits: [{ key: "bolster", die: 1 }, { key: "move", die: 2 }] }));
		await both.click("apply");
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(takeAttack).toHaveBeenCalledOnce();

		// Whoever only takes the blow can't spend the attacker's dice, so they aren't asked about them.
		const taken = renderCard(attackState({ dice, gambits: [{ key: "bolster", die: 1 }] }));
		await taken.click("apply");
		expect(confirmDialog).not.toHaveBeenCalled();

		// The attacker's own user, as a Referee applying a foe's blow is, is told of the die left.
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: () => true };
		const one = renderCard(attackState({ dice, gambits: [{ key: "bolster", die: 1 }] }));
		await one.click("apply");
		expect(confirmDialog.mock.calls[0][0].message).toEqual([
			"bastionland.attack.unspentGambitsOne",
			"bastionland.attack.applyAnyway"
		]);
		delete tokens["Actor.foe"];
	});

	it("asks nothing once the target is Fatigued and no die can pay for a Gambit", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		const card = renderCard(attackState({ dice: [{ faces: 6, result: 3, label: "d6", deniedBy: null }] }));
		await card.click("apply");
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(takeAttack).toHaveBeenCalledOnce();
		// A Trap Gambit on this very card holds the shield only after its own blow lands.
		expect(takeAttack.mock.calls[0][2]).toEqual({ except: ["message-1"], quick: true });
	});

	it("lands only on the targets this user owns that are still waiting", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		tokens["Scene.s.Token.g"] = { actor: actor({ uuid: "Actor.g", name: "Ser Gale", fatigued: true }) };
		tokens["Scene.s.Token.n"] = { actor: actor({ uuid: "Actor.n", name: "Nell", fatigued: true, isOwner: false }) };
		const targets = [{ uuid: "Scene.s.Token.k", name: "Ser Kay" }, { uuid: "Scene.s.Token.g", name: "Ser Gale" }, { uuid: "Scene.s.Token.n", name: "Nell" }];
		const state = attackState({ targets, dice: [{ faces: 6, result: 3, label: "d6", deniedBy: null }], appliedTo: ["Ser Kay"], appliedTokens: ["Scene.s.Token.k"] });
		const card = renderCard(state);
		await card.click("apply");
		expect(takeAttack).toHaveBeenCalledOnce();
		expect(takeAttack.mock.calls[0][0]).toBe(tokens["Scene.s.Token.g"].actor);
		expect(savedState(card.message).appliedTo).toEqual(["Ser Kay", "Ser Gale"]);
		expect(savedState(card.message).appliedTokens).toEqual(["Scene.s.Token.k", "Scene.s.Token.g"]);
	});
});

/** A Knight or NPC who could join an Attack, owned by this user unless said otherwise. */
const combatant = ({ uuid, name, type = "knight", isOwner = true, owners = [] }) => ({
	...actor({ uuid, name, isOwner }),
	type,
	testUserPermission: (user) => owners.includes(user.id)
});

/** What joinAttack hands back once Tal has rolled: 2d8 showing 5 and 3, as on p185. */
const talJoins = () => ({
	type: "join",
	actor: "Actor.tal",
	name: "Tal",
	melee: true,
	dice: [{ faces: 8, result: 5, label: "Hookhammer" }, { faces: 8, result: 3, label: "Hookhammer" }],
	rolls: [{ class: "Roll", formula: "1d8 + 1d8", evaluated: true }]
});

/** @returns {object} The Attack card's state as the card was last updated. */
const savedState = (message) => message.update.mock.calls.at(-1)[0][`flags.${SYSTEM_ID}.attack`];

describe("Join this Attack", () => {
	/** What joining spends, which waits until the card takes the join. */
	let settle;

	beforeEach(() => {
		settle = vi.fn(async () => {});
		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay", isOwner: false }) };
		game.user.isGM = false;
		game.actors = [];
	});

	it("stays hidden from a player with nobody to join it with", () => {
		expect(renderCard(attackState()).join.hidden).toBe(true);
	});

	it("shows for a player who owns a Knight not yet in it", () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" })];
		expect(renderCard(attackState()).join.hidden).toBe(false);
	});

	it("leaves out whoever already rolls in it, or is struck by it", () => {
		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay" }) };
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" }), tokens["Scene.s.Token.k"].actor];
		expect(renderCard(attackState({ joined: [{ actor: "Actor.tal", name: "Tal" }] })).join.hidden).toBe(true);
	});

	it("stays for a GM, who is told whose Token to select", async () => {
		game.user.isGM = true;
		const card = renderCard(attackState());
		expect(card.join.hidden).toBe(false);
		await card.click("join");
		expect(warnings).toEqual(["bastionland.attack.noJoiner"]);
		expect(joinAttack).not.toHaveBeenCalled();
	});

	it("rolls the joiner in, pooling their dice on the card (p8)", async () => {
		const tal = combatant({ uuid: "Actor.tal", name: "Tal" });
		game.actors = [tal];
		joinAttack.mockResolvedValue({ change: talJoins(), settle });
		const card = renderCard(attackState());
		await card.click("join");
		expect(joinAttack).toHaveBeenCalledWith(tal, expect.objectContaining({ attackId: "attack-1" }));
		const state = savedState(card.message);
		expect(state.dice.map((die) => die.result)).toEqual([6, 5, 3, 3]);
		expect(state.dice.filter((die) => die.by === "Tal")).toHaveLength(2);
		expect(state.joined).toEqual([expect.objectContaining({ actor: "Actor.tal", name: "Tal" })]);
		// Their roll rides on the card's message beside its own, for its tooltip.
		expect(card.message.update.mock.calls[0][0].rolls).toEqual([JSON.stringify(talJoins().rolls[0])]);
		expect(settle).toHaveBeenCalledOnce();
	});

	it("closes once a Deny, Gambit or Focus is declared, since everybody rolls first (p8)", async () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" })];
		const declared = attackState({ declared: true, gambits: [{ key: "bolster", die: 0, save: null }] });
		const card = renderCard(declared);
		expect(card.join.hidden).toBe(true);
		await card.click("join");
		expect(warnings).toEqual(["bastionland.attack.joinClosed"]);
		expect(joinAttack).not.toHaveBeenCalled();
	});

	it("records nothing when a Gambit was declared while the joiner's dialog stood open", async () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" })];
		const card = renderCard(attackState());
		joinAttack.mockImplementation(async () => {
			card.message.flags[SYSTEM_ID].attack = attackState({ declared: true });
			return { change: talJoins(), settle };
		});
		await card.click("join");
		expect(warnings).toEqual(["bastionland.attack.joinClosed"]);
		expect(card.message.update).not.toHaveBeenCalled();
		// Nothing is spent for a join the card never took: no Smite paid for, nothing thrown.
		expect(settle).not.toHaveBeenCalled();
		joinAttack.mockReset();
	});

	it("spends nothing when the GM refuses the join", async () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" })];
		game.users.activeGM = { query: vi.fn(async () => false) };
		const card = renderCard(attackState());
		card.message.isOwner = false;
		joinAttack.mockResolvedValue({ change: talJoins(), settle });
		await card.click("join");
		expect(game.users.activeGM.query).toHaveBeenCalledOnce();
		expect(warnings).toEqual(["bastionland.attack.changeRefused"]);
		expect(settle).not.toHaveBeenCalled();
		joinAttack.mockReset();
	});

	it("asks which Knight joins when there are several, and joins nobody when the window closes", async () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" }), combatant({ uuid: "Actor.moss", name: "Moss" })];
		inputDialog.mockResolvedValueOnce(null);
		const card = renderCard(attackState());
		await card.click("join");
		expect(inputDialog).toHaveBeenCalledOnce();
		expect(joinAttack).not.toHaveBeenCalled();
	});

	it("does nothing once the Damage is applied, or on a duel's blow", async () => {
		game.actors = [combatant({ uuid: "Actor.tal", name: "Tal" })];
		await renderCard(attackState({ appliedTo: ["Ser Kay"] })).click("join");
		await renderCard(attackState({ duel: "Message.d" })).click("join");
		expect(joinAttack).not.toHaveBeenCalled();
	});
});

describe("the GM recording a joint Attack for a player", () => {
	const player = { id: "player-1" };
	const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });

	it("refuses a join that comes after a Deny or Gambit", async () => {
		tokens["Actor.tal"] = combatant({ uuid: "Actor.tal", name: "Tal", owners: ["player-1"] });
		const card = renderCard(attackState({ declared: true, dice: [{ faces: 8, result: 6, label: "d8", deniedBy: "Ser Kay" }] }));
		expect(await ask(talJoins())).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
	});

	it("records a join only for the joiner's owner, under the joiner's own name", async () => {
		tokens["Actor.tal"] = combatant({ uuid: "Actor.tal", name: "Tal" });
		const card = renderCard(attackState());
		expect(await ask(talJoins())).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();

		tokens["Actor.tal"] = combatant({ uuid: "Actor.tal", name: "Tal", owners: ["player-1"] });
		expect(await ask({ ...talJoins(), name: "Somebody else" })).toBe(true);
		expect(savedState(card.message).joined[0].name).toBe("Tal");
	});

	it("lets a player spend the pooled dice only on an Attack they roll in", async () => {
		tokens["Actor.tal"] = combatant({ uuid: "Actor.tal", name: "Tal", owners: ["player-1"] });
		renderCard(attackState());
		expect(await ask({ type: "gambit", die: 0, key: "bolster" })).toBe(false);

		renderCard(attackState({ joined: [{ actor: "Actor.tal", name: "Tal", impaired: false }] }));
		expect(await ask({ type: "gambit", die: 0, key: "bolster" })).toBe(true);
	});

	it("records Damage applied only to targets the player owns, under their own names", async () => {
		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay" }) };
		const card = renderCard(attackState());
		expect(await ask({ type: "applied", names: ["Ser Kay"], tokens: ["Scene.s.Token.k"] })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();

		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay", owners: ["player-1"] }) };
		expect(await ask({ type: "applied", names: ["Somebody else"], tokens: ["Scene.s.Token.k", "Scene.s.Token.x"] })).toBe(true);
		expect(savedState(card.message).appliedTo).toEqual(["Ser Kay"]);
		expect(savedState(card.message).appliedTokens).toEqual(["Scene.s.Token.k"]);
	});

	it("lets a second target's owner apply the Damage after the first has", async () => {
		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay", owners: ["player-2"] }) };
		tokens["Scene.s.Token.g"] = { actor: combatant({ uuid: "Actor.g", name: "Ser Gale", owners: ["player-1"] }) };
		const targets = [{ uuid: "Scene.s.Token.k", name: "Ser Kay" }, { uuid: "Scene.s.Token.g", name: "Ser Gale" }];
		const card = renderCard(attackState({ targets, appliedTo: ["Ser Kay"], appliedTokens: ["Scene.s.Token.k"] }));
		// Ser Kay's Damage has landed, and is never taken twice.
		expect(await ask({ type: "applied", names: ["Ser Kay"], tokens: ["Scene.s.Token.k"] })).toBe(false);
		expect(await ask({ type: "applied", names: ["Ser Gale"], tokens: ["Scene.s.Token.g"] })).toBe(true);
		expect(savedState(card.message).appliedTo).toEqual(["Ser Kay", "Ser Gale"]);
	});

	it("lets a player Focus only with one of the attackers, and one of theirs", async () => {
		tokens["Actor.tal"] = combatant({ uuid: "Actor.tal", name: "Tal", owners: ["player-1"] });
		tokens["Actor.moss"] = combatant({ uuid: "Actor.moss", name: "Moss", owners: ["player-1"] });
		renderCard(attackState({ joined: [{ actor: "Actor.tal", name: "Tal", impaired: false }] }));
		expect(await ask({ type: "focus", key: "bolster", actor: "Actor.moss" })).toBe(false);
		expect(await ask({ type: "focus", key: "bolster", actor: "Actor.tal" })).toBe(true);
	});
});

describe("paying for Focus and Deny", () => {
	beforeEach(() => {
		tokens["Actor.foe"] = actor({ uuid: "Actor.foe", name: "Foe" });
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		inputDialog.mockResolvedValue({ gambit: "bolster", saveIn: "vig", denier: "Actor.k", die: "0" });
	});

	it("Fatigues whoever Focused only once the card takes the Focus (p10)", async () => {
		// Ser Kay could still Deny, so the attacker is asked first whether to go ahead.
		confirmDialog.mockResolvedValueOnce(true);
		const card = renderCard(attackState());
		await card.click("focus");
		expect(rollFeat).toHaveBeenCalledWith(tokens["Actor.foe"], "focus");
		expect(savedState(card.message).gambits[0]).toMatchObject({ key: "bolster", focus: { passed: false, total: 14, target: 10 } });
		expect(payFeat).toHaveBeenCalledWith(tokens["Actor.foe"], expect.objectContaining({ passed: false }));
		expect(postFeat).toHaveBeenCalledOnce();
	});

	it("costs nothing for a Focus or Deny the GM refuses", async () => {
		game.users.activeGM = { query: vi.fn(async () => false) };
		confirmDialog.mockResolvedValueOnce(true);
		for (const action of ["focus", "deny"]) {
			const card = renderCard(attackState());
			card.message.isOwner = false;
			await card.click(action);
		}
		expect(rollFeat).toHaveBeenCalledTimes(2);
		expect(game.users.activeGM.query).toHaveBeenCalledTimes(2);
		expect(payFeat).not.toHaveBeenCalled();
		expect(postFeat).not.toHaveBeenCalled();
	});
});

describe("an Impair naming a weapon", () => {
	beforeEach(() => {
		// A crocodile Denies nothing, so nobody is asked about Deny before the Gambit.
		const croc = actor({ uuid: "Actor.croc", name: "Crocodile", knows: false });
		croc.items = [
			{ id: "tail", name: "Tail", system: { equipped: true, damage: "d6" } },
			{ id: "jaw", name: "Jaws", system: { equipped: true, damage: "d10" } },
			{ id: "hide", name: "Hide", system: { equipped: true, damage: "" } },
			{ id: "claw", name: "Broken claw", system: { equipped: true, damage: "d8", broken: true } }
		];
		tokens["Scene.s.Token.k"] = { actor: croc };
	});

	it("offers the GM the foe's weapons still at hand, hardest-hitting first, and keeps the one named (p186)", async () => {
		game.user.isGM = true;
		inputDialog.mockResolvedValue({ gambit: "impair", saveIn: "vig", weapon: "0" });
		const card = renderCard(attackState());
		await card.click("gambit");
		expect(inputDialog.mock.calls[0][0].context.weapons).toHaveLength(2);
		expect(savedState(card.message).gambits[0].weapon).toEqual({ id: "jaw", name: "Jaws", actor: "Actor.croc" });
	});

	it("keeps the one named where Focus pays for the Gambit in place of a die (p10)", async () => {
		game.user.isGM = true;
		tokens["Actor.foe"] = actor({ uuid: "Actor.foe", name: "Foe" });
		inputDialog.mockResolvedValue({ gambit: "impair", saveIn: "vig", weapon: "0" });
		const card = renderCard(attackState());
		await card.click("focus");
		expect(savedState(card.message).gambits[0]).toMatchObject({ key: "impair", die: null, weapon: { id: "jaw", name: "Jaws", actor: "Actor.croc" } });
	});

	it("offers a player only what the foe has been seen attacking with", async () => {
		inputDialog.mockResolvedValue({ gambit: "impair", saveIn: "vig", weapon: "0" });
		const card = renderCard(attackState());
		const shown = { visible: true, flags: { [SYSTEM_ID]: { attack: attackState({ attacker: "Actor.croc", dice: [{ faces: 6, result: 2, label: "Tail", deniedBy: null }] }) } } };
		const hidden = { visible: false, flags: { [SYSTEM_ID]: { attack: attackState({ attacker: "Actor.croc", dice: [{ faces: 10, result: 2, label: "Jaws", deniedBy: null }] }) } } };
		game.messages.push(shown, hidden);
		await card.click("gambit");
		const offered = inputDialog.mock.calls[0][0].context;
		expect(offered.weapons).toHaveLength(1);
		expect(savedState(card.message).gambits[0].weapon).toEqual({ id: "tail", name: "Tail", actor: "Actor.croc" });
	});

	it("offers a player only their whole next Attack while the foe has shown nothing", async () => {
		inputDialog.mockResolvedValue({ gambit: "impair", saveIn: "vig" });
		const card = renderCard(attackState());
		await card.click("gambit");
		expect(inputDialog.mock.calls[0][0].context.weapons).toEqual([]);
		expect(savedState(card.message).gambits[0]).not.toHaveProperty("weapon");
	});

	it("Impairs their whole next Attack when none is named", async () => {
		inputDialog.mockResolvedValue({ gambit: "impair", saveIn: "vig", weapon: "" });
		const card = renderCard(attackState());
		await card.click("gambit");
		expect(savedState(card.message).gambits[0]).not.toHaveProperty("weapon");
	});

	it("names nothing for any other Gambit", async () => {
		inputDialog.mockResolvedValue({ gambit: "trap", saveIn: "vig", weapon: "0" });
		const card = renderCard(attackState());
		await card.click("gambit");
		expect(savedState(card.message).gambits[0]).not.toHaveProperty("weapon");
	});
});

describe("a Strong Gambit's Greater effect", () => {
	const strong = () => attackState({ gambits: [{ key: "repel", die: 0, strong: "greater", bonus: null, save: { by: "Ser Kay", total: 15, target: 10, passed: false }, dismissed: false }] });
	let kay;

	beforeEach(() => {
		kay = actor({ uuid: "Actor.kay", name: "Ser Kay" });
		kay.type = "knight";
		const sword = { id: "sword", name: "Sword", type: "weapon", system: { equipped: true, damage: "d8" }, update: vi.fn(async () => {}) };
		kay.items = Object.assign([sword], { get: (id) => (id === "sword" ? sword : undefined) });
		tokens["Scene.s.Token.k"] = { actor: kay };
		game.user.isGM = true;
	});

	it("offers the foe's things as a radio list with Something else beside them", async () => {
		inputDialog.mockResolvedValue({ effect: "0" });
		const card = renderCard(strong());
		await card.click("greater");
		const asked = inputDialog.mock.calls[0][0];
		expect(asked.template).toBe("greater");
		expect(asked.context.effects).toEqual([{ id: "0", name: "Ser Kay: bastionland.attack.greater.disarm" }]);
		expect(savedState(card.message).gambits[0].greater).toBe("bastionland.attack.greater.disarmed bastionland.attack.greater.pickUp");
		expect(kay.items.get("sword").update).toHaveBeenCalledWith({ "system.equipped": false }, expect.anything());
	});

	it("marks Something else done, said at the table, changing nobody's sheet (p114)", async () => {
		inputDialog.mockResolvedValue({ effect: "blank" });
		const card = renderCard(strong());
		await card.click("greater");
		expect(savedState(card.message).gambits[0].greater).toBe("bastionland.attack.greater.otherDone");
		expect(kay.items.get("sword").update).not.toHaveBeenCalled();
	});

	it("lets an attacker's player, and only theirs, mark one done for the GM to record", async () => {
		const player = { id: "player-1" };
		const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });
		const other = { type: "greater", index: 0, text: "Greater effect: takes the arm", other: true };
		kay.testUserPermission = () => false;
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: () => false };
		const card = renderCard(strong());
		expect(await ask(other)).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();

		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: (user) => user === player };
		expect(await ask(other)).toBe(true);
		// The GM's own words go on the card, whatever the player's client sent.
		expect(savedState(card.message).gambits[0].greater).toBe("bastionland.attack.greater.otherDone");
	});

	it("lets the owner of the foe a player targets mark one done on a card rolled with no targets", async () => {
		const player = { id: "player-1" };
		const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });
		const other = { type: "greater", index: 0, text: "Greater effect: takes the arm", other: true };
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: () => false };
		tokens["Actor.mine"] = { uuid: "Actor.mine", testUserPermission: (user) => user === player };
		tokens["Actor.theirs"] = { uuid: "Actor.theirs", testUserPermission: () => false };
		const card = renderCard({ ...strong(), targets: [] });
		expect(await ask(other)).toBe(false);
		expect(await ask({ ...other, actor: "Actor.theirs" })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
		expect(await ask({ ...other, actor: "Actor.mine" })).toBe(true);
		// The GM's own words go on the card, whatever the player's client sent.
		expect(savedState(card.message).gambits[0].greater).toBe("bastionland.attack.greater.otherDone");
	});
});

/** A Roll whose dice all show the given results in turn. */
function rollShowing(...results) {
	return class {
		constructor(formula) {
			this.formula = formula;
		}

		async evaluate() {
			this.dice = this.formula.split("+").map((_term, index) => ({ total: results[index] ?? 1 }));
			return this;
		}

		toJSON() {
			return { class: "Roll", formula: this.formula, evaluated: true };
		}
	};
}

/** An Ability with uses, as a reroll or a rune spends. */
const abilityWithUses = (value) => ({ system: { quantity: { value, max: 4 } }, isOwner: true, update: vi.fn(async () => {}) });

describe("rolling the pool again (p62)", () => {
	const joint = () => attackState({ joined: [{ actor: "Actor.tal", name: "Tal" }] });

	beforeEach(() => {
		globalThis.Roll = rollShowing(2, 5);
		poolRerollers.mockReturnValue([]);
	});
	afterEach(() => {
		delete globalThis.Roll;
	});

	it("shows only to whoever owns an attacker with an Ability that does it", () => {
		expect(renderCard(joint()).reroll.hidden).toBe(true);
		poolRerollers.mockReturnValue([{ actor: { uuid: "Actor.tal", name: "Tal", isOwner: false }, item: abilityWithUses(1) }]);
		expect(renderCard(joint()).reroll.hidden).toBe(true);
		poolRerollers.mockReturnValue([{ actor: { uuid: "Actor.tal", name: "Tal", isOwner: true }, item: abilityWithUses(1) }]);
		expect(renderCard(joint()).reroll.hidden).toBe(false);
	});

	it("rolls every die again, keeps the roll on the card, and spends a use", async () => {
		const item = abilityWithUses(1);
		poolRerollers.mockReturnValue([{ actor: { uuid: "Actor.tal", name: "Tal", isOwner: true }, item }]);
		const card = renderCard(joint());
		await card.click("reroll");
		const state = savedState(card.message);
		expect(state.dice.map((die) => die.result)).toEqual([5, 2]);
		expect(state.rerolled).toEqual({ by: "Tal" });
		expect(card.message.update.mock.calls.at(-1)[0].rolls).toHaveLength(1);
		expect(showRolls).toHaveBeenCalledExactlyOnceWith([expect.anything()], card.message);
		expect(item.update).toHaveBeenCalledWith({ "system.quantity.value": 0 }, expect.anything());
	});

	it("says so, and rolls nothing, once something has been spent on the dice", async () => {
		poolRerollers.mockReturnValue([{ actor: { uuid: "Actor.tal", name: "Tal", isOwner: true }, item: abilityWithUses(1) }]);
		const card = renderCard({ ...joint(), gambits: [{ key: "repel", die: 0, strong: null, save: null }] });
		await card.click("reroll");
		expect(card.message.update).not.toHaveBeenCalled();
		expect(warnings).toEqual(["bastionland.attack.reroll.closed"]);
	});
});

describe("turning a die with a rune (p100)", () => {
	beforeEach(() => {
		sigilHolders.mockReturnValue([]);
	});

	it("shows only to whoever owns a Knight whose rune a die shows", () => {
		expect(renderCard(attackState()).sigil.hidden).toBe(true);
		sigilHolders.mockReturnValue([{ actor: { uuid: "Actor.y", name: "Ysolde", isOwner: true }, item: abilityWithUses(3), number: 3 }]);
		expect(renderCard(attackState()).sigil.hidden).toBe(false);
		// Only this user's Knights are scanned for a rune.
		expect(hasSigilHolder).toHaveBeenLastCalledWith(expect.anything(), { owned: true });
	});

	it("turns the die picked to the face asked for, and spends one of the rune's turns", async () => {
		const item = abilityWithUses(3);
		sigilHolders.mockReturnValue([{ actor: { uuid: "Actor.y", name: "Ysolde", isOwner: true }, item, number: 3 }]);
		inputDialog.mockResolvedValueOnce({ die: "1", value: "6" });
		const card = renderCard(attackState());
		await card.click("sigil");
		const state = savedState(card.message);
		expect(state.dice.map((die) => die.result)).toEqual([6, 6]);
		expect(state.dice.find((die) => die.adjusted)).toMatchObject({ faces: 6, adjusted: { by: "Ysolde", from: 3 } });
		expect(item.update).toHaveBeenCalledWith({ "system.quantity.value": 2 }, expect.anything());
	});

	it("turns nothing to a face the die hasn't", async () => {
		const item = abilityWithUses(3);
		sigilHolders.mockReturnValue([{ actor: { uuid: "Actor.y", name: "Ysolde", isOwner: true }, item, number: 3 }]);
		inputDialog.mockResolvedValueOnce({ die: "1", value: "8" });
		const card = renderCard(attackState());
		await card.click("sigil");
		expect(card.message.update).not.toHaveBeenCalled();
		expect(item.update).not.toHaveBeenCalled();
		expect(warnings).toEqual(["bastionland.attack.sigil.badValue"]);
	});

	it("records for a player only a die showing the number their own rune is etched for", async () => {
		const player = { id: "player-1" };
		const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });
		const ysolde = { uuid: "Actor.y", name: "Ysolde", isOwner: false, testUserPermission: (user) => user === player };
		tokens["Actor.y"] = ysolde;
		const card = renderCard(attackState());
		const turn = { type: "sigil", die: 1, from: 3, value: 6, actor: "Actor.y" };
		expect(await ask(turn)).toBe(false);
		sigilHolders.mockReturnValue([{ actor: ysolde, item: abilityWithUses(3), number: 3 }]);
		expect(await ask({ ...turn, die: 0, from: 6, value: 1 })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
		expect(await ask(turn)).toBe(true);
		expect(savedState(card.message).dice.map((die) => die.result)).toEqual([6, 6]);
	});
});

describe("combat audit of 2026-10-23", () => {
	const player = { id: "player-1" };
	const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });
	/** A Repel the foe has already Saved against, spent from the d8. */
	const saved = (extra = {}) => attackState({
		gambits: [{ key: "repel", die: 0, strong: null, bonus: null, save: { by: "Ser Kay", total: 3, target: 12, passed: true }, dismissed: false }],
		...extra
	});

	beforeEach(() => {
		tokens["Actor.foe"] = combatant({ uuid: "Actor.foe", name: "Foe", owners: ["player-1"] });
		tokens["Scene.s.Token.k"] = { actor: combatant({ uuid: "Actor.k", name: "Ser Kay", owners: ["player-1"] }) };
		tokens["Actor.k"] = tokens["Scene.s.Token.k"].actor;
	});

	it("names Gambits still waiting on a Save before the Damage lands", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		const state = attackState({
			dice: [{ faces: 6, result: 3, label: "d6", deniedBy: null }],
			gambits: [{ key: "stop", die: null, strong: null, save: null }, { key: "bolster", die: null, strong: null, save: null }]
		});
		await renderCard(state).click("apply");
		// Bolster gives no Save, so only the Stop waits on one.
		expect(confirmDialog.mock.calls[0][0].message).toEqual(["bastionland.attack.unsavedGambitsOne", "bastionland.attack.applyAnyway"]);
		expect(takeAttack).not.toHaveBeenCalled();
	});

	it("won't let a player take back a Gambit the foe has Saved against", async () => {
		game.user.isGM = false;
		const card = renderCard(saved());
		await card.click("gambit");
		expect(warnings).toEqual(["bastionland.attack.takeBackLocked.save"]);
		expect(card.message.update).not.toHaveBeenCalled();
	});

	it("shuts its die to everybody but the Referee", () => {
		const pastTakeBack = { gambit: { refereeTakeBack: "" } };
		game.user.isGM = false;
		expect(renderCard(saved(), pastTakeBack).gambit.disabled).toBe(true);
		game.user.isGM = true;
		expect(renderCard(saved(), pastTakeBack).gambit.disabled).toBe(false);
	});

	it("lets the Referee take it back anyway, once they say so", async () => {
		game.user.isGM = true;
		confirmDialog.mockResolvedValueOnce(false);
		const card = renderCard(saved());
		await card.click("gambit");
		expect(card.message.update).not.toHaveBeenCalled();
		confirmDialog.mockResolvedValueOnce(true);
		await card.click("gambit");
		expect(savedState(card.message).gambits).toEqual([]);
	});

	it("strips a player's force when the GM records a take-back for them", async () => {
		const card = renderCard(saved());
		expect(await ask({ type: "withdraw", die: 0, force: true })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
	});

	it("records a Gambit's Save only from a foe the card was aimed at", async () => {
		tokens["Actor.other"] = combatant({ uuid: "Actor.other", name: "Other", owners: ["player-1"] });
		const card = renderCard(attackState({ gambits: [{ key: "stop", die: 0, strong: null, save: null }] }));
		const save = { type: "gambitSave", index: 0, total: 4, target: 10, passed: true };
		expect(await ask(save)).toBe(false);
		expect(await ask({ ...save, actor: "Actor.other" })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
		expect(await ask({ ...save, actor: "Actor.k" })).toBe(true);
		expect(savedState(card.message).gambits[0].save).toMatchObject({ by: "Ser Kay", passed: true });
	});

	it("asks a Fatigued attacker for no Gambit before refusing their Focus", async () => {
		tokens["Actor.foe"] = actor({ uuid: "Actor.foe", name: "Foe", fatigued: true });
		const card = renderCard(attackState());
		await card.click("focus");
		expect(warnings).toEqual(["bastionland.feats.alreadyFatigued"]);
		expect(inputDialog).not.toHaveBeenCalled();
		expect(rollFeat).not.toHaveBeenCalled();
	});
});

describe("rules check of 2026-10-27", () => {
	const player = { id: "player-1" };
	const ask = (change) => CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change }, { user: player });
	/** Somebody who rides, as a Dismount needs (p10). */
	const riding = (who) => ({ ...who, system: { ...who.system, conditions: { mounted: true } } });
	const offered = () => inputDialog.mock.calls[0][0].context.gambits.map(({ key }) => key);

	beforeEach(() => {
		tokens["Actor.foe"] = combatant({ uuid: "Actor.foe", name: "Foe", owners: ["player-1"] });
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", knows: false }) };
	});

	it("asks before the first Gambit while a target could still Deny, which comes first (p8)", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		const card = renderCard(attackState());
		await card.click("gambit");
		expect(confirmDialog.mock.calls[0][0].message).toEqual(["bastionland.attack.denyFirst", "bastionland.attack.declareAnyway"]);
		expect(inputDialog).not.toHaveBeenCalled();
		expect(card.message.update).not.toHaveBeenCalled();
	});

	it("asks nothing once a Gambit is declared, or when nobody could Deny", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		const dice = [{ faces: 8, result: 6, label: "d8", deniedBy: null }, { faces: 6, result: 5, label: "d6", deniedBy: null }];
		await renderCard(attackState({ dice, gambits: [{ key: "bolster", die: 1, strong: null, save: null }] })).click("gambit");
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		await renderCard(attackState()).click("gambit");
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(inputDialog).toHaveBeenCalledTimes(2);
	});

	it("names nobody for a card rolled with no targets, whoever is targeted now", async () => {
		game.user.targets = new Set([{ document: { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) } }]);
		await renderCard(attackState({ targets: [] })).click("gambit");
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(inputDialog).toHaveBeenCalled();
	});

	it("offers a Dismount only when a foe it was aimed at is mounted (p10)", async () => {
		await renderCard(attackState()).click("gambit");
		expect(offered()).not.toContain("dismount");
		inputDialog.mockClear();
		tokens["Scene.s.Token.k"] = { actor: riding(actor({ uuid: "Actor.k", name: "Ser Kay", knows: false })) };
		await renderCard(attackState()).click("gambit");
		expect(offered()).toContain("dismount");
		// Aimed at nobody, the Referee judges.
		inputDialog.mockClear();
		await renderCard(attackState({ targets: [] })).click("gambit");
		expect(offered()).toContain("dismount");
	});

	it("offers a Dismount at the other rider in a joust before they're marked Mounted, unless thrown already (p10)", async () => {
		const joust = createDuel({ kind: "joust", duelists: [{ uuid: "Actor.foe", name: "Foe" }, { uuid: "Actor.k", name: "Ser Kay" }] });
		const card = renderCard(attackState({ duel: "duel-1" }));
		const duelCard = { id: "duel-1", flags: { [SYSTEM_ID]: { duel: joust } } };
		const attackCard = card.message;
		game.messages.get = (id) => (id === "duel-1" ? duelCard : attackCard);
		await card.click("gambit");
		expect(offered()).toContain("dismount");

		// Thrown in the exchange before, Ser Kay fights on foot.
		inputDialog.mockClear();
		duelCard.flags[SYSTEM_ID].duel = { ...joust, exchanges: 1 };
		tokens["Scene.s.Token.k"].actor.system.mounted = false;
		await card.click("gambit");
		expect(offered()).not.toContain("dismount");
	});

	it("records no Dismount a player asks for at a foe on foot", async () => {
		const card = renderCard(attackState());
		expect(await ask({ type: "gambit", die: 0, key: "dismount", bonus: 4 })).toBe(false);
		expect(card.message.update).not.toHaveBeenCalled();
		expect(await ask({ type: "gambit", die: 0, key: "repel" })).toBe(true);
	});
});

describe("Deny, combat audit of 2026-10-29", () => {
	const kay = () => actor({ uuid: "Actor.k", name: "Ser Kay", isOwner: false });
	const ban = actor({ uuid: "Actor.ally", name: "Ser Ban" });
	/** A Scene holding Tokens, as their documents are, grid 100. */
	const scene = (...placed) => ({ grid: { size: 100 }, tokens: placed });
	const token = (who, x, side = 1) => ({ actor: who, x, y: 0, width: 1, height: 1, disposition: side });

	function stage({ banAt }) {
		const kayToken = token(kay(), 0);
		const here = scene(kayToken);
		kayToken.parent = here;
		const elsewhere = scene();
		const place = (where, x) => {
			const placed = Object.assign(token(ban, x), { parent: where });
			where.tokens.push(placed);
			return placed;
		};
		const bans = [];
		if (banAt === "beside") bans.push(place(here, 100));
		if (banAt === "far") bans.push(place(here, 900));
		if (banAt === "otherScene") bans.push(place(elsewhere, 100));
		// The core keeps an actor's Tokens on every Scene; nobody else's are read.
		ban.getDependentTokens = ({ linked } = {}) => (linked ? bans : []);
		tokens["Scene.s.Token.k"] = kayToken;
		game.scenes = { contents: [here, elsewhere] };
		canvas.tokens.controlled = [{ actor: ban }];
	}

	it("lets an ally beside the target Deny, whichever Scene this user is viewing", () => {
		stage({ banAt: "beside" });
		expect(renderCard(attackState()).deny.disabled).toBe(false);
	});

	it("holds an ally out of reach on the same Scene, or only on another", () => {
		for (const banAt of ["far", "otherScene"]) {
			stage({ banAt });
			const { deny } = renderCard(attackState());
			expect(deny.disabled).toBe(true);
			expect(deny.dataset.tooltip).toBe("bastionland.attack.denyOutOfReach");
		}
	});

	it("leaves it to the table for an ally with no Token anywhere", () => {
		stage({ banAt: "nowhere" });
		expect(renderCard(attackState()).deny.disabled).toBe(false);
	});

	it("lets only the duellist struck Deny a blow in a duel (p10)", () => {
		stage({ banAt: "beside" });
		const { deny } = renderCard(attackState({ duel: "duel-1" }));
		expect(deny.disabled).toBe(true);
		expect(deny.dataset.tooltip).toBe("bastionland.attack.cantDeny");
	});
});

describe("what players can do, audit of 2026-10-30", () => {
	it("lands nothing on a target somebody else applied it to while the window stood open", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay" }) };
		const card = renderCard(attackState());
		confirmDialog.mockImplementationOnce(async () => {
			card.message.flags[SYSTEM_ID].attack = attackState({ appliedTo: ["Ser Kay"], appliedTokens: ["Scene.s.Token.k"] });
			return true;
		});
		await card.click("apply");
		expect(takeAttack).not.toHaveBeenCalled();
		expect(card.message.update).not.toHaveBeenCalled();
		expect(warnings).toEqual(["bastionland.attack.alreadyApplied"]);
	});

	it("lands nothing on another's card while no Referee is here to mark it applied", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		const card = renderCard(attackState({ dice: [{ faces: 6, result: 3, label: "d6", deniedBy: null }] }));
		card.message.isOwner = false;
		await card.click("apply");
		expect(takeAttack).not.toHaveBeenCalled();
		expect(warnings).toEqual(["bastionland.attack.needsGM"]);
	});

	it("shows the Greater effect to whoever plays an attacker, who may mark one done", () => {
		game.user.isGM = false;
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", isOwner: false }) };
		const strong = attackState({ gambits: [{ key: "repel", die: 0, strong: "greater", bonus: null, save: null, dismissed: false }] });
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: () => false };
		expect(renderCard(strong).greater.hidden).toBe(true);
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: (user) => user === game.user };
		const card = renderCard(strong);
		expect(card.greater.hidden).toBe(false);
		// Applying the Damage stays with the target's player.
		expect(card.apply.hidden).toBe(true);
	});

	it("records the attacker's own Gambit when their card's changes go through the GM", async () => {
		const author = { id: "player-1" };
		tokens["Actor.foe"] = { uuid: "Actor.foe", testUserPermission: (user) => user === author };
		const card = renderCard(attackState());
		expect(await CONFIG.queries[`${SYSTEM_ID}.changeAttack`]({ messageId: "message-1", change: { type: "gambit", die: 0, key: "bolster" } }, { user: author })).toBe(true);
		expect(savedState(card.message).gambits).toEqual([expect.objectContaining({ key: "bolster", die: 0 })]);
	});

	it("sends even the author's own change to the active GM, so one client writes the card", async () => {
		tokens["Scene.s.Token.k"] = { actor: actor({ uuid: "Actor.k", name: "Ser Kay", fatigued: true }) };
		game.users.activeGM = { isSelf: false, query: vi.fn(async () => true) };
		const card = renderCard(attackState({ dice: [{ faces: 6, result: 3, label: "d6", deniedBy: null }] }));
		await card.click("apply");
		expect(takeAttack).toHaveBeenCalledOnce();
		expect(game.users.activeGM.query).toHaveBeenCalledWith(`${SYSTEM_ID}.changeAttack`, expect.objectContaining({ change: expect.objectContaining({ type: "applied" }) }), { timeout: 10000 });
		expect(card.message.update).not.toHaveBeenCalled();
	});
});
