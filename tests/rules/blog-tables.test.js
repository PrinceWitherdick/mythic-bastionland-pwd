import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { D66_RESULTS, D66_TABLES, SQUIRE_DETAIL_ENTRIES, SQUIRE_DETAIL_SETS, d66, squireDetail } from "../../module/rules/blog-tables.js";

/**
 * The long tables from the author's blog: how each is read, that every result
 * has its words, and what a Squire's entries put on their sheet.
 */

const words = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "languages", "en.json"), "utf8")).bastionland.blogTables;

describe("a d66", () => {
	it("reads the first die as the tens, for thirty-six results in order", () => {
		expect(D66_RESULTS).toHaveLength(36);
		expect([D66_RESULTS[0], D66_RESULTS[5], D66_RESULTS[6], D66_RESULTS.at(-1)]).toEqual([11, 16, 21, 66]);
		expect([d66(3, 4), d66(6, 1)]).toEqual([34, 61]);
		expect(() => d66(0, 3)).toThrow(RangeError);
		expect(() => d66(2, 7)).toThrow(RangeError);
	});

	it("has words for every result of every table", () => {
		for (const table of D66_TABLES) {
			expect(Object.keys(words[table].entries).map(Number)).toEqual(D66_RESULTS);
			for (const result of D66_RESULTS) expect(words[table].entries[result].length).toBeGreaterThan(5);
			expect([words[table].name, words[table].detail]).toEqual([expect.any(String), expect.any(String)]);
		}
	});
});

describe("something more about a new Squire", () => {
	it("has six kinds of twelve, each with its words", () => {
		for (let set = 1; set <= SQUIRE_DETAIL_SETS; set++) {
			expect(words.squire.sets[set].title).toEqual(expect.any(String));
			expect(Object.keys(words.squire.sets[set].entries).map(Number)).toEqual(Array.from({ length: SQUIRE_DETAIL_ENTRIES }, (_entry, index) => index + 1));
		}
		expect(() => squireDetail(7, 1)).toThrow(RangeError);
		expect(() => squireDetail(1, 13)).toThrow(RangeError);
	});

	it("puts on their sheet what a sheet can hold: armour, a crossbow, a Remedy, a Virtue, a Feat, a trample", () => {
		expect(squireDetail(1, 1).item).toEqual({ type: "armour", system: { kind: "helm", armour: 1 } });
		expect(squireDetail(1, 4).item.system.kind).toBe("shield");
		expect(squireDetail(1, 7).item).toEqual({ type: "weapon", system: { damage: "2d8", slow: true, ranged: true } });
		expect([10, 11, 12].map((entry) => squireDetail(1, entry).item.system.remedy)).toEqual(["vig", "cla", "spi"]);
		expect([2, 3, 4].map((entry) => squireDetail(5, entry).virtue)).toEqual([{ key: "vig", to: 12 }, { key: "cla", to: 12 }, { key: "spi", to: 12 }]);
		expect([5, 6, 7].map((entry) => squireDetail(5, entry).feat)).toEqual(["smite", "focus", "deny"]);
		expect(squireDetail(4, 6).ponyTrample).toBe("d6");
		// Every thing carried has a name of its own.
		for (let entry = 1; entry <= SQUIRE_DETAIL_ENTRIES; entry++) {
			if (squireDetail(1, entry).item) expect(words.squire.items[`1-${entry}`]).toEqual(expect.any(String));
		}
	});

	it("only tells the rest", () => {
		for (const [set, entry] of [[1, 2], [2, 5], [3, 9], [4, 4], [5, 1], [6, 3]]) {
			expect(squireDetail(set, entry)).toEqual({ set, entry, item: null, virtue: null, feat: null, ponyTrample: null, spares: null, beast: null, kin: null, scarDie: null });
		}
	});

	it("gives a hardship they're spared, a beast by its numbers, kin, or a Scar", () => {
		expect([squireDetail(3, 10).spares, squireDetail(3, 11).spares]).toEqual(["winter", "night"]);
		expect(squireDetail(4, 1).beast).toEqual({ key: "hound", stats: { vig: 5, cla: 7, spi: 6, guard: 4 }, attack: "d6" });
		expect(squireDetail(4, 5).beast).toEqual({ key: "kestrel", stats: { vig: 4, cla: 15, spi: 5, guard: 3 }, attack: "d4" });
		expect([squireDetail(4, 3).kin, squireDetail(4, 7).kin, squireDetail(5, 12).scarDie]).toEqual(["parent", "sibling", 12]);
	});
});
