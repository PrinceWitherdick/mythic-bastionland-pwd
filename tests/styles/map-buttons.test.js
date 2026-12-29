import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const css = readFileSync(join(root, "styles", "mythic-bastionland.css"), "utf8");

/** The one rule what's held against a Realm's map is held by: Finish, and the bar Place the Company stands in. */
const rule = /button\.bastionland-realm-drawing__finish,\s*\.bastionland-company-bar \{([\s\S]*?)\n\}/.exec(css);
/** The look everything floating over the map shares: these and the combat ring's buttons. */
const floating = /button\.bastionland-map-button,\s*\.bastionland-company-tick,\s*#hud #bastionland-combat-ring \.bastionland-combat-ring__button \{([\s\S]*?)\n\}/.exec(css);

describe("the buttons held against a Realm's map", () => {
	it("are drawn alike, each made with the one class their size and look are written on", () => {
		const made = ["CompanyButton.js", "RealmDrawing.js"].flatMap((name) =>
			[...readFileSync(join(root, "module", "apps", name), "utf8").matchAll(/mapButton\(\{[^}]*?className: "(bastionland-[^" ]*(?:finish|company-button|company-reroll))"/g)].map(([, own]) => own));
		expect(made).toHaveLength(3);
		expect(readFileSync(join(root, "module", "apps", "ui.js"), "utf8")).toContain("button.className = `bastionland bastionland-map-button ${className}`;");
	});

	it("are Finish under the map and Place the Company over it, held in place alike", () => {
		expect(rule, "the shared rule for both map buttons").not.toBeNull();
		expect(rule[1]).toMatch(/position: fixed;/);
	});

	it("never animate to where the map has gone", () => {
		// Foundry's own `button` rule is `transition: 0.5s`, which is every property,
		// so each left and top set as the canvas pans would be slid to over half a second.
		expect(floating, "the floating buttons' shared rule").not.toBeNull();
		expect(floating[1]).toMatch(/\n\ttransition: none;/);
	});
});

describe("Place the Company", () => {
	// Its own rule, not its hover's, whose list it ends.
	const own = /(?<!,)\nbutton\.bastionland-company-button \{([\s\S]*?)\n\}/.exec(css);
	const ring = /\nbutton\.bastionland-company-button::after \{([\s\S]*?)\n\}/.exec(css);
	const frames = /@keyframes bastionland-company-call \{([\s\S]*?)\n\}/.exec(css);

	it("is filled in rubric and calls with a ring, so it isn't missed", () => {
		expect(own, "Place the Company's own rule").not.toBeNull();
		expect(own[1]).toMatch(/background: var\(--bastionland-rubric\);/);
		expect(ring, "the ring's rule").not.toBeNull();
		expect(ring[1]).toMatch(/animation: bastionland-company-call /);
	});

	/*
	 * The ring swelled as a box-shadow, which the browser repaints every frame
	 * for as long as the Company is off the map. A layer that only grows and
	 * fades is moved by the compositor instead.
	 */
	it("moves only its ring, by growing and fading it", () => {
		expect(frames, "the ring's keyframes").not.toBeNull();
		const animated = new Set([...frames[1].matchAll(/^\t\t([\w-]+):/gm)].map((match) => match[1]));
		expect([...animated].sort()).toEqual(["opacity", "scale"]);
		expect(own[1]).not.toMatch(/animation/);
	});

	it("holds still for those who ask for less motion", () => {
		expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n\tbutton\.bastionland-company-button::after \{\n\t\tcontent: none;/);
	});

	/** The setting's blanket rule stills what is inside a window; the ring is the button's own, on the body. */
	it("holds still under the system's own Reduce Motion too", () => {
		expect(css).toMatch(/:root\.bastionland-reduce-motion button\.bastionland-company-button::after \{\n\tcontent: none;/);
	});
});

describe("Re-roll, left of Place the Company", () => {
	const own = /(?<!,)\nbutton\.bastionland-company-reroll \{([\s\S]*?)\n\}/.exec(css);

	it("hangs off the bar's left end, so Place the Company stays centred over the map", () => {
		expect(own, "Re-roll's own rule").not.toBeNull();
		expect(own[1]).toMatch(/position: absolute;/);
		expect(own[1]).toMatch(/right: calc\(100% \+ 12px\);/);
		// As far from the button as the bar's own gap.
		expect(css).toMatch(/\n\.bastionland-company-bar \{\n\tdisplay: flex;\n\tgap: 12px;/);
	});

	it("is sized as the button is, and drawn as Finish is, in paper", () => {
		expect(css).toMatch(/\nbutton\.bastionland-map-button \{\n\twidth: auto;/);
		expect(floating, "the floating buttons' shared rule").not.toBeNull();
		// The rubric and the ring are Place the Company's alone.
		expect(own[1]).not.toMatch(/background|animation|padding|font-size/);
		expect(css).toMatch(/\nbutton\.bastionland-map-button:hover,\s*button\.bastionland-map-button:focus-visible,/);
	});
});

describe("Dry land only, beside Arrive at the Edge", () => {
	// Its own rule, not those it shares with the button, where it follows a comma.
	const own = /(?<!,)\n\.bastionland-company-tick \{([\s\S]*?)\n\}/.exec(css);

	it("stands as tall as the button, its box and words centred in that", () => {
		const bar = /\n\.bastionland-company-bar \{\n\tdisplay: flex;([\s\S]*?)\n\}/.exec(css);
		expect(bar, "the bar's own rule").not.toBeNull();
		// Stretched, which is a flex row's own way.
		expect(bar[1]).not.toMatch(/align-items/);
		expect(own, "the tick box's rule").not.toBeNull();
		// The row is .bastionland-check's, which centres the two; padding above or below would push them off the middle.
		expect(own[1]).toMatch(/\n\tpadding: 0 [\d.]+rem;/);
		expect(own[1]).toMatch(/font-family: var\(--bastionland-font-body\);/);
		expect(own[1]).not.toMatch(/\n\t(display|align-items|line-height|min-height):/);
	});

	it("steps aside with the button while a map is slid into place", () => {
		expect(css).toMatch(/body\.bastionland-map-sliding :is\([^)]*\.bastionland-company-bar\) \{\n\tdisplay: none;/);
	});
});
