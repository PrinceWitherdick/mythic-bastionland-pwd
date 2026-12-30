import { beforeEach, describe, expect, it, vi } from "vitest";

/** The Knights the Referee wrote, the world's Knights, and whether two may be the same one. */
let written;
let rows;
let duplicates;

vi.mock("../../module/actions/own-knights.js", () => ({ ownKnightIndexEntries: () => ({ knights: written, seers: [] }) }));
vi.mock("../../module/actions/knights.js", () => ({ allowsDuplicateKnights: (actor) => duplicates || actor?.practice === true, knightRows: () => rows }));
vi.mock("../../module/book-art/art-index.js", () => ({
	findByRoll: (list, roll) => list?.find((entry) => entry.roll === roll) ?? null,
	loadArtIndex: async () => null
}));

const { knightEntries, takenEntries } = await import("../../module/actions/knight-index.js");
const { presetOptions } = await import("../../module/rules/unchosen-knight.js");

// Out of book order, as nothing promises how a file lists them.
const index = { knights: [{ roll: "1-02", name: "The Bell Knight" }, { roll: "1-01", name: "The Lantern Knight" }] };
/** The list a Referee sets a blank Knight from, as the sheet puts it together. */
const listed = (from, exceptId) => {
	const entries = knightEntries(from);
	return presetOptions({ ...entries, taken: takenEntries(entries, exceptId) });
};
const labels = (list) => list.map(({ label }) => label);

beforeEach(() => {
	written = [{ own: "abc", roll: null, name: "Wyrmslayer" }, { own: "def", roll: null, name: "Bell" }];
	rows = [{ id: "a", name: "Dame Brin", knightType: "Bell" }, { id: "b", name: "Sir Aled", knightType: "Wyrmslayer" }];
	duplicates = false;
	globalThis.game = { actors: new Map([["p", { practice: true }]]) };
});

describe("the Knights a blank Knight can be set to be", () => {
	it("are the book's in book order, then the written ones sharing no book Knight's name", () => {
		const options = listed(index, "b");
		expect(labels(options.book)).toEqual(["1-1 The Lantern Knight", "1-2 The Bell Knight (Dame Brin)"]);
		// Never in the way of the Knight they're listed for.
		expect(labels(options.own)).toEqual(["Wyrmslayer"]);
	});

	it("are only the written ones before the rulebook is imported", () => {
		const options = listed(null);
		expect(options.book).toEqual([]);
		expect(labels(options.own)).toEqual(["Wyrmslayer (Sir Aled)", "Bell (Dame Brin)"]);
	});

	it("are all free where the Referee lets two characters be the same Knight", () => {
		duplicates = true;
		expect(takenEntries(knightEntries(index)).size).toBe(0);
	});

	it("are all free to a practice Knight, whoever the Company already are", () => {
		expect(takenEntries(knightEntries(index), "p").size).toBe(0);
		expect(takenEntries(knightEntries(index), "c").size).toBe(2);
	});
});
