import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * Holding Threads at the table: each Holding's Thread kept on its Realm's
 * Scene, the Thread Roll as a Morning ends there, and the Progress Roll on
 * coming back. Names and Omens here are made up.
 */

let on;
let realm;
let calendar;
let answer;
let rolled;

vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn(async () => answer), renderOpenWindows: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (key === "holdingThreads" ? on : fallback) }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ ...calendar }) }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: (hex) => `${hex.col}.${hex.row}` }));
vi.mock("../../module/actions/realm.js", () => ({ getRealm: () => ({ realm }), isRealmScene: (scene) => Boolean(scene?.realm) }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineThreadOmens: vi.fn(async () => {}) }));

const { inputDialog } = await import("../../module/apps/ui.js");
const { postCard } = await import("../../module/chat/cards.js");
const { timelineThreadOmens } = await import("../../module/actions/timeline-events.js");
const {
	HOLDING_THREADS_FLAG, forgetSeenAtHolding, getHoldingThreads, holdingAt, holdingThreadView, progressRoll, seenAtHolding, stepHoldingThread, threadArrivalNotes,
	threadRoll, threadRollOffer, writeHoldingThread
} = await import("../../module/actions/holding-threads.js");

const seatHex = { col: 2, row: 2 };
const townHex = { col: 9, row: 9 };
const when = (day, more = {}) => ({ age: 1, year: 1, ageYear: 1, season: "spring", day, phase: "morning", ...more });
const thread = (name, met, omens = ["One", "Two", "Three"], seen = null) => ({ name, omens, met, seen });

/** A Realm Scene that keeps its flag as the writes leave it, whichever way a record is written over or deleted. */
function realmScene(threads = {}) {
	const store = { version: 1, holdings: structuredClone(threads) };
	const scene = {
		id: "s1",
		realm: true,
		getFlag: (scope, key) => (scope === SYSTEM_ID && key === HOLDING_THREADS_FLAG ? structuredClone(store) : undefined),
		update: vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) {
				const key = path.split(".").at(-1);
				if (path.includes(".holdings.")) {
					const id = key.replace(/^(==|-=)/, "");
					if (key.startsWith("-=") || value === null) delete store.holdings[id];
					else store.holdings[id] = structuredClone(value);
				}
			}
		})
	};
	return scene;
}

const cards = () => vi.mocked(postCard).mock.calls.map(([, template, context, options]) => ({ template, ...context, mode: options?.mode }));

beforeEach(() => {
	on = true;
	calendar = when(3);
	answer = null;
	rolled = 5;
	realm = {
		holdings: [
			{ id: "seat", hex: seatHex, style: "castle", seat: true, name: "" },
			{ id: "town", hex: townHex, style: "town", seat: false, name: "" },
			{ id: null, hex: { col: 5, row: 5 }, style: "tower", seat: false, name: "" }
		],
		myths: [],
		landmarks: []
	};
	globalThis.game = { user: { isGM: true } };
	globalThis.Roll = class {
		constructor() {
			this.total = rolled;
		}

		async evaluate() {
			return this;
		}
	};
	vi.mocked(postCard).mockClear();
	vi.mocked(inputDialog).mockClear();
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.Roll;
});

describe("a Holding's Thread", () => {
	it("is kept under the Holding's id, so one not yet on the map has none", () => {
		expect(holdingAt(realmScene(), townHex)).toMatchObject({ id: "town" });
		expect(holdingAt(realmScene(), { col: 5, row: 5 })).toBeNull();
		expect(holdingAt(realmScene(), { col: 6, row: 6 })).toBeNull();
		expect(holdingAt(realmScene(), null)).toBeNull();
	});

	it("is written in a window that shows what's kept, and kept as written", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, ["One", "Two"]) });
		answer = { name: "The Long Feud", "omen-1": "One", "omen-2": "", "omen-3": "Three, now", "omen-4": "", "omen-5": "", "omen-6": "" };
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(true);
		const [{ context, title }] = vi.mocked(inputDialog).mock.calls.at(-1);
		expect(title).toBe('holdingThreads.write.title {"hex":"9.9"}');
		expect(context).toMatchObject({ name: "Old Feud", omens: [{ number: 1, text: "One" }, { number: 2, text: "Two" }, { number: 3, text: "" }, { number: 4, text: "" }, { number: 5, text: "" }, { number: 6, text: "" }] });
		// Blanks left out, and the Omen already come to pass still so.
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("The Long Feud", 1, ["One", "Three, now"]));
	});

	it("keeps the Omens that came to pass while the window was open", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1) });
		vi.mocked(inputDialog).mockImplementationOnce(async () => {
			rolled = 3;
			await threadRoll(scene, townHex, when(7));
			return { name: "The Long Feud", "omen-1": "One", "omen-2": "Two", "omen-3": "Three" };
		});
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("The Long Feud", 2, undefined, when(7)));
	});

	it("counts out an Omen come to pass that's blanked, so the next one hasn't come to pass in its place", async () => {
		const scene = realmScene({ town: thread("Old Feud", 2) });
		answer = { name: "Old Feud", "omen-1": " ", "omen-2": "Two", "omen-3": "Three" };
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("Old Feud", 1, ["Two", "Three"]));
	});

	it("is taken away by clearing its name and Omens, and left alone when the window is closed", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1) });
		answer = null;
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(false);
		expect(scene.update).not.toHaveBeenCalled();
		answer = { name: "" };
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings).toEqual({});
	});

	it("has its Omens stepped by hand, no further than it has them", async () => {
		const scene = realmScene({ town: thread("Old Feud", 2) });
		await stepHoldingThread(scene, townHex, 1);
		expect(getHoldingThreads(scene).holdings.town.met).toBe(3);
		await expect(stepHoldingThread(scene, townHex, 1)).resolves.toBe(false);
		await stepHoldingThread(scene, townHex, -1);
		expect(getHoldingThreads(scene).holdings.town.met).toBe(2);
		await expect(stepHoldingThread(scene, seatHex, 1)).resolves.toBe(false);
	});

	it("isn't written by a player, or on a Scene that's no Realm", async () => {
		const scene = realmScene({ town: thread("Old Feud", 0) });
		game.user.isGM = false;
		await expect(stepHoldingThread(scene, townHex, 1)).resolves.toBe(false);
		await expect(writeHoldingThread(scene, townHex)).resolves.toBe(false);
		await expect(threadRoll(scene, townHex)).resolves.toBeNull();
		game.user.isGM = true;
		await expect(stepHoldingThread({ ...scene, realm: false }, townHex, 1)).resolves.toBe(false);
		expect(scene.update).not.toHaveBeenCalled();
	});
});

describe("the Lay of the Land's view of a Thread", () => {
	it("shows nothing while Holding Threads aren't in use, or for a Holding with no id", () => {
		const scene = realmScene({ town: thread("Old Feud", 1) });
		expect(holdingThreadView(scene, { id: null })).toBeNull();
		on = false;
		expect(holdingThreadView(scene, { id: "town" })).toBeNull();
	});

	it("offers to write one where there's none", () => {
		expect(holdingThreadView(realmScene(), { id: "town" })).toEqual({ written: false, write: "holdingThreads.write.new" });
	});

	it("names it, counts its Omens, and reads the one playing out and the one to come", () => {
		expect(holdingThreadView(realmScene({ town: thread("Old Feud", 1) }), { id: "town" })).toEqual({
			written: true,
			name: "Old Feud",
			write: "holdingThreads.write.change",
			seen: 'holdingThreads.omensMet {"met":1,"count":3}',
			none: false,
			all: false,
			omens: [{ label: "gmToolkit.myths.current", text: "One" }, { label: "gmToolkit.myths.next", text: "Two" }],
			progress: true
		});
	});

	it("offers no Progress Roll before the first Omen or after the last", () => {
		expect(holdingThreadView(realmScene({ town: thread("", 0) }), { id: "town" })).toMatchObject({ name: "holdingThreads.unnamed", none: true, progress: false, omens: [{ text: "One" }] });
		expect(holdingThreadView(realmScene({ town: thread("x", 3) }), { id: "town" })).toMatchObject({ all: true, progress: false, omens: [{ text: "Three" }] });
	});
});

describe("the Thread Roll", () => {
	const both = () => realmScene({ town: thread("Old Feud", 0), seat: thread("A Cold Hearth", 1) });

	it("is offered as a Morning ends in a Holding whose Thread, or the Seat's, has more to give", () => {
		expect(threadRollOffer(both(), townHex, when(3))).toEqual(townHex);
		expect(threadRollOffer(realmScene({ seat: thread("A Cold Hearth", 1) }), townHex, when(3))).toEqual(townHex);
		expect(threadRollOffer(both(), townHex, when(3, { phase: "afternoon" }))).toBeNull();
		expect(threadRollOffer(both(), { col: 6, row: 6 }, when(3))).toBeNull();
		expect(threadRollOffer(realmScene({ town: thread("Old Feud", 3) }), townHex, when(3))).toBeNull();
		expect(threadRollOffer(realmScene(), townHex, when(3))).toBeNull();
		on = false;
		expect(threadRollOffer(both(), townHex, when(3))).toBeNull();
	});

	it("moves this Holding's Thread on a 2 or 3, tells the Referees its Omen, and notes the Company there", async () => {
		const scene = both();
		rolled = 3;
		await expect(threadRoll(scene, townHex, when(3))).resolves.toEqual({ d6: 3, result: "omen", moves: "here" });
		expect(getHoldingThreads(scene).holdings).toMatchObject({ town: thread("Old Feud", 1, undefined, when(3)), seat: thread("A Cold Hearth", 1) });
		expect(cards()).toEqual([{
			template: "referee-roll",
			name: "holdingThreads.roll.name",
			page: null,
			d6: 3,
			target: expect.objectContaining({ label: "9.9" }),
			lead: "Old Feud",
			hint: "holdingThreads.roll.at",
			result: 'holdingThreads.roll.results.omen {"seat":"2.2"} holdingThreads.card.omen {"number":1,"text":"One"}',
			mode: "gm"
		}]);
	});

	it("moves the Seat of Power's Thread on a 1, as news, in the same write", async () => {
		const scene = both();
		rolled = 1;
		await expect(threadRoll(scene, townHex, when(3))).resolves.toMatchObject({ result: "seat", moves: "seat" });
		expect(getHoldingThreads(scene).holdings).toMatchObject({ town: thread("Old Feud", 0, undefined, when(3)), seat: thread("A Cold Hearth", 2) });
		expect(scene.update).toHaveBeenCalledTimes(1);
		expect(cards()[0]).toMatchObject({ lead: "A Cold Hearth", result: 'holdingThreads.roll.results.seat {"seat":"2.2"} holdingThreads.card.omen {"number":2,"text":"Two"}' });
	});

	it("moves the Seat's own Thread once, on a 1 made at the Seat", async () => {
		const scene = both();
		rolled = 1;
		await threadRoll(scene, seatHex, when(3));
		expect(getHoldingThreads(scene).holdings.seat).toMatchObject(thread("A Cold Hearth", 2, undefined, when(3)));
		expect(cards()[0].result).toMatch(/^holdingThreads\.roll\.results\.seatHere /);
	});

	it("leaves court quiet on a 4 or more, or where the Thread named has run its course", async () => {
		const scene = realmScene({ town: thread("Old Feud", 3) });
		rolled = 5;
		await threadRoll(scene, townHex, when(3));
		rolled = 2;
		await threadRoll(scene, townHex, when(4));
		rolled = 1;
		await threadRoll(scene, townHex, when(5));
		expect(cards().map((card) => [card.result, card.lead])).toEqual([
			['holdingThreads.roll.results.quiet {"seat":"2.2"}', null],
			['holdingThreads.roll.results.omenNone {"seat":"2.2"}', null],
			['holdingThreads.roll.results.seatNone {"seat":"2.2"}', null]
		]);
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("Old Feud", 3, undefined, when(5)));
	});

	it("is made for nobody where no Holding stands", async () => {
		await expect(threadRoll(both(), { col: 6, row: 6 })).resolves.toBeNull();
		expect(cards()).toEqual([]);
	});
});

describe("the Progress Roll", () => {
	it("has the next two Omens come to pass on a 1, as far as the Thread has them", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		rolled = 1;
		await expect(progressRoll(scene, townHex, when(9))).resolves.toEqual({ d6: 1, count: 2 });
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("Old Feud", 3, undefined, when(9)));
		expect(cards()[0]).toMatchObject({
			name: "holdingThreads.progress.name",
			target: expect.objectContaining({ label: "9.9" }),
			lead: "Old Feud",
			hint: "holdingThreads.progress.at",
			result: 'holdingThreads.progress.results.two holdingThreads.card.omen {"number":2,"text":"Two"} holdingThreads.card.omen {"number":3,"text":"Three"}',
			mode: "gm"
		});
	});

	it("has none come to pass on a 4 or more, and still notes the Company back", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		rolled = 6;
		await expect(progressRoll(scene, townHex, when(9))).resolves.toEqual({ d6: 6, count: 0 });
		expect(getHoldingThreads(scene).holdings.town).toMatchObject(thread("Old Feud", 1, undefined, when(9)));
		expect(cards()[0].result).toBe("holdingThreads.progress.results.none");
	});

	it("is made for nobody where the Holding has no Thread", async () => {
		await expect(progressRoll(realmScene(), townHex)).resolves.toBeNull();
		expect(cards()).toEqual([]);
	});
});

describe("coming back to a Holding", () => {
	it("tells the Referee its Thread may have moved on, with the roll to make, and notes the Company there", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		await expect(threadArrivalNotes(scene, townHex, when(9))).resolves.toEqual({
			lines: ['holdingThreads.arrival.away {"hex":"9.9"}'],
			actions: [{ key: "progress", hex: "9,9", icon: "fa-solid fa-hourglass-half", label: "holdingThreads.progress.name" }],
			noted: { id: "town", seen: when(1), met: 1, when: when(9) }
		});
		expect(getHoldingThreads(scene).holdings.town.seen).toEqual(when(9));
	});

	it("says nothing after a few days, before the Thread has begun, or with Threads not in use", async () => {
		const soon = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		await expect(threadArrivalNotes(soon, townHex, when(3))).resolves.toEqual({ lines: [], actions: [], noted: { id: "town", seen: when(1), met: 1, when: when(3) } });
		// Known to be there today already, there's nothing for an Undo to put back.
		await expect(threadArrivalNotes(soon, townHex, when(3, { phase: "night" }))).resolves.toEqual({ lines: [], actions: [], noted: null });
		expect(getHoldingThreads(soon).holdings.town.seen).toEqual(when(3));
		await expect(threadArrivalNotes(realmScene({ town: thread("Old Feud", 0, undefined, when(1)) }), townHex, when(9))).resolves.toMatchObject({ lines: [], actions: [] });
		await expect(threadArrivalNotes(realmScene(), townHex, when(9))).resolves.toBeNull();
		on = false;
		const off = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		await expect(threadArrivalNotes(off, townHex, when(9))).resolves.toBeNull();
		expect(off.update).not.toHaveBeenCalled();
	});

	it("forgets the Company was there as its move is undone, so the days away still call for the roll", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		const { noted } = await threadArrivalNotes(scene, townHex, when(9));
		await expect(forgetSeenAtHolding(scene, noted)).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings.town.seen).toEqual(when(1));
		expect((await threadArrivalNotes(scene, townHex, when(11))).actions).toHaveLength(1);
		// A first arrival undone was never made.
		const first = realmScene({ town: thread("Old Feud", 1) });
		await forgetSeenAtHolding(first, (await threadArrivalNotes(first, townHex, when(9))).noted);
		expect(getHoldingThreads(first).holdings.town.seen).toBeNull();
	});

	it("leaves it as it is once an Omen came to pass there, or the Company was noted there later", async () => {
		const moved = realmScene({ town: thread("Old Feud", 1, undefined, when(1)) });
		const { noted } = await threadArrivalNotes(moved, townHex, when(9));
		rolled = 2;
		await progressRoll(moved, townHex, when(9));
		await expect(forgetSeenAtHolding(moved, noted)).resolves.toBe(false);
		const later = realmScene({ town: thread("Old Feud", 1, undefined, when(10)) });
		await expect(forgetSeenAtHolding(later, noted)).resolves.toBe(false);
		expect(getHoldingThreads(later).holdings.town.seen).toEqual(when(10));
	});

	it("notes the Company at a Holding once a day at most", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1, undefined, when(3)) });
		await expect(seenAtHolding(scene, townHex, when(3, { phase: "night" }))).resolves.toBe(false);
		await expect(seenAtHolding(scene, townHex, when(4))).resolves.toBe(true);
		await expect(seenAtHolding(scene, seatHex, when(4))).resolves.toBe(false);
		await expect(seenAtHolding(scene, null, when(4))).resolves.toBe(false);
		expect(scene.update).toHaveBeenCalledTimes(1);
	});
});

describe("the Threads under way in a Realm", () => {
	it("are those begun with Omens still to come, each by its Holding's hex", async () => {
		const { threadsUnderWay } = await import("../../module/actions/holding-threads.js");
		const scene = realmScene({ town: thread("Old Feud", 1), seat: thread("A Cold Hearth", 0), gone: thread("Of a Holding since razed", 1) });
		expect(threadsUnderWay(scene)).toEqual([{ name: "Old Feud", met: 1, count: 3, hex: "9.9" }]);
		expect(threadsUnderWay(realmScene({ town: thread("", 3) }))).toEqual([]);
		expect(threadsUnderWay(null)).toEqual([]);
		on = false;
		expect(threadsUnderWay(scene)).toEqual([]);
	});
});

describe("a Thread's Omens on the Timeline", () => {
	it("writes a row for each Omen come to pass, and takes one back with the Omen", async () => {
		const scene = realmScene({ town: thread("Old Feud", 0) });
		vi.mocked(timelineThreadOmens).mockClear();
		await stepHoldingThread(scene, townHex, 1);
		expect(timelineThreadOmens).toHaveBeenLastCalledWith(scene, realm.holdings[1], { from: 0, to: 1, count: 3 });
		await stepHoldingThread(scene, townHex, -1);
		expect(timelineThreadOmens).toHaveBeenLastCalledWith(scene, realm.holdings[1], { from: 1, to: 0, count: 3 });
		// A write that moves no Omen writes no row, and a row that can't be written never stops the Thread.
		await seenAtHolding(scene, townHex, when(8));
		expect(timelineThreadOmens).toHaveBeenCalledTimes(2);
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.mocked(timelineThreadOmens).mockRejectedValueOnce(new Error("no Timeline"));
		await expect(stepHoldingThread(scene, townHex, 1)).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings.town.met).toBe(1);
		quiet.mockRestore();
	});
});

describe("a Holding taken off the map and placed again", () => {
	it("keeps each Thread with its Holding's hex, and takes up the Thread left where it's placed", async () => {
		const scene = realmScene({ town: thread("Old Feud", 1) });
		await stepHoldingThread(scene, townHex, 1);
		expect(getHoldingThreads(scene).holdings.town).toMatchObject({ met: 2, hex: "9,9" });
		// The town is razed and built again in its hex, under a new id.
		realm.holdings[1] = { id: "town2", hex: townHex, style: "town", seat: false, name: "" };
		expect(getHoldingThreads(scene).holdings.town2).toMatchObject({ name: "Old Feud", met: 2 });
		expect(holdingThreadView(scene, realm.holdings[1])).toMatchObject({ written: true, name: "Old Feud" });
		// Its next write is under its own id, and what the razed one left goes.
		await stepHoldingThread(scene, townHex, 1);
		expect(Object.keys(scene.getFlag(SYSTEM_ID, HOLDING_THREADS_FLAG).holdings)).toEqual(["town2"]);
		expect(getHoldingThreads(scene).holdings.town2).toMatchObject({ met: 3, hex: "9,9" });
	});

	it("leaves a Thread where it is for a Holding placed somewhere else", async () => {
		const scene = realmScene({ town: { ...thread("Old Feud", 1), hex: "9,9" } });
		realm.holdings[1] = { id: "town2", hex: { col: 4, row: 4 }, style: "town", seat: false, name: "" };
		expect(getHoldingThreads(scene).holdings.town2).toBeUndefined();
		expect(holdingThreadView(scene, realm.holdings[1])).toMatchObject({ written: false });
	});
});

describe("a Thread written outright", () => {
	it("is kept under its Holding with no window, as setting a world up writes one", async () => {
		const { setHoldingThread } = await import("../../module/actions/holding-threads.js");
		const scene = realmScene();
		await expect(setHoldingThread(scene, seatHex, { name: "A Cold Hearth", omens: ["One", "Two"], met: 1 })).resolves.toBe(true);
		expect(getHoldingThreads(scene).holdings.seat).toMatchObject({ name: "A Cold Hearth", omens: ["One", "Two"], met: 1, hex: "2,2" });
		expect(inputDialog).not.toHaveBeenCalled();
		// Nowhere a Holding stands as a Tile, or for a player, nothing is written.
		await expect(setHoldingThread(scene, { col: 5, row: 5 }, { name: "No Tile" })).resolves.toBe(false);
		await expect(setHoldingThread(scene, null, { name: "Nowhere" })).resolves.toBe(false);
		game.user.isGM = false;
		await expect(setHoldingThread(scene, townHex, { name: "Not Theirs" })).resolves.toBe(false);
	});
});
