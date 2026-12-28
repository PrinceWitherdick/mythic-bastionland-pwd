import { describe, expect, it } from "vitest";
import { ARMS_TYPES, MAX_ARMS_TEXT, PERSON_VIRTUES_ROLL, WITH_TYPES, armsPool, armsRarity, armsTraits, guardExamples, rollArms, rollGuard, virtuesFromDice, virtuesText } from "../../module/rules/person-arms.js";

// Invented, so no book text lives in the repository.
const goods = [
	{ text: "Cudgel (d6)", rarity: "common" },
	{ text: "Pike (d10, Long)", rarity: "common" },
	{ text: "Falchion (2d6)", rarity: "uncommon" },
	{ text: "Greatblade (2d10, Long)", rarity: "rare" },
	{ text: "Stone-thrower (d12, Blast)" }
];
const texts = (pool) => pool.map(({ text }) => text);

describe("a rolled person's Virtues", () => {
	it("are offered first, then their Guard, then what they carry", () => {
		expect(WITH_TYPES).toEqual(["virtues", "guard", "weapon", "armour"]);
	});

	it("are each a d12 and a d6, thrown together and dealt to each Virtue in turn", () => {
		expect(PERSON_VIRTUES_ROLL).toBe("1d12+1d6 + 1d12+1d6 + 1d12+1d6");
		expect(virtuesFromDice([12, 6, 1, 1, 7, 3])).toEqual({ vig: 18, cla: 2, spi: 10 });
	});

	it("are written in a few words", () => {
		expect(virtuesText({ vig: 18, cla: 2, spi: 10 }, (key) => key.toUpperCase())).toBe("VIG 18, CLA 2, SPI 10");
	});
});

describe("a rolled person's Guard", () => {
	const virtues = (vig, cla, spi) => Object.fromEntries(Object.entries({ vig, cla, spi }).map(([key, value]) => [key, { value, max: value }]));
	// Invented: three people with a Guard and no Virtues of their own, among a beast, a Warband and a wall.
	const pack = [
		{ _id: "b", name: "Hired blade", type: "npc", system: { scale: "individual", guard: { value: 7, max: 7 }, virtues: virtues(10, 10, 10) } },
		{ _id: "w", name: "Watchman", type: "npc", system: { scale: "individual", guard: { value: 1, max: 3 }, virtues: virtues(10, 10, 10) } },
		{ _id: "p", name: "Porter", type: "npc", system: { scale: "individual", guard: { value: 2, max: 2 }, virtues: virtues(10, 10, 10) } },
		{ _id: "c", name: "Clerk", type: "npc", system: { scale: "individual", guard: { value: 2, max: 2 }, virtues: virtues(10, 10, 10) } },
		{ _id: "g", name: "Goat", type: "npc", system: { scale: "individual", guard: { value: 1, max: 1 }, virtues: virtues(5, 10, 5) } },
		{ _id: "l", name: "Levy", type: "npc", system: { scale: "warband", guard: { value: 3, max: 3 }, virtues: virtues(10, 10, 10) } },
		{ _id: "s", name: "Stockade", type: "structure", system: { guard: { value: 5, max: 5 } } }
	];

	it("has the book's hirelings for examples, the lowest Guard first: no beast, Warband or structure", () => {
		expect(guardExamples(pack)).toEqual([
			{ key: "c", name: "Clerk", guard: 2 },
			{ key: "p", name: "Porter", guard: 2 },
			{ key: "w", name: "Watchman", guard: 3 },
			{ key: "b", name: "Hired blade", guard: 7 }
		]);
		expect(guardExamples([])).toEqual([]);
	});

	it("is never taken from the example showing while another is left", () => {
		const examples = guardExamples(pack);
		expect(rollGuard(examples, "", () => 0).key).toBe("c");
		expect(rollGuard(examples, "c", () => 0).key).toBe("p");
		expect(rollGuard(examples, "b", () => 0.99).key).toBe("w");
		expect(rollGuard(examples.slice(0, 1), "c", () => 0.5).key).toBe("c");
		expect(rollGuard([], "c", () => 0.5)).toBeNull();
	});
});

describe("what a rolled person carries", () => {
	it("is a weapon, armour or both", () => {
		expect(ARMS_TYPES).toEqual(["weapon", "armour"]);
	});

	it("is rolled from the common things unless a rarity of the book's is named", () => {
		expect(armsRarity("uncommon")).toBe("uncommon");
		expect(armsRarity("legendary")).toBe("common");
		expect(armsRarity(undefined)).toBe("common");
	});

	it("is nothing rarer than the limit, and never something with no rarity", () => {
		expect(texts(armsPool(goods, "common"))).toEqual(["Cudgel (d6)", "Pike (d10, Long)"]);
		expect(texts(armsPool(goods, "uncommon"))).toEqual(["Cudgel (d6)", "Pike (d10, Long)", "Falchion (2d6)"]);
		expect(texts(armsPool(goods, "rare"))).toEqual(texts(goods.slice(0, 4)));
		expect(texts(armsPool(goods, "nonsense"))).toEqual(texts(armsPool(goods, "common")));
	});

	it("is never the one showing while another is left", () => {
		const pool = armsPool(goods, "common");
		expect(rollArms(pool, "", () => 0)).toBe("Cudgel (d6)");
		expect(rollArms(pool, "", () => 0.99)).toBe("Pike (d10, Long)");
		expect(rollArms(pool, "Cudgel (d6)", () => 0)).toBe("Pike (d10, Long)");
		expect(rollArms(pool, " Pike (d10, Long) ", () => 0.99)).toBe("Cudgel (d6)");
		// The only one there is rolled again.
		expect(rollArms(pool.slice(0, 1), "Cudgel (d6)", () => 0.5)).toBe("Cudgel (d6)");
		expect(rollArms([], "Cudgel (d6)", () => 0.5)).toBe("");
	});

	it("is kept as a trait for each box with anything in it, trimmed and cut to length", () => {
		const long = "x".repeat(MAX_ARMS_TEXT + 20);
		expect(armsTraits([
			{ label: "Weapon", text: "  Cudgel (d6) " },
			{ label: "Armour", text: "   " },
			{ label: "Armour", text: long }
		])).toEqual([
			{ name: "Weapon", prompt: "Cudgel (d6)", rolls: [], results: [] },
			{ name: "Armour", prompt: "x".repeat(MAX_ARMS_TEXT), rolls: [], results: [] }
		]);
		expect(armsTraits([])).toEqual([]);
	});
});
