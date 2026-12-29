import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normaliseHexLore, setMood, forgetRecord, loreAt, emptyLore, setNote } from "../../module/rules/hex-lore.js";

const court = { id: "realm" };
const hex = (col, row) => ({ col, row });
let holdingAt = "2,2";
let company = hex(2, 2);

vi.mock("../../module/actions/realm.js", () => ({ getRealm: (scene) => (scene === court ? { realm: {} } : null), sceneGeometry: () => ({}) }));
vi.mock("../../module/rules/realm.js", () => ({ featureAt: (_realm, at) => ({ holding: `${at.col},${at.row}` === holdingAt ? { id: "h1" } : null }) }));
vi.mock("../../module/actions/hex-lore.js", () => ({ keepHexMood: vi.fn(async () => true) }));
vi.mock("../../module/actions/referee-rolls.js", () => ({ rollRefereeTable: vi.fn(async () => ({ d6: 1, result: "woe", side: null })) }));
vi.mock("../../module/actions/wilderness.js", () => ({ findCompany: vi.fn(() => ({ hex: company, split: false })) }));

const { rollCompanyMood, rollLocalMood } = await import("../../module/actions/local-mood.js");
const { keepHexMood } = await import("../../module/actions/hex-lore.js");
const { rollRefereeTable } = await import("../../module/actions/referee-rolls.js");

beforeEach(() => {
	globalThis.game = { user: { isGM: true } };
	company = hex(2, 2);
});

afterEach(() => {
	delete globalThis.game;
	vi.clearAllMocks();
});

describe("a Holding's Local Mood (p18)", () => {
	it("is kept in the Holding's hex as it's rolled", async () => {
		await expect(rollLocalMood(court, hex(2, 2))).resolves.toMatchObject({ result: "woe" });
		expect(rollRefereeTable).toHaveBeenCalledWith("mood");
		expect(keepHexMood).toHaveBeenCalledWith(court, hex(2, 2), expect.objectContaining({ result: "woe", d6: 1 }));
	});

	it("is only rolled where no Holding stands, or no hex is known", async () => {
		await rollLocalMood(court, hex(5, 5));
		await rollLocalMood(court, null);
		await rollLocalMood(null, hex(2, 2));
		expect(rollRefereeTable).toHaveBeenCalledTimes(3);
		expect(keepHexMood).not.toHaveBeenCalled();
	});

	it("is kept where the Company stands when rolled from the rules beside the map", async () => {
		await rollCompanyMood(court);
		expect(keepHexMood).toHaveBeenCalledWith(court, hex(2, 2), expect.anything());
		vi.clearAllMocks();
		company = null;
		await rollCompanyMood(court);
		await rollCompanyMood({ id: "battle" });
		expect(rollRefereeTable).toHaveBeenCalledTimes(2);
		expect(keepHexMood).not.toHaveBeenCalled();
	});
});

describe("the mood a hex keeps", () => {
	const when = { age: 1, season: "spring", day: 3, phase: "morning" };
	const mood = { result: "decline", d6: 2, when };

	it("takes the last one's place, beside whatever else is kept there", () => {
		const first = setMood(setNote(emptyLore(), hex(1, 1), "A mill"), hex(1, 1), { result: "woe", d6: 1, when });
		const lore = setMood(first, hex(1, 1), mood);
		expect(loreAt(lore, hex(1, 1))).toEqual({ note: "A mill", sparks: [], mood });
		// Read back whole from the Scene, and kept with nothing else there.
		expect(loreAt(normaliseHexLore({ hexes: { "1,1": { mood } } }), hex(1, 1))).toEqual({ note: "", sparks: [], mood });
	});

	it("is nothing the table doesn't give", () => {
		const lore = emptyLore();
		expect(setMood(lore, hex(1, 1), { result: "merry", d6: 9 })).toBe(lore);
		expect(normaliseHexLore({ hexes: { "1,1": { mood: { result: "merry" } } } }).hexes).toEqual({});
	});

	it("goes with the rest of the hex, or alone, and stays when only others go", () => {
		const lore = setMood(setNote(emptyLore(), hex(1, 1), "A mill"), hex(1, 1), mood);
		expect(forgetRecord(lore, hex(1, 1)).hexes).toEqual({});
		expect(loreAt(forgetRecord(lore, hex(1, 1), { note: false, secret: false, sparks: false }), hex(1, 1))).toEqual({ note: "A mill", sparks: [] });
		expect(loreAt(forgetRecord(lore, hex(1, 1), { mood: false }), hex(1, 1))).toEqual({ note: "", sparks: [], mood });
	});
});
