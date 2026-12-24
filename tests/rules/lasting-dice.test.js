import { describe, expect, it } from "vitest";
import { lastingOf, withLasting, withoutLasting, withoutSpent } from "../../module/rules/lasting-dice.js";

describe("lasting dice", () => {
	it("keeps only real dice from what's stored", () => {
		expect(lastingOf([{ faces: 8, label: "Fury" }, { faces: 7, label: "Odd" }, { faces: "12" }, null])).toEqual([
			{ faces: 8, label: "Fury" },
			{ faces: 12, label: "" }
		]);
		expect(lastingOf(undefined)).toEqual([]);
	});

	it("adds dice on, so a die that grows with each blow is kept again", () => {
		const once = withLasting([], [{ faces: 8, label: "Bonus" }]);
		expect(withLasting(once, [{ faces: 8, label: "Bonus" }])).toEqual([{ faces: 8, label: "Bonus" }, { faces: 8, label: "Bonus" }]);
	});

	it("drops one by its place", () => {
		expect(withoutLasting([{ faces: 6, label: "A" }, { faces: 10, label: "B" }], 0)).toEqual([{ faces: 10, label: "B" }]);
	});

	it("keeps a die that's theirs for one blow marked so, and drops it once a blow has had it", () => {
		const grudge = { faces: 12, label: "Grudge", against: "Actor.foe", againstName: "Foe", once: true };
		const kept = withLasting([{ faces: 12, label: "Grudge" }, { faces: 8, label: "Fury" }], [grudge, grudge]);
		expect(kept.map((die) => Boolean(die.once))).toEqual([false, false, true, true]);
		// One blow spends one of two alike, and leaves a lasting die of the same name alone.
		expect(withoutSpent(kept, [grudge])).toEqual([{ faces: 12, label: "Grudge" }, { faces: 8, label: "Fury" }, grudge]);
		expect(withoutSpent(kept, [{ faces: 6, label: "Never kept", once: true }])).toEqual(kept);
	});
});
