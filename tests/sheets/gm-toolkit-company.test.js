import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { beforeAll, describe, expect, it } from "vitest";
import { TOOLKIT_TABS } from "../../module/rules/gm-toolkit.js";

const root = join(import.meta.dirname, "..", "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const template = read("templates/actor/gm-toolkit/company.hbs");
const sheet = read("module/sheets/GmToolkitSheet.js");
const css = read("styles/gm-toolkit.css");
const en = JSON.parse(read("languages/en.json"));

/** The page as Foundry would draw it, with the shared score partial and words standing in for the language file's. */
function draw(context) {
	const H = Handlebars.create();
	H.registerPartial("bastionland.glance-scores", read("templates/actor/parts/glance-scores.hbs"));
	H.registerHelper("localize", (key) => key);
	H.registerHelper("or", (...values) => values.slice(0, -1).some(Boolean));
	return H.compile(template)({ tab: { cssClass: "active" }, ...context });
}

const scores = [
	{ key: "vig", abbr: "VIG", tail: "our", value: 9, max: 12, save: null },
	{ key: "cla", abbr: "CLA", tail: "rity", value: 11, max: 11, save: null },
	{ key: "spi", abbr: "SPI", tail: "rit", value: 7, max: 7, save: null },
	{ key: "guard", value: 4, max: 6 }
];
const who = (uuid, name, more = {}) => ({ uuid, name, img: "x.webp", tags: [], acts: false, harmLabel: "x", scores, armour: 0, conditions: [], ...more });
const band = {
	short: false,
	columns: [
		who("Actor.k", "Eve the Silk Knight", { tags: ["Anna", "Knight-Errant", "Glory 4"], armour: 2, conditions: [{ label: "Fatigued", hint: "x" }], arms: [{ id: "w", name: "Longsword", tags: "d8, long", attack: "" }], followers: [{ uuid: "Actor.f", name: "Hawk" }] }),
		who("Actor.s", "Bramble", { tags: ["Charger", "Trample d8"] }),
		who("Actor.q", "Tam", { tags: ["Squire"], slain: true }),
		{}
	]
};

let GmToolkitSheet;

beforeAll(async () => {
	// Just enough of Foundry for the sheet and what it imports to load.
	globalThis.foundry = {
		applications: {
			api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: {} },
			apps: { ImagePopout: class {} },
			sheets: { ActorSheetV2: class {} }
		}
	};
	({ GmToolkitSheet } = await import("../../module/sheets/GmToolkitSheet.js"));
});

describe("the Toolkit's Company page", () => {
	// The user's ask: the first tab, so the Company's scores are what the Toolkit opens on.
	it("is the first page on the rail, and the one the Toolkit opens on", () => {
		expect(TOOLKIT_TABS[0]).toBe("company");
		const { initial, tabs } = GmToolkitSheet.TABS.primary;
		expect(initial).toBe("company");
		expect(tabs[0]).toMatchObject({ id: "company", icon: "fa-solid fa-people-group", label: "bastionland.gmToolkit.tabs.company" });
		expect(GmToolkitSheet.PARTS.company.template).toMatch(/actor\/gm-toolkit\/company\.hbs$/);
		expect(en.bastionland.gmToolkit.tabs.company).toBe("The Company");
		// A page and a tab at once, as every page of the Toolkit is.
		expect(template).toContain('<section class="tab bastionland-page bastionland-gm-toolkit__page {{tab.cssClass}}" data-group="primary" data-tab="company">');
	});

	it("draws a band for each Knight, a column for each of the four it may hold", () => {
		const html = draw({ bands: [band, { short: true, columns: [who("Actor.k2", "Osric"), {}, {}, {}] }] });
		expect(html.match(/<article class="bastionland-gm-toolkit__band(?: is-short)?">/g)).toHaveLength(2);
		expect(html).toContain('<article class="bastionland-gm-toolkit__band is-short">');
		// Nobody there still holds the column, so each kind keeps its own down the page.
		expect(html.match(/class="bastionland-gm-toolkit__band-part[^"]*"/g)).toHaveLength(8);
		expect(html.match(/class="bastionland-gm-toolkit__band-part is-empty" aria-hidden="true"/g)).toHaveLength(4);
		// Their scores as their own sheet's front page has them, from the partial a Knight's page shows their Squire with.
		expect(template).toContain('{{> "bastionland.glance-scores" this}}');
		expect(html.match(/<div class="bastionland-scores bastionland-scores--card">/g)).toHaveLength(4);
		expect(html).toContain('<i class="fa-solid fa-shield-halved" inert></i> A2');
		expect(html).toContain(">Fatigued</span>");
	});

	it("says who plays a Knight and how they stand, what they hold, and who follows them", () => {
		const html = draw({ bands: [band] });
		expect(html).toContain('<span class="bastionland-item__tags"><span>Anna</span><span>Knight-Errant</span><span>Glory 4</span></span>');
		expect(html).toMatch(/<p class="bastionland-squire-card__arms"><span>Longsword <span class="bastionland-item__tags">d8, long<\/span><\/span> <\/p>/);
		expect(html).toMatch(/<p class="bastionland-squire-card__arms bastionland-gm-toolkit__followers"><em>bastionland\.companions\.label<\/em> <span><button type="button" class="bastionland-item__name" data-action="openCompanyActor" data-uuid="Actor\.f">Hawk<\/button><\/span> <\/p>/);
		// A Slain Squire greys, as on their Knight's page.
		expect(html).toContain('<div class="bastionland-gm-toolkit__band-part is-slain">');
		expect(read("styles/mythic-bastionland.css")).toMatch(/\.bastionland-gm-toolkit__band-part\.is-slain \.bastionland-steed__img,\s*\.bastionland-squire-card\.is-slain > :first-child \.bastionland-steed__img \{\s*filter: grayscale\(1\);\s*opacity: 0\.6;\s*\}/);
	});

	// The user's call: read and click through. Nothing on the page rolls or changes anything.
	it("opens a sheet from a name or a picture, and does nothing else", () => {
		const html = draw({ bands: [band] });
		const actions = [...html.matchAll(/data-action="(\w+)"/g)].map(([, action]) => action);
		expect(new Set(actions)).toEqual(new Set(["openCompanyActor"]));
		// A picture and a name for each of the three drawn, and the follower's name.
		expect(actions).toHaveLength(7);
		for (const control of ["rollSaveOf", "takeDamageOf", "attackWith", "bastionland.harm-button"]) expect(template).not.toContain(control);
		expect(html).not.toMatch(/<(input|select|textarea)\b/);
		// The sheet reads everybody without the controls of whoever plays them, whoever owns them.
		expect(sheet).toContain("return { img: actor.img, slain: Boolean(actor.system.slain), ...glanceView(actor), ...more, tags: more.tags.filter(Boolean) };");
		expect(sheet).toContain("arms: armsHeld(actor)");
		expect(sheet).toContain("openCompanyActor: GmToolkitSheet.#onOpenDocument,");
	});

	it("has a cross to take out a Knight the Referee added, shown while they're pointed at, and none on anybody else", () => {
		const added = { short: true, columns: [who("Actor.k2", "Osric", { tags: ["No player"], leaves: true }), who("Actor.s2", "Grey"), {}, {}] };
		const html = draw({ bands: [band, added] });
		expect(html.match(/data-action="leaveCompany"/g)).toHaveLength(1);
		expect(html).toMatch(/<button type="button" class="bastionland-icon bastionland-reveal bastionland-steed__end" data-action="leaveCompany" data-uuid="Actor\.k2" data-tooltip="bastionland\.gmToolkit\.company\.remove"/);
		expect(html.match(/bastionland-gm-toolkit__band-part bastionland-reveal-host"/g)).toHaveLength(1);
		expect(en.bastionland.gmToolkit.company.remove).toBe("Take them out of the Company");
		// It stands in the name's own row, which centres the two on each other: measured in the rig at 1x, 1.25x and 1.5x.
		expect(html).toMatch(/Osric<\/button>\s*<button [^>]*data-action="leaveCompany"/);
		expect(read("styles/mythic-bastionland.css")).toMatch(/\.bastionland-steed__title \{\s*display: flex;\s*align-items: center;/);
		// Said where it can be found: in the page's hint, and where nobody is listed yet.
		expect(en.bastionland.gmToolkit.company.hint).toContain("Drag a Knight here from the Actors sidebar");
		expect(en.bastionland.gmToolkit.company.empty).toContain("drag them here from the Actors sidebar");
	});

	it("says so when nobody rides with the Company yet", () => {
		const html = draw({ bands: [], empty: "Nobody yet." });
		expect(html).toContain('<p class="bastionland-empty">Nobody yet.</p>');
		expect(html).not.toContain("bastionland-gm-toolkit__band");
		// Played alone no player owns anybody, so the line doesn't speak of one.
		expect(sheet).toContain('empty: t(isSolo() ? "gmToolkit.company.emptySolo" : "gmToolkit.company.empty")');
		expect(en.bastionland.gmToolkit.company.emptySolo).not.toMatch(/player/);
	});

	// Measured in the rig: a steed's column holds its score row from 46.5rem of page, and an Armour beside VIG from 66rem.
	it("runs four across where there's room, and two by two in a narrower window", () => {
		expect(css).toMatch(/\.bastionland-gm-toolkit__company \{\s*container: bastionland-company \/ inline-size;/);
		expect(css).toMatch(/\.bastionland-gm-toolkit__band \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);\s*grid-template-rows: repeat\(8, auto\);/);
		expect(css).toMatch(/@container bastionland-company \(min-width: 46\.5rem\) \{\s*\.bastionland-gm-toolkit__band \{\s*grid-template-columns: minmax\(0, 1\.35fr\) minmax\(0, 1fr\) minmax\(0, 1\.15fr\) minmax\(0, 1fr\);\s*grid-template-rows: repeat\(4, auto\);/);
		expect(css).toContain("@container bastionland-company (min-width: 46.5rem) and (max-width: 66rem) {");
		// Side by side they share their rows, so the scores stay level across a band.
		expect(css).toMatch(/\.bastionland-gm-toolkit__band-part \{\s*display: grid;\s*grid-row: span 4;\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: subgrid;/);
		expect(css).toMatch(/\.bastionland-gm-toolkit__band \.bastionland-scores--card \{\s*align-content: start;\s*\}/);
	});
});
