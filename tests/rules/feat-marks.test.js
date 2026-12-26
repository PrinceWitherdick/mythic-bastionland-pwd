import { describe, expect, it } from "vitest";
import { cursedExposed, featMarkHolds, featMarkSpan, readFeatMark, roarArmour } from "../../module/rules/feat-marks.js";

const place = (round, turn) => ({ combat: "c", round, turn, combatant: null });
const mark = (key, laid = place(1, 0), more = {}) => ({ key, by: "Actor.tal", byName: "Tal", place: laid, target: key === "curse" ? "Actor.moss" : null, ...more });
const holds = (kept, turns, now) => featMarkHolds(kept, featMarkSpan(kept, turns), now);

describe("a Strange Knight's Curse and Roar over the turns", () => {
	it("Curses from the Knight's next turn until the foe's own", () => {
		// Tal acts first of three, Moss last.
		const turns = { byTurn: 0, targetTurn: 2 };
		expect(holds(mark("curse"), turns, place(1, 0))).toBe(false);
		expect(holds(mark("curse"), turns, place(1, 2))).toBe(false);
		expect(holds(mark("curse"), turns, place(2, 0))).toBe(true);
		expect(holds(mark("curse"), turns, place(2, 1))).toBe(true);
		expect(holds(mark("curse"), turns, place(2, 2))).toBe(false);
	});

	it("Curses across the end of the round where the foe acts before the Knight", () => {
		const turns = { byTurn: 2, targetTurn: 1 };
		const kept = mark("curse", place(1, 2));
		expect(holds(kept, turns, place(2, 1))).toBe(false);
		expect(holds(kept, turns, place(2, 2))).toBe(true);
		expect(holds(kept, turns, place(3, 0))).toBe(true);
		expect(holds(kept, turns, place(3, 1))).toBe(false);
	});

	it("Roars from now until the Knight's next turn, and only in that fight", () => {
		const turns = { byTurn: 0 };
		expect(holds(mark("roar"), turns, place(1, 0))).toBe(true);
		expect(holds(mark("roar"), turns, place(1, 2))).toBe(true);
		expect(holds(mark("roar"), turns, place(2, 0))).toBe(false);
		expect(holds(mark("roar"), turns, null)).toBe(false);
		expect(holds(mark("roar"), turns, { ...place(1, 1), combat: "other" })).toBe(false);
		// The Knight gone from the fight, the next round's start stands for their turn.
		expect(holds(mark("roar"), { byTurn: null }, place(1, 2))).toBe(true);
		expect(holds(mark("roar"), { byTurn: null }, place(2, 0))).toBe(false);
	});

	it("adds up several Roars, and reads nothing from a card that kept no mark", () => {
		expect(roarArmour([{ key: "roar" }, { key: "roar" }, { key: "trap" }])).toBe(2);
		expect(cursedExposed([{ key: "roar" }])).toBe(false);
		expect(cursedExposed([{ key: "curse" }])).toBe(true);
		for (const kept of [null, {}, { ...mark("curse"), target: null }, { ...mark("roar"), place: null }, { ...mark("roar"), key: "gust" }]) expect(readFeatMark(kept)).toBeNull();
		expect(readFeatMark(mark("roar"))).toEqual(mark("roar"));
	});
});
