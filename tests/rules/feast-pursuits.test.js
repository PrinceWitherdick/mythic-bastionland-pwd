import { describe, expect, it } from "vitest";
import { FEAST_PURSUITS, FEAST_RESULTS, MIRTH_LOSS, feastOutcome } from "../../module/rules/feast-pursuits.js";

describe("Feast Pursuits", () => {
	it("are Mirth, Whispers and Charm, each read as the Referee's tables are", () => {
		expect(FEAST_PURSUITS).toEqual(["mirth", "whispers", "charm"]);
		for (const pursuit of FEAST_PURSUITS) {
			expect([1, 2, 3, 4, 5, 6].map((d6) => feastOutcome(pursuit, d6).result)).toEqual(["worst", "middling", "middling", "best", "best", "best"]);
		}
		expect(FEAST_RESULTS).toEqual(["worst", "middling", "best"]);
	});

	it("cost a d12 from each Virtue only where Mirth goes its worst", () => {
		expect(feastOutcome("mirth", 1).losses).toEqual([{ virtue: "vig", dice: MIRTH_LOSS }, { virtue: "cla", dice: MIRTH_LOSS }, { virtue: "spi", dice: MIRTH_LOSS }]);
		expect(MIRTH_LOSS).toBe("1d12");
		for (const [pursuit, d6] of [["mirth", 2], ["mirth", 6], ["whispers", 1], ["charm", 1]]) expect(feastOutcome(pursuit, d6).losses).toEqual([]);
	});

	it("read nothing for a pursuit that isn't one, and no d6 that isn't a d6", () => {
		expect(feastOutcome("pilgrimage", 3)).toBeNull();
		expect(() => feastOutcome("mirth", 0)).toThrow(RangeError);
	});
});
