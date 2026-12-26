import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RIVER_TABLES, readBoat, readRiver, roughCrossing, sweptAway } from "../../module/rules/mythic-rivers.js";

/**
 * Mythic Rivers, from the author's blog: how each of its tables is read, and
 * what the Referee's three rolls do at the table.
 */

let on;
let company;
let dice;
let holed;
let answers;

vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), playsActor: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (key === "riverBoatHoled" ? holed : on ? true : fallback) }));
vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn(async () => answers) }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));
vi.mock("../../module/actions/calendar.js", () => ({ calendarLabel: () => "now", getCalendar: () => ({}) }));
vi.mock("../../module/actions/fallen.js", () => ({ announceFallenKnight: vi.fn(async () => null) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company) }));

const { postCard, registerCardButtons } = await import("../../module/chat/cards.js");
const { updateActors } = await import("../../module/actions/actor-updates.js");
const { announceFallenKnight } = await import("../../module/actions/fallen.js");
const { chooseCompany } = await import("../../module/actions/time.js");
const { makeRoughCrossing, registerMythicRivers, riverKeeps, rollRiverCrossing, rollRiverTravel } = await import("../../module/actions/mythic-rivers.js");
const { refereeExtras } = await import("../../module/actions/referee-extras.js");

const words = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland.mythicRivers;
const rider = (name, vig) => ({ name, system: { virtues: { vig: { value: vig } } } });
const lastCard = () => vi.mocked(postCard).mock.calls.at(-1);

beforeEach(() => {
	on = true;
	company = [];
	dice = [];
	holed = false;
	answers = null;
	globalThis.game = { user: { isGM: true }, settings: { register: vi.fn(), set: vi.fn(async (_scope, _key, value) => { holed = value; return value; }) } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = dice.shift() ?? 3;
		}

		async evaluate() {
			return this;
		}
	};
	for (const mock of [postCard, updateActors, chooseCompany, announceFallenKnight]) vi.mocked(mock).mockClear();
});

afterEach(() => {
	for (const key of ["game", "Roll"]) delete globalThis[key];
});

describe("the river's tables", () => {
	it("read a d6 as the Referee's other tables do, each result with its words", () => {
		expect([1, 2, 3, 4, 6].map((d6) => readRiver("travel", d6))).toEqual(["disaster", "problem", "problem", "kind", "kind"]);
		expect(readRiver("nowhere", 3)).toBeNull();
		expect(() => readRiver("crossing", 7)).toThrow(RangeError);
		for (const table of ["travel", "problem", "disaster", "crossing"]) {
			for (const result of RIVER_TABLES[table]) expect(words.tables[table][result]).toEqual(expect.any(String));
		}
		for (const result of RIVER_TABLES.mercy) expect(words.mercy[result]).toEqual(expect.any(String));
		// A bad River Travel roll goes on to a table of its own.
		expect(RIVER_TABLES.travel.filter((result) => RIVER_TABLES[result])).toEqual(["disaster", "problem"]);
	});

	it("add a Rough Crossing's dice, and sweep away whoever it leaves at VIG 0", () => {
		expect(roughCrossing([4], 9)).toEqual({ loss: 4, to: 5, swept: false });
		expect(roughCrossing([6, 6, 2], 13)).toEqual({ loss: 14, to: 0, swept: true });
		expect(roughCrossing([3], 3).swept).toBe(true);
		expect(RIVER_TABLES.swept.map(sweptAway)).toEqual([{ hexes: "d6", mercy: true }, { hexes: "d6", mercy: false }, { hexes: 1, mercy: false }]);
	});
});

describe("the Referee's river rolls", () => {
	it("are among the Referee's rolls only while Mythic Rivers are in use", () => {
		registerMythicRivers();
		expect(refereeExtras().map(({ key }) => key)).toEqual(expect.arrayContaining(["riverTravel", "riverCrossing", "roughCrossing"]));
		on = false;
		expect(refereeExtras().filter(({ key }) => key.startsWith("r"))).toEqual([]);
	});

	it("roll River Travel, and the table a bad roll goes on to, on one card", async () => {
		dice = [5];
		await expect(rollRiverTravel()).resolves.toEqual({ d6: 5, result: "kind", then: null });
		expect(lastCard()[3].rolls).toHaveLength(1);
		dice = [1, 2];
		await expect(rollRiverTravel()).resolves.toEqual({ d6: 1, result: "disaster", then: "damaged" });
		expect(lastCard()[2].result).toBe('mythicRivers.tables.travel.disaster mythicRivers.rolled {"d6":2,"text":"mythicRivers.tables.disaster.damaged"}');
		dice = [3, 6];
		await expect(rollRiverTravel()).resolves.toEqual({ d6: 3, result: "problem", then: "rough" });
		expect(lastCard()[3].rolls).toHaveLength(2);
	});

	it("remember a holed boat until it's mended or wrecked, a 2 or 3 counting as a 1 meanwhile", async () => {
		const acts = () => (lastCard()[2].acts ?? []).map(({ act }) => act);
		dice = [1, 3];
		await rollRiverTravel();
		expect([holed, acts()]).toEqual([true, ["mended"]]);
		dice = [2, 5];
		await expect(rollRiverTravel()).resolves.toMatchObject({ then: "rough" });
		expect(acts()).toEqual(["mended"]);
		dice = [3, 2];
		await expect(rollRiverTravel()).resolves.toMatchObject({ then: "choked" });
		expect(lastCard()[2].result).toContain("mythicRivers.rolledWorse");
		dice = [1, 2];
		await expect(rollRiverTravel()).resolves.toMatchObject({ then: "destroyed" });
		expect([holed, acts()]).toEqual([false, ["rough"]]);
	});

	it("offer the whole distance after a dangerous stretch, the same again counting as a 1", async () => {
		dice = [2, 3];
		await rollRiverTravel();
		expect(lastCard()[2].acts.map(({ act }) => act)).toEqual(["again"]);
		vi.mocked(registerCardButtons).mockClear();
		registerMythicRivers();
		const { handler, gmOnly, once } = vi.mocked(registerCardButtons).mock.calls[0][0];
		expect([gmOnly, once]).toEqual([true, true]);
		dice = [3, 2];
		await expect(handler({ dataset: { river: "again" } })).resolves.toMatchObject({ then: "choked" });
		expect(lastCard()[2].acts).toBeUndefined();
		// A disaster the second time is read as any is.
		expect(readBoat("disaster", 2, { again: true })).toEqual({ result: "damaged", worse: false });
		holed = true;
		await handler({ dataset: { river: "mended" } });
		expect(holed).toBe(false);
	});

	it("marks the drowned Slain, and asks what the river kept of whoever wakes", async () => {
		const una = { ...rider("Una", 1), type: "knight" };
		company = [{ actor: una }];
		dice = [2, 1, 6, 1];
		await makeRoughCrossing();
		expect(vi.mocked(updateActors).mock.calls.at(-1)[0]).toEqual([[una, expect.objectContaining({ "system.slain": true, "system.fate": "mythicRivers.mercy.fate" })]]);
		// Their player is offered the ways on, once the river's card says what befell them.
		expect(vi.mocked(announceFallenKnight).mock.calls).toEqual([[una, "slain"]]);
		expect(vi.mocked(announceFallenKnight).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(postCard).mock.invocationCallOrder.at(-1));
		company = [{ actor: { ...rider("Corvin", 3), uuid: "Actor.corvin" } }];
		dice = [5, 1, 4, 2, 3];
		const [{ acts }] = await makeRoughCrossing();
		expect(acts).toEqual([expect.objectContaining({ data: "river-kept", actor: "Actor.corvin" })]);
		expect(announceFallenKnight).toHaveBeenCalledTimes(1);
	});

	it("rolls a d6 for each thing of note they carried, and takes those it keeps", async () => {
		const things = [["a", "weapon"], ["b", "armour"], ["c", "gear"], ["d", "ability"]].map(([id, type]) => ({ id, type, name: id.toUpperCase() }));
		const corvin = { name: "Corvin", items: things, deleteEmbeddedDocuments: vi.fn() };
		await expect(riverKeeps(corvin)).resolves.toBeNull();
		answers = { a: true, b: true, c: false };
		dice = [3, 4];
		await expect(riverKeeps(corvin)).resolves.toEqual([{ name: "A", d6: 3, kept: true }, { name: "B", d6: 4, kept: false }]);
		expect(corvin.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["a"], expect.anything());
		await expect(riverKeeps({ name: "Una", items: [] })).resolves.toEqual([]);
	});

	it("never takes a steed's or a beast's own weapons, nor offers to where they carry nothing", async () => {
		const natural = [{ id: "t", type: "weapon", name: "Charge", system: { trample: true } }, { id: "b", type: "weapon", name: "Bite", system: {} }];
		const barding = { id: "g", type: "armour", name: "Barding", system: {} };
		const mare = (items) => ({ ...rider("Grey Mare", 3), type: "npc", items, deleteEmbeddedDocuments: vi.fn() });
		const bearing = mare([...natural, barding]);
		answers = { t: true, b: true, g: true };
		dice = [1];
		await expect(riverKeeps(bearing)).resolves.toEqual([{ name: "Barding", d6: 1, kept: true }]);
		expect(bearing.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["g"], expect.anything());
		// A Knight's sword named for a claw is still a sword.
		answers = { c: true };
		dice = [6];
		await expect(riverKeeps({ name: "Isolde", type: "knight", items: [{ id: "c", type: "weapon", name: "Talon", system: {} }] })).resolves.toHaveLength(1);
		// Swept and woken alike, only the one with something to lose is given the button.
		for (const [swept, offered] of [[mare(natural), false], [bearing, true], [{ ...rider("Corvin", 3), type: "knight" }, true]]) {
			company = [{ actor: swept }];
			dice = [5, 1, 4, 2, 3];
			const [entry] = await makeRoughCrossing();
			expect(Boolean(entry.acts)).toBe(offered);
		}
	});

	it("roll River Crossing", async () => {
		dice = [2];
		await expect(rollRiverCrossing()).resolves.toEqual({ d6: 2, result: "hard" });
		expect(lastCard().slice(1, 3)).toEqual(["referee-roll", expect.objectContaining({ name: "mythicRivers.riverCrossing.name", d6: 2, result: "mythicRivers.tables.crossing.hard" })]);
	});

	it("take a Rough Crossing's VIG from everybody ticked, a 6 rolled again and added", async () => {
		const [isolde, mare, cart] = [rider("Isolde", 10), rider("Grey Mare", 12), { name: "A cart", system: {} }];
		company = [{ actor: isolde }, { actor: mare }, { actor: cart }];
		dice = [4, 6, 2];
		const entries = await makeRoughCrossing();
		expect(vi.mocked(chooseCompany).mock.calls[0][0].companions).toBe(true);
		expect(updateActors).toHaveBeenCalledWith([[isolde, { "system.virtues.vig.value": 6 }], [mare, { "system.virtues.vig.value": 4 }]], { cause: "hardship" });
		expect(entries.map(({ name, lines }) => [name, lines.length])).toEqual([["Isolde", 1], ["Grey Mare", 2]]);
		expect(entries[1].lines[1]).toBe('mythicRivers.roughCrossing.again {"dice":"6 + 2"}');
	});

	it("sweep away whoever is left at VIG 0, and ask the river's mercy on the worst roll", async () => {
		company = [{ actor: rider("Corvin", 3) }];
		// Loses 5; swept on a 1, four hexes down; the river's mercy a 2, waking three Phases on.
		dice = [5, 1, 4, 2, 3];
		const [{ lines }] = await makeRoughCrossing();
		expect(lines.slice(1)).toEqual(["mythicRivers.swept.away", 'mythicRivers.swept.far {"hexes":4}', 'mythicRivers.mercy.wakes {"phases":3}']);
		expect(lastCard()[3].rolls).toHaveLength(5);
		// Swept on a 5: the next hex down, and no more asked.
		company = [{ actor: rider("Oswin", 2) }];
		dice = [4, 5];
		expect((await makeRoughCrossing())[0].lines.slice(1)).toEqual(["mythicRivers.swept.away", "mythicRivers.swept.near"]);
		// Swept on a 1, and the river has no mercy.
		company = [{ actor: rider("Una", 1) }];
		dice = [2, 1, 6, 1];
		expect((await makeRoughCrossing())[0].lines.at(-1)).toBe("mythicRivers.mercy.dead");
	});

	it("do nothing for a player, with nobody ticked, or while Mythic Rivers aren't in use", async () => {
		company = null;
		await expect(makeRoughCrossing()).resolves.toBeNull();
		game.user.isGM = false;
		await expect(Promise.all([rollRiverTravel(), rollRiverCrossing(), makeRoughCrossing()])).resolves.toEqual([null, null, null]);
		game.user.isGM = true;
		on = false;
		await expect(Promise.all([rollRiverTravel(), rollRiverCrossing(), makeRoughCrossing()])).resolves.toEqual([null, null, null]);
		expect(postCard).not.toHaveBeenCalled();
	});
});
