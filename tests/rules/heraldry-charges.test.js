import { describe, expect, it } from "vitest";
import { CHARGE_SCALE, FESS_POINT, IMAGE_SCALE, TINCTURES, placementBox } from "../../module/rules/heraldry.js";
import {
	CHARGES,
	CHARGE_GROUPS,
	CHARGE_LICENCE,
	HERALDIC_ART,
	HERALDIC_ART_COPYRIGHT,
	HERALDIC_ART_ILLUSTRATOR,
	chargeCredits,
	chargeLineColor,
	chargeNotice,
	chargePlacement,
	tintCharge
} from "../../module/rules/heraldry-charges.js";
import { contrast } from "../../module/rules/colour.js";
import { FIRST_SHAPE } from "../../module/rules/shield-shapes.js";
import { PUBLIC_DOMAIN } from "../public-domain-sources.js";

const color = (key) => TINCTURES.find((tincture) => tincture.key === key).color;

/** A shipped charge in miniature: a lined root, a group of lines, charge parts, and a stroked line with no fill. */
const CHARGE = [
	'<svg xmlns="http://www.w3.org/2000/svg" width="279" height="332" fill="#000" viewBox="45 67 279 332">',
	'<g fill="#000"><path fill="#f3f3f3" d="M50 70h5v5z"/><rect width="5" height="5" fill="#f3f3f3"/></g>',
	'<path fill="none" stroke="#000" d="M60 80h2"/>',
	"</svg>"
].join("");

describe("tintCharge", () => {
	it("paints the charge in the tincture and its lines in sable", () => {
		const tinted = tintCharge(CHARGE, color("gules"));
		expect(tinted.match(/fill="#b0261e"/g)).toHaveLength(2);
		expect(tinted.match(/(fill|stroke)="#1d1a17"/g)).toHaveLength(3);
		expect(tinted).toContain('fill="none"');
		expect(tinted).not.toMatch(/#f3f3f3|"#000"/);
	});

	it("takes a colour in capitals", () => {
		expect(tintCharge(CHARGE, "#B0261E")).toContain('fill="#b0261e"');
	});

	it("sizes only the drawing itself, its longest side to the size asked", () => {
		expect(tintCharge(CHARGE, color("or"))).toMatch(/^<svg[^>]* width="861" height="1024"/);
		expect(tintCharge(CHARGE, color("or"), 332)).toMatch(/^<svg[^>]* width="279" height="332"/);
		expect(tintCharge(CHARGE, color("or"))).toContain('<rect width="5" height="5"');
	});

	it.each(["red", "#000", "", "#b0261"])("refuses %j as a colour", (bad) => {
		expect(() => tintCharge(CHARGE, bad)).toThrow(TypeError);
	});

	it("refuses a drawing without a viewBox", () => {
		expect(() => tintCharge('<svg width="10" height="10"><path fill="#f3f3f3"/></svg>', color("or"))).toThrow();
	});
});

describe("chargeLineColor", () => {
	it.each(TINCTURES.filter(({ key }) => key !== "sable"))("gives $key charges sable lines", ({ color: tincture }) => {
		expect(chargeLineColor(tincture)).toBe(color("sable"));
	});

	it("lightens a sable charge's lines enough to show its detail, short of argent", () => {
		const line = chargeLineColor(color("sable"));
		expect(contrast(line, color("sable"))).toBeGreaterThan(2);
		expect(contrast(line, color("argent"))).toBeGreaterThan(3);
	});

	it("lightens the lines of other near-blacks", () => {
		expect(chargeLineColor("#000000")).not.toBe(color("sable"));
		expect(chargeLineColor("#555555")).toBe(color("sable"));
	});
});

describe("chargePlacement", () => {
	const painting = { width: 420, height: 498 };

	it("puts a charge in the middle of the shield, on its fess point", () => {
		const { x, y, scale } = chargePlacement(painting, FIRST_SHAPE);
		expect(x).toBe(210);
		expect(y).toBeCloseTo(498 * FESS_POINT, 10);
		expect(scale).toBe(CHARGE_SCALE);
	});

	it("keeps a tall charge clear of the shield's top and point", () => {
		const box = placementBox({ width: 279, height: 332 }, painting, chargePlacement(painting, FIRST_SHAPE));
		expect(box.y).toBeGreaterThan(0);
		expect(box.y + box.height).toBeLessThan(painting.height * 0.85);
	});

	it("arrives at a size the slider can reach", () => {
		expect(CHARGE_SCALE).toBeGreaterThanOrEqual(IMAGE_SCALE.min);
		expect(CHARGE_SCALE).toBeLessThanOrEqual(IMAGE_SCALE.max);
	});
});

describe("CHARGES", () => {
	it("names each drawing once, whatever the case, since Windows ignores it in file names", () => {
		const keys = CHARGES.map(({ key }) => key.toLowerCase());
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("takes each of the Book's drawings once, so no charge is offered twice under two names", () => {
		for (const field of ["svg", "href"]) {
			const taken = CHARGES.map((charge) => charge[field].toLowerCase());
			expect(taken.filter((value, index) => taken.indexOf(value) !== index)).toEqual([]);
		}
	});

	it("offers no swastika, which the Book draws as a fylfot", () => {
		const swastika = /fylfot|swastika|gammadion/i;
		expect(CHARGES.filter(({ key, name, svg, href }) => [key, name, svg, href].some((text) => swastika.test(text)))).toEqual([]);
	});

	it("offers some charges in every group", () => {
		for (const group of CHARGE_GROUPS) expect(CHARGES.some((charge) => charge.group === group)).toBe(true);
	});

	it("lists each charge's drawings together, in one group", () => {
		const runs = CHARGES.map(({ key }) => key.split("-")[0]).filter((charge, index, all) => charge !== all[index - 1]);
		expect(new Set(runs).size).toBe(runs.length);
		const groups = new Map(CHARGES.map(({ key, group }) => [key.split("-")[0], group]));
		for (const { key, group } of CHARGES) expect(groups.get(key.split("-")[0])).toBe(group);
	});

	it.each(CHARGES)("$key is a well-formed entry from the Book of Traceable Heraldic Art", (charge) => {
		expect(charge.key).toMatch(/^[a-z][a-zA-Z]*-[a-z]$/);
		expect(CHARGE_GROUPS).toContain(charge.group);
		expect(charge.name.trim()).not.toBe("");
		expect(charge.svg).toMatch(/^[\w-]+\/[\w-]+\.svg$/);
		expect(charge.href).toMatch(/^[\w-]+\/#[\w-]+$/);
		expect(charge.sources.length).toBeGreaterThan(0);
		expect(charge.artists.length).toBeGreaterThan(0);
	});

	it.each(CHARGES)("$key is drawn after a public-domain source", ({ sources, artists }) => {
		for (const source of sources) {
			expect(Object.keys(PUBLIC_DOMAIN)).toContain(source);
			for (const artist of artists) {
				// An artist may come from any of a drawing's sources.
				expect(sources.some((each) => PUBLIC_DOMAIN[each]?.includes(artist))).toBe(true);
			}
		}
	});
});

/** What the licence asks an attribution to keep: the creator, the copyright notice, the licence and its disclaimer, and a link to the work. */
const LICENCE_NOTICES = [HERALDIC_ART_ILLUSTRATOR, HERALDIC_ART_COPYRIGHT, CHARGE_LICENCE.short, CHARGE_LICENCE.url];

describe("chargeCredits", () => {
	const credits = chargeCredits();

	it("keeps the Book's creator, copyright notice and licence", () => {
		for (const notice of LICENCE_NOTICES) expect(credits).toContain(notice);
		expect(credits).toContain(`[Book of Traceable Heraldic Art](${HERALDIC_ART})`);
		expect(credits).toContain("without warranties");
	});

	it("says what was changed, and that the licence covers only the drawings", () => {
		expect(credits).toMatch(/Changes made/);
		expect(credits).toMatch(/covers only the drawings/);
	});

	it.each(CHARGES)("credits $key", ({ key, href, sources, artists, adaptedBy }) => {
		const row = credits.split("\n").find((line) => line.startsWith(`| ${key}.svg |`));
		expect(row).toBeDefined();
		expect(row).toContain(`${HERALDIC_ART}${href}`);
		for (const text of [...sources, ...artists]) expect(row).toContain(text);
		if (adaptedBy) expect(row).toMatch(new RegExp(`\\| ${adaptedBy} \\|$`));
	});

	it("keeps a pipe in a name from breaking the table", () => {
		const [row] = chargeCredits([{ key: "x-a", name: "A | B", href: "x/#a", sources: ["S"], artists: ["A"] }]).split("\n").slice(-2);
		expect(row).toContain("A \\| B");
	});
});

describe("chargeNotice", () => {
	it.each(CHARGES)("credits $key in its own file", (charge) => {
		const notice = chargeNotice(charge);
		for (const text of [charge.name, ...charge.sources, ...charge.artists, `${HERALDIC_ART}${charge.href}`, ...LICENCE_NOTICES]) {
			expect(notice).toContain(text);
		}
		if (charge.adaptedBy) expect(notice).toContain(`Adapted by ${charge.adaptedBy}.`);
		else expect(notice).not.toContain("Adapted by");
	});
});
