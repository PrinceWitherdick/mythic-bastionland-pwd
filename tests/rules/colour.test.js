import { describe, expect, it } from "vitest";
import { INK, INK_HEX, channels, colourNumber, mostUsedColour } from "../../module/rules/colour.js";

describe("colourNumber", () => {
	it("turns a \"#rrggbb\" colour into the number the canvas wants", () => {
		expect(colourNumber("#1f6fd1")).toBe(0x1f6fd1);
		expect(colourNumber("#000000")).toBe(0);
		expect(INK_HEX).toBe(colourNumber(INK));
	});
});

describe("mostUsedColour", () => {
	/** So many pixels of each colour, in turn. */
	const pixels = (...runs) => runs.flatMap(([colour, count, alpha = 255]) => Array.from({ length: count }, () => [...channels(colour), alpha]).flat());

	it("names the colour that covers most", () => {
		expect(mostUsedColour(pixels(["#b0261e", 60], ["#d9a92e", 40]))).toBe("#b0261e");
	});

	it("leaves out what's left unpainted", () => {
		expect(mostUsedColour(pixels(["#000000", 90, 0], ["#1f4f9a", 10]))).toBe("#1f4f9a");
		expect(mostUsedColour(pixels(["#000000", 90, 0]))).toBeNull();
		expect(mostUsedColour([])).toBeNull();
	});

	it("counts a tincture a compressed picture left uneven as one", () => {
		// Either side of a step, so each half alone is fewer than the gold.
		const colour = mostUsedColour(pixels(["#1f4f9f", 30], ["#2050a0", 30], ["#d9a92e", 40]));
		expect(channels(colour).map((value, index) => Math.abs(value - channels("#20509f")[index])).every((off) => off <= 1)).toBe(true);
	});
});
