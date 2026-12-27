import { describe, expect, it } from "vitest";
import { bookSteeds, gallopBlocked, looksLikeSteed, steedBreedShown, steedStatLine, vigAfterGallop } from "../../module/rules/steeds.js";

const track = (value) => ({ value, max: value });

/** Somebody on a steed with this much VIG left. */
const riding = (vig, system = {}) => ({ steed: { system: { virtues: { vig: track(vig) }, ...system } } });

describe("bookSteeds", () => {
	it("keeps the beasts a Knight could ride, in the book's order", () => {
		const beasts = ["Hound", "Pony", "Mule", "Ox", "Hawk", "Riding Steed", "Heavy Steed", "Charger"].map((name) => ({ name }));
		expect(bookSteeds(beasts).map((beast) => beast.name)).toEqual(["Pony", "Riding Steed", "Heavy Steed", "Charger"]);
	});
});

describe("steedStatLine", () => {
	it("prints Virtues, Guard and trample as the book does", () => {
		const system = { virtues: { vig: track(10), cla: track(5), spi: track(5) }, guard: track(5) };
		const items = [{ type: "weapon", system: { damage: "d8", trample: true } }, { type: "weapon", system: { damage: "d6" } }];
		expect(steedStatLine(system, items)).toBe("VIG 10, CLA 5, SPI 5, 5GD, d8 trample");
	});

	it("leaves out a steed's missing trample", () => {
		expect(steedStatLine({ virtues: { vig: track(15), cla: track(5), spi: track(5) }, guard: track(2) })).toBe("VIG 15, CLA 5, SPI 5, 2GD");
	});
});

describe("gallopBlocked", () => {
	it("stops riders without a steed, or on an Exhausted one", () => {
		const [a, b, c] = [riding(4), { steed: null }, riding(0)];
		expect(gallopBlocked([a, b, c])).toEqual([{ rider: b, reason: "noSteed" }, { rider: c, reason: "exhausted" }]);
	});

	it("lets a Company of fresh steeds go", () => {
		expect(gallopBlocked([riding(1)])).toEqual([]);
	});
});

describe("vigAfterGallop", () => {
	it("takes the d6 from VIG, down to 0", () => {
		expect(vigAfterGallop(10, 4)).toBe(6);
		expect(vigAfterGallop(3, 5)).toBe(0);
	});
});

describe("steedBreedShown", () => {
	it("shows the book steed under a name of the Knight's own", () => {
		expect(steedBreedShown("Bucephalus", "Majestic charger")).toBe("Majestic charger");
	});

	it("shows nothing when the name says it already, or there is none", () => {
		expect(steedBreedShown("Majestic charger (Bardolf)", "Majestic charger")).toBe("");
		expect(steedBreedShown("Bucephalus", undefined)).toBe("");
	});
});

describe("gallopBlocked, with a dead steed", () => {
	it("stops a rider whose steed is Slain, whatever its VIG says", () => {
		const rider = riding(6, { slain: true });
		expect(gallopBlocked([rider])).toEqual([{ rider, reason: "slain" }]);
	});
});

describe("looksLikeSteed", () => {
	it("takes a book steed, a trampler or a horse by name to ride without asking", () => {
		expect(looksLikeSteed({ name: "Bucephalus", breed: "Charger" })).toBe(true);
		expect(looksLikeSteed({ name: "Old Grey", trample: true })).toBe(true);
		expect(looksLikeSteed({ name: "Squire to Sir Ose’s Pony" })).toBe(true);
	});

	it("asks of anybody else", () => {
		expect(looksLikeSteed({ name: "Hawk" })).toBe(false);
		expect(looksLikeSteed({ name: "Torchbearer" })).toBe(false);
	});
});
