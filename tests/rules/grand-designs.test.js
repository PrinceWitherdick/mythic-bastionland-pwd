import { describe, expect, it } from "vitest";
import { DESIGN_SCALES, designDone, designReady, grandDesigns, newDesign, normalizeDesign } from "../../module/rules/grand-designs.js";
import { nextAge, nextSeason } from "../../module/rules/time.js";

const at = (season, day = 1, phase = "morning", { age = 1, year = 1 } = {}) => ({ age, year, season, day, phase });

describe("designReady", () => {
	it("finishes work on what stands by the next Season (p21)", () => {
		expect(designReady({ scale: "works", started: at("spring", 5, "night") })).toMatchObject({ age: 1, season: "harvest", day: 1, phase: "morning" });
	});

	it("gives a new building a whole Season, the next one if begun as a Season begins", () => {
		expect(designReady({ scale: "building", started: at("spring") })).toMatchObject({ season: "harvest" });
		expect(designReady({ scale: "building", started: at("spring", 2) })).toMatchObject({ season: "winter" });
		expect(designReady({ scale: "building", started: at("harvest", 1, "afternoon") })).toMatchObject({ season: "spring", year: 2 });
	});

	it("gives a grand project an entire Age, the next one if begun as an Age begins", () => {
		expect(designReady({ scale: "grand", started: at("spring") })).toMatchObject({ age: 2, season: "spring" });
		expect(designReady({ scale: "grand", started: at("harvest") })).toMatchObject({ age: 3, season: "spring" });
	});
});

describe("a grand project begun in a later Spring of the Age", () => {
	const winter = at("winter", 3);

	it("waits for the Age after next, since only an Age's first Spring begins it", () => {
		const secondSpring = nextSeason(winter);
		expect(secondSpring).toMatchObject({ age: 1, year: 2, season: "spring", day: 1, phase: "morning" });
		expect(designReady({ scale: "grand", started: secondSpring })).toMatchObject({ age: 3, season: "spring" });
	});

	it("is done by the next Age when begun as a new Age begins, as Duty begins one", () => {
		const newAge = nextAge(winter);
		expect(designReady({ scale: "grand", started: newAge })).toMatchObject({ age: 3 });
		const itsSecondSpring = nextSeason(nextSeason(nextSeason(newAge)));
		expect(designReady({ scale: "grand", started: itsSecondSpring })).toMatchObject({ age: 4 });
	});

	it("keeps the year the Age began with the work, as it's stored", () => {
		const stored = newDesign("grand", nextSeason(winter), 1);
		expect(designReady(normalizeDesign(JSON.parse(JSON.stringify(stored))))).toMatchObject({ age: 3 });
	});
});

describe("designDone", () => {
	const castle = { scale: "grand", started: at("winter", 3) };

	it("holds until its time has come", () => {
		expect(designDone(castle, at("spring", 1, "morning", { age: 2, year: 2 }))).toBe(false);
		expect(designDone(castle, at("spring", 1, "morning", { age: 3, year: 3 }))).toBe(true);
		expect(designDone({ scale: "works", started: at("spring") }, at("spring", 9, "night"))).toBe(false);
		expect(designDone({ scale: "works", started: at("spring") }, at("harvest"))).toBe(true);
	});
});

describe("grandDesigns", () => {
	it("keeps only works of a scale the book gives, in the order begun", () => {
		const designs = {
			b: { what: " Mill ", scale: "building", started: at("harvest"), at: 2 },
			a: { what: "Walls", scale: "works", started: at("spring"), at: 5 },
			c: { what: "Tower", scale: "palace", started: at("spring") },
			d: null
		};
		expect(grandDesigns(designs).map(({ id, what }) => [id, what])).toEqual([["a", "Walls"], ["b", "Mill"]]);
		expect(grandDesigns(null)).toEqual([]);
	});

	it("starts a new work blank, and refuses a scale the book doesn't give", () => {
		expect(newDesign("grand", at("winter"), 7)).toEqual({ what: "", scale: "grand", started: { ...at("winter"), ageYear: 1 }, at: 7 });
		expect(newDesign("palace", at("winter"), 7)).toBeNull();
		expect(normalizeDesign({ scale: "works" }).started).toMatchObject({ age: 1, season: "spring" });
		expect(DESIGN_SCALES).toEqual(["works", "building", "grand"]);
	});
});
