import { describe, expect, it } from "vitest";
import { tableUnrolled } from "../../module/rules/knight-tables.js";
import { knightToDo } from "../../module/rules/knight-todo.js";

// Names and text here are invented so no book text lives in the repository.

const table = (rolls = [0, 0]) => ({
	knight: "Sack",
	page: 40,
	name: "What Is in the Sack?",
	columns: ["Found on", "Smells of"],
	rows: [1, 2, 3, 4, 5, 6].map((row) => [`Found ${row}`, `Smell ${row}`]),
	rolls
});

const made = { abilities: 1, passions: 1 };

describe("tableUnrolled", () => {
	it("names every column of a table no one has rolled on, and none of one rolled whole", () => {
		expect(tableUnrolled(table())).toEqual(["Found on", "Smells of"]);
		expect(tableUnrolled(table([3, 6]))).toEqual([]);
	});

	it("names the column left when only one was rolled or taken", () => {
		expect(tableUnrolled(table([2, 0]))).toEqual(["Smells of"]);
		expect(tableUnrolled(table([0, 5]))).toEqual(["Found on"]);
	});

	it("counts a table whose rolls were never written as not rolled", () => {
		const { rolls: _none, ...bare } = table();
		expect(tableUnrolled(bare)).toEqual(["Found on", "Smells of"]);
	});

	it("has nothing to roll where the Knight holds no table", () => {
		expect(tableUnrolled(null)).toEqual([]);
		expect(tableUnrolled({ name: "", columns: [], rows: [], rolls: [] })).toEqual([]);
	});
});

describe("knightToDo", () => {
	it("leaves a Knight fresh from the chooser one thing: the roll on their page's table", () => {
		expect(knightToDo({ knightType: "Sack", bookTable: table() }, made)).toEqual([
			{ key: "table", action: "openKnightTable", name: "What Is in the Sack?", columns: ["Found on", "Smells of"] }
		]);
	});

	it("keeps the table on the list until every column is rolled, saying which are left", () => {
		const [step] = knightToDo({ knightType: "Sack", bookTable: table([4, 0]) }, made);
		expect(step).toMatchObject({ key: "table", columns: ["Smells of"] });
		expect(knightToDo({ knightType: "Sack", bookTable: table([4, 1]) }, made)).toEqual([]);
	});

	it("asks nothing about a table the Knight doesn't hold, as before the book is imported", () => {
		expect(knightToDo({ knightType: "Sack", bookTable: null }, made)).toEqual([]);
		expect(knightToDo({ knightType: "Sack", bookTable: { name: "", columns: [], rows: [], rolls: [] } }, made)).toEqual([]);
	});

	it("asks only who they are of a Knight known as none, since choosing brings the rest", () => {
		expect(knightToDo({ knightType: "", bookTable: table() })).toEqual([{ key: "knight", action: "chooseKnight" }]);
		expect(knightToDo({ knightType: "  " }, made)).toEqual([{ key: "knight", action: "chooseKnight" }]);
		expect(knightToDo()).toEqual([{ key: "knight", action: "chooseKnight" }]);
	});

	it("sends a Squire just Knighted to choose the Knight they became, keeping what they have", () => {
		expect(knightToDo({ knightType: "" }, { knighting: true })).toEqual([{ key: "knighted", action: "chooseKnighted" }]);
		// Written in by hand meanwhile, they're asked for what a Knight has like any other.
		expect(knightToDo({ knightType: "Sack" }, { ...made, knighting: true })).toEqual([]);
	});

	it("asks a Knight filled in by hand for the Ability and Passion they lack, before the table", () => {
		expect(knightToDo({ knightType: "Sack", bookTable: table() }).map((step) => step.key)).toEqual(["ability", "passion", "table"]);
		expect(knightToDo({ knightType: "Sack" }, { abilities: 1 })).toEqual([{ key: "passion", action: "createItem", type: "passion" }]);
		expect(knightToDo({ knightType: "Sack" }, { passions: 1 })).toEqual([{ key: "ability", action: "createItem", type: "ability" }]);
	});

	it("asks nothing of a Squire, who is no Knight yet", () => {
		expect(knightToDo({ isSquire: true, knightType: "", bookTable: table() })).toEqual([]);
	});
});
