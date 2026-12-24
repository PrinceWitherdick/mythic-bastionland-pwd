import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BURDENS, COSTLY_ACTIONS, GRIND_LOSS, LANDMARK_TOLLS, costlyFails, grindCalled } from "../../module/rules/knightly-grind.js";
import {
	GOLD_RANKS, GRAND_COMPANY_KINDS, RAIDER_CREW, RAIDER_KIT, RAIDER_LISTS, RAIDER_LIST_KEYS, RAIDER_SHIP, SEA_WOLF,
	goldStanding, grandCompanyDraw, nextGoldStanding, raiderChoices, raiderGallops, raiderKnowsFeat, raiderMade
} from "../../module/rules/raiders.js";
import { RANKS } from "../../module/rules/glory.js";
import { GAMBLE_RESULTS, STRANGE_ORDERS, STRANGE_ORDER_KEYS, gambleResult, strangeAttackFeat, strangeBar, strangeFeat, strangeOathLines, strangeOrderIn } from "../../module/rules/strange-knights.js";
import { VIRTUES } from "../../module/rules/virtues.js";

/**
 * The three variants from the author's blog that he calls untested: the
 * Knightly Grind, Strange Knights and Raider Mode. Each has its words in the
 * language file, checked here so no key is left without them.
 */

const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8")).bastionland;
const said = (path) => path.split(".").reduce((node, part) => node?.[part], lang);

describe("the Knightly Grind", () => {
	it("costs a d6 from one Virtue, whichever part of it is called on", () => {
		expect(GRIND_LOSS).toBe("1d6");
		expect(BURDENS.map(({ key, virtue }) => [key, virtue])).toEqual([["sorrow", "spi"], ["ache", "vig"], ["dread", "cla"]]);
		expect(LANDMARK_TOLLS.map(({ key, virtue }) => [key, virtue])).toEqual([["curse", "cla"], ["ruin", "spi"]]);
		expect(COSTLY_ACTIONS.map(({ key, virtue }) => [key, virtue])).toEqual([["exert", "vig"], ["commune", "cla"], ["rally", "spi"]]);
	});

	it("tells a Burden from a Landmark's toll, and knows neither by another name", () => {
		expect(grindCalled("ache")).toEqual({ key: "ache", virtue: "vig", kind: "burden" });
		expect(grindCalled("ruin")).toEqual({ key: "ruin", virtue: "spi", kind: "toll" });
		expect(grindCalled("exert")).toBeNull();
	});

	it("has a costly action fail where its cost empties the Virtue", () => {
		expect([costlyFails(0), costlyFails(1), costlyFails(-2)]).toEqual([true, false, true]);
	});

	it("has words for every Burden, toll and costly action", () => {
		for (const { key } of BURDENS) expect(said(`knightlyGrind.burdens.${key}.name`)).toEqual(expect.any(String));
		for (const { key } of LANDMARK_TOLLS) expect(said(`knightlyGrind.tolls.${key}.detail`)).toContain("{virtue}");
		for (const { key } of COSTLY_ACTIONS) expect([said(`knightlyGrind.costly.kinds.${key}.detail`), said(`knightlyGrind.costly.kinds.${key}.done`)]).toEqual([expect.any(String), expect.any(String)]);
	});
});

describe("a Raider's Gold, ship and Company", () => {
	it("gives a standing by their Gold, and says what the next one needs", () => {
		expect([0, 2, 3, 8, 9, 30].map(goldStanding)).toEqual(["worm", "worm", "crow", "wolf", "bear", "hawk"]);
		expect(nextGoldStanding(4)).toEqual({ key: "wolf", needed: 2 });
		expect(nextGoldStanding(12)).toBeNull();
		for (const { key } of GOLD_RANKS) expect(said(`raiders.gold.worth.${key}`)).toEqual(expect.any(String));
	});

	it("has only a Raider raised on the road Gallop as a steed", () => {
		expect([raiderGallops({ childhood: "travel" }), raiderGallops({ childhood: "toil" }), raiderGallops(undefined)]).toEqual([true, false, false]);
	});

	it("puts a Sea Wolf's Gold at the mark that makes one, over a ship and crew with the post's numbers", () => {
		expect(SEA_WOLF).toEqual({ virtues: "1d12 + 6", guard: "2d6", gold: 6 });
		expect(RAIDER_SHIP).toEqual({ guard: 7, armour: 1 });
		expect(RAIDER_CREW).toEqual({ vig: 13, cla: 10, spi: 10, guard: 4 });
	});

	it("draws a Grand Company's lots with each kind somebody's, from three of each", () => {
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let players = 3; players <= 9; players++) {
			const drawn = grandCompanyDraw(players, random);
			expect(drawn).toHaveLength(players);
			for (const kind of GRAND_COMPANY_KINDS) {
				const count = drawn.filter((each) => each === kind).length;
				expect(count).toBeGreaterThanOrEqual(1);
				expect(count).toBeLessThanOrEqual(3);
			}
		}
		// Too few for one of each: nobody draws the same lot. More than nine: the lots are made again.
		expect(new Set(grandCompanyDraw(2, random)).size).toBe(2);
		expect(grandCompanyDraw(12, random)).toHaveLength(12);
		expect(grandCompanyDraw(0, random)).toEqual([]);
	});
});

describe("a Raider's Gold, ship and Company", () => {
	it("gives a standing by their Gold, and says what the next one needs", () => {
		expect([0, 2, 3, 8, 9, 30].map(goldStanding)).toEqual(["worm", "worm", "crow", "wolf", "bear", "hawk"]);
		expect(nextGoldStanding(4)).toEqual({ key: "wolf", needed: 2 });
		expect(nextGoldStanding(12)).toBeNull();
		for (const { key } of GOLD_RANKS) expect(said(`raiders.gold.worth.${key}`)).toEqual(expect.any(String));
	});

	it("has only a Raider raised on the road Gallop as a steed", () => {
		expect([raiderGallops({ childhood: "travel" }), raiderGallops({ childhood: "toil" }), raiderGallops(undefined)]).toEqual([true, false, false]);
	});

	it("puts a Sea Wolf's Gold at the mark that makes one, over a ship and crew with the post's numbers", () => {
		expect(SEA_WOLF).toEqual({ virtues: "1d12 + 6", guard: "2d6", gold: 6 });
		expect(RAIDER_SHIP).toEqual({ guard: 7, armour: 1 });
		expect(RAIDER_CREW).toEqual({ vig: 13, cla: 10, spi: 10, guard: 4 });
	});

	it("draws a Grand Company's lots with each kind somebody's, from three of each", () => {
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let players = 3; players <= 9; players++) {
			const drawn = grandCompanyDraw(players, random);
			expect(drawn).toHaveLength(players);
			for (const kind of GRAND_COMPANY_KINDS) {
				const count = drawn.filter((each) => each === kind).length;
				expect(count).toBeGreaterThanOrEqual(1);
				expect(count).toBeLessThanOrEqual(3);
			}
		}
		// Too few for one of each: nobody draws the same lot. More than nine: the lots are made again.
		expect(new Set(grandCompanyDraw(2, random)).size).toBe(2);
		expect(grandCompanyDraw(12, random)).toHaveLength(12);
		expect(grandCompanyDraw(0, random)).toEqual([]);
	});
});

describe("a Raider's Gold, ship and Company", () => {
	it("gives a standing by their Gold, and says what the next one needs", () => {
		expect([0, 2, 3, 8, 9, 30].map(goldStanding)).toEqual(["worm", "worm", "crow", "wolf", "bear", "hawk"]);
		expect(nextGoldStanding(4)).toEqual({ key: "wolf", needed: 2 });
		expect(nextGoldStanding(12)).toBeNull();
		for (const { key } of GOLD_RANKS) expect(said(`raiders.gold.worth.${key}`)).toEqual(expect.any(String));
	});

	it("has only a Raider raised on the road Gallop as a steed", () => {
		expect([raiderGallops({ childhood: "travel" }), raiderGallops({ childhood: "toil" }), raiderGallops(undefined)]).toEqual([true, false, false]);
	});

	it("puts a Sea Wolf's Gold at the mark that makes one, over a ship and crew with the post's numbers", () => {
		expect(SEA_WOLF).toEqual({ virtues: "1d12 + 6", guard: "2d6", gold: 6 });
		expect(RAIDER_SHIP).toEqual({ guard: 7, armour: 1 });
		expect(RAIDER_CREW).toEqual({ vig: 13, cla: 10, spi: 10, guard: 4 });
	});

	it("draws a Grand Company's lots with each kind somebody's, from three of each", () => {
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		for (let players = 3; players <= 9; players++) {
			const drawn = grandCompanyDraw(players, random);
			expect(drawn).toHaveLength(players);
			for (const kind of GRAND_COMPANY_KINDS) {
				const count = drawn.filter((each) => each === kind).length;
				expect(count).toBeGreaterThanOrEqual(1);
				expect(count).toBeLessThanOrEqual(3);
			}
		}
		// Too few for one of each: nobody draws the same lot. More than nine: the lots are made again.
		expect(new Set(grandCompanyDraw(2, random)).size).toBe(2);
		expect(grandCompanyDraw(12, random)).toHaveLength(12);
		expect(grandCompanyDraw(0, random)).toEqual([]);
	});
});

describe("Strange Knights", () => {
	it("are of three realms, each with three Feats paid for in its own way, one from each Virtue", () => {
		expect(STRANGE_ORDER_KEYS).toEqual(["fens", "isles", "tundra"]);
		expect(STRANGE_ORDER_KEYS.map((key) => STRANGE_ORDERS[key].cost)).toEqual(["loss", "fatigue", "gamble"]);
		for (const key of STRANGE_ORDER_KEYS) expect(STRANGE_ORDERS[key].feats.map(({ virtue }) => virtue)).toEqual(VIRTUES);
	});

	it("bar every Feat to the Fatigued, and a Fens Feat to its own condition", () => {
		const hate = strangeFeat("fens", "hate");
		expect(strangeBar(hate, {})).toBeNull();
		expect(strangeBar(hate, { impaired: true })).toBe("impaired");
		expect(strangeBar(hate, { exposed: true })).toBeNull();
		expect(strangeBar(hate, { fatigued: true, impaired: true })).toBe("fatigued");
		expect(strangeBar(strangeFeat("isles", "breathe"), { exhausted: true, exposed: true, impaired: true })).toBeNull();
		expect(STRANGE_ORDERS.fens.feats.map(({ barred }) => barred)).toEqual(["exhausted", "exposed", "impaired"]);
	});

	it("have one Feat each for the Attack window: a d12 and a Blast, a question, or a charge's dice twice over", () => {
		expect(STRANGE_ORDER_KEYS.map((key) => strangeAttackFeat(key).key)).toEqual(["illuminate", "rampage", "strike"]);
		expect(strangeAttackFeat("isles")).toMatchObject({ die: 12, blast: true });
		expect(strangeAttackFeat("tundra")).toMatchObject({ needs: "charge", doubles: true });
		expect(strangeAttackFeat("nowhere")).toBeNull();
		expect(strangeFeat("fens", "hate")).toMatchObject({ when: "wounded", die: 12 });
		expect(strangeFeat("fens", "dominate").when).toBe("again");
	});

	it("read a Knight's realm and Oath off their flags, whatever was kept there", () => {
		expect(strangeOrderIn({ strangeOrder: "isles" })).toBe("isles");
		expect([strangeOrderIn({ strangeOrder: "moon" }), strangeOrderIn({}), strangeOrderIn(undefined)]).toEqual([null, null, null]);
		// A sheet's three boxes come back as an object keyed by place.
		expect(strangeOathLines({ 0: "First", 2: "Third" })).toEqual(["First", "", "Third"]);
		expect(strangeOathLines(["One", 2, "Three", "Four"])).toEqual(["One", "", "Three"]);
		expect(strangeOathLines(null)).toEqual(["", "", ""]);
	});

	it("give Guard back with two Feats alone", () => {
		expect(strangeFeat("fens", "hate").guard).toBe("roll");
		expect(strangeFeat("isles", "breathe").guard).toBe("full");
		const others = STRANGE_ORDER_KEYS.flatMap((key) => STRANGE_ORDERS[key].feats).filter(({ key }) => !["hate", "breathe"].includes(key));
		expect(others.every(({ guard }) => guard === undefined)).toBe(true);
		expect(strangeFeat("fens", "breathe")).toBeNull();
		expect(strangeFeat("nowhere", "hate")).toBeNull();
	});

	it("gamble a Tundra Feat on a d6: lost on a 1, Fatigued on a 2 or 3, free on more", () => {
		expect([1, 2, 3, 4, 5, 6].map(gambleResult)).toEqual(["ruin", "fatigue", "fatigue", "free", "free", "free"]);
		expect(GAMBLE_RESULTS).toEqual(["ruin", "fatigue", "free"]);
		expect(() => gambleResult(0)).toThrow(RangeError);
	});

	it("have words for every realm, Feat, cost and outcome", () => {
		for (const key of STRANGE_ORDER_KEYS) {
			expect(said(`strangeKnights.orders.${key}.name`)).toEqual(expect.any(String));
			expect(said(`strangeKnights.costs.${STRANGE_ORDERS[key].cost}`)).toEqual(expect.any(String));
			expect(said(`strangeKnights.sheetCosts.${STRANGE_ORDERS[key].cost}`)).toEqual(expect.any(String));
			expect(said(`strangeKnights.orders.${key}.oath`)).toEqual(expect.any(String));
			expect(said(`strangeKnights.attack.${strangeAttackFeat(key).key}`)).toEqual(expect.any(String));
			for (const feat of STRANGE_ORDERS[key].feats) {
				expect(said(`strangeKnights.feats.${feat.key}.name`)).toEqual(expect.any(String));
				expect(said(`strangeKnights.feats.${feat.key}.detail`)).toEqual(expect.any(String));
				if (feat.barred) expect(said(`conditions.${feat.barred}.label`)).toEqual(expect.any(String));
			}
		}
		for (const result of GAMBLE_RESULTS) expect(said(`strangeKnights.paid.gamble.${result}`)).toContain("{d6}");
	});
});

describe("Raider Mode", () => {
	it("has a Raider choose one of three from their birth, their childhood and their now", () => {
		expect(RAIDER_LIST_KEYS).toEqual(["birth", "childhood", "now"]);
		expect(RAIDER_LIST_KEYS.map((list) => RAIDER_LISTS[list].map(({ key }) => key))).toEqual([["ice", "stone", "sea"], ["toil", "travel", "thorns"], ["slaughter", "sail", "stories"]]);
	});

	it("gives a Feat only where a choice does, each list holding one of the three", () => {
		expect(raiderMade({ birth: "stone", childhood: "toil", now: "slaughter" }).feats).toEqual(["focus", "deny", "smite"]);
		expect(raiderMade({ birth: "sea", childhood: "travel", now: "sail" }).feats).toEqual([]);
		expect(raiderKnowsFeat({ feats: ["deny"] }, "deny")).toBe(true);
		expect(raiderKnowsFeat({ feats: ["deny"] }, "smite")).toBe(false);
		expect(raiderKnowsFeat({}, "smite")).toBe(false);
	});

	it("arms every Raider alike, and adds what their choices carry", () => {
		expect(RAIDER_KIT.map(({ key }) => key)).toEqual(["blade", "axe", "shield", "javelins"]);
		const made = raiderMade({ birth: "ice", childhood: "thorns", now: "stories" });
		expect(made.items.map(({ key }) => key)).toEqual(["blade", "axe", "shield", "javelins", "furs", "thorns", "horn", "mask"]);
		expect(made.items.find(({ key }) => key === "furs")).toMatchObject({ type: "armour", system: { kind: "plates", armour: 1 } });
		expect(made.items.find(({ key }) => key === "thorns").system.damage).toBe("3d6");
		expect(made.knacks).toEqual(["ice", "thorns", "stories"]);
	});

	it("makes nobody of choices not all theirs to make", () => {
		expect(raiderMade({ birth: "ice", childhood: "toil" })).toBeNull();
		expect(raiderMade({ birth: "toil", childhood: "ice", now: "sail" })).toBeNull();
		expect(raiderChoices(null)).toBeNull();
	});

	it("counts Gold at the marks a Knight's Rank takes Glory", () => {
		expect(GOLD_RANKS.map(({ gold }) => gold)).toEqual(RANKS.map(({ glory }) => glory));
	});

	it("has words for every choice, thing carried and standing", () => {
		for (const list of RAIDER_LIST_KEYS) {
			expect(said(`raiders.lists.${list}`)).toEqual(expect.any(String));
			for (const { key } of RAIDER_LISTS[list]) expect([said(`raiders.choices.${key}.name`), said(`raiders.choices.${key}.detail`)]).toEqual([expect.any(String), expect.any(String)]);
		}
		for (const { key } of raiderMade({ birth: "ice", childhood: "thorns", now: "stories" }).items) expect(said(`raiders.items.${key}`)).toEqual(expect.any(String));
		for (const { key } of GOLD_RANKS) expect(said(`raiders.gold.ranks.${key}`)).toEqual(expect.any(String));
	});
});

describe("what's still to do for a Raider", () => {
	it("is nothing, since they take no Knight's page", async () => {
		const { knightToDo } = await import("../../module/rules/knight-todo.js");
		expect(knightToDo({ knightType: "" }, { raider: true })).toEqual([]);
		expect(knightToDo({ knightType: "" }, {}).map(({ key }) => key)).toEqual(["knight"]);
	});
});
