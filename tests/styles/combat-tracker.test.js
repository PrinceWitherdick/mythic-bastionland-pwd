import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ruleBody } from "../mocks/css.js";

const root = join(import.meta.dirname, "..", "..");
const css = readFileSync(join(root, "styles", "mythic-bastionland.css"), "utf8");

/** The Combat tab's row of controls: buttons, the round's title, buttons. */
const ROW = ".combat-sidebar .combat-tracker-header .encounter-controls";

/** The row above it: Create Combat, and the fights on the Scene. */
const FIGHTS = ".combat-sidebar .combat-tracker-header .encounters";

/** What one rule holds, by its exact selector. */
const rule = (selector) => ruleBody(css, selector);

// The Referee's buttons (module/actions/muster.js) make the left side wider than the right. In core's
// flex row that pushed the title off the middle and, at the sidebar's 300px, onto two lines.
describe("the Combat tab's row of controls", () => {
	it("keeps the title in the middle whatever stands either side", () => {
		expect(rule(ROW)).toMatch(/\tdisplay: grid;/);
		expect(rule(ROW)).toMatch(/\tgrid-template-columns: 1fr auto 1fr;/);
	});

	it("holds each side to its buttons' width, against its own edge", () => {
		// Stretched over its column, core's `.flexrow > *` grows the buttons to fill it.
		expect(rule(`${ROW} .control-buttons.left`)).toMatch(/\tjustify-self: start;/);
		expect(rule(`${ROW} .control-buttons.right`)).toMatch(/\tjustify-self: end;/);
		expect(rule(`${ROW} .control-buttons`)).toMatch(/\tflex-wrap: nowrap;/);
	});

	it("keeps the title on one line", () => {
		expect(rule(`${ROW} .encounter-title`)).toMatch(/\twhite-space: nowrap;/);
	});

	it("gives no room to Roll All and Roll NPCs while they are switched off", () => {
		// Core keeps them as blanks. The right side's menu keeps its blank: nothing stands beyond it.
		expect(rule(`${ROW} .control-buttons.left .inline-control:disabled`)).toMatch(/\tdisplay: none;/);
		expect(css).not.toContain(`${ROW} .control-buttons.right .inline-control:disabled`);
	});
});

// New Battlefield stands beside Create Combat (addCreateButton in module/actions/muster.js): wide and sharing the
// row with it while the Scene has no fight.
describe("the Combat tab's Create Combat and New Battlefield", () => {
	it("keep to one line each in the row they share", () => {
		// v13's Create Encounter broke over two lines in half the sidebar's 300px.
		expect(rule(`${FIGHTS} .combat-control-lg`)).toMatch(/\twhite-space: nowrap;/);
	});

	it("sit one above the other where their words are too long for the row", () => {
		expect(rule(`${FIGHTS}:has(> .combat-control-lg)`)).toMatch(/\tflex-wrap: wrap;/);
	});
});

// With a fight it is an icon after the plus. Past the fights core gives a tab each, the row is plus, a count
// between arrows, gear: one more button on the left alone put the count 14px right of the round's title under it.
describe("the Combat tab's count of fights", () => {
	it("stays in the middle with the Battlefield's button beside the plus", () => {
		const gear = rule(`${FIGHTS}.cycle [data-action="bastionlandBattlefield"] ~ [data-action="trackerSettings"]`);
		// As much clear before the gear as the button and its gap take after the plus.
		expect(gear).toMatch(/\tmargin-left: calc\(var\(--button-size\) \+ var\(--element-spacing-half\)\);/);
		// The rule finds the button by the name its own code gives it.
		const code = readFileSync(join(root, "module", "actions", "battlefield.js"), "utf8");
		expect(code).toContain('const BATTLEFIELD_ACTION = "bastionlandBattlefield";');
	});
});
