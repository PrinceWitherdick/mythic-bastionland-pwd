import { describe, expect, it } from "vitest";
import { MYTH_NOTES_VERSION, mythNoteFor, withMythNote, withNumbersSwapped, emptyMythNotes } from "../../module/rules/myth-notes.js";
import { createRandom } from "../../module/rules/random.js";
import { numberAfter, shuffleTrades, swapMythNumbers, swappedNumber, withFreeNumbers, withMythsRenumbered } from "../../module/rules/realm-myths.js";
import { completedMythId, mythIdSwap, withMythIdsSwapped } from "../../module/rules/season-log.js";
import { applyTrackWrite, mythRowRekey, rekeyEntries, timelineKeys } from "../../module/rules/timeline.js";

/** A Realm's Myths, numbered 1 up, each in a hex of its own. */
const realmOf = (count, extra = {}) => ({
	myths: Array.from({ length: count }, (_, index) => ({ id: `tile${index + 1}`, number: index + 1, hex: { col: index, row: 2 }, d6: index + 1, d12: 3, omen: index % 4, revealed: false })),
	...extra
});

describe("swappedNumber", () => {
	it("trades the two numbers and leaves the rest", () => {
		expect([1, 2, 3, 4].map((number) => swappedNumber(number, 2, 4))).toEqual([1, 4, 3, 2]);
	});
});

describe("swapMythNumbers", () => {
	it("trades two Myths' numbers, each staying in its hex with its Omens", () => {
		const realm = realmOf(6);
		const next = swapMythNumbers(realm, 2, 5);
		expect(next).not.toBe(realm);
		const byTile = Object.fromEntries(next.myths.map((myth) => [myth.id, myth]));
		expect(byTile.tile2).toEqual({ ...realm.myths[1], number: 5 });
		expect(byTile.tile5).toEqual({ ...realm.myths[4], number: 2 });
		// The rest are untouched, and the list stays in number order.
		expect(next.myths.map((myth) => myth.number)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(next.myths.map((myth) => myth.id)).toEqual(["tile1", "tile5", "tile3", "tile4", "tile2", "tile6"]);
		// The Realm given is left as it was.
		expect(realm.myths[1].number).toBe(2);
	});

	it("moves a Myth onto a number with no Myth", () => {
		const realm = { myths: realmOf(6).myths.filter((myth) => myth.number !== 4) };
		const next = swapMythNumbers(realm, 6, 4);
		expect(next.myths.map((myth) => [myth.id, myth.number])).toEqual([["tile1", 1], ["tile2", 2], ["tile3", 3], ["tile6", 4], ["tile5", 5]]);
	});

	it("leaves the Realm as it is for a number it hasn't got, the same number, or a number with no Myth to move", () => {
		const realm = realmOf(6);
		expect(swapMythNumbers(realm, 2, 2)).toBe(realm);
		expect(swapMythNumbers(realm, 2, 7)).toBe(realm);
		expect(swapMythNumbers(realm, 0, 2)).toBe(realm);
		expect(swapMythNumbers(realm, 2, 1.5)).toBe(realm);
		const five = { myths: realm.myths.slice(0, 5) };
		expect(swapMythNumbers(five, 6, 1)).toBe(five);
	});

	it("goes by the numbers the Realm was set up with", () => {
		const three = realmOf(3, { setup: { myths: 3 } });
		expect(swapMythNumbers(three, 1, 4)).toBe(three);
		expect(swapMythNumbers(three, 1, 3).myths.map((myth) => myth.id)).toEqual(["tile3", "tile2", "tile1"]);
	});
});

describe("shuffleTrades", () => {
	const orderAfter = (myths, trades) => myths.map((myth) => numberAfter(myth.number, trades));

	it("always gives another order, and in time every other one, of the numbers the Myths have", () => {
		// Myth 2 was taken out, so its number stays empty.
		const myths = realmOf(4).myths.filter((myth) => myth.number !== 2);
		const seen = new Set();
		for (let seed = 0; seed < 200; seed++) {
			const order = orderAfter(myths, shuffleTrades(createRandom(`shuffle${seed}`), myths));
			expect([...order].sort()).toEqual([1, 3, 4]);
			seen.add(order.join());
		}
		expect(seen.has("1,3,4")).toBe(false);
		expect(seen.size).toBe(5);
	});

	it("lands each Myth where the shuffle put it", () => {
		const { myths } = realmOf(6);
		expect(orderAfter(myths, shuffleTrades({ shuffle: () => [3, 1, 2, 6, 5, 4] }, myths))).toEqual([3, 1, 2, 6, 5, 4]);
	});

	it("has nothing to trade with fewer than two Myths", () => {
		expect(shuffleTrades(createRandom("one"), realmOf(1).myths)).toEqual([]);
		expect(shuffleTrades(createRandom("none"))).toEqual([]);
	});
});

describe("withFreeNumbers", () => {
	it("gives a Myth Undo brings back a free number when its own has gone to another", () => {
		const before = realmOf(6);
		// Tile 3 was taken out, then tile 5 moved onto its number.
		const now = withMythsRenumbered({ myths: before.myths.filter((myth) => myth.id !== "tile3") }, 5, 3);
		const target = { myths: [...now.myths, before.myths[2]] };
		const next = withFreeNumbers(target, now);
		expect(next.myths.find((myth) => myth.id === "tile3").number).toBe(5);
		expect(next.myths.find((myth) => myth.id === "tile5").number).toBe(3);
		expect(new Set(next.myths.map((myth) => myth.number)).size).toBe(6);
	});

	it("leaves a snapshot whose Myths can all keep their numbers as it is", () => {
		const before = realmOf(6);
		expect(withFreeNumbers(before, { myths: before.myths.slice(1) })).toBe(before);
		expect(withFreeNumbers(before, { myths: [] })).toBe(before);
	});
});

describe("withNumbersSwapped", () => {
	const wyvern = { number: 2, d6: 1, d12: 5 };
	const goblin = { number: 5, d6: 3, d12: 7 };

	it("moves what's kept under each number to the other", () => {
		let notes = withMythNote(emptyMythNotes(), wyvern, { note: "Nest in the crags." });
		notes = withMythNote(notes, goblin, { resolved: true });
		const next = withNumbersSwapped(notes, 2, 5);
		expect(next.version).toBe(MYTH_NOTES_VERSION);
		expect(mythNoteFor(next, { ...wyvern, number: 5 })).toEqual({ note: "Nest in the crags.", resolved: false });
		expect(mythNoteFor(next, { ...goblin, number: 2 })).toEqual({ note: "", resolved: true });
		// Under the old numbers, there's nothing for either.
		expect(mythNoteFor(next, wyvern).note).toBe("");
		expect(mythNoteFor(next, goblin).resolved).toBe(false);
	});

	it("moves one number's notes to a number with none", () => {
		const notes = withMythNote(emptyMythNotes(), wyvern, { note: "Nest" });
		const next = withNumbersSwapped(notes, 2, 4);
		expect(Object.keys(next.myths)).toEqual(["4"]);
		expect(next.myths["4"]).toEqual(notes.myths["2"]);
	});

	it("is the same notes when neither number has any", () => {
		const notes = withMythNote(emptyMythNotes(), wyvern, { note: "Nest" });
		expect(withNumbersSwapped(notes, 3, 4)).toBe(notes);
		expect(withNumbersSwapped(notes, 2, 2)).toBe(notes);
	});
});

describe("mythIdSwap", () => {
	const swap = mythIdSwap("scene1", 2, 5);

	it("trades the number in the ids of that Realm's Myths, whichever Myth held it", () => {
		expect(swap(completedMythId("scene1", { number: 2, d6: 1, d12: 5 }))).toBe(completedMythId("scene1", { number: 5, d6: 1, d12: 5 }));
		expect(swap("scene1.5.3-7")).toBe("scene1.2.3-7");
		expect(swap("scene1.2.own:abc")).toBe("scene1.5.own:abc");
	});

	it("leaves other numbers and other Realms alone, 2 apart from 12", () => {
		for (const id of ["scene1.3.1-5", "scene2.2.1-5", "scene1.12.1-5", "xscene1.2.1-5"]) expect(swap(id)).toBe(id);
	});

	it("rewrites a Season's resolved Myths only where an id moves", () => {
		const myths = [{ id: "scene1.2.1-5", name: "The Wyvern" }, { id: "scene1.3.4-1", name: "The Plague" }];
		expect(withMythIdsSwapped(myths, swap)).toEqual([{ id: "scene1.5.1-5", name: "The Wyvern" }, { id: "scene1.3.4-1", name: "The Plague" }]);
		const others = [{ id: "scene1.3.4-1", name: "The Plague" }];
		expect(withMythIdsSwapped(others, swap)).toBe(others);
	});
});

describe("rekeyEntries", () => {
	const rekey = mythRowRekey(mythIdSwap("scene1", 2, 5));
	const row = (id, key) => ({ id, key, title: id, season: "1-spring", order: 0 });

	it("trades the rows of two Myths, each key changed once", () => {
		const two = "scene1.2.1-5";
		const five = "scene1.5.3-7";
		const list = [row("a", timelineKeys.myth(two)), row("b", timelineKeys.omen(two, 1)), row("c", timelineKeys.omen(five, 3)), row("d", "visit:scene1:3.4"), row("e", "")];
		const { entries } = rekeyEntries(list, rekey);
		expect(entries.map((entry) => entry.key)).toEqual([
			timelineKeys.myth("scene1.5.1-5"),
			timelineKeys.omen("scene1.5.1-5", 1),
			timelineKeys.omen("scene1.2.3-7", 3),
			"visit:scene1:3.4",
			""
		]);
	});

	it("is the same rows when no key changes", () => {
		const list = [row("a", "visit:scene1:3.4")];
		expect(rekeyEntries(list, rekey).entries.map((entry) => entry.key)).toEqual(["visit:scene1:3.4"]);
	});

	it("runs as part of a thread's write, before what it forgets", () => {
		const list = [row("a", timelineKeys.omen("scene1.2.1-5", 1))];
		const { entries } = applyTrackWrite(list, { rekey, forget: [timelineKeys.omen("scene1.5.1-5", 1)] });
		expect(entries).toEqual([]);
	});
});
