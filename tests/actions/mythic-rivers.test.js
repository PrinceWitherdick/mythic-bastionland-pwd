import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RIVER_FOLLOW_ON, RIVER_TABLES, readRiver, roughCrossing, sweptAway } from "../../module/rules/mythic-rivers.js";

/**
 * Mythic Rivers, from the author's blog: how each of its tables is read, and
 * what the Referee's three rolls do at the table.
 */

let on;
let company;
let dice;

vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (_key, fallback) => (on ? true : fallback) }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));
vi.mock("../../module/actions/calendar.js", () => ({ calendarLabel: () => "now", getCalendar: () => ({}) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company) }));

const { postCard } = await import("../../module/chat/cards.js");
const { updateActors } = await import("../../module/actions/actor-updates.js");
const { chooseCompany } = await import("../../module/actions/time.js");
const { makeRoughCrossing, registerMythicRivers, rollRiverCrossing, rollRiverTravel } = await import("../../module/actions/mythic-rivers.js");
const { refereeExtras } = await import("../../module/actions/referee-extras.js");

const words = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland.mythicRivers;
const rider = (name, vig) => ({ name, system: { virtues: { vig: { value: vig } } } });
const lastCard = () => vi.mocked(postCard).mock.calls.at(-1);

beforeEach(() => {
	on = true;
	company = [];
	dice = [];
	globalThis.game = { user: { isGM: true }, settings: { register: vi.fn() } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = dice.shift() ?? 3;
		}

		async evaluate() {
			return this;
		}
	};
	for (const mock of [postCard, updateActors, chooseCompany]) vi.mocked(mock).mockClear();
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
		expect(Object.entries(RIVER_FOLLOW_ON).every(([result, table]) => RIVER_TABLES.travel.includes(result) && RIVER_TABLES[table])).toBe(true);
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
