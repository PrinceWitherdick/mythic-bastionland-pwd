import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = [];
let realm = null;
/** A snapshot Undo keeps, from before a Myth was taken out. */
let undone = null;
let kept = false;

vi.mock("../../module/actions/realm.js", () => ({
	isRealmScene: (scene) => Boolean(scene?.realm),
	editRealm: vi.fn(async (_scene, edit, _operation, { rewrite } = {}) => {
		const next = edit(realm, {});
		if (next === realm) return false;
		realm = next;
		undone = rewrite(undone);
		calls.push("realm");
		return true;
	})
}));
vi.mock("../../module/actions/solo.js", () => ({ secretsKeptOn: () => kept }));
vi.mock("../../module/actions/myth-notes.js", () => ({ swapMythNoteNumbers: vi.fn(async (...args) => calls.push(["notes", ...args.slice(1)])) }));
vi.mock("../../module/actions/myth-cast.js", () => ({ swapCastNumbers: vi.fn(async (...args) => calls.push(["cast", ...args.slice(1)])) }));
vi.mock("../../module/actions/season-log.js", () => ({ swapMythIdsInLog: vi.fn(async (swap) => calls.push(["log", swap("s1.2.1-5")])) }));
vi.mock("../../module/actions/timeline-store.js", () => ({ rekeyEverywhere: vi.fn(async (rekey) => calls.push(["timeline", rekey("omen:s1.2.1-5:3")])) }));

const { moveMythNumber, shuffleMythNumbers } = await import("../../module/actions/myth-numbers.js");
const { numberAfter } = await import("../../module/rules/realm-myths.js");

const scene = { id: "s1", realm: true };
const myth = (number, d6) => ({ id: `t${number}`, number, hex: { col: number, row: 1 }, d6, d12: 5, omen: 0 });

beforeEach(() => {
	calls.length = 0;
	kept = false;
	realm = { myths: [myth(1, 1), myth(2, 2), myth(3, 3), myth(4, 4), myth(5, 5), myth(6, 6)] };
	undone = realm;
	globalThis.game = { user: { isGM: true } };
});

afterEach(() => {
	delete globalThis.game;
});

describe("moveMythNumber", () => {
	it("trades two Myths' numbers, then moves their notes, Cast, Season records and Timeline rows with them", async () => {
		expect(await moveMythNumber(scene, 2, 5)).toEqual({ from: 2, to: 5 });
		expect(realm.myths.find((candidate) => candidate.id === "t2").number).toBe(5);
		expect(realm.myths.find((candidate) => candidate.id === "t5").number).toBe(2);
		// The Realm first, so nothing is moved for a Myth that didn't move.
		expect(calls[0]).toBe("realm");
		expect(calls.slice(1)).toEqual(expect.arrayContaining([["notes", [{ from: 2, to: 5 }]], ["cast", [{ from: 2, to: 5 }]], ["log", "s1.5.1-5"], ["timeline", "omen:s1.5.1-5:3"]]));
		expect(calls).toHaveLength(5);
	});

	it("moves nothing when the Realm doesn't change", async () => {
		expect(await moveMythNumber(scene, 2, 2)).toBeNull();
		expect(await moveMythNumber(scene, 2, 9)).toBeNull();
		expect(await moveMythNumber(scene, () => undefined, 3)).toBeNull();
		expect(calls).toEqual([]);
	});

	it("moves a Myth on from where the move before left it, when asked twice at once", async () => {
		const down = () => moveMythNumber(scene, (now) => now.myths.find((candidate) => candidate.id === "t3").number, (number) => number + 1);
		expect(await Promise.all([down(), down()])).toEqual([{ from: 3, to: 4 }, { from: 4, to: 5 }]);
		expect(realm.myths.map((candidate) => candidate.id)).toEqual(["t1", "t2", "t4", "t5", "t3", "t6"]);
		// The first move's notes and records are done with before the second starts.
		expect(calls.lastIndexOf("realm")).toBe(5);
	});

	it("renumbers what Undo has kept, so a Myth taken out comes back under a number of its own", async () => {
		realm = { myths: realm.myths.filter((candidate) => candidate.id !== "t3") };
		await moveMythNumber(scene, 5, 3);
		expect(realm.myths.find((candidate) => candidate.id === "t5").number).toBe(3);
		expect(undone.myths.find((candidate) => candidate.id === "t3").number).toBe(5);
		expect(undone.myths.find((candidate) => candidate.id === "t5").number).toBe(3);
	});

	it("is the Referee's alone, and not while a Referee playing alone has the Realm's secrets kept", async () => {
		globalThis.game.user.isGM = false;
		expect(await moveMythNumber(scene, 2, 5)).toBeNull();
		globalThis.game.user.isGM = true;
		kept = true;
		expect(await moveMythNumber(scene, 2, 5)).toBeNull();
		expect(await moveMythNumber({ id: "other" }, 2, 5)).toBeNull();
		expect(calls).toEqual([]);
	});
});

describe("shuffleMythNumbers", () => {
	it("puts every Myth in another order in one write, its notes, Cast and records going with it", async () => {
		const before = realm;
		const trades = await shuffleMythNumbers(scene);
		const numberOf = (id) => realm.myths.find((candidate) => candidate.id === id).number;
		for (const { id, number } of before.myths) expect(numberOf(id)).toBe(numberAfter(number, trades));
		expect(realm.myths.map((candidate) => candidate.number)).toEqual([1, 2, 3, 4, 5, 6]);
		expect(realm.myths.map((candidate) => candidate.id)).not.toEqual(before.myths.map((candidate) => candidate.id));
		expect(calls[0]).toBe("realm");
		expect(calls).toHaveLength(5);
		expect(calls).toEqual(expect.arrayContaining([["notes", trades], ["cast", trades], ["log", `s1.${numberOf("t2")}.1-5`], ["timeline", `omen:s1.${numberOf("t2")}.1-5:3`]]));
		// What Undo has kept is renumbered the same way.
		expect(undone).toEqual(realm);
	});

	it("does nothing with fewer than two Myths, for a player, or while the Realm's secrets are kept", async () => {
		realm = { myths: [myth(3, 1)] };
		expect(await shuffleMythNumbers(scene)).toBeNull();
		realm = { myths: [myth(1, 1), myth(2, 2)] };
		kept = true;
		expect(await shuffleMythNumbers(scene)).toBeNull();
		kept = false;
		globalThis.game.user.isGM = false;
		expect(await shuffleMythNumbers(scene)).toBeNull();
		expect(calls).toEqual([]);
	});
});
