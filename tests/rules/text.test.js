import { describe, expect, it } from "vitest";
import { MINOR_WORDS, clipText, escapeHTML, joinLines, logicalLines, paragraphs, parentheticals, splitOutside, titleCase } from "../../module/rules/text.js";

describe("joinLines", () => {
	it("joins with a space, or keeps a hyphen that split a word", () => {
		expect(joinLines("a warm", "hearth")).toBe("a warm hearth");
		expect(joinLines("candle-", "flame")).toBe("candle-flame");
	});
});

describe("logicalLines", () => {
	it("joins lines wrapped mid-sentence or inside a parenthesis", () => {
		expect(logicalLines(["Tongs (d6, heated in the", "forge first), apron", "Grumbles about the weather.", "Sells to anybody."])).toEqual([
			"Tongs (d6, heated in the forge first), apron",
			"Grumbles about the weather.",
			"Sells to anybody."
		]);
	});

	it("carries a line on after a word a sentence can't end on, even before a capital", () => {
		expect(logicalLines(["Once sailed to the far side of", "Greyholm and back."])).toEqual(["Once sailed to the far side of Greyholm and back."]);
		expect(logicalLines(["Spear (d8),", "Shield (d4)"])).toEqual(["Spear (d8), Shield (d4)"]);
	});

	it("carries on from a closed parenthesis into a line in lower case, but not into a capital", () => {
		expect(logicalLines(["Hook (d8)", "or net (d6 blast)", "Hums (see below)", "whenever it rains.", "Shield (d4)", "Wants tea."]))
			.toEqual(["Hook (d8) or net (d6 blast)", "Hums (see below) whenever it rains.", "Shield (d4)", "Wants tea."]);
		// Dice at the start of a line are an attack of its own, though they start in lower case.
		expect(logicalLines(["Bite (d6)", "d8 trample"])).toEqual(["Bite (d6)", "d8 trample"]);
		expect(logicalLines(["Borrows the face of a random", "Bellringer. Wants tea."])).toEqual(["Borrows the face of a random Bellringer. Wants tea."]);
	});

	it("starts a new line at each bullet, and tidies spacing", () => {
		expect(logicalLines(["• Hums when", "nobody  listens.", "", "• Wants a quiet life."])).toEqual(["Hums when nobody listens.", "Wants a quiet life."]);
	});

	it("keeps a bullet's second sentence in it where told every line after a bullet is a bullet's", () => {
		const printed = ["A2 (bark)", "Staff (d6)", "• Hums when nobody listens.", "Stops when watched.", "• Wants a quiet life."];
		expect(logicalLines(printed, { bulleted: true })).toEqual(["A2 (bark)", "Staff (d6)", "Hums when nobody listens. Stops when watched.", "Wants a quiet life."]);
		expect(logicalLines(printed)).toHaveLength(5);
	});
});

describe("clipText", () => {
	it("keeps a short text whole, on one line", () => {
		expect(clipText("  Old\n stones.  ", 20)).toBe("Old stones.");
		expect(clipText(null, 20)).toBe("");
	});

	it("cuts a long one at a word, ending with an ellipsis, within the length", () => {
		const clipped = clipText("Crows nest there, and the well runs dry by Harvest.", 30);
		expect(clipped).toBe("Crows nest there, and the…");
		expect(clipped.length).toBeLessThanOrEqual(30);
	});

	it("cuts mid-word where no word ends near enough", () => {
		expect(clipText("Supercalifragilistic", 10)).toBe("Supercali…");
	});
});

describe("escapeHTML", () => {
	it("escapes markup", () => {
		expect(escapeHTML("<b>\"Tom\" & Jo</b>")).toBe("&lt;b&gt;&quot;Tom&quot; &amp; Jo&lt;/b&gt;");
	});
});

describe("titleCase", () => {
	it("keeps minor words low unless they start it", () => {
		expect(titleCase("THE WAY TO THE KEEP FROM HERE")).toBe("The Way to the Keep From Here");
	});

	it("takes its own minor words, and can keep an apostrophe inside a word", () => {
		const options = { minorWords: new Set([...MINOR_WORDS, "from", "with"]), apostrophes: true };
		expect(titleCase("THE LICH'S WAY FROM HERE", options)).toBe("The Lich's Way from Here");
		expect(titleCase("THE LICH’S WAY", options)).toBe("The Lich’s Way");
		expect(titleCase("THE LICH'S WAY")).toBe("The Lich'S Way");
	});
});

describe("paragraphs", () => {
	it("makes each text that isn't empty a paragraph, escaped", () => {
		expect(paragraphs("One & two", "", undefined, "Three")).toBe("<p>One &amp; two</p><p>Three</p>");
		expect(paragraphs()).toBe("");
	});
});

describe("splitOutside", () => {
	it("splits only outside parentheses, trimming parts and dropping empty ones", () => {
		expect(splitOutside("Sword (d8, hefty), mail (A1),, shield", /^,/)).toEqual(["Sword (d8, hefty)", "mail (A1)", "shield"]);
		expect(splitOutside("mace and shield (A1 and d4) or bow", /^\s+(?:and|or)\s+/i)).toEqual(["mace", "shield (A1 and d4)", "bow"]);
	});

	it("passes over a bracket that closes nothing", () => {
		expect(splitOutside("a), b (c, d)", /^,/)).toEqual(["a)", "b (c, d)"]);
	});
});

describe("parentheticals", () => {
	it("finds each outermost parenthesis that closes", () => {
		expect(parentheticals("x (a (b) c) y (d")).toEqual([{ open: 2, close: 10, inner: "a (b) c" }]);
		expect(parentheticals(") (a) (b)")).toEqual([{ open: 2, close: 4, inner: "a" }, { open: 6, close: 8, inner: "b" }]);
		expect(parentheticals("none")).toEqual([]);
	});
});
