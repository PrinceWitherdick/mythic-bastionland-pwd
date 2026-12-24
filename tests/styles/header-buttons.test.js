import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
/** The stylesheet with its comments taken out, so only declarations are read. */
const css = readFileSync(join(root, "styles", "mythic-bastionland.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/**
 * What one rule declares.
 * @param {string} selector Exactly as the stylesheet writes it.
 * @returns {Record<string, string>}
 */
function rule(selector) {
	const start = css.indexOf(`\n${selector} {`);
	expect(start, `${selector} is missing from mythic-bastionland.css`).toBeGreaterThan(-1);
	const block = css.slice(start + selector.length + 3, css.indexOf("}", start));
	return Object.fromEntries(
		block
			.split(";")
			.map((line) => /^\s*([a-z-]+):\s*(.+)$/s.exec(line.trim()))
			.filter(Boolean)
			.map((match) => [match[1], match[2].trim()])
	);
}

describe("the sheets' labelled header buttons", () => {
	it("are shown by a rule that outranks Foundry's hiding of header controls", () => {
		expect(rule(".bastionland .window-header button.bastionland-header-button").display).toBe("inline-flex");
	});

	// Foundry hides every header control but close on a minimized window; the
	// rule above would keep NPC, Domain and Ledger there, over the name.
	it("are hidden on a minimized window, so the title shows", () => {
		expect(rule(".bastionland.minimized .window-header button.bastionland-header-button").display).toBe("none");
	});

	/*
	 * The label is 14px Signika on a 17px line, and the button is 24px. An icon
	 * the label's size sat in a 14px box, half a pixel off the words' rounding:
	 * the NPC tick box reached 1px over the capitals and 2px under them, or the
	 * reverse, by where the window lay. At 13px it measures 1px each way at 1×,
	 * 0.8px at 1.25× and 0.67px at 1.5×, wherever the window lies; the scroll,
	 * the rook and the book sit as evenly (measured offline, 2026-12-22).
	 */
	it("draw their icon a pixel under the label, so both round to the same pixel", () => {
		expect(rule(".bastionland .window-header button.bastionland-header-button")["font-size"]).toBe("var(--bastionland-font-floor)");
		expect(rule(".bastionland-header-button > i")).toEqual({ "font-size": "calc(var(--bastionland-font-floor) - 1px)" });
		// The words move by no nudge of their own: the row's centring places them.
		expect(rule(".bastionland-header-button span")).toEqual({ overflow: "hidden", "text-overflow": "ellipsis" });
	});
});
