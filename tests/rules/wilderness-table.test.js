import { describe, expect, it } from "vitest";
import {
	BOOK_TABLE,
	highestOn,
	isBookTables,
	landmarkTop,
	lowestOn,
	nextWildernessRow,
	normaliseWildernessTables,
	settlesWithoutTwice,
	wildernessFormula,
	wildernessRow,
	wildernessRowsAsRead,
	wildernessTableFor,
	wildernessTableNotes
} from "../../module/rules/wilderness-table.js";
import { situationResult } from "../../module/rules/wilderness.js";

const row = (from, to, brings, when = "any") => ({ from, to, brings, when, text: "", draw: "" });
const table = (more = {}) => ({ die: 12, rolls: "once", terrain: [], seasons: [], rows: [], ...more });

describe("the world's Wilderness Roll tables", () => {
	it("are the book's where nothing is stored, or it can't be read", () => {
		for (const raw of [undefined, null, {}, { main: 3 }, "x"]) expect(isBookTables(normaliseWildernessTables(raw))).toBe(true);
	});

	it("aren't the book's once anything is changed, or another is added", () => {
		expect(isBookTables(normaliseWildernessTables({ main: { ...BOOK_TABLE, die: 8 } }))).toBe(false);
		expect(isBookTables(normaliseWildernessTables({ main: BOOK_TABLE, others: [BOOK_TABLE] }))).toBe(false);
	});

	it("keep a main table its Referee has emptied, which is all clear", () => {
		const { main } = normaliseWildernessTables({ main: table() });
		expect(main.rows).toEqual([]);
		expect(wildernessRow(main, 1, "travel")).toBeNull();
	});

	it("put right what they can't use", () => {
		const { main, others } = normaliseWildernessTables({
			main: { die: "20", rolls: "thrice", terrain: ["forest"], rows: [{ from: "9", to: "4", brings: "dragons", when: "asleep" }] },
			others: [{ die: 7, terrain: ["moon", "bog"], seasons: "winter", rows: null }]
		});
		expect(main).toEqual({ die: 20, rolls: "once", terrain: [], seasons: [], rows: [row(4, 9, "allClear")] });
		expect(others[0]).toEqual({ die: 6, rolls: "once", terrain: ["bog"], seasons: [], rows: [] });
	});
});

describe("which table is rolled on", () => {
	const main = table();
	const forest = table({ terrain: ["forest", "glade"] });
	const winter = table({ seasons: ["winter"] });
	const winterForest = table({ terrain: ["forest"], seasons: ["winter"] });
	const nowhere = table({ die: 20 });
	const tables = { main, others: [nowhere, forest, winter, winterForest] };
	const at = (terrain, season) => wildernessTableFor(tables, { terrain, season });

	it("is the one for the terrain or the Season, both before either", () => {
		expect(at("glade", "spring")).toBe(forest);
		expect(at("bog", "winter")).toBe(winter);
		expect(at("forest", "winter")).toBe(winterForest);
	});

	it("is the first listed of those that fit as well as each other", () => {
		expect(at("glade", "winter")).toBe(forest);
	});

	it("is the main one elsewhere, never one that names no place", () => {
		expect(at("bog", "spring")).toBe(main);
		expect(at(null, "spring")).toBe(main);
	});
});

describe("how a table is rolled", () => {
	it("rolls its die once, or twice in the way it says", () => {
		expect(["once", "both", "high", "low", "sum"].map((rolls) => wildernessFormula({ die: 8, rolls }))).toEqual(["1d8", "1d8", "2d8kh", "2d8kl", "2d8"]);
		expect([lowestOn({ die: 8, rolls: "sum" }), highestOn({ die: 8, rolls: "sum" })]).toEqual([2, 16]);
		expect([lowestOn({ die: 8, rolls: "high" }), highestOn({ die: 8, rolls: "high" })]).toEqual([1, 8]);
	});

	it("takes the first row that counts for how the Phase was spent", () => {
		const both = table({ rows: [row(4, 6, "landmark", "travel"), row(4, 6, "words", "camp")] });
		expect(wildernessRow(both, 5, "travel").brings).toBe("landmark");
		expect(wildernessRow(both, 5, "camp").brings).toBe("words");
		expect(wildernessRow(both, 7, "camp")).toBeNull();
	});

	it("finds a Pond only on the top of what brings the Landmark, as the book's 6 is of its 4-6", () => {
		const situation = { landmark: { type: "pond" }, bearing: [] };
		const all = table({ rows: [row(1, 12, "landmark")] });
		expect(situationResult(6, "travel", situation, null, all)).toBe("allClear");
		expect(situationResult(12, "travel", situation, null, all)).toBe("landmark");
		// The Landmark on 7-9 of a d12: a Pond on the 9, the 12 bringing something else.
		const band = table({ rows: [row(7, 9, "landmark"), row(10, 12, "allClear")] });
		expect(situationResult(9, "travel", situation, null, band)).toBe("landmark");
		expect(situationResult(8, "travel", situation, null, band)).toBe("allClear");
		expect(situationResult(12, "travel", situation, null, band)).toBe("allClear");
		// By the book, still on a 6.
		expect(situationResult(6, "travel", situation)).toBe("landmark");
		expect(situationResult(5, "travel", situation)).toBe("allClear");
	});

	it("knows the result the Landmark tops out on, however the Phase was spent", () => {
		expect(landmarkTop(BOOK_TABLE, "travel")).toBe(6);
		expect(landmarkTop(BOOK_TABLE, "camp")).toBeNull();
		const split = table({ rows: [row(5, 8, "landmark", "camp"), row(9, 10, "landmark", "travel"), row(11, 12, "words")] });
		expect([landmarkTop(split, "travel"), landmarkTop(split, "camp")]).toEqual([10, 8]);
		// An earlier row covering the same result comes first, so the Landmark isn't brought there.
		const hidden = table({ rows: [row(12, 12, "words"), row(8, 12, "landmark")] });
		expect(landmarkTop(hidden, "travel")).toBe(11);
		// Added together, the top can be past the die.
		expect(landmarkTop(table({ die: 6, rolls: "sum", rows: [row(10, 12, "landmark")] }), "travel")).toBe(12);
		expect(landmarkTop(table({ rows: [row(1, 12, "words")] }), "travel")).toBeNull();
	});
});

describe("what a Referee is told of a table", () => {
	it("finds nothing amiss with the book's", () => {
		expect(wildernessTableNotes(BOOK_TABLE)).toEqual({ clear: [], doubled: [], beyond: [] });
	});

	it("names the results on no row, on two, and past the dice", () => {
		const rows = [row(1, 3, "randomOmen"), row(3, 4, "nearestOmen"), row(6, 6, "landmark"), row(13, 14, "words")];
		expect(wildernessTableNotes(table({ rows }))).toEqual({ clear: ["5", "7–12"], doubled: ["3"], beyond: ["13–14"] });
		// A row only partly past the die names just the numbers it can't reach.
		expect(wildernessTableNotes({ ...BOOK_TABLE, die: 4 }).beyond).toEqual(["5–6"]);
		expect(wildernessTableNotes({ ...BOOK_TABLE, die: 4, rolls: "sum" }).beyond).toEqual(["1"]);
	});

	it("lets two rows share a result where one is for travelling and one for camping", () => {
		expect(wildernessTableNotes(table({ die: 4, rows: [row(1, 4, "landmark", "travel"), row(1, 4, "words", "camp")] })).doubled).toEqual([]);
	});

	it("shows each row by the results a roll reads it for, the first in the list taking what two share", () => {
		const bands = (rows, more) => wildernessRowsAsRead(table({ rows, ...more })).map(({ row: { brings }, bands }) => `${bands.join(", ")} ${brings}`);
		expect(bands([row(3, 6, "landmark"), row(1, 4, "words")])).toEqual(["1–2 words", "3–6 landmark"]);
		expect(bands([row(3, 4, "landmark"), row(1, 6, "words")])).toEqual(["1–2, 5–6 words", "3–4 landmark"]);
		// Wholly taken, or beyond the dice: not there at all.
		expect(bands([row(1, 6, "landmark"), row(2, 3, "words"), row(13, 14, "allClear")])).toEqual(["1–6 landmark"]);
		expect(bands([row(1, 6, "landmark")], { die: 4 })).toEqual(["1–4 landmark"]);
		// A row for travelling doesn't take a camp's results from one below it.
		expect(bands([row(1, 4, "landmark", "travel"), row(1, 4, "words")])).toEqual(["1–4 landmark", "1–4 words"]);
		expect(bands([row(1, 4, "landmark"), row(1, 4, "words", "camp")])).toEqual(["1–4 landmark"]);
	});

	it("adds the next row on the first result with none", () => {
		expect(nextWildernessRow(table({ rows: [row(1, 3, "randomOmen"), row(5, 6, "landmark")] }))).toMatchObject({ from: 4, to: 4 });
		expect(nextWildernessRow({ ...BOOK_TABLE })).toMatchObject({ from: 6, to: 6 });
	});

	it("knows a table whose dice come to nothing but rolling twice more, for that Phase", () => {
		expect(settlesWithoutTwice(table({ rows: [row(1, 12, "twice")] }), "travel")).toBe(false);
		expect(settlesWithoutTwice(table({ rows: [row(1, 11, "twice")] }), "travel")).toBe(true);
		const campOnly = table({ rows: [row(1, 12, "twice", "camp"), row(1, 12, "landmark")] });
		expect(settlesWithoutTwice(campOnly, "camp")).toBe(false);
		expect(settlesWithoutTwice(campOnly, "travel")).toBe(true);
	});
});
