import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { declarations } from "../mocks/css.js";

const root = join(import.meta.dirname, "..", "..");
const sheets = Object.fromEntries(["mythic-bastionland.css", "chat.css", "gm-toolkit.css"].map((name) => [name, readFileSync(join(root, "styles", name), "utf8")]));

/** Foundry's root size, which `rem` is measured against. */
const REM = 16;

/** What one rule declares, by its exact selector. */
const rule = (sheet, selector) => declarations(sheets[sheet], selector);

/** A `rem` length in pixels. */
const pixels = (value) => Number(/^([0-9.]+)rem$/.exec(value)?.[1]) * REM;

/*
 * What the offline centring audit listed on 2026-12-27, each measured on its drawn pixels (probe-ink.mjs in the
 * gallery rig, at 1x, 1.25x and 1.5x) before and after. The Caps face's line box is centred on its small capitals
 * (module/fonts.js), so whatever centres full capitals or figures by that line stands them about 2px high, and an
 * icon on the line stands 2px over small capitals beside it. All are within a pixel now.
 */
describe("figures, capitals and marks centred on their ink", () => {
	it("draws a Site's step number in the body face, whose line is centred on capitals and figures", () => {
		// 2.5px above the ring's middle in the Caps face; within half a pixel in the body face.
		const number = rule("mythic-bastionland.css", ".bastionland-site__step-number");
		expect(number).toMatchObject({ display: "inline-grid", "place-items": "center", "font-family": "var(--bastionland-font-body)" });
	});

	it("lays an NPC's or Structure's Armour button out as a block, the shield on the line of its A and figure as on a Knight's", () => {
		// Foundry's flex button centred the two by their line boxes: the A and the figure stood 2px over the shield.
		const button = rule("mythic-bastionland.css", ".bastionland-page button.bastionland-armour--score");
		expect(button).toMatchObject({ display: "block", "font-family": "var(--bastionland-font-caps)", "line-height": "inherit" });
		for (const moved of ["align-items", "vertical-align", "top", "translate", "transform"]) expect(button[moved], moved).toBeUndefined();
		const badge = readFileSync(join(root, "templates/actor/parts/armour-badge.hbs"), "utf8");
		expect(badge.match(/<i class="fa-solid fa-shield-halved" inert><\/i> A\{\{system\.armour\}\}/g)).toHaveLength(2);
	});

	it("drops a table's die to the small capitals of Due, and leaves it be beside To roll", () => {
		// Due, in the Caps face, hung 2px under its die. To roll is in the face of the words around it, the body face
		// in a Knight's Property, the one list that has the die: its capitals stand on the die's middle as it is.
		expect(rule("gm-toolkit.css", ".bastionland-page .bastionland-item__book-roll > i:has(+ .bastionland-item__due)")).toEqual({ position: "relative", top: "0.125em" });
		expect(rule("gm-toolkit.css", ".bastionland-item__due")["font-family"]).toBe("var(--bastionland-font-caps)");
		expect(rule("gm-toolkit.css", ".bastionland-item__unrolled")).toEqual({ "margin-inline-start": "0.25em" });
		expect(sheets["gm-toolkit.css"]).not.toMatch(/\.bastionland-item__unrolled\)/);
		// The die comes straight before its mark, with nothing between for the rule to miss.
		const die = readFileSync(join(root, "templates/actor/parts/renewal-die.hbs"), "utf8");
		expect(die).toContain('<i class="fa-solid fa-dice-d6" inert></i>{{#if due}}{{#if unrolled}}<span class="bastionland-item__unrolled">');
		expect(die).toContain('{{else}}<span class="bastionland-item__due">');
	});

	it("sizes the painter's tincture names and the chooser's kept scores in whole pixels", () => {
		// 16.8px names stood a pixel over their chips; a 22.4px figure in a 41.6px box up to 1.4px under its middle.
		expect(pixels(rule("mythic-bastionland.css", ".bastionland-page .bastionland-heraldry-painter__swatch")["font-size"]) % 1).toBe(0);
		const score = rule("mythic-bastionland.css", ".bastionland-page .bastionland-chooser__score .bastionland-box");
		expect(pixels(score.height) % 1).toBe(0);
		expect(pixels(score["font-size"]) % 1).toBe(0);
	});

	it("lifts the figure in a card's score box half a pixel, with a pixel under it", () => {
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-scores--card .bastionland-box")).toMatchObject({ height: "2rem", "padding-bottom": "1px", "line-height": "1" });
	});

	it("letters the disc of each who writes in a note together at the system's smallest size, on a whole-pixel line of its own", () => {
		// Foundry's are 14px by 15px with a 10px letter. Measured on drawn pixels at 1x, 1.25x, 1.5x and 2x: within a pixel.
		const writers = ".bastionland-page prose-mirror.collaborating menu .concurrent-users";
		const disc = rule("mythic-bastionland.css", `${writers} .scene-player`);
		expect(disc).toMatchObject({ "box-sizing": "border-box", "font-family": "var(--bastionland-font-body)", "font-size": "var(--bastionland-font-floor)", "font-weight": "normal", "text-transform": "uppercase" });
		expect(disc.width).toBe(disc.height);
		// Foundry rules each disc a pixel all round, in its writer's colour: the line fills what's left.
		expect(pixels(disc["line-height"])).toBe(pixels(disc.height) - 2);
		for (const laid of ["display", "align-items", "place-items", "padding", "top", "translate", "transform"]) expect(disc[laid], laid).toBeUndefined();
		// The page laid over the disc's middle, its writer's colour left as a ring: black on a dark colour couldn't be read.
		expect(disc.color).toBe("var(--bastionland-ink)");
		expect(disc["background-image"]).toMatch(/^radial-gradient\(circle closest-side, var\(--bastionland-paper\) .+ !important$/);
		// The icon beside them has a box as even as theirs, or the two round apart by where the menu lies.
		expect(rule("mythic-bastionland.css", `${writers} > i`)).toMatchObject({ margin: "0", "font-size": "var(--bastionland-font-floor)" });
		expect(pixels(disc.height) % 2).toBe(0);
	});

	it("raises the die of an inline roll to the figures beside it, in cards and windows", () => {
		expect(rule("chat.css", ":is(.bastionland-card, .bastionland-page) a.inline-roll > i")).toEqual({ position: "relative", top: "-0.05em" });
	});
});
