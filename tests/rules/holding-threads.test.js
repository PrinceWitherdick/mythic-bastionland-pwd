import { describe, expect, it } from "vitest";
import {
	FEW_DAYS, HOLDING_THREADS_VERSION, MAX_THREAD_NAME, PROGRESS_ROLL_OUTCOMES, THREAD_OMENS, THREAD_ROLL_OUTCOMES, awayLong, comingOmens,
	normaliseHoldingThreads, normaliseThread, omensLeft, progressDue, readProgressRoll, readThreadRoll, steppedThread,
	rehomedThreads, strandedThreads, threadHexKey, threadOf, withThread
} from "../../module/rules/holding-threads.js";

const when = (day, more = {}) => ({ age: 1, year: 1, ageYear: 1, season: "spring", day, phase: "morning", ...more });
const thread = (met = 0, omens = ["One", "Two", "Three"]) => ({ name: "A Sickly Court", omens, met, seen: null });

describe("normaliseThread", () => {
	it("keeps a name and its Omens in order, without the blanks, and six at most", () => {
		expect(normaliseThread({ name: "  A   Sickly Court ", omens: ["One", "", "  Two\n", null, "Three", "4", "5", "6", "7"], met: 2 })).toEqual({
			name: "A Sickly Court", omens: ["One", "Two", "Three", "4", "5", "6"], met: 2, seen: null
		});
		expect(THREAD_OMENS).toBe(6);
	});

	it("never has more Omens met than it has, nor fewer than none", () => {
		expect(normaliseThread({ name: "x", omens: ["One"], met: 4 }).met).toBe(1);
		expect(normaliseThread({ name: "x", omens: ["One"], met: -2 }).met).toBe(0);
		expect(normaliseThread({ name: "x", omens: ["One"], met: "nonsense" }).met).toBe(0);
	});

	it("keeps when the Company was last there only where that reads as a date", () => {
		expect(normaliseThread({ name: "x", seen: when(4) }).seen).toEqual(when(4));
		expect(normaliseThread({ name: "x", seen: { day: 4 } }).seen).toBeNull();
		// One written down before the year was counted reads as the first.
		expect(normaliseThread({ name: "x", seen: { age: 1, season: "winter", day: 2, phase: "night" } }).seen).toEqual(when(2, { season: "winter", phase: "night" }));
	});

	it("is no Thread with neither a name nor an Omen", () => {
		expect(normaliseThread({ name: " ", omens: ["", "  "] })).toBeNull();
		expect(normaliseThread(null)).toBeNull();
		expect(normaliseThread("a thread")).toBeNull();
		expect(normaliseThread({ omens: ["Only an Omen"] })).toMatchObject({ name: "", omens: ["Only an Omen"] });
	});

	it("holds a name to its length", () => {
		expect(normaliseThread({ name: "x".repeat(200) }).name).toHaveLength(MAX_THREAD_NAME);
	});
});

describe("the Threads of a Realm", () => {
	it("are read by Holding, leaving out what isn't a Thread", () => {
		expect(normaliseHoldingThreads({ version: 0, holdings: { h1: thread(1), h2: { name: "" }, "": thread() } })).toEqual({
			version: HOLDING_THREADS_VERSION, holdings: { h1: thread(1) }
		});
		expect(normaliseHoldingThreads(null)).toEqual({ version: HOLDING_THREADS_VERSION, holdings: {} });
		expect(normaliseHoldingThreads({ holdings: "none" })).toEqual({ version: HOLDING_THREADS_VERSION, holdings: {} });
	});

	it("take a Holding's Thread, change it, and give it up", () => {
		const one = withThread(normaliseHoldingThreads(null), "h1", thread());
		expect(threadOf(one, "h1")).toEqual(thread());
		const two = withThread(one, "h1", { ...thread(), met: 2 });
		expect(threadOf(two, "h1").met).toBe(2);
		expect(threadOf(one, "h1").met).toBe(0);
		expect(withThread(two, "h1", { name: "", omens: [] }).holdings).toEqual({});
		expect(threadOf(two, "h2")).toBeNull();
		expect(threadOf(two, null)).toBeNull();
	});

	it("are the same Threads where nothing changes", () => {
		const one = withThread(normaliseHoldingThreads(null), "h1", thread());
		expect(withThread(one, "h1", { ...thread(), name: "A  Sickly Court " })).toBe(one);
		expect(withThread(one, "h2", null)).toBe(one);
		expect(withThread(one, "", thread())).toBe(one);
	});
});

describe("a Thread's Omens", () => {
	it("come in order from the first not yet met", () => {
		expect(comingOmens(thread(1))).toEqual([{ number: 2, text: "Two" }]);
		expect(comingOmens(thread(1), 2)).toEqual([{ number: 2, text: "Two" }, { number: 3, text: "Three" }]);
		expect(comingOmens(thread(2), 2)).toEqual([{ number: 3, text: "Three" }]);
		expect(comingOmens(thread(3))).toEqual([]);
		expect(comingOmens(null)).toEqual([]);
		expect([omensLeft(thread(1)), omensLeft(thread(3)), omensLeft(null)]).toEqual([2, 0, 0]);
	});

	it("step forward and back no further than it has them", () => {
		expect(steppedThread(thread(1), 1).met).toBe(2);
		expect(steppedThread(thread(1), 5).met).toBe(3);
		expect(steppedThread(thread(1), -1).met).toBe(0);
		expect(steppedThread(thread(0), -1).met).toBe(0);
	});
});

describe("the Thread Roll", () => {
	const here = thread(0, ["Here one", "Here two"]);
	const seat = thread(1, ["Seat one", "Seat two"]);

	it("brings news of the Seat of Power's next Omen on a 1", () => {
		expect(readThreadRoll(1, { here, seat })).toEqual({ result: "seat", moves: "seat", omens: [{ number: 2, text: "Seat two" }], outcome: "seat" });
	});

	it("brings this Holding's next Omen on a 2 or a 3", () => {
		for (const d6 of [2, 3]) expect(readThreadRoll(d6, { here, seat })).toEqual({ result: "omen", moves: "here", omens: [{ number: 1, text: "Here one" }], outcome: "omen" });
	});

	it("leaves court quiet on a 4 or more", () => {
		for (const d6 of [4, 5, 6]) expect(readThreadRoll(d6, { here, seat })).toEqual({ result: "quiet", moves: null, omens: [], outcome: "quiet" });
	});

	it("moves the Seat's own Thread on a 1 made at the Seat", () => {
		expect(readThreadRoll(1, { here: seat, seat, atSeat: true })).toMatchObject({ result: "seat", moves: "here", outcome: "seatHere", omens: [{ number: 2, text: "Seat two" }] });
		expect(readThreadRoll(2, { here: seat, seat, atSeat: true })).toMatchObject({ moves: "here", outcome: "omen" });
	});

	it("moves nothing where the Thread it names has run its course or was never written", () => {
		expect(readThreadRoll(1, { here, seat: null })).toMatchObject({ result: "seat", moves: null, omens: [], outcome: "seatNone" });
		expect(readThreadRoll(1, { here, seat: thread(3) })).toMatchObject({ moves: null, outcome: "seatNone" });
		expect(readThreadRoll(3, { here: null, seat })).toMatchObject({ result: "omen", moves: null, outcome: "omenNone" });
	});

	it("only ever turns out one of the ways its card has words for", () => {
		for (const d6 of [1, 2, 3, 4, 5, 6]) {
			for (const at of [{ here, seat }, { here: null, seat: null }, { here: seat, seat, atSeat: true }]) expect(THREAD_ROLL_OUTCOMES).toContain(readThreadRoll(d6, at).outcome);
		}
		expect(() => readThreadRoll(7, { here, seat })).toThrow(RangeError);
	});
});

describe("the Progress Roll", () => {
	it("has the next two Omens come to pass on a 1, the next on a 2 or 3, and none on more", () => {
		expect(readProgressRoll(1, thread(1, ["a", "b", "c", "d"]))).toEqual({ count: 2, omens: [{ number: 2, text: "b" }, { number: 3, text: "c" }], outcome: "two" });
		expect(readProgressRoll(3, thread(1))).toEqual({ count: 1, omens: [{ number: 2, text: "Two" }], outcome: "one" });
		expect(readProgressRoll(4, thread(1))).toEqual({ count: 0, omens: [], outcome: "none" });
	});

	it("gives only as many as the Thread has left", () => {
		expect(readProgressRoll(1, thread(2))).toMatchObject({ count: 2, omens: [{ number: 3, text: "Three" }], outcome: "one" });
		expect(readProgressRoll(1, thread(3))).toMatchObject({ count: 2, omens: [], outcome: "spent" });
		for (const d6 of [1, 2, 3, 4, 5, 6]) expect(PROGRESS_ROLL_OUTCOMES).toContain(readProgressRoll(d6, thread(2)).outcome);
	});
});

describe("being away from a Holding", () => {
	it("is long after more than a few days of the same Season", () => {
		expect(awayLong(when(2), when(2 + FEW_DAYS))).toBe(false);
		expect(awayLong(when(2), when(3 + FEW_DAYS))).toBe(true);
		expect(awayLong(when(2), when(2, { phase: "night" }))).toBe(false);
	});

	it("is long once the Season, the year or the Age has turned", () => {
		expect(awayLong(when(9), when(1, { season: "harvest" }))).toBe(true);
		expect(awayLong(when(9, { season: "winter" }), when(1, { year: 2 }))).toBe(true);
		expect(awayLong(when(9), when(1, { age: 2, year: 2 }))).toBe(true);
	});

	it("is never long where the Company wasn't known to be there, or the date is no later", () => {
		expect(awayLong(null, when(9))).toBe(false);
		expect(awayLong(when(9), when(2))).toBe(false);
		expect(awayLong(when(9), null)).toBe(false);
	});

	it("calls for a Progress Roll only for a Thread begun, with Omens left", () => {
		const seen = (met) => ({ ...thread(met), seen: when(1) });
		expect(progressDue(seen(1), when(9))).toBe(true);
		expect(progressDue(seen(0), when(9))).toBe(false);
		expect(progressDue(seen(3), when(9))).toBe(false);
		expect(progressDue(seen(1), when(2))).toBe(false);
		expect(progressDue(thread(1), when(9))).toBe(false);
		expect(progressDue(null, when(9))).toBe(false);
	});
});

describe("Threads left by a Holding gone from the map", () => {
	const kept = (holdings) => normaliseHoldingThreads({ version: 1, holdings });
	const feud = { name: "Old Feud", omens: ["One"], met: 1, hex: "9,9" };

	it("keeps where a Thread's Holding stood only as a hex", () => {
		expect(threadHexKey({ col: 9, row: -2 })).toBe("9,-2");
		expect([threadHexKey(null), threadHexKey({ col: 1.5, row: 2 })]).toEqual([null, null]);
		expect(normaliseThread({ ...feud, hex: "somewhere" })).not.toHaveProperty("hex");
		expect(normaliseThread(feud).hex).toBe("9,9");
	});

	it("are taken up by a Holding with none, placed in the same hex", () => {
		const threads = kept({ razed: feud, older: { ...feud, name: "Older Still" }, far: { ...feud, hex: "1,1" }, unplaced: { name: "No hex kept", omens: ["One"], met: 0 } });
		const holdings = [{ id: "new", hex: { col: 9, row: 9 } }, { id: null, hex: { col: 1, row: 1 } }, { id: "far", hex: { col: 3, row: 3 } }];
		expect([...strandedThreads(threads, holdings)]).toEqual([["9,9", ["razed", "older"]]]);
		// The last written there is the one taken up, and nothing else moves.
		const rehomed = rehomedThreads(threads, holdings);
		expect(rehomed.holdings.new.name).toBe("Older Still");
		expect(Object.keys(rehomed.holdings).sort()).toEqual(["far", "new", "older", "razed", "unplaced"]);
	});

	it("leave a Holding that has a Thread of its own alone, and change nothing where none is stranded", () => {
		const threads = kept({ razed: feud, here: { ...feud, name: "Its Own" } });
		expect(rehomedThreads(threads, [{ id: "here", hex: { col: 9, row: 9 } }]).holdings.here.name).toBe("Its Own");
		const whole = kept({ here: feud });
		expect(rehomedThreads(whole, [{ id: "here", hex: { col: 9, row: 9 } }])).toBe(whole);
	});
});
