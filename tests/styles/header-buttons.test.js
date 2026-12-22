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
	// rule above would keep NPC Knight, Domain and Ledger there, over the name.
	it("are hidden on a minimized window, so the title shows", () => {
		expect(rule(".bastionland.minimized .window-header button.bastionland-header-button").display).toBe("none");
	});
});
