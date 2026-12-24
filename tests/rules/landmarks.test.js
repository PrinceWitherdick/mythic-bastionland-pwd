import { describe, expect, it } from "vitest";
import {
	LANDMARK_EFFECTS,
	LANDMARK_OFFERS,
	OFF_COURSE_SHOWN,
	OFF_COURSE_STATES,
	hasBookPrompt,
	landmarkEffect,
	landmarkLabelKey,
	landmarkMet,
	isLandmarkOffer,
	landmarkOffers,
	landmarkPrompt,
	landmarkSeen,
	landmarkToldOf,
	offCourseShown,
	offCourseState,
	samePhase,
	throwsOffCourse
} from "../../module/rules/landmarks.js";
import { BOOK_LANDMARK_TYPES, LANDMARK_TYPES } from "../../module/rules/realm.js";

const at = (day, phase, { age = 1, season = "spring" } = {}) => ({ age, season, day, phase });

describe("LANDMARK_EFFECTS", () => {
	it("covers every Landmark type the book prints, and nothing else", () => {
		expect(Object.keys(LANDMARK_EFFECTS)).toEqual([...LANDMARK_TYPES]);
	});

	it("asks something of travellers at four of the six", () => {
		const asking = LANDMARK_TYPES.filter((type) => LANDMARK_EFFECTS[type].offer || LANDMARK_EFFECTS[type].offCourse);
		expect(asking).toEqual(["monument", "hazard", "curse", "ruin"]);
	});

	it("leaves Dwellings and Sanctums as places rather than demands", () => {
		for (const type of ["dwelling", "sanctum"]) {
			expect(LANDMARK_EFFECTS[type]).toEqual({ offer: null, also: null, virtue: null, offCourse: false, icon: null, alsoIcon: null });
		}
	});

	it("restores SPI at a Monument and takes VIG at a Hazard, as the book says", () => {
		expect(LANDMARK_EFFECTS.monument).toMatchObject({ offer: "restoreSpirit", virtue: "spi" });
		expect(LANDMARK_EFFECTS.hazard).toMatchObject({ offer: "pushThrough", virtue: "vig" });
	});

	it("names only offers the actions know", () => {
		const offers = LANDMARK_TYPES.flatMap((type) => [LANDMARK_EFFECTS[type].offer, LANDMARK_EFFECTS[type].also]).filter(Boolean);
		expect(offers.every((offer) => LANDMARK_OFFERS.includes(offer))).toBe(true);
		expect(new Set(offers).size).toBe(offers.length);
		expect([...LANDMARK_OFFERS].sort()).toEqual([...offers].sort());
	});

	it("lets a Hazard be pushed through or gone back from", () => {
		expect(LANDMARK_EFFECTS.hazard).toMatchObject({ offer: "pushThrough", also: "goBack" });
		expect(LANDMARK_EFFECTS.hazard.alsoIcon).toBeTruthy();
	});
});

describe("landmarkEffect", () => {
	it("reads a type's effect", () => {
		expect(landmarkEffect("ruin")).toMatchObject({ offer: "echoMyth" });
	});

	it("gives nothing for anything that isn't a Landmark type", () => {
		expect(landmarkEffect("holding")).toBeNull();
		expect(landmarkEffect(undefined)).toBeNull();
	});
});

describe("landmarkOffers", () => {
	it("lists what a Landmark offers, its main offer first, and nothing where none stands", () => {
		expect(landmarkOffers("hazard")).toEqual(["pushThrough", "goBack"]);
		expect(landmarkOffers("monument")).toEqual(["restoreSpirit"]);
		expect(landmarkOffers("dwelling")).toEqual([]);
		expect(landmarkOffers(undefined)).toEqual([]);
	});

	it("adds the Knightly Grind's toll to a Curse and a Ruin, last, only where the world has it", () => {
		expect(landmarkOffers("ruin", { grind: true })).toEqual(["echoMyth", "grindToll"]);
		expect(landmarkOffers("curse", { grind: true })).toEqual(["grindToll"]);
		expect(landmarkOffers("hazard", { grind: true })).toEqual(["pushThrough", "goBack"]);
		expect([landmarkOffers("curse"), landmarkOffers(undefined, { grind: true })]).toEqual([[], []]);
		expect(["grindToll", "echoMyth", "burnItDown", undefined].map(isLandmarkOffer)).toEqual([true, true, false, false]);
	});
});

describe("throwsOffCourse", () => {
	it("is the Curse alone", () => {
		expect(LANDMARK_TYPES.filter(throwsOffCourse)).toEqual(["curse"]);
		expect(throwsOffCourse("nonsense")).toBe(false);
	});
});

describe("samePhase", () => {
	it("holds only for the same Phase of the same Day of the same Season and Age", () => {
		expect(samePhase(at(3, "night"), at(3, "night"))).toBe(true);
		expect(samePhase(at(3, "night"), at(3, "morning"))).toBe(false);
		expect(samePhase(at(3, "night"), at(4, "night"))).toBe(false);
		expect(samePhase(at(3, "night"), at(3, "night", { season: "winter" }))).toBe(false);
		expect(samePhase(at(3, "night"), at(3, "night", { age: 2 }))).toBe(false);
	});

	it("refuses anything that isn't a calendar, rather than reading it as the first Phase", () => {
		expect(samePhase({}, at(1, "morning"))).toBe(false);
		expect(samePhase(null, null)).toBe(false);
		expect(samePhase({ age: 1, season: "spring", day: 1, phase: "dusk" }, at(1, "morning"))).toBe(false);
	});
});

describe("offCourseState", () => {
	it("waits out the Phase the Curse struck in", () => {
		expect(offCourseState(at(3, "morning"), at(3, "morning"))).toBe("pending");
	});

	it("blights the Phase that follows", () => {
		expect(offCourseState(at(3, "morning"), at(3, "afternoon"))).toBe("live");
		// A Curse found at Night blights the next Day's Morning.
		expect(offCourseState(at(3, "night"), at(4, "morning"))).toBe("live");
	});

	it("lapses once that Phase has passed", () => {
		expect(offCourseState(at(3, "morning"), at(3, "night"))).toBe("lapsed");
		expect(offCourseState(at(3, "night"), at(4, "afternoon"))).toBe("lapsed");
	});

	it("lapses when the calendar was set somewhere else entirely", () => {
		expect(offCourseState(at(3, "morning"), at(1, "morning"))).toBe("lapsed");
		expect(offCourseState(at(3, "morning"), at(3, "morning", { season: "winter" }))).toBe("lapsed");
	});

	it("gives nothing while no Curse is carried", () => {
		expect(offCourseState(null, at(1, "morning"))).toBeNull();
		expect(offCourseState(undefined, at(1, "morning"))).toBeNull();
		expect(offCourseState({}, at(1, "morning"))).toBeNull();
	});

	it("only ever gives a state the rules name", () => {
		const states = [
			offCourseState(at(2, "morning"), at(2, "morning")),
			offCourseState(at(2, "morning"), at(2, "afternoon")),
			offCourseState(at(2, "morning"), at(9, "night"))
		];
		expect(states.every((state) => OFF_COURSE_STATES.includes(state))).toBe(true);
	});
});

describe("offCourseShown", () => {
	it("is worth a word while pending or live, and not once lapsed", () => {
		expect(offCourseShown(at(3, "morning"), at(3, "morning"))).toBe(true);
		expect(offCourseShown(at(3, "morning"), at(3, "afternoon"))).toBe(true);
		expect(offCourseShown(at(3, "morning"), at(3, "night"))).toBe(false);
		expect(offCourseShown(null, at(3, "night"))).toBe(false);
	});

	it("shows exactly the states the rules say to show", () => {
		expect(OFF_COURSE_SHOWN.every((state) => OFF_COURSE_STATES.includes(state))).toBe(true);
		expect(OFF_COURSE_SHOWN).not.toContain("lapsed");
	});
});

describe("landmarkPrompt", () => {
	const prompts = [
		{ label: "Dwelling", value: "Shepherd fields" },
		{ label: "Sanctum", value: "Whispering brook" },
		{ label: "Ruin", value: "Burned village" }
	];
	it("reads the prompt a Myth's page prints for the Landmark's type", () => {
		expect(landmarkPrompt(prompts, "dwelling")).toBe("Shepherd fields");
		expect(landmarkPrompt(prompts, "ruin")).toBe("Burned village");
	});
	it("gives nothing where the page has none, or for anything that isn't a Landmark", () => {
		expect(landmarkPrompt(prompts, "hazard")).toBeNull();
		expect(landmarkPrompt(prompts, "person")).toBeNull();
		expect(landmarkPrompt(null, "dwelling")).toBeNull();
	});
});

describe("the Referee's own Landmark and the blog's", () => {
	const added = LANDMARK_TYPES.filter((type) => !BOOK_LANDMARK_TYPES.includes(type));

	it("ask nothing the card can do, and throw nobody off course", () => {
		for (const type of added) expect(landmarkEffect(type)).toEqual({ offer: null, also: null, virtue: null, offCourse: false, icon: null, alsoIcon: null });
	});

	it("have no prompt on a Myth's page to be named from", () => {
		const prompts = added.map((type) => ({ label: type, value: "Somewhere" }));
		for (const type of added) {
			expect(hasBookPrompt(type)).toBe(false);
			expect(landmarkPrompt(prompts, type)).toBeNull();
		}
		for (const type of BOOK_LANDMARK_TYPES) expect(hasBookPrompt(type)).toBe(true);
	});

	it("are found as the post has them: a Pond only on a 6, a Grotto never, a Willow in its own Season", () => {
		expect(landmarkMet({ type: "pond" }, { d6: 5 })).toBe(false);
		expect(landmarkMet({ type: "pond" }, { d6: 6 })).toBe(true);
		// On a Referee's own d12, the highest that brings the Landmark.
		expect(landmarkMet({ type: "pond" }, { d6: 6, highest: 12 })).toBe(false);
		expect(landmarkMet({ type: "pond" }, { d6: 12, highest: 12 })).toBe(true);
		// Where nothing on it brings the Landmark, never, not even with no roll.
		expect(landmarkMet({ type: "pond" }, { d6: null, highest: null })).toBe(false);
		expect(landmarkMet({ type: "grotto", variant: "future" }, { d6: 6 })).toBe(false);
		expect(landmarkMet({ type: "willow", variant: "winter" }, { d6: 4, season: "winter" })).toBe(true);
		expect(landmarkMet({ type: "willow", variant: "winter" }, { d6: 4, season: "spring" })).toBe(false);
		expect(landmarkMet({ type: "willow", variant: "winter" }, { d6: 4 })).toBe(false);
		for (const type of [...BOOK_LANDMARK_TYPES, "other", "bridge", "chapel", "fountain"]) expect(landmarkMet({ type }, { d6: 4 })).toBe(true);
	});

	it("are found by looking, a sweep or a sight from afar, as the post has them found: never a Pond, a Grotto, or a Willow out of its Season", () => {
		expect(landmarkSeen({ type: "pond" })).toBe(false);
		expect(landmarkSeen({ type: "grotto", variant: "past" }, "spring")).toBe(false);
		expect(landmarkSeen({ type: "willow", variant: "winter" }, "winter")).toBe(true);
		expect(landmarkSeen({ type: "willow", variant: "winter" }, "spring")).toBe(false);
		expect(landmarkSeen({ type: "willow", variant: "winter" })).toBe(false);
		for (const type of [...BOOK_LANDMARK_TYPES, "other", "bridge", "chapel", "fountain"]) expect(landmarkSeen({ type }, "spring"), type).toBe(true);
	});

	it("are told of by the Realm's people, a Grotto and a Pond too, but not the Referee's own marker nor a Willow out of its Season (p19)", () => {
		expect(landmarkToldOf({ type: "other" }, "spring")).toBe(false);
		expect(landmarkToldOf({ type: "willow", variant: "summer" }, "spring")).toBe(false);
		expect(landmarkToldOf({ type: "willow", variant: "spring" }, "spring")).toBe(true);
		for (const type of [...BOOK_LANDMARK_TYPES, "bridge", "pond", "chapel", "grotto", "fountain"]) expect(landmarkToldOf({ type }, "spring"), type).toBe(true);
	});

	it("call one of a few by its sort, and anything else by its kind", () => {
		expect(landmarkLabelKey({ type: "fountain", variant: "red" })).toBe("realm.landmarks.variants.fountain.red.label");
		expect(landmarkLabelKey({ type: "fountain" })).toBe("realm.landmarks.fountain");
		expect(landmarkLabelKey({ type: "fountain", variant: "past" })).toBe("realm.landmarks.fountain");
		expect(landmarkLabelKey({ type: "dwelling", variant: "red" })).toBe("realm.landmarks.dwelling");
	});
});
