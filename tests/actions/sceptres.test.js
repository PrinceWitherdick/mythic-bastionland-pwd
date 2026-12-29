import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCEPTRES, sceptreBars, sceptreFor, sceptreGives, sceptresWielded } from "../../module/rules/sceptres.js";
import { changeAttack } from "../../module/rules/attack.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * The d6 Sceptres, from the author's blog: what each does for a Feat and
 * which it bars, how one is given, and the second Gambit a Focus can buy.
 */

let on;
let picks;
let world;
let dice;

vi.mock("../../module/apps/actor-pick.js", () => ({ chooseOne: vi.fn(async (items) => { const pick = picks.shift(); return pick === undefined ? null : items.find((item) => (item.key ?? item.name) === pick) ?? null; }) }));
vi.mock("../../module/apps/ui.js", () => ({ renderOpenWindows: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), playsActor: vi.fn(), warn: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (_key, fallback) => (on ? true : fallback) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/knights.js", () => ({ inCompany: () => true, worldKnights: () => world }));

const { postCard } = await import("../../module/chat/cards.js");
const { giveSceptre, registerSceptres, sceptreFeat, sceptreItem, destroyWeapon, tellSceptreDeny } = await import("../../module/actions/sceptres.js");
const { refereeExtras } = await import("../../module/actions/referee-extras.js");

const words = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland.sceptres;
const held = (key, system = {}) => ({ type: "weapon", system: { equipped: true, ...system }, flags: { [SYSTEM_ID]: { sceptre: key } } });
const knight = (name, items = []) => ({ name, items, createEmbeddedDocuments: vi.fn(async (_type, data) => data) });

beforeEach(() => {
	on = true;
	picks = [];
	world = [];
	dice = [];
	globalThis.game = { user: { isGM: true }, settings: { register: vi.fn() } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
	globalThis.Roll = class {
		constructor() {
			this.total = dice.shift() ?? 3;
		}

		async evaluate() {
			return this;
		}
	};
	vi.mocked(postCard).mockClear();
});

afterEach(() => {
	for (const key of ["game", "ui", "Roll"]) delete globalThis[key];
});

describe("the six Sceptres", () => {
	it("each better one Feat and bar another, two for each Feat, with words of their own", () => {
		expect(SCEPTRES.map(({ key }) => key)).toEqual(["bludgeon", "deathsHead", "masterMace", "duellistsRod", "smithiesMaul", "gustWand"]);
		for (const feat of ["smite", "focus", "deny"]) {
			expect(SCEPTRES.filter((each) => each[feat])).toHaveLength(2);
			expect(SCEPTRES.filter((each) => each.bars === feat)).toHaveLength(2);
		}
		// None bars the Feat it betters.
		expect(SCEPTRES.every((each) => !each[each.bars])).toBe(true);
		for (const { key } of SCEPTRES) expect([words.kinds[key].name, words.kinds[key].text]).toEqual([expect.any(String), expect.any(String)]);
		expect(sceptreFor(3).key).toBe("masterMace");
		expect(() => sceptreFor(7)).toThrow(RangeError);
	});

	it("count only while wielded: equipped, and whole", () => {
		const items = [held("masterMace"), held("gustWand", { equipped: false }), held("deathsHead", { broken: true }), { type: "weapon", system: { equipped: true } }, held("nothing")];
		const wielded = sceptresWielded(items);
		expect(wielded.map(({ key }) => key)).toEqual(["masterMace"]);
		expect([sceptreBars(wielded, "smite"), sceptreBars(wielded, "focus")]).toEqual([true, false]);
		expect([sceptreGives(wielded, "focus"), sceptreGives(wielded, "deny")]).toEqual([["strong"], []]);
		expect(sceptresWielded(null)).toEqual([]);
	});
});

describe("giving a Knight a Sceptre", () => {
	it("is among the Referee's rolls while the Sceptres are in use", () => {
		registerSceptres();
		expect(refereeExtras().map(({ key }) => key)).toContain("sceptre");
		on = false;
		expect(refereeExtras().map(({ key }) => key)).not.toContain("sceptre");
	});

	it("puts the one named among their weapons, unwielded, told in the world's words", async () => {
		const isolde = knight("Isolde");
		world = [isolde, knight("Corvin")];
		picks = ["duellistsRod", "Isolde"];
		await giveSceptre();
		const [made] = isolde.createEmbeddedDocuments.mock.calls[0][1];
		expect(made).toMatchObject({ type: "weapon", name: "sceptres.kinds.duellistsRod.name", system: { damage: "d10", long: true, equipped: false }, flags: { [SYSTEM_ID]: { sceptre: "duellistsRod" } } });
		expect(made.system.description).toContain("sceptres.kinds.duellistsRod.text");
		// Which Feat it bars is said too, in words made safe for the sheet.
		expect(made.system.description).toMatch(/sceptres\.barred .*feats\.deny\.name/);
	});

	it("lets a d6 say which, and gives nothing with a window closed or to a player", async () => {
		const corvin = knight("Corvin");
		world = [corvin];
		picks = ["roll", "Corvin"];
		dice = [6];
		await giveSceptre();
		expect(corvin.createEmbeddedDocuments.mock.calls[0][1][0].flags[SYSTEM_ID].sceptre).toBe("gustWand");
		expect(vi.mocked(postCard).mock.calls[0][3].rolls).toHaveLength(1);
		picks = ["bludgeon"];
		await expect(giveSceptre()).resolves.toBeNull();
		picks = [];
		await expect(giveSceptre()).resolves.toBeNull();
		game.user.isGM = false;
		picks = ["bludgeon", "Corvin"];
		await expect(giveSceptre()).resolves.toBeNull();
		expect(corvin.createEmbeddedDocuments).toHaveBeenCalledTimes(1);
		expect(sceptreItem(SCEPTRES[0]).system).toMatchObject({ damage: "d10", long: true });
	});
});

describe("what a Sceptre makes of a Feat", () => {
	it("tells the table what a Deny with one does: a melee attacker's weapon destroyed, or a Move at once", async () => {
		const smith = knight("Isolde", [held("smithiesMaul")]);
		await expect(tellSceptreDeny(smith, { melee: true, attackerName: "The Wolf" })).resolves.toEqual(["destroys"]);
		expect(vi.mocked(postCard).mock.calls[0][2].text).toBe('sceptres.told.destroys {"name":"Isolde","attacker":"The Wolf"}');
		// A shot Denied destroys nothing.
		await expect(tellSceptreDeny(smith, { melee: false })).resolves.toEqual([]);
		await expect(tellSceptreDeny(knight("Corvin", [held("gustWand")]), { melee: false })).resolves.toEqual(["move"]);
		await expect(tellSceptreDeny(knight("Oswin"), { melee: true })).resolves.toEqual([]);
		expect(sceptreFeat(knight("Una", [held("bludgeon")]), "smite")).toEqual([{ die: 12, blast: true }]);
		// With the Sceptres turned off, it's only a weapon.
		on = false;
		expect(sceptreFeat(knight("Una", [held("bludgeon")]), "smite")).toEqual([]);
		await expect(tellSceptreDeny(smith, { melee: true })).resolves.toEqual([]);
	});

	it("gives whoever owns the weapon Denied a button that destroys it, once", async () => {
		const smith = knight("Isolde", [held("smithiesMaul")]);
		const sword = { type: "weapon", uuid: "Actor.foe.Item.sword", name: "Sword", actor: { uuid: "Actor.foe" }, system: { broken: false }, update: vi.fn() };
		await tellSceptreDeny(smith, { melee: true, attackerName: "Brand", weapon: sword });
		expect(vi.mocked(postCard).mock.calls.at(-1)[2].acts).toEqual([expect.objectContaining({ data: "sceptre-break", act: sword.uuid, actor: "Actor.foe" })]);
		globalThis.fromUuidSync = (uuid) => (uuid === sword.uuid ? sword : null);
		await expect(destroyWeapon(sword.uuid)).resolves.toBe(sword);
		expect(sword.update).toHaveBeenCalledWith({ "system.broken": true }, { cause: "feat" });
		await expect(destroyWeapon("gone")).resolves.toBeNull();
		delete globalThis.fromUuidSync;
		// A Gust Wand's Move, or claws with no weapon behind them, leave nothing to press.
		await tellSceptreDeny(knight("Corvin", [held("gustWand")]), { melee: true, weapon: sword });
		expect(vi.mocked(postCard).mock.calls.at(-1)[2].acts).toBeUndefined();
	});

	it("lets one Focus buy a second Gambit, and no third, and a Strong one only where it's said", () => {
		const attack = { dice: [{ faces: 8, result: 3, label: "d8", deniedBy: null }], melee: true, impaired: false, gambits: [], feats: [], appliedTo: [] };
		const focus = (state, more = {}) => changeAttack(state, { type: "focus", key: "stop", strong: "noSave", actor: "Actor.isolde", save: { by: "Isolde", total: 5, target: 10, passed: true }, ...more });
		const first = focus(attack);
		expect(first.gambits).toHaveLength(1);
		// Nothing makes this Focus Strong, so the Gambit is a plain one.
		expect(first.gambits[0].strong).toBeNull();
		expect(focus(attack, { strongFocus: true }).gambits[0].strong).toBe("noSave");
		expect(focus(first)).toBeNull();
		const second = focus(first, { again: true });
		expect(second.gambits).toHaveLength(2);
		expect(focus(second, { again: true })).toBeNull();
		// A second can't come first.
		expect(focus(attack, { again: true }).feats).toHaveLength(1);
	});
});
