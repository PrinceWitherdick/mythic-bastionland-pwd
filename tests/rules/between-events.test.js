import { describe, expect, it } from "vitest";
import en from "../../languages/en.json" with { type: "json" };
import { BETWEEN_ACTS, betweenActs, canStayMature, cruelVigour, goodVirtue, harrowedGuard, tourneyGuard } from "../../module/rules/between-events.js";
import { D66_RESULTS } from "../../module/rules/blog-tables.js";

/** What each entry of Between the Seasons and Between the Ages leaves behind it. */

const words = en.bastionland.blogTables.between;

describe("what an entry leaves to do", () => {
	it("belongs to an entry the table has, and has a word for its button", () => {
		for (const [table, entries] of Object.entries(BETWEEN_ACTS)) {
			for (const [d66, acts] of Object.entries(entries)) {
				expect(D66_RESULTS).toContain(Number(d66));
				for (const act of acts) {
					const label = act.gift ?? (act.key === "save" ? act.virtue : act.key);
					expect(words.acts[label], `${table} ${d66} ${label}`).toBeTruthy();
					if (act.save) expect(Object.keys(words.saves[act.save])).toEqual(["label", "passed", "failed"]);
					if (act.gift) expect(words.items[act.gift]).toBeTruthy();
				}
			}
		}
	});

	it("leaves nothing for an entry that only tells a story", () => {
		expect(betweenActs("betweenSeasons", 14)).toEqual([]);
		expect(betweenActs("nowhere", 11)).toEqual([]);
	});

	it("keeps to the marks the entries name", () => {
		expect([tourneyGuard(10, 6), tourneyGuard(15, 6), tourneyGuard(20, 6)]).toEqual([16, 18, 20]);
		expect([harrowedGuard(10, 4), harrowedGuard(3, 6)]).toEqual([6, 1]);
		expect([cruelVigour(9, 3), cruelVigour(4, 6), cruelVigour(1, 6)]).toEqual([6, 2, 1]);
		expect(goodVirtue({ value: 5, max: 9 }, 4)).toEqual({ value: 9, max: 13 });
		expect(goodVirtue({ value: 16, max: 16 }, 6)).toEqual({ value: 18, max: 18 });
	});

	it("lets somebody stay Mature only where this very Age made them Old", () => {
		const from = { from: "mature", to: "old", age: 3, virtues: {} };
		expect(canStayMature(from, { age: "old" }, { age: 3 })).toBe(true);
		expect(canStayMature(from, { age: "old" }, { age: 4 })).toBe(false);
		expect(canStayMature({ ...from, from: "young", to: "mature" }, { age: "mature" }, { age: 3 })).toBe(false);
		expect(canStayMature(null, { age: "old" }, { age: 3 })).toBe(false);
	});
});
