import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHEET_FONTS } from "../../module/fonts.js";
import { declarations, split } from "../mocks/css.js";

const root = join(import.meta.dirname, "..", "..");
const sheets = Object.fromEntries(
	["mythic-bastionland.css", "chat.css", "gm-toolkit.css", "timeline.css", "core-windows.css", "straws.css", "tutorial.css", "settings.css"].map((name) => [
		name,
		readFileSync(join(root, "styles", name), "utf8")
	])
);

/** Foundry's root size, which `rem` is measured against. */
const REM = 16;

/**
 * Every badge that holds a glyph or a figure in the middle of a box of its own.
 * A box and a lettering size that both land on whole pixels leave the browser
 * nothing to round, which is what keeps the two centres together; see the
 * comment on `.bastionland-icon`.
 */
const BADGES = [
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-icon" },
	// The Places rows' marks for a telling and a note.
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-travels__mark" },
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-page .bastionland-knighthood-help" },
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-page .bastionland-heraldry-painter__arms-counterchange" },
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-site__step-number" },
	// The seen-from-afar ring in the hex readout.
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-hex-readout__ring" },
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-page :is(.bastionland-chooser__group, .bastionland-knight-chooser__search-toggle)", font: ".bastionland-page .bastionland-chooser__group" },
	{ sheet: "mythic-bastionland.css", selector: ".bastionland-page .bastionland-welcome__read", box: ["height"] },
	{ sheet: "chat.css", selector: ".bastionland-save__die" },
	{ sheet: "chat.css", selector: ".bastionland-card__roll", box: ["min-width", "height"] }
];

/**
 * A `rem` length in pixels.
 * @param {string} value As the stylesheet writes it.
 * @returns {number}
 */
function pixels(value) {
	const length = /^([0-9.]+)rem$/.exec(value);
	expect(length, `${value} is not written in rem`).not.toBeNull();
	return Number(length[1]) * REM;
}

/** What one rule declares, by its exact selector. */
const rule = (sheet, selector) => declarations(sheets[sheet], selector);

describe("the badges that centre a glyph or a figure", () => {
	/*
	 * A disc of 25.6px around a glyph of 12.8px left the browser rounding the
	 * glyph a pixel and a half above the middle of the circle, which showed on
	 * the Knight sheet's Recovery rows. Whole pixels leave nothing to round.
	 */
	it.each(BADGES)("sizes $selector in whole pixels", ({ sheet, selector, box = ["width", "height"], font = selector }) => {
		const declarations = rule(sheet, selector);
		for (const side of box) expect(pixels(declarations[side]) % 1, `${side} of ${selector}`).toBe(0);
		// Where badges share their box, each sets its own lettering size.
		expect(pixels(rule(sheet, font)["font-size"]) % 1, `font-size of ${font}`).toBe(0);
	});

	/*
	 * A chat card's roll took the card's 18.9px line, so its figure stood 7px or
	 * 8px under the disc's top by where the card lay in the log. Measured offline
	 * with probe-card-roll.mjs: 7px above and below at every position.
	 */
	it("stands a chat card's roll in the middle of its disc", () => {
		const roll = rule("chat.css", ".bastionland-card__roll");
		expect(pixels(roll["line-height"]) % 1).toBe(0);
		expect(pixels(roll["padding-bottom"])).toBe(2);
		expect(pixels(roll["line-height"]) + pixels(roll["padding-bottom"])).toBe(pixels(roll.height));
	});

	/*
	 * A Site's points were numbered in a box that grew with its digits, which
	 * drew the ring around them as an ellipse. Only the bar's dropdown, which
	 * has a caret to house, is allowed to stretch.
	 */
	it("draws a Site point's number in a true circle", () => {
		const number = rule("mythic-bastionland.css", ".bastionland-site__number");
		expect(number.width).toBe(number.height);
		expect(number["border-radius"]).toBe("50%");
		expect(number["min-width"]).toBeUndefined();
		const stretched = [...sheets["mythic-bastionland.css"].matchAll(/^([^\n{]*\.bastionland-site__number) \{/gm)]
			.map((match) => match[1])
			.filter((selector) => selector !== ".bastionland-site__number");
		for (const selector of stretched) expect(selector).toContain("select.bastionland-site__number");
	});

	/* Measured: without the pixel, the Attack card's Damage sat 0.4 to 1.7px under the burst beside it. */
	it("lifts the Damage's figures level with the burst beside them", () => {
		const total = ".bastionland-card__damage-total";
		expect(rule("chat.css", total)["align-items"]).toBe("center");
		expect(rule("chat.css", `${total} i`)["line-height"]).toBe("1");
		const figures = rule("chat.css", `${total} strong`);
		expect(figures["line-height"]).toBe("1");
		expect(figures.position).toBe("relative");
		expect(figures.top).toBe("-1px");
		expect(pixels(figures["font-size"]) % 1).toBe(0);
	});

	/* Measured: 10px over the name's capitals and 10px under the last line's foot, at 1x, 1.25x and 1.5x. */
	it("stands who a card is about in the middle of their band", () => {
		const band = ".bastionland-card__result";
		expect(rule("chat.css", band).padding).toBe("0.5rem 0.6rem 0.25rem");
		expect(rule("chat.css", `${band}-who`)).toMatchObject({ "font-size": "1.5rem", "line-height": "1.75rem" });
		expect(rule("chat.css", `${band}-what`)).toMatchObject({ "font-size": "1.125rem", "line-height": "1.5rem" });
	});

	it("keeps the round icon buttons square, with room around the glyph", () => {
		const icon = rule("mythic-bastionland.css", ".bastionland-icon");
		expect(icon.width).toBe(icon.height);
		expect(pixels(icon.width) - pixels(icon["font-size"])).toBeGreaterThanOrEqual(8);
	});

	/*
	 * The Referee's own Myths take a word, Yours, in the row of d6 results.
	 * Only the width gives way to the word: the height and the lettering stay
	 * the whole pixels the d6 results are centred by. The word keeps the Caps
	 * face, centred on its small capitals, where the figures take the body's.
	 */
	it("widens the Myths window's Yours button and changes nothing else of the d6 results' box", () => {
		const own = rule("mythic-bastionland.css", ".bastionland-page .bastionland-chooser__group.bastionland-myth-chooser__own-group");
		expect(Object.keys(own).sort()).toEqual(["font-family", "line-height", "padding", "width"]);
		expect(own["font-family"]).toBe("var(--bastionland-font-caps)");
		// A button's own line, 26px at 1.25rem: even, as its box is.
		expect(own["line-height"]).toBe("normal");
		expect(own.width).toBe("auto");
		expect(own.padding).toMatch(/^0 /);
	});
});

/*
 * Letters off the middle of the chip, button or row that holds them: three
 * causes, each guarded below, over every stylesheet the system loads.
 */
const system = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
const css = system.styles.map((path) => readFileSync(join(root, path), "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule, its selectors split apart. Rules inside @supports and @media come out as their own. */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
	selectors: split(match[1].trim()).map((one) => one.trim()),
	body: match[2]
}));

/** Every template and script of the system's, as text. */
const sources = ["templates", "module"].flatMap((dir) =>
	readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.(hbs|js)$/.test(entry.name))
		.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
);

/** The system's own classes in a class attribute, its Handlebars left out. */
const classesIn = (value) => value.replace(/\{\{[^}]*\}\}/g, " ").split(/\s+/).filter((name) => /^bastionland-[\w-]+$/.test(name));

/** Each class's test for a selector whose last element carries it, built once. */
const lastElement = new Map();

/**
 * Whether a selector's last element is the one that carries the class. What
 * follows the class may hold brackets with spaces in them, as `:is(:hover, .a)`
 * does, a bracket within a bracket too.
 */
const endsWith = (selector, name) => {
	if (!selector.includes(name)) return false;
	if (!lastElement.has(name)) lastElement.set(name, new RegExp(`\\.${name}(?![\\w-])(?:[^\\s>+~()]|\\((?:[^()]|\\([^()]*\\))*\\))*$`));
	return lastElement.get(name).test(selector);
};

describe("centring the letters", () => {
	/*
	 * IM Fell's line box sat 0.07em under the middle of its capitals, so
	 * whatever was centred by it (a flex button, an icon and its words, a
	 * bullet and its label) came out a pixel or two high. Each face shares the
	 * same height out so the line box centres on the capitals, in the
	 * stylesheet and in the register Foundry draws from.
	 */
	/*
	 * IM Fell SC, the Caps face every button is set in, draws lowercase as small
	 * capitals 0.4375em tall, and a label such as "Start from a book Knight" is
	 * mostly those: centred on its capitals, it read 1–2px low (the user's call,
	 * 2026-11-15, measured offline and live). Its line box centres a shade above the
	 * small capitals' middle instead (see the sheet's note on the faces).
	 */
	it("gives IM Fell's faces a line box centred on their capitals, and the small-caps face a shade above its small capitals", () => {
		const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1]).filter((body) => body.includes("IMFell"));
		const registered = Object.values(SHEET_FONTS).flat().filter(({ urls }) => urls.some((url) => url.includes("IMFell")));
		expect([faces.length, registered.length]).toEqual([3, 3]);
		const pairOf = (smallCaps) => {
			const pairs = new Set([
				...faces.filter((face) => face.includes("IMFellEnglishSC") === smallCaps).map((face) => `${/ascent-override:\s*([\d.]+%)/.exec(face)?.[1]} ${/descent-override:\s*([\d.]+%)/.exec(face)?.[1]}`),
				...registered.filter(({ urls }) => urls[0].includes("IMFellEnglishSC") === smallCaps).map((font) => `${font.ascentOverride} ${font.descentOverride}`)
			]);
			expect([...pairs], "one pair, here and in the register").toHaveLength(1);
			return [...pairs][0].split(" ").map(parseFloat);
		};
		// Chrome's measures of IM Fell, in em: ascent 0.905, descent 0.363, capitals 0.6875; IM Fell SC's small capitals 0.4375.
		const [ascent, descent] = pairOf(false);
		expect(ascent + descent).toBeCloseTo(90.5 + 36.3, 0);
		expect(ascent - descent).toBeCloseTo(68.75, 0);
		// The small-caps face's line box centres 0.022em above its small capitals' middle, so they neither read low nor high.
		const caps = pairOf(true);
		expect((caps[0] - caps[1] - 43.75) / 2).toBeCloseTo(2.2, 1);
		// Chrome rounds each to whole pixels: an even sum halves in an even box, and at a button's 16px the two are 14 and 6.
		const px = (size) => caps.map((edge) => Math.round((edge * size) / 100));
		expect(px(16)).toEqual([14, 6]);
		for (const size of [14, 20]) expect((px(size)[0] + px(size)[1]) % 2, `${size}px`).toBe(0);
	});

	/*
	 * With the Caps face centred on its small capitals, what stands as tall as a
	 * capital is drawn otherwise: a die's figure in the body face (the same EB
	 * Garamond figures), and a small-caps pill's icon dropped to the small
	 * capitals' middle. A hex chip is a small-caps pill when its name has
	 * lowercase and no figures. Measured offline with centre.mjs: 0 findings.
	 */
	it("draws figures and small-caps pills' icons to suit the Caps face's line box", () => {
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-chooser__group")["font-family"]).toBe("var(--bastionland-font-body)");
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-chooser__group.bastionland-myth-chooser__own-group")["font-family"]).toBe("var(--bastionland-font-caps)");
		expect(rule("chat.css", ".bastionland-session-end__d6")["font-family"]).toBe("var(--bastionland-font-body)");
		expect(css).toMatch(/\.bastionland-pill--small-caps > i \{\s*position: relative;\s*top: 0\.125em;/);
		// A heading is all capitals, so the line beside it rises back to their middle (bullets.mjs: normal headings ≤1.2px).
		expect(css).toMatch(/\.bastionland-heading::after,\s*\.bastionland-oath \.bastionland-heading::before \{\s*position: relative;\s*top: -0\.125em;/);
		expect(readFileSync(join(root, "templates/chat/parts/hex-target.hbs"), "utf8")).toContain("{{#if smallCaps}} bastionland-pill--small-caps{{/if}}");
	});

	/*
	 * Other words all in capitals beside a mark: the Knight Ledger's dates with
	 * their rule line, and the Realm-drawing banner's title with its icon. Each
	 * mark rises by what its own line height wants, measured offline: the date's
	 * line 0.125em of the words' size, as a heading's at the same 1, and the
	 * banner's icon 0.1em, beside a title at 1.15 (probe-ledger-date.mjs 3px to
	 * ≤1px, probe-banner-ink.mjs 4px to ≤1px).
	 * A banner with a line under its title keeps its icon on the middle of both.
	 */
	it("raises the marks beside other all-capitals Caps words to the capitals' middle", () => {
		expect(rule("chat.css", ".bastionland-ledger-window .bastionland-ledger__date")["text-transform"]).toBe("uppercase");
		expect(rule("chat.css", ".bastionland-ledger__date::after")).toMatchObject({ position: "relative", top: "-0.125em" });
		const title = rule("chat.css", ".bastionland-rail-dialog__title");
		expect(title["text-transform"]).toBe("uppercase");
		const icon = rule("chat.css", ".bastionland-rail-dialog__banner:not(:has(.bastionland-rail-dialog__sub)) > i");
		expect(icon).toMatchObject({ position: "relative", top: `calc(-0.1 * ${title["font-size"]})` });
		expect(rule("chat.css", ".bastionland-rail-dialog__banner > i")).not.toHaveProperty("top");
	});

	/*
	 * A chat card's title icon stood 0.7 to 2px over its capitals, and is within
	 * a pixel once lowered by one (probe-title-ink.mjs at 1x, 1.25x and 1.5x,
	 * 2026-12-27).
	 */
	it("lowers a card title's icon to the middle of its capitals", () => {
		expect(rule("chat.css", ".bastionland-card:not(.bastionland-card--painted) .bastionland-card__title > i")).toEqual({ position: "relative", top: "1px" });
	});

	/*
	 * The Time page's "This Season: Harvest" is a heading, so all capitals, with
	 * the Season's leaf beside it at 0.75em: the leaf rises by the heading's
	 * 0.125em, 0.1667em of its own size. Measured offline by ink
	 * (probe-season-heading.mjs: 3.1–3.7px low before, ≤1px after, 2026-11-18).
	 */
	it("raises the Season's leaf to the middle of its heading's capitals", () => {
		expect(rule("mythic-bastionland.css", ".bastionland-heading")["text-transform"]).toBe("uppercase");
		const leaf = ".bastionland-gm-toolkit__section.bastionland-gm-toolkit__season > .bastionland-heading i";
		expect(css).toMatch(new RegExp(`${leaf.replace(/[.>]/g, "\\$&")},[^{]*\\{[^}]*font-size: 0\\.75em;`));
		expect(rule("gm-toolkit.css", leaf)).toEqual({ position: "relative", top: "-0.1667em" });
		expect(readFileSync(join(root, "templates/actor/gm-toolkit/time.hbs"), "utf8")).toContain('<h2 class="bastionland-heading"><i class="{{thisSeason.icon}}" inert></i> {{thisSeason.label}}</h2>');
	});

	/*
	 * The Places window's folding heads are headings, so all capitals, with a
	 * chevron before the words and a count after them in the body face: both rise
	 * to the capitals' middle, the same at either heading size. A ride's chevron,
	 * in a disc taller than a line of its words, is centred on their first line,
	 * and a row's title line opens with a strut as tall as the corner beside it,
	 * so the two share a middle when the terrain wraps under the title. Measured
	 * offline with render-tame.mjs's probe at 1×, 1.25× and 1.5× (2026-11-22):
	 * a filter pill's count 0.5px, a ride's
	 * chevron 0.2px, the corner against the title 0.3px; before, heads sat 0.6
	 * to 1.8px low, the ride's chevron 2.5px and a wrapped row's corner 4.9px.
	 * Heads again by ink with probe-fixall.mjs (2026-11-30), for the Caps face's
	 * new line: the small head's words round a pixel lower, so its marks rise less.
	 */
	it("raises a folding head's chevron and count to its capitals, and centres a ride's chevron on its first line", () => {
		const fold = rule("mythic-bastionland.css", ".bastionland-page .bastionland-travels__fold");
		expect(fold).toMatchObject({ display: "inline-flex", "align-items": "center", "text-transform": "inherit" });
		expect(rule("mythic-bastionland.css", ".bastionland-travels__fold > i")).toMatchObject({ position: "relative", top: "-0.21rem", "font-size": "0.7rem" });
		expect(rule("mythic-bastionland.css", ".bastionland-travels__fold > .bastionland-travels__count")).toMatchObject({ position: "relative", top: "-0.24rem", "font-family": "var(--bastionland-font-body)" });
		expect(rule("mythic-bastionland.css", ".bastionland-heading--small > .bastionland-travels__fold > i")).toEqual({ top: "-0.12rem" });
		expect(rule("mythic-bastionland.css", ".bastionland-heading--small > .bastionland-travels__fold > .bastionland-travels__count")).toEqual({ top: "-0.15rem" });
		// A filter pill's count is plain words inside the pill's block, moved by nothing.
		const count = rule("mythic-bastionland.css", ".bastionland-travels__count");
		expect(Object.keys(count).filter((name) => /^(display|line-height|padding|vertical-align|top|translate|transform|position)/.test(name))).toEqual([]);
		const ride = rule("mythic-bastionland.css", ".bastionland-travels-journey__ride");
		expect(ride).toMatchObject({ "font-size": "var(--bastionland-font-text)", "line-height": "1.3" });
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-travels-journey__unfold")).toMatchObject({
			"align-self": "start",
			height: "1.5rem",
			"margin-block": `calc((${ride["line-height"]} * ${ride["font-size"]} - 1.5rem) / 2)`
		});
		expect(rule("mythic-bastionland.css", ".bastionland-travels__open > .bastionland-travels__head::before").height)
			.toBe(rule("mythic-bastionland.css", ".bastionland-travels__corner")["min-height"]);
		const list = readFileSync(join(root, "templates/apps/parts/travels-list.hbs"), "utf8");
		expect(list).toContain('<i class="fa-solid fa-chevron-right" inert></i>\n\t\t<span>{{heading}}</span>\n\t\t{{#if count}}<span class="bastionland-travels__count">{{count}}</span>{{/if}}');
	});

	/*
	 * A Settings page's groups fold under their headings, each with a chevron
	 * after its hairline at the far right. The heading is all capitals, so the
	 * chevron rises to their middle as the hairline does, by the Places heads'
	 * own measure. Measured offline with the text-centring skill's audit at 1×,
	 * 1.25× and 1.5× (2026-12-26): 0.1px; with no rise, the chevron sat 3.3px low.
	 */
	it("raises a Settings group's chevron to its heading's capitals", () => {
		expect(rule("settings.css", ".bastionland-settings__head > .bastionland-heading > i")).toMatchObject({ position: "relative", top: "-0.21rem", order: "1", "font-size": "0.75rem" });
		// Turned over where it stands once open, so it keeps its middle.
		expect(rule("settings.css", ".bastionland-settings__group[open] > .bastionland-settings__head > .bastionland-heading > i")).toEqual({ rotate: "180deg" });
		const page = readFileSync(join(root, "templates/actor/parts/settings-tab.hbs"), "utf8");
		expect(page).toContain('<summary class="bastionland-settings__head"><h2 class="bastionland-heading">{{localize title}}<i class="fa-solid fa-chevron-down" inert></i></h2></summary>');
	});

	/*
	 * Icon-plus-label rows in the Caps face whose labels are mostly small
	 * capitals, so they centre on its line box as it stands: the welcome
	 * window's places (centred, not on the baseline) and the written Knight's
	 * Frame and No Picture buttons, which are the shared button with no rule of
	 * their own. Measured offline: centre.mjs and probe-own-knight-frame.mjs, 0
	 * findings at 1×/1.25×/1.5×.
	 */
	it("centres the welcome window's places and the written Knight's picture buttons on their small capitals", () => {
		const lang = JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8"));
		const label = (key) => key.split(".").reduce((node, part) => node?.[part], lang) ?? lang[key];
		const smallCaps = (text) => /\p{Ll}/u.test(text) && !/\d/.test(text);

		const where = rule("mythic-bastionland.css", ".bastionland-welcome__where dt");
		expect(where).toMatchObject({ display: "flex", "align-items": "center", "font-family": "var(--bastionland-font-caps)" });
		const welcome = readFileSync(join(root, "templates/apps/welcome.hbs"), "utf8");
		const terms = [...welcome.matchAll(/<dt><i class="[^"]+" inert><\/i> \{\{localize "([^"]+)"\}\}<\/dt>/g)].map((match) => label(match[1]));
		expect(terms).toHaveLength(5);
		expect(terms.filter((term) => !smallCaps(term))).toEqual([]);

		const ownKnight = readFileSync(join(root, "templates/apps/own-knight.hbs"), "utf8");
		for (const name of ["bastionland-own-knight__frame", "bastionland-own-myth__clear"]) {
			const button = new RegExp(`<button type="button" class="bastionland-button ${name}"[^>]*><i class="[^"]+" inert></i> \\{\\{localize "([^"]+)"\\}\\}</button>`).exec(ownKnight);
			expect(button, name).not.toBeNull();
			expect(smallCaps(label(button[1])), name).toBe(true);
			expect(rules.filter(({ selectors }) => selectors.some((selector) => selector.includes(name))), `${name} has no rule of its own`).toEqual([]);
		}
	});

	/*
	 * The welcome window's ticks stand in a column of their own on the first
	 * line, which they centre on by taking its line height, and the button to
	 * read the book is a cell of the grid, not a word in the sentence that
	 * wraps with it. Measured offline (probe-welcome.mjs): within 0.6px.
	 */
	it("keeps the welcome window's ticks on their first line and its path and button out of the sentence", () => {
		const row = ".bastionland-welcome :is(.bastionland-welcome__found, .bastionland-welcome__done)";
		expect(rule("mythic-bastionland.css", row)).toMatchObject({ display: "flex", "align-items": "flex-start" });
		expect(rule("mythic-bastionland.css", `${row} > i`)).toMatchObject({ flex: "none", "line-height": "inherit" });

		expect(rule("mythic-bastionland.css", ".bastionland-welcome__copy")).toMatchObject({ display: "grid", "align-items": "center" });
		const welcome = readFileSync(join(root, "templates/apps/welcome.hbs"), "utf8");
		const sentences = [...welcome.matchAll(/<p class="bastionland-welcome__done">([\s\S]*?)<\/p>/g)].map((match) => match[1]);
		expect(sentences.length).toBeGreaterThan(0);
		for (const sentence of sentences) expect(sentence).not.toMatch(/<(code|button)/);
	});

	/*
	 * The Phase's end and travelling by Night or in fog stack their two buttons. In a column a button's flex basis
	 * is its height, and Foundry's would draw it at that whatever its label
	 * needs. Measured offline (probe-phase-end.mjs): 0 findings.
	 */
	it("stacks a dialog's buttons without one taking its basis as its height", () => {
		expect(rule("chat.css", ".bastionland-stacked-dialog .form-footer")["flex-direction"]).toBe("column");
		expect(rule("chat.css", ".bastionland-stacked-dialog .form-footer button").flex).toBe("none");
	});

	/*
	 * A pill centres its letters by trimming its line box to them, which only
	 * a block can do. A button pill left as Foundry's flex box (the Chart's
	 * filters) kept the trim's padding without the trim, and its words rode
	 * high. The shared rule makes every button pill a block; no pill's own rule
	 * may turn it back into a flex box or a grid.
	 */
	it("never lays a pill out as a flex box or a grid", () => {
		const pillClasses = new Set(["bastionland-pill"]);
		for (const text of sources) {
			for (const match of text.matchAll(/class="([^"]*\bbastionland-pill\b[^"]*)"/g)) {
				for (const name of classesIn(match[1])) if (!name.startsWith("bastionland-pill")) pillClasses.add(name);
			}
		}
		expect(pillClasses.size).toBeGreaterThan(5);
		const flexed = rules.flatMap(({ selectors, body }) =>
			/(^|;|\s)display:\s*(inline-)?(flex|grid)/.test(body)
				? selectors.filter((selector) => [...pillClasses].some((name) => endsWith(selector, name)))
				: []
		);
		expect(flexed).toEqual([]);
		expect(css).toMatch(/button\.bastionland-pill[,\s][^{]*\{\s*display: inline-block;/);
	});

	/*
	 * Foundry's margin under every list entry but the last made a row of them
	 * taller than its last entry, which then sat lower than the rest: the
	 * Chart's key. Every list drawn across sets its entries' margin aside: a
	 * flex box that isn't a column, one a modifier turns into a row (NPC age
	 * pills), or a grid whose entries flow into columns (a single thread's
	 * Timeline).
	 */
	it("sets Foundry's entry margin aside in every list drawn as a row", () => {
		const lists = new Set();
		for (const text of sources) {
			for (const match of text.matchAll(/<(?:ul|ol)\b[^>]*class="([^"]*)"/g)) for (const name of classesIn(match[1])) lists.add(name);
		}
		const across = [...lists].filter((name) => {
			const own = rules.filter(({ selectors }) => selectors.some((selector) => endsWith(selector, name) && !/\s(li|>\s*li)\b/.test(selector)));
			const flexRow = own.some(({ body }) => /display:\s*(inline-)?flex/.test(body)) && !own.some(({ body }) => /flex-direction:\s*column/.test(body));
			return flexRow || own.some(({ body }) => /flex-direction:\s*row|grid-auto-flow:\s*column/.test(body));
		});
		expect(across.length).toBeGreaterThan(5);
		const shared = /:is\(([^)]*)\)\s*>\s*li\s*\{\s*margin: 0;/.exec(css);
		expect(shared, "the shared rule for lists drawn across").not.toBeNull();
		const named = new Set(shared[1].split(",").map((one) => one.trim().slice(1)));
		expect(across.filter((name) => !named.has(name))).toEqual([]);
		// A grid of named pictures, its last name level with the rest of its row.
		expect(named).toContain("bastionland-heraldry-painter__shapes");
	});

	/*
	 * A code or key box on the paper (the Keep Realm seed, a path, a note's key)
	 * is centred by its line box alone, as the offline audit measured it: no rule
	 * may pad it more above than below, set one side, or lay it out as a flex box
	 * or a grid.
	 */
	it("pads every code and key box alike above and below, and never as a flex box or a grid", () => {
		const boxes = rules.filter(({ selectors }) => selectors.some((selector) => /(?:^|[\s>])(?:code|kbd|:is\([^()]*\b(?:code|kbd)\b[^()]*\))$/.test(selector)));
		expect(boxes.length).toBeGreaterThan(3);
		const uneven = boxes.filter(({ body }) => {
			if (/padding-(top|bottom|block)/.test(body) || /(^|;|\s)display:\s*(inline-)?(flex|grid)/.test(body)) return true;
			const sides = /(?:^|;|\s)padding:\s*([^;]+)/.exec(body)?.[1].trim().split(/\s+/);
			return Boolean(sides) && (sides[2] ?? sides[0]) !== sides[0];
		});
		expect(uneven.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A shared button's or blank's flex basis (8rem, 10rem) is a width in a row,
	 * but straight down a column it became the box's height, and the words sat
	 * in the middle of a box 128px tall. The offline gallery measures these
	 * (fixture/item-read-uses, fixture/timeline-invite); each keeps its own size.
	 */
	it.each([
		["mythic-bastionland.css", ".bastionland-page--item .bastionland-rail-dialog__page > .bastionland-button"],
		["mythic-bastionland.css", ".bastionland-page .bastionland-structure__carries input"],
		["timeline.css", ".bastionland-timeline__invite > .bastionland-button"]
	])("keeps %s's %s to its own height in a column", (sheet, selector) => {
		expect(rule(sheet, selector).flex).toBe("none");
	});

	/*
	 * Buttons of Foundry's own dressed in the parchment's caps (a journal's Add
	 * Page and Save), and Edit this hex's buttons stretched to the dice boxes
	 * beside them, keep Foundry's flex box, which centres the words however tall
	 * the button grows: no rule on them sets its display, its line height or its
	 * padding above or below. The offline gallery measures them
	 * (fixture/hex-journal, fixture/journal-page-edit, fixture/hex-edit).
	 */
	it.each([
		".mythic-bastionland-journal .journal-sidebar button:not(.icon)",
		".mythic-bastionland-journal .form-footer button",
		".bastionland-hex-edit .form-fields > button"
	])("leaves %s centred by Foundry's flex box", (selector) => {
		const own = rules.filter(({ selectors }) => selectors.includes(selector));
		expect(own.length, `no ${selector} rule`).toBeGreaterThan(0);
		const moved = own.filter(({ body }) => /(^|;|\s)(display|line-height|padding|padding-(top|bottom|block)):/.test(body));
		expect(moved.map(({ body }) => body.trim())).toEqual([]);
		for (const { body } of own) {
			const font = /font-family:\s*([^;]+)/.exec(body)?.[1].trim();
			// The caps and body faces are IM Fell, whose line box is centred on its capitals (above).
			if (font) expect(["var(--bastionland-font-caps)", "var(--bastionland-font-body)"]).toContain(font);
		}
	});

	/*
	 * A button centring words in the caps face: at line height 1.15 Chrome set the
	 * words 1-2px above their small-capitals middle, and at 1.2 (19.2px) where the
	 * button fell decided which way they rounded, half a pixel over the middle or
	 * under it. Over it reads high, for the full capital above them (Places' Forest
	 * chip and Let the fog back, the user, 2026-11-30). The face's own line is an
	 * even 20px at 16px, so in an even box they always stand half a pixel under.
	 * sweep-sc.mjs and probe-travels-hex.mjs in the offline gallery, at 1x, 1.25x
	 * and 1.5x. What a button inherits from a rule not its own is past these tests.
	 */
	describe("a button in the Caps face", () => {
		const buttonClasses = new Set();
		const apart = new Set();
		for (const text of sources) {
			for (const [, value] of text.matchAll(/<button\b[^>]*?\sclass="([^"]*)"/g)) {
				const into = /\bbastionland-(pill|icon)\b/.test(value) ? apart : buttonClasses;
				for (const name of classesIn(value)) into.add(name);
			}
		}
		// Made in a script, with no markup to find them by.
		for (const name of ["bastionland-map-button", "bastionland-realm-drawing__finish", "bastionland-company-button", "bastionland-company-reroll", "bastionland-solo-tag"]) buttonClasses.add(name);
		// Badges that hold a figure alone, which is trimmed to itself or takes the line beside it.
		for (const name of ["bastionland-gm-toolkit__omen-number", "bastionland-armour--score"]) apart.add(name);
		for (const name of apart) buttonClasses.delete(name);

		/** Whether a selector's last element is a button of the system's, a pill or an icon aside. */
		const isButton = (selector) => {
			const last = /(?:[^\s>+~()]|\((?:[^()]|\([^()]*\))*\))+$/.exec(selector)?.[0].replace(/:(not|has)\((?:[^()]|\([^()]*\))*\)/g, "") ?? "";
			if (last.includes("::") || [...apart].some((name) => !buttonClasses.has(name) && endsWith(last, name))) return false;
			return /^button(?![\w-])/.test(last) || [...buttonClasses].some((name) => endsWith(last, name));
		};

		/** Rules that take the Caps face from a shared rule, not their own. */
		const SHARED = [
			".bastionland-page .bastionland-button--add",
			".bastionland-hex-lore__row button",
			".bastionland-hex-lore__grid > button",
			".bastionland-toolbar.bastionland-toolbar--actions button",
			".bastionland-realm-panel__swatch",
			".bastionland-realm-panel__swatch--wide",
			".bastionland-expand .bastionland-expand__restore",
			"button.bastionland-map-button",
			".bastionland-travels-chart__whole",
			".bastionland-timeline__menu > summary"
		];
		const buttons = rules
			.filter(({ selectors, body }) =>
				selectors.some((one) => SHARED.includes(one)) || (body.includes("font-family: var(--bastionland-font-caps)") && selectors.some(isButton)))
			.map(({ selectors, body }) => ({
				name: selectors.at(-1),
				set: Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, key, value]) => [key, value.trim()]))
			}));

		/** A written length in pixels; NaN for one the browser works out. */
		const written = (value) => {
			if (value === "0") return 0;
			const length = /^([\d.]+)(rem|px)$/.exec(value ?? "");
			return length ? Number(length[1]) * (length[2] === "rem" ? REM : 1) : NaN;
		};

		it("is found by its rule", () => {
			for (const name of SHARED) expect(rules.some(({ selectors }) => selectors.includes(name)), name).toBe(true);
			expect(buttons.map(({ name }) => name)).toEqual(expect.arrayContaining([
				".bastionland-dialog .form-footer button",
				".bastionland-myth-table thead button",
				".bastionland-session-end .bastionland-button",
				".bastionland-page button.bastionland-hex-lore__tab",
				".bastionland-guide-dialog .bastionland-guide__tab",
				"#players .bastionland-solo-tag"
			]));
		});

		it("keeps its words' own line", () => {
			// The Solo Play tag's 15px words take an even 18px, its padding a pixel lower: their own 19px stood them at 0 to -0.4px.
			const tag = buttons.find(({ name }) => name === "#players .bastionland-solo-tag");
			expect(tag.set).toMatchObject({ "line-height": "1.2", padding: "0.25rem 0.6em 0.125rem" });
			const broken = buttons.filter((button) => (button.set["line-height"] ?? "normal") !== "normal" && button !== tag);
			expect(broken.map(({ name, set }) => `${name} ${set["line-height"]}`)).toEqual([]);
		});

		// Measured by ink with probe-fixall.mjs at 1x, 1.25x and 1.5x (2026-11-30): half a pixel under at 1x.
		it("takes a pixel above its odd 19px line in the Chart's even box, and its own line in the Timeline's menus", () => {
			expect(rule("mythic-bastionland.css", ".bastionland-travels-chart__whole")).toMatchObject({ "padding-top": "1px", "font-size": "var(--bastionland-font-note)" });
			// Not the page's, which is what it would take were nothing written.
			expect(rule("timeline.css", ".bastionland-timeline__menu > summary")["line-height"]).toBe("normal");
		});

		it("is padded above and below by whole pixels", () => {
			const sides = (value) => (value ?? "").split(/\s+(?![^(]*\))/);
			const broken = buttons.flatMap(({ name, set }) => {
				const [top, , bottom = top] = sides(set.padding);
				return [top, bottom, ...sides(set["padding-block"]), set["padding-top"], set["padding-bottom"]]
					.filter((side) => side && !/^(var|calc|max)\(/.test(side) && !Number.isInteger(written(side)))
					.map((side) => `${name} ${side}`);
			});
			expect(broken).toEqual([]);
			expect(Number.isInteger(written(rule("mythic-bastionland.css", ".bastionland-toolbar--actions").padding.split(" ")[0]))).toBe(true);
		});

		/*
		 * A box and its line must be odd or even together, or the words fall between
		 * two pixels: 16px words stand on an even 20px, 15px and 0.95rem ones on an odd 19px.
		 */
		it("is odd or even in height as its words' line is", () => {
			const face = /@font-face\s*\{([^}]*IMFellEnglishSC[^}]*)\}/.exec(css)[1];
			const [ascent, descent] = ["ascent", "descent"].map((edge) => parseFloat(new RegExp(`${edge}-override:\\s*([\\d.]+)`).exec(face)[1]));
			const tokens = { "var(--bastionland-font-floor)": 14, "var(--bastionland-font-note)": 15, "var(--bastionland-font-text)": 15 };
			const broken = buttons.flatMap(({ name, set }) => {
				const size = tokens[set["font-size"]] ?? (written(set["font-size"]) || REM);
				const line = Math.round((ascent * size) / 100) + Math.round((descent * size) / 100);
				return ["height", "min-height", "--button-size"]
					.map((key) => [key, written(set[key])])
					.filter(([, height]) => height && height % 2 !== line % 2)
					.map(([key, height]) => `${name} ${key} ${height}px, its line ${line}px`);
			});
			expect(broken).toEqual([]);
		});
	});

	it("writes the solid button's height once, an even number of whole pixels", () => {
		// The solid button's height is written once, and everything as tall reads it.
		const solid = [...css.matchAll(/--bastionland-button-height:\s*([\d.]+rem)/g)].map((match) => match[1]);
		expect(solid).toHaveLength(1);
		const tall = [...css.matchAll(/[\s;{](height|min-height|--[\w-]+):\s*([^;}]+)/g)]
			// A score box's width, which only happens to be as much.
			.filter(([, name, value]) => name !== "--bastionland-score-max" && value.trim() === solid[0]);
		expect(tall.map(([, name]) => name)).toEqual(["--bastionland-button-height"]);
		expect(rule("mythic-bastionland.css", ".bastionland-session-end .bastionland-button").height).toBe("var(--bastionland-button-height)");
		const heights = [
			...solid,
			rule("chat.css", ".bastionland-window-finish").height,
			rule("chat.css", ".bastionland-ledger-window .bastionland-ledger__toolbar button").height
		];
		for (const height of heights) expect(pixels(height) % 2, height).toBe(0);
	});

	it("stands a chat card's 14px words half a pixel under the middle of an odd box", () => {
		expect(rule("chat.css", ":is(.bastionland-card__actions, .bastionland-card__gambit) button")).toEqual({ height: "calc(var(--input-height) + 1px)", "padding-top": "1px" });
	});

	it("sets a small-caps pill's words under the middle, never over it", () => {
		expect(rules.find(({ body }) => body.includes("--pill-baseline:")).body)
			.toContain("--pill-baseline: round(calc((var(--pill-height) + var(--pill-edge)) / 2 + var(--pill-drop)), var(--pill-dp));");
		const smallCaps = rules.find(({ selectors }) => selectors.includes(".bastionland-pill--small-caps")).body;
		for (const declaration of ["--pill-edge: 1ex;", "--pill-drop: calc((1cap - 1ex) / 8);"]) expect(smallCaps).toContain(declaration);
	});

	/*
	 * Came to pass's tick sits on the line, at its capitals' middle, 2px above
	 * the small capitals; it drops by what a small-caps pill's icon does: half
	 * IM Fell SC's capital less its small capital, (0.6875em − 0.4375em) / 2.
	 */
	it("drops Came to pass's tick to the small capitals' middle", () => {
		const icon = rule("mythic-bastionland.css", ".bastionland-season-events__mark > i");
		expect(icon.position).toBe("relative");
		expect(icon.top).toBe("0.125em");
	});

	it("centres a radio or tick box on the first line of a two-line choice, with no fixed nudge", () => {
		// The body font's line box is centred on its capitals, so the box's middle on the line's
		// middle is its capitals' too. A fixed em nudge set it 2–3px low (measured 2026-10-25).
		// With none chosen, Foundry would paint a radio's ring in the paper's own colour.
		expect(rule("mythic-bastionland.css", ':is(.bastionland-page, .bastionland-dialog .window-content) input[type="radio"]:indeterminate::before')).toMatchObject({ color: "var(--checkbox-background-color)", position: "static" });
		const input = rule("chat.css", ".bastionland-check:has(.bastionland-check__detail) > input");
		expect(input["line-height"]).toBe("inherit");
		expect(input["margin-block-start"]).toBe("calc((1lh - var(--checkbox-size)) / 2)");
	});

	/*
	 * The Domain's Landmarks, the Realm Appearance's arms tick and the Toolkit's
	 * "isn't on this Realm's map" button were measured offline (bullets.mjs,
	 * probe-radio-rows.mjs, probe-left-off.mjs: ≤0.8px at 1×, 1.25× and 1.5×,
	 * 2026-10-29) as they are drawn: the browser's own disc beside IM Fell, the
	 * shared tick row, and the banner's shared fact button. None may move its
	 * words off what was measured.
	 */
	it("keeps the Domain's Landmarks on the browser's own disc, down a column", () => {
		const list = rule("mythic-bastionland.css", ".bastionland-domain__landmarks");
		expect(list["list-style"]).toBe("disc");
		expect(list.display).toBeUndefined();
		const drawn = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-domain__landmarks") && /::?(before|after|marker)/.test(selector)));
		expect(drawn.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	it.each([
		".bastionland-realm-appearance__arms",
		".bastionland-gm-toolkit__fact--quiet",
		// The Domain sheet's "Worthiness proven" tick, on the shared tick row (measured 2026-11-05).
		".bastionland-domain__proven"
	])("leaves %s centred by the shared rule it builds on", (name) => {
		const own = rules.filter(({ selectors }) => selectors.some((selector) => endsWith(selector, name.slice(1))));
		expect(own.length, `no ${name} rule`).toBeGreaterThan(0);
		const moved = own.filter(({ body }) => /(^|;|\s)(display|line-height|padding|padding-(top|bottom|block)|vertical-align):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A choose-one list (pick-one.hbs), such as Courtesy's "Whose Court does … join?",
	 * names each choice in bold with no line under it: measured offline with
	 * probe-radio-rows.mjs on a three-Court list, the radio ≤0.8px off its capitals'
	 * middle at 1×, 1.25× and 1.5× (2026-11-05). Its rows are the shared tick row.
	 */
	it("draws a choose-one list's rows on the shared tick row, the list itself moving no row", () => {
		const list = readFileSync(join(root, "templates/dialogs/parts/pick-list.hbs"), "utf8");
		expect(list).toContain('<label class="bastionland-check">');
		expect(list).toContain('<span class="bastionland-check__label">');
		expect(readFileSync(join(root, "templates/dialogs/pick-one.hbs"), "utf8")).toContain('{{> "bastionland.pick-list"');
		const own = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-choice-list") && selector.includes("bastionland-check")));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|line-height|padding|padding-(top|bottom|block)|vertical-align|margin-block-start):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * Ending a Session numbers each situation ("Situation 1") beside its Roll and × buttons.
	 * Measured offline with probe-situations.mjs: the label's capitals sit 0.63px above the
	 * Roll button's at 1×, 1.25× and 1.5× (2026-11-07), centred by the row alone.
	 */
	it("centres an Ending a Session situation's number on its buttons by the row alone", () => {
		expect(rule("chat.css", ".bastionland-session-end__row")["align-items"]).toBe("center");
		const label = rule("chat.css", ".bastionland-session-end__situation");
		expect(Object.keys(label).filter((name) => /^(display|line-height|padding|vertical-align|top|translate|transform|margin)/.test(name))).toEqual([]);
	});

	/*
	 * A written Knight's sheet opens on a bar of its Ready tick, on the shared
	 * tick row, and Start from a book Knight; Choose a Knight's Edit this Knight
	 * button sits under the name. Both buttons are the shared icon button. The
	 * offline gallery draws them (fixture/own-knight, fixture/knight-chooser-own).
	 */
	it("leaves a written Knight's Ready tick and their sheet's and chooser's buttons centred by the shared rules", () => {
		const sheet = readFileSync(join(root, "templates/apps/own-knight.hbs"), "utf8");
		expect(sheet).toContain('<label class="bastionland-check bastionland-own-knight__ready">');
		expect(sheet).toMatch(/<button type="button" class="bastionland-button" data-action="startFromBook"/);
		expect(readFileSync(join(root, "templates/apps/knight-chooser.hbs"), "utf8")).toContain('class="bastionland-button bastionland-knight-chooser__edit"');
		expect(rule("mythic-bastionland.css", ".bastionland-own-knight__bar")["align-items"]).toBe("center");
		expect(Object.keys(rule("mythic-bastionland.css", ".bastionland-page .bastionland-own-knight__bar > .bastionland-button")).sort()).toEqual(["flex", "width"]);
		const own = rules.filter(({ selectors }) => selectors.some((selector) => ["bastionland-own-knight__ready", "bastionland-knight-chooser__edit"].some((name) => endsWith(selector, name))));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|line-height|padding|padding-(top|bottom|block)|vertical-align|margin-block-start):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A Pack card's Join, Roll, Call Off and Open Again buttons are the shared
	 * card action buttons, and its dice still to roll are the Attack card's dice
	 * with an empty face; the Knight sheet's Posts rows are the shared item rows,
	 * with the shared × badge and Take a Seat as the shared icon button. The
	 * offline gallery draws them (fixture/pack-open, fixture/pack-stalled,
	 * fixture/knight-posts): 0 findings at 1×, 1.25× and 1.5× (2026-11-11).
	 * Nothing of their own may move their letters off those rules.
	 */
	it("leaves a Pack card's buttons and dice and a Knight's Posts rows centred by the shared rules", () => {
		const pack = readFileSync(join(root, "templates/chat/pack.hbs"), "utf8");
		const actions = [...pack.matchAll(/<button ([^>]*data-pack-action="[\w-]+"[^>]*)>/g)].map((match) => match[1]);
		expect(actions).toHaveLength(4);
		for (const button of actions) expect(button).not.toMatch(/class=/);
		expect(pack.match(/<div class="bastionland-card__actions">/g)).toHaveLength(2);
		expect(pack).toContain('<span class="bastionland-die is-waiting"');
		const sheet = readFileSync(join(root, "templates/actor/knight-sheet.hbs"), "utf8");
		const posts = /<section class="bastionland-block" data-block="posts"[\s\S]*?<\/section>/.exec(sheet)?.[0] ?? "";
		expect(posts).toContain('<ul class="bastionland-items bastionland-court">');
		expect(posts).toContain('<div class="bastionland-item__line">');
		expect(posts).toMatch(/<button type="button" class="bastionland-icon" data-action="\{\{leave\.action\}\}"/);
		expect(posts).toMatch(/<div class="bastionland-adds">\s*\{\{#if posts\.canTake\}\}\s*<button type="button" class="bastionland-button" data-action="takeSeat"/);
		// Found a Domain is the same shared button beside it, spaced by the row's gap: both +0.5px, the small caps'
		// target, at 1×, 1.25× and 1.5×, and a planted 4px caught (fixture/knight-posts-empty and -found, 2026-12-24).
		expect(posts).toMatch(/\{\{#if posts\.canFound\}\}\s*<button type="button" class="bastionland-button" data-action="foundDomain"/);
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-card--pack|\.bastionland-die\.is-waiting(?![\w-])|data-block="posts"|data-pack-action/.test(selector)
			|| endsWith(selector, "bastionland-court")));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|line-height|padding|padding-(top|bottom|block)|vertical-align|margin-block-start|top|translate|transform):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * Take a Seat stands its Domains' radio lists up to three abreast in a grid, each
	 * row the shared tick row: probe-radio-rows.mjs on fixture/council-seat (four
	 * Domains, three columns) measured every radio ≤0.8px off its capitals' middle
	 * at 1×, 1.25× and 1.5× (2026-11-15). The Successor's × moved to the row's far
	 * right and shows on hover, the shared icon button still: probe-mark-row.mjs on
	 * fixture/knight-successor puts its box's middle 0.01px from the name's, the
	 * ink within the row limit (≤1.5px, as it measured before the move), and a
	 * planted 3px nudge was caught. The grid and the × may only lay out across.
	 */
	it("leaves Take a Seat's grid of radio rows and the Successor's × centred by the shared rules", () => {
		const seat = readFileSync(join(root, "templates/dialogs/council-seat.hbs"), "utf8");
		expect(seat).toContain('<div class="bastionland-council-seat__domains" style="--seat-columns: {{columns}}">');
		expect(seat).toContain('<label class="bastionland-check">');
		const sheet = readFileSync(join(root, "templates/actor/knight-sheet.hbs"), "utf8");
		expect(sheet).toMatch(/<button type="button" class="bastionland-icon bastionland-reveal bastionland-steed__end" data-action="clearSuccessor"/);
		// The Squire's × is the same button in the same row, so the Successor's measurement stands for it.
		expect(sheet).toMatch(/<button type="button" class="bastionland-icon bastionland-reveal bastionland-steed__end" data-action="clearSquire"/);
		expect(rule("mythic-bastionland.css", ".bastionland-steed")["align-items"]).toBe("center");
		expect(rule("mythic-bastionland.css", ".bastionland-steed__end")).toEqual({ "margin-inline-start": "auto" });
		const own = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-council-seat__domains") || endsWith(selector, "bastionland-steed__end")));
		const moved = own.filter(({ body }) => /(^|;|\s)(line-height|padding|padding-(top|bottom|block)|vertical-align|margin-block-start|align-items|align-self|top|translate|transform):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A Knight's page shows their Squire as a card: the conditions on them, and
	 * on their steed, are the sheet's own pills in the sheet's own row list, and
	 * the picture-and-name rows are the steed's. probe-squire-card.mjs on
	 * fixture/knight-squire (a harmed Squire with three conditions, three
	 * weapons and a pony) put every pill within 0.5px at 1×, 1.25× and 1.5×,
	 * every entry of a row on one line, and caught a pill pushed down (2026-12-23).
	 * The names are in the Caps face there: probe-mark-row.mjs put the ×'s ink
	 * within 1.6px of the name's full capitals, which is its small capitals on
	 * their mark, and caught a planted 3px. So the card may frame and space what
	 * it holds and set its names' face, and nothing else of its own may reach a
	 * pill, a row or the words' line.
	 */
	it("leaves the Squire card's pills and rows centred by the shared rules", () => {
		const glance = readFileSync(join(root, "templates/actor/parts/glance-scores.hbs"), "utf8");
		expect(glance).toContain('<ul class="bastionland-conditions">');
		expect(glance).toContain('<li><span class="bastionland-condition bastionland-pill is-derived is-active" data-tooltip="{{hint}}">{{label}}</span></li>');
		const sheet = readFileSync(join(root, "templates/actor/knight-sheet.hbs"), "utf8");
		const card = sheet.slice(sheet.indexOf('class="bastionland-squire-card'), sheet.indexOf("{{squireEmpty}}"));
		// Both rows are the steed's: a picture, then a name or a name over its tags.
		expect(card.match(/<div class="bastionland-steed">\s*<img class="bastionland-steed__img"/g)).toHaveLength(2);
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-(squire-card|scores--card)/.test(selector)) && !selectors.some((selector) => selector.includes(":where(")));
		expect(own.length).toBeGreaterThan(5);
		const reaching = own.filter(({ selectors }) => selectors.some((selector) => /bastionland-(condition|pill|steed__(text|title|end)|item__name|icon)\b/.test(selector)));
		expect(reaching.map(({ selectors }) => selectors.join(", "))).toEqual([".bastionland-squire-card .bastionland-item__name"]);
		expect(rule("mythic-bastionland.css", ".bastionland-squire-card .bastionland-item__name")).toEqual({ "font-family": "var(--bastionland-font-caps)", "letter-spacing": "0.03em" });
		// Their scores: probe-card-scores.mjs reads each name's, figure's and the Armour's ink against its row's solid box.
		// Full capitals in the Caps face sat 2.5px high, so the Virtues and the Armour are let down; Guard, mostly small
		// capitals, isn't. All then within 1.4px at 1×, 1.25× and 1.5×, and a planted 3px was caught (2026-12-23).
		expect(rule("mythic-bastionland.css", ".bastionland-scores--card .bastionland-score__name").padding).toBe("0.25rem 0 0");
		expect(rule("mythic-bastionland.css", ".bastionland-scores--card .bastionland-score__name--word")["padding-top"]).toBe("0");
		expect(rule("mythic-bastionland.css", ".bastionland-scores--card .bastionland-armour--score").padding).toBe("0.3125rem 0 0 0.75rem");
		const box = rule("mythic-bastionland.css", ".bastionland-page .bastionland-scores--card .bastionland-box");
		expect(box).toMatchObject({ display: "flex", "align-items": "center", "justify-content": "center", "line-height": "1" });
		for (const { selectors, body } of own) {
			expect(body, selectors.join(", ")).not.toMatch(/(^|;|\s)(vertical-align|top|translate|transform|text-box|text-box-trim):/);
		}
	});

	/*
	 * What the Squire's card does in play: a broken heart beside each name, a die
	 * beside each Virtue and crossed swords before each weapon. probe-mark-row.mjs
	 * on fixture/knight-squire put the die within 0.8px of its Virtue's capitals,
	 * the swords 0px from their weapon's, and the heart within 1.7px of the name's
	 * full capitals, where the × sits too, which is its small capitals on their
	 * mark, at 1×, 1.25× and 1.5× (2026-12-24).
	 */
	it("centres the Squire card's heart, dice and swords on the words beside them", () => {
		const css = "mythic-bastionland.css";
		expect(rule(css, ".bastionland-squire-card__attack")).toEqual({ display: "inline-flex", "align-items": "center", gap: "0.3em" });
		expect(rule(css, ".bastionland-squire-card__attack > i")).toEqual({ color: "var(--bastionland-rubric)", "font-size": "0.875em" });
		expect(rule(css, ".bastionland-score__die")["align-self"]).toBe("center");
		// The heart is the shared icon button in the ×'s own row, so the ×'s measurement stands for it too.
		const heart = readFileSync(join(root, "templates/actor/parts/harm-button.hbs"), "utf8");
		expect(heart).toContain('class="bastionland-icon bastionland-steed__end"');
		expect(rule(css, ".bastionland-steed__end ~ .bastionland-steed__end")).toEqual({ "margin-inline-start": "0" });
	});

	/*
	 * A Cast member on the Toolkit's Myths page carries a pawn, which brings them
	 * into the fight, beside the × that takes them out of the Cast. The pawn is
	 * drawn by the ×'s rules and nothing else, so it sits where the × does.
	 */
	it("draws a Cast member's pawn by the same rules as their ×, and moves it by none of its own", () => {
		const chip = readFileSync(join(root, "templates/actor/gm-toolkit/cast-actor.hbs"), "utf8");
		expect(chip).toMatch(/<button type="button" class="bastionland-gm-toolkit__cast-bring" data-action="bringCastActor"[^>]*><i class="[^"]+" inert><\/i><\/button>/);
		expect(rule("gm-toolkit.css", ".bastionland-gm-toolkit__cast-actor")["align-items"]).toBe("center");
		// Their shared rules name both in one :is(), so any mention of the class counts.
		const naming = (name) => rules.filter(({ selectors }) => selectors.some((selector) => new RegExp(`\\.${name}(?![\\w-])`).test(selector)));
		const [bring, drop] = ["bastionland-gm-toolkit__cast-bring", "bastionland-gm-toolkit__cast-drop"].map(naming);
		expect(bring.length).toBeGreaterThan(0);
		expect(bring.map(({ body }) => body.trim())).toEqual(drop.map(({ body }) => body.trim()));
	});

	/*
	 * The Toolkit's Sites page had its own Journal and Open the Site buttons,
	 * whose own line height and padding left their words off the middle in
	 * Foundry. They are the sheet's button now, held at their label's width
	 * beside the Site's line, and move their words by nothing of their own.
	 */
	it("draws a Site's Journal and Open the Site buttons as the sheet's own button", () => {
		const places = readFileSync(join(root, "templates/actor/gm-toolkit/places.hbs"), "utf8");
		const buttons = [...places.matchAll(/<button [^>]*bastionland-gm-toolkit__site-open[^>]*>/g)].map(([tag]) => tag);
		expect(buttons).toHaveLength(2);
		for (const tag of buttons) expect(tag).toMatch(/class="bastionland-button bastionland-gm-toolkit__site-open"/);
		expect(rule("gm-toolkit.css", ".bastionland-page .bastionland-gm-toolkit__site-open")).toEqual({ flex: "none" });
		const own = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-gm-toolkit__site-open")));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|height|min-height|line-height|padding|padding-(top|bottom|block)|align-items|vertical-align):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	// So is the button at a Cast's foot that sets a Battlefield out against it.
	it("draws a Cast's Battlefield button as the sheet's own button", () => {
		const cast = readFileSync(join(root, "templates/actor/gm-toolkit/cast.hbs"), "utf8");
		expect(cast).toMatch(/<button type="button" class="bastionland-button bastionland-gm-toolkit__cast-fight" data-action="fightCast"[^>]*><i class="[^"]+" inert><\/i> /);
		expect(rule("gm-toolkit.css", ".bastionland-page .bastionland-gm-toolkit__cast-fight").flex).toBe("none");
		const own = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-gm-toolkit__cast-fight")));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|height|min-height|line-height|padding|padding-(top|bottom|block)|align-items|vertical-align):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * The window that makes a Battlefield lists its ticks as every dialog does
	 * (.bastionland-check), striped: a row's own rules pad it alike above and
	 * below and move its words by nothing else, and the number beside a foe is
	 * centred on the row, not on the name's first line.
	 */
	it("pads a Battlefield's rows alike above and below, and centres the number beside a foe on its row", () => {
		const dialog = readFileSync(join(root, "templates/dialogs/battlefield.hbs"), "utf8");
		const rows = [...dialog.matchAll(/<label class="([^"]*bastionland-battlefield__row[^"]*)"/g)].map(([, classes]) => classes.replace(/\{\{.*?\}\}.*$/, "").trim());
		expect(rows.length).toBeGreaterThan(0);
		for (const classes of rows) expect(classes.split(" ")).toContain("bastionland-check");
		const [block, inline] = rule("chat.css", ".bastionland-battlefield__row").padding.split(/\s+/);
		expect(block).toBe("0.2rem");
		expect(inline).toBe("0.35rem");
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-battlefield__row(?![\w-])/.test(selector) && !selector.includes("__count")));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|height|min-height|line-height|padding-(top|bottom|block)|align-items|vertical-align):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
		expect(rule("chat.css", ".bastionland-dialog .bastionland-battlefield__count")).toMatchObject({ flex: "none", "align-self": "center" });
	});

	// The same window's folds, a Myth's Cast or whoever is filed together: the heading's name, count and arrow share
	// one centred row, padded as the rows under it, and the arrow is an element so the audit sees it.
	it("centres a Battlefield fold's heading on one row, padded as its rows are", () => {
		const head = rule("chat.css", ".bastionland-battlefield__fold > summary");
		expect(head).toMatchObject({ display: "flex", "align-items": "center", padding: rule("chat.css", ".bastionland-battlefield__row").padding });
		expect(head["line-height"]).toBeUndefined();
		expect(rule("chat.css", ".bastionland-battlefield__fold > summary > i")).toMatchObject({ flex: "none", width: "0.75rem", "font-size": "0.75rem" });
		const dialog = readFileSync(join(root, "templates/dialogs/battlefield.hbs"), "utf8");
		expect(dialog).toMatch(/<summary>\s*<span class="bastionland-battlefield__fold-name bastionland-as-named">\{\{name\}\}<\/span>\s*<span class="bastionland-battlefield__fold-count"[^>]*>\{\{count\}\}<\/span>\s*<i class="fa-solid fa-chevron-down" inert><\/i>\s*<\/summary>/);
	});

	// Its two columns are boxes of one width that begin and end level, and the words in each begin on one line: the
	// browser's 2px beside a fieldset is off, and what is set in for its stripe is pulled out again by as much.
	it("lines up a Battlefield's columns, and the words down each of them", () => {
		expect(rule("chat.css", ":where(.bastionland-dialog, .bastionland-item-window) fieldset").margin).toBe("0");
		const sides = rule("chat.css", ".bastionland-battlefield__sides");
		expect(sides.display).toBe("grid");
		expect(sides["align-items"]).toBeUndefined();
		const inset = rule("chat.css", ".bastionland-battlefield__row").padding.split(/\s+/)[1];
		expect(rule("chat.css", ".bastionland-battlefield__company > .bastionland-battlefield__row")["margin-inline"]).toBe(`-${inset}`);
		expect(rule("chat.css", ".bastionland-battlefield__lists")["margin-inline"].split(/\s+/)[0]).toBe(`-${inset}`);
		expect(rule("chat.css", ".bastionland-battlefield__head").padding.split(/\s+/)[1]).toBe(inset);
	});

	// A folder may be called Warbands, and a Myth's Cast anything: none of them is the rule word, in bold.
	it("marks every name in a Battlefield's lists as a name, not a rule", () => {
		const dialog = readFileSync(join(root, "templates/dialogs/battlefield.hbs"), "utf8");
		const names = [...dialog.matchAll(/<span class="([^"]*)">\{\{name\}\}<\/span>/g)].map(([, classes]) => classes.split(" "));
		expect(names).toHaveLength(4);
		for (const classes of names) expect(classes).toContain("bastionland-as-named");
	});

	// A Chronicle's or notes' words stand as far from the frame above as at the sides.
	it("insets the words of rich text on a sheet alike at the top and the sides", () => {
		expect(rule("mythic-bastionland.css", ".bastionland-page prose-mirror").padding).toBe("0");
		expect(rule("mythic-bastionland.css", ".bastionland-page .editor-content > :first-child")).toEqual({ "margin-top": "0" });
		expect(rule("mythic-bastionland.css", ".bastionland-page .editor-content > :last-child")).toEqual({ "margin-bottom": "0" });
		const shared = rule("mythic-bastionland.css", ".bastionland-page prose-mirror,\n.bastionland-page .editor-content");
		expect(shared.padding.split(/\s+/)).toHaveLength(1);
	});

	// The Domain's footer is a row, so its button's basis is a width: a third of the window.
	it("lays the Domain's footer button in a row", () => {
		expect(rule("mythic-bastionland.css", ".bastionland-domain__footer")["flex-direction"] ?? "row").toBe("row");
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-domain__footer .bastionland-button").flex).toMatch(/^0 0 /);
	});

	/*
	 * The Fog of War's buttons, in its window, beside a hex's visits and on the
	 * vantage card, and the tick box after Tell the players, were measured offline
	 * (mythic-fog/render.mjs: 0 to 0.7px at 1x, 1.25x and 1.5x, 2026-11-22) as the
	 * shared button and row draw them. The window's three, raised to a sheet button's
	 * height through --button-size, measured 0px at all three the same day. None may
	 * move its words off what was measured.
	 */
	it("draws the Fog of War's buttons by the shared rules, and its tick box on its words' middle with no nudge", () => {
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-(realm-fog__tools|travels-hex__fog)/.test(selector)));
		const moved = own.filter(({ body }) => /(^|;|\s)(height|min-height|line-height|padding|padding-(top|bottom|block)|align-items|vertical-align|top|transform):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
		expect(rule("mythic-bastionland.css", ".bastionland-hex-lore__told-lift")["align-items"]).toBe("center");
		expect(rule("mythic-bastionland.css", ".bastionland-hex-lore__told-lift > input")).toEqual({ flex: "none", margin: "0" });
	});

	/*
	 * The Wilderness Roll window's Add a result, Add a table and Reset buttons are
	 * the shared button, raised to a sheet button's height through --button-size
	 * as the Fog of War's are; a Wilderness card's Reset is the shared card action
	 * button. The offline gallery draws both (fixture/wilderness-own-table), and
	 * probe-wilderness-reset.mjs measured 0 off the middle at 1x, 1.25x and 1.5x
	 * (2026-12-14). None may move its words off what was measured.
	 */
	it("draws the Wilderness Roll window's buttons and a Wilderness card's Reset by the shared rules", () => {
		const tablesWindow = readFileSync(join(root, "templates/apps/wilderness-tables.hbs"), "utf8");
		expect(tablesWindow).toMatch(/<button type="button" class="bastionland-button bastionland-wilderness-tables__add" data-action="addRow"/);
		const tools = /<div class="bastionland-wilderness-tables__tools">([\s\S]*?)<\/div>/.exec(tablesWindow)?.[1] ?? "";
		const toolButtons = [...tools.matchAll(/<button [^>]*>/g)].map(([tag]) => tag);
		expect(toolButtons.length).toBeGreaterThan(0);
		for (const tag of toolButtons) expect(tag).toMatch(/class="bastionland-button"/);
		expect(rule("mythic-bastionland.css", ".bastionland-wilderness-tables :is(.bastionland-wilderness-tables__add, .bastionland-wilderness-tables__tools > .bastionland-button)"))
			.toEqual({ "--button-size": "var(--bastionland-button-height)" });
		const card = readFileSync(join(root, "templates/chat/wilderness.hbs"), "utf8");
		expect(card).toMatch(/<div class="bastionland-card__actions">\s*<button type="button" data-wilderness-reset="[^"]*"><i class="[^"]+" inert><\/i> /);
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-wilderness-tables__(add|tools\s*>)|data-wilderness-reset/.test(selector)));
		const moved = own.filter(({ body }) => /(^|;|\s)(display|height|min-height|line-height|padding|padding-(top|bottom|block)|align-items|vertical-align|top|transform|font-family):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A hex's pictures in Places: the line under each of the Referee's that says whether it's shown is the line
	 * under their note, word button and all, Add a Picture is one of the Lay of the Land's own buttons, and the
	 * cross over a picture is the shared icon button. A headless render of the hex's detail, as a Referee and as
	 * a player, measured 0 off the middle for each line and 0.5 for the button at 1x, 1.25x and 1.5x under both
	 * Foundry 13's styles and 14's, and flagged them at 3 once their icons were put out (2026-12-26). The tiles
	 * may move none of them off what was measured.
	 */
	it("draws a hex's pictures with the note's own lines and buttons, and their cross as the shared icon button", () => {
		const gm = readFileSync(join(root, "templates/apps/parts/hex-gm.hbs"), "utf8");
		const tiles = readFileSync(join(root, "templates/apps/parts/picture-tiles.hbs"), "utf8");
		expect(gm).toContain('{{> "bastionland.picture-tiles" this ');
		const lines = [...tiles.matchAll(/<p class="([^"]+)">\s*<i class="fa-solid [^"]+" inert><\/i>\s*<span>[^<]+<button type="button" class="([^"]+)"/g)];
		expect(lines.map(([, line, word]) => [line.split(" ")[0], word])).toEqual([
			["bastionland-hex-lore__told-state", "bastionland-hex-lore__told-tell"],
			["bastionland-hex-lore__told-state", "bastionland-hex-lore__told-tell"]
		]);
		expect(tiles).toMatch(/<button type="button" class="bastionland-icon bastionland-hex-pictures__remove bastionland-reveal" /);
		expect(gm).toMatch(/<div class="bastionland-hex-lore__grid">\s*<button type="button" data-action="addPicture" [^>]*><i class="fa-solid fa-image" inert><\/i> /);
		// Laid across, so spaced by the gap alone.
		const across = rules.find(({ selectors }) => selectors.some((selector) => selector.includes(".bastionland-omen-scenes") && selector.endsWith("> li")));
		expect(across.selectors.join(",")).toContain(".bastionland-hex-pictures");
		const own = rules.filter(({ selectors }) => selectors.some((selector) => selector.includes("bastionland-hex-pictures")));
		expect(own.length).toBeGreaterThan(0);
		// None reaches into the lines or the buttons it borrows.
		expect(own.flatMap(({ selectors }) => selectors).filter((selector) => /told-|hex-lore__grid|> i\b/.test(selector))).toEqual([]);
		// And the cross keeps the icon button's whole-pixel disc and glyph.
		const cross = own.filter(({ selectors }) => selectors.some((selector) => selector.includes("__remove")));
		const moved = cross.filter(({ body }) => /(^|;|\s)(display|width|height|min-height|line-height|font-size|padding|padding-(top|bottom|block)|align-items|vertical-align|transform):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * A Site's pictures, in its key and under the players' map, are a hex's tiles again: the same line under each
	 * of the Referee's, the same cross, and Add a Picture as the dashed bar that ends a list. A headless render of
	 * the Site's window, as a Referee and as a player, measured 0 off the middle for each line and 0.5 for the bar
	 * at 1x, 1.25x and 1.5x, with the icon buttons' glyphs dead centre on their 24px discs, and flagged the lines
	 * at 4 and the bar at 3.5 once they were put out (2026-12-26). The Site's own rules may move none of them.
	 */
	it("draws a Site's pictures with a hex's tiles, lines and cross, and adds one with the list's dashed bar", () => {
		const key = readFileSync(join(root, "templates/apps/site-key.hbs"), "utf8");
		// The very tiles a hex has, whose lines and cross are held to the note's above.
		expect(key.match(/\{\{> "bastionland\.picture-tiles" pictures listClass="bastionland-site__pictures" /g)).toHaveLength(2);
		expect(key).toMatch(/<button type="button" class="bastionland-button bastionland-button--add" data-action="addPicture" [^>]*><i class="fa-solid fa-image" inert><\/i> /);
		// A point's own is the shared icon button, beside the eye, in a row of their own.
		expect(key).toMatch(/<span class="bastionland-site__entry-tools">\s*\{\{#unless pictures\.full\}\}\s*<button type="button" class="bastionland-icon" data-action="addPicture" data-point="\{\{key\}\}"/);
		const players = readFileSync(join(root, "templates/apps/site-map.hbs"), "utf8");
		expect(players).toContain('{{> "bastionland.shown-pictures" pictures=pictures}}');
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-site__(pictures|entry-tools|shown)/.test(selector)));
		expect(own.length).toBe(3);
		// None reaches into the tiles, the lines or the buttons it borrows.
		expect(own.flatMap(({ selectors }) => selectors).filter((selector) => /[ >+~]/.test(selector.trim()))).toEqual([]);
		const moved = own.filter(({ body }) => /(^|;|\s)(height|min-height|line-height|font-size|font-family|padding|padding-(top|bottom|block)|vertical-align|top|transform):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * The hex a Site is in: in the Site's key, the hex chip the chat cards have with two icon buttons, or the
	 * dashed bar while it has none; in Places, a line for each Site of the hex, as the note's own; on the Toolkit's
	 * row, one of its chips. A headless render of the real sheet and of these templates measured no more than 0.5
	 * off the middle for a chip and 1 for an icon and its words at 1x, 1.25x and 1.5x, and flagged the chips once
	 * they were put out (2026-12-27). Nothing of the Site's own may move them off what was measured.
	 */
	it("draws a Site's hex with the shared hex chip, icon buttons, told lines and Toolkit chips", () => {
		const read = (file) => readFileSync(join(root, "templates", file), "utf8");
		const key = read("apps/site-key.hbs");
		const place = key.slice(key.indexOf("{{#with place}}"), key.indexOf("{{/with}}"));
		expect([...place.matchAll(/<button type="button" class="([^"]+)" data-action="(\w+)"/g)].map(([, classes, action]) => [action, classes])).toEqual([
			["chooseHex", "bastionland-icon"],
			["leaveHex", "bastionland-icon"],
			["chooseHex", "bastionland-button bastionland-button--add"]
		]);
		// The chip is the cards' own, there and for a Pond's partner in the Lay of the Land.
		expect(place).toContain('{{> "bastionland.hex-target" this action="showHex" ');
		expect(read("apps/parts/hex-gm.hbs")).toContain('{{> "bastionland.hex-target" this action="showPairedHex" ');
		// Laid across and spaced by the gap alone, and the only rule of the Site's own here.
		expect(rule("mythic-bastionland.css", ".bastionland-site__hex")).toEqual({ display: "flex", "align-items": "center", gap: "0.3rem" });
		expect(rules.filter(({ selectors }) => selectors.some((selector) => /site__hex/.test(selector)))).toHaveLength(1);
		const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
		const lines = [
			between(read("apps/parts/hex-gm.hbs"), "{{!-- The Sites in this hex", "{{!-- What the table has left open"),
			between(read("apps/parts/travels-hex-detail.hbs"), "{{#if sites.length}}", "{{!-- A heading of its own")
		].join("");
		expect(lines.match(/<p class="bastionland-hex-lore__told-state">\s*<i class="fa-solid fa-dungeon" inert><\/i>\s*<span>/g)).toHaveLength(3);
		expect(lines.match(/<p /g)).toHaveLength(3);
		const words = [...lines.matchAll(/<button type="button" class="([^"]+)"/g)].map(([, classes]) => classes);
		expect(words).toHaveLength(4);
		for (const classes of words) expect(classes).toMatch(/^bastionland-hex-lore__told-tell(\{\{#if sites\.length\}\} is-leading\{\{\/if\}\})?$/);
		// A word that starts its line moves across only.
		expect(rule("mythic-bastionland.css", ".bastionland-page button.bastionland-hex-lore__told-tell.is-leading")).toEqual({ "margin-left": "0" });
		const chips = [...read("actor/gm-toolkit/places.hbs").matchAll(/<(?:button type="button"|span) class="([^"]+)"[^>]*><i class="fa-solid fa-location-dot" inert><\/i> \{\{hex\}\}/g)].map(([, classes]) => classes);
		expect(chips).toEqual([
			"bastionland-gm-toolkit__chip bastionland-pill bastionland-gm-toolkit__chip--button",
			"bastionland-gm-toolkit__chip bastionland-pill"
		]);
	});

	/*
	 * Pressed to reveal a Myth or hide it, so a button: it keeps the chips' classes, which make a block of
	 * Foundry's flex box, and leads with its eye as the hex chip beside it does with its pin.
	 */
	it("draws a Myth's Hidden and Revealed chip as the hex chip beside it", () => {
		const myths = readFileSync(join(root, "templates", "actor/gm-toolkit/myths.hbs"), "utf8");
		expect(myths).toMatch(/<button type="button" class="bastionland-gm-toolkit__chip bastionland-pill bastionland-gm-toolkit__chip--button\{\{#if hidden\}\} is-hidden\{\{\/if\}\}" data-action="revealMyth"[^>]*><i class="fa-solid \{\{ifThen hidden 'fa-eye-slash' 'fa-eye'\}\}" inert><\/i> /);
	});

	/*
	 * The Realm Key lists a hex in every row, and a chip in each made the card busy: each is the scope alone at the
	 * row's right edge, the shared icon button. A headless render measured the glyph dead centre on a 24px disc and
	 * the words' capitals no more than 0.8 off the glyph's middle at 1x, 1.25x and 1.5x, and flagged a scope put 3
	 * out (2026-12-27, and again on 2026-12-28 once a card cleared Foundry's button from every icon button in it,
	 * as a dialog does: its least height made the disc an oval).
	 */
	it("ends a Realm Key's row with the scope alone, the shared icon button", () => {
		const read = (file) => readFileSync(join(root, "templates", file), "utf8");
		expect(read("chat/parts/hex-target.hbs")).toMatch(/\{\{#if iconOnly\}\}\s*<button type="button" class="bastionland-icon" [^>]*><i class="fa-solid fa-crosshairs" inert><\/i><\/button>/);
		const rows = [...read("chat/realm-key.hbs").matchAll(/<li class="([^"]*)">(.*)<\/li>/g)];
		expect(rows).toHaveLength(3);
		for (const [, classes, row] of rows) {
			expect(classes).toBe("bastionland-card__key-row");
			expect(row).toMatch(/^<span class="bastionland-card__key-words">.*<\/span>\{\{> "bastionland\.hex-target" where iconOnly=true\}\}$/);
		}
		// Foundry's button is cleared off it before .bastionland-icon, further down the sheet, gives it its whole pixels.
		const cleared = ":where(.bastionland-dialog .window-content, .bastionland-card) .bastionland-icon";
		expect(rules.find(({ selectors }) => selectors.includes(cleared)).body).toMatch(/min-height: 0;\s*margin: 0;\s*padding: 0;\s*border: none;/);
		expect(css.indexOf(cleared)).toBeLessThan(css.indexOf("\n.bastionland-icon {"));
		// Nothing of a card's own sizes or moves it.
		expect(rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-card.* \.bastionland-icon|hex-scope/.test(selector)))).toHaveLength(1);
		expect(rule("chat.css", ".bastionland-card__key-row")).toEqual({ display: "flex", "align-items": "center", gap: "0.3rem" });
		expect(rule("chat.css", ".bastionland-card__key-words")).toEqual({ flex: "1", "min-width": "0" });
	});

	/*
	 * Draw Straws and Seerbones build their cards in script, from the same parts (module/apps/table-card.js), so
	 * no template shows what they draw: each name is a pill, a hand's, the killer's mark or a Knight's, and
	 * everything to press in words is the shared button. A headless render measured 0 off the middle for every
	 * one of them at 1x, 1.25x and 1.5x, and flagged them once their padding was put out (2026-12-26). Neither
	 * game may move its words off what was measured.
	 */
	it("draws the names on a game over the whole screen as pills, and its buttons as the shared button", () => {
		const read = (file) => readFileSync(join(root, "module/apps", file), "utf8");
		const parts = read("table-card.js");
		expect(parts).toContain('el("button", "bastionland-button")');
		expect(parts).toContain('el("span", `bastionland-pill bastionland-table-card__label ${className}${active ? " is-active" : ""}`, words)');
		const screens = read("StrawDraw.js") + read("SeerbonesTable.js");
		expect(screens).toContain('label(drawer.name, "bastionland-straws__name", short)');
		expect(screens.match(/bastionland-seerbones__label/g)).toHaveLength(2);
		expect(screens.match(/pill\(.+, "bastionland-seerbones__label"/g)).toHaveLength(2);
		for (const game of ["straws", "seerbones"]) expect(screens).toContain(`"bastionland-page bastionland-table-card__card bastionland-${game}__card"`);
		// A pill made in script is found by no class attribute, so its own rule is held here: a block, padded through the pill's sums.
		expect(rule("mythic-bastionland.css", ".bastionland-table-card__label")).toEqual({
			display: "inline-block",
			padding: "var(--pill-padding-top, 0.0625rem) 0.6rem var(--pill-padding-bottom, 0.0625rem)",
			border: "var(--pill-border, 1px) solid var(--bastionland-rule)",
			"border-radius": "999px",
			color: "var(--bastionland-ink)",
			"font-size": "1rem"
		});
		// The button keeps the shared rule's box: only how it sits in its row is its own.
		expect(rule("mythic-bastionland.css", ".bastionland-table-card__actions .bastionland-button")).toEqual({ flex: "none", "min-width": "9rem" });
		// At a fraction of a pixel, the fists over the names left the names a pixel low at 1x (2026-12-24).
		expect(rule("mythic-bastionland.css", ".bastionland-seerbones__card")["--h"]).toMatch(/^round\(.+, 1px\)$/);
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-(table-card__(label|actions)|straws__(name|actions)|seerbones__(label|actions))/.test(selector)));
		expect(own.length).toBeGreaterThan(4);
		const pills = own.filter(({ selectors }) => selectors.some((selector) => /__(label|name)/.test(selector)));
		expect(pills.filter(({ body }) => /(^|;|\s)display:\s*(inline-)?(flex|grid)/.test(body)).map(({ selectors }) => selectors.join(", "))).toEqual([]);
		const moved = own.filter(({ body }) => /(^|;|\s)(line-height|padding-(top|bottom|block)|vertical-align|top|transform|font-family):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});

	/*
	 * The Tutorial's window (templates/apps/tutorial.hbs). Its buttons are the shared button, in rows
	 * where each keeps its own width; a step's number or tick stands on its title's line; the rail's
	 * tabs are the guide's own. Measured offline (probe-tutorial.mjs): five states of the window at
	 * 1x, 1.25x and 1.5x, 0 findings, and a button and a tab each flagged once pushed down (2026-12-25).
	 * Nothing of the window's own may move those words off what was measured.
	 */
	it("draws the Tutorial's buttons as the shared button and stands a step's mark on its title's line", () => {
		const template = readFileSync(join(root, "templates/apps/tutorial.hbs"), "utf8");
		const buttons = [...template.matchAll(/<button type="button" class="([^"]+)"/g)].map((match) => match[1]);
		// Every button is the shared one, a rail tab, or the quiet line of words that skips a step.
		expect(buttons.filter((classes) => !/^(bastionland-button|bastionland-guide__tab\b.*|bastionland-tutorial__skip)$/.test(classes))).toEqual([]);
		expect(buttons.filter((classes) => classes === "bastionland-button").length).toBeGreaterThan(5);
		// Each as wide as its words: in the row's flow it would take the shared button's basis.
		expect(rule("tutorial.css", ".bastionland-page .bastionland-tutorial__footer .bastionland-button")).toEqual({ flex: "none" });
		expect(rule("tutorial.css", ".bastionland-tutorial__actions")).toMatchObject({ display: "flex", "align-items": "center", gap: "0.6rem" });
		// A step is a row on its text's line, and the list's entries carry no margin of Foundry's.
		expect(rule("tutorial.css", ".bastionland-tutorial__step")).toMatchObject({ display: "flex", "align-items": "baseline", margin: "0" });
		expect(rule("tutorial.css", ".bastionland-tutorial__steps")).toMatchObject({ "flex-direction": "column", gap: "0", "list-style": "none" });
		// The words that skip a step are body text, so they sit on its capitals as the sentence beside them does.
		expect(rule("tutorial.css", ".bastionland-page button.bastionland-tutorial__skip")).toMatchObject({
			"font-family": "var(--bastionland-font-body)",
			"font-size": "var(--bastionland-font-note)",
			height: "auto",
			padding: "0"
		});
		const tutorial = [...sheets["tutorial.css"].matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({ selector: match[1].trim(), body: match[2] }));
		// No rule of the window's own nudges a button, a tab or a mark up or down.
		const nudged = tutorial.filter(({ selector, body }) => /button|guide__tab|__mark|__actions/.test(selector)
			&& /(^|;|\s)(line-height|padding-(top|bottom|block)|vertical-align|top|transform|translate):/.test(body));
		expect(nudged.map(({ selector }) => selector)).toEqual([]);
	});

	/*
	 * Roll a Person's weapon and armour: a shared tick row, then a blank with the shared die, then a list. A blank's own
	 * padding and fractional height left its words 1px over the label's capitals, and a fractional row gap left the list's
	 * 1px under its label's. With a whole-pixel box and gap the offline gallery (fixture/roll-person-arms and its three
	 * others, probe-person-arms.mjs) measured the words, die and list 0 off the label's capitals at 1x and 1.25x and 0.3
	 * at 1.5x (2026-12-27).
	 */
	it("stands what a rolled person carries level with its tick box's label, in whole pixels", () => {
		const window = readFileSync(join(root, "templates/apps/roll-person.hbs"), "utf8");
		const arm = /<div class="bastionland-spark__arm[^"]*">([\s\S]*?)\n\t\t<\/div>/.exec(window)?.[1] ?? "";
		expect(arm).toMatch(/<label class="bastionland-check"[^>]*>\s*<input type="checkbox"[^>]*>\s*<span class="bastionland-check__label">/);
		expect(arm).toMatch(/<div class="form-fields">\s*<input class="bastionland-blank(?:\{\{#if short\}\} bastionland-blank--short\{\{\/if\}\})?" type="text"[^>]*>\s*<button type="button" class="bastionland-icon" data-action="rollArms"/);
		const arms = rule("mythic-bastionland.css", ".bastionland-spark__arms");
		expect(arms).toMatchObject({ display: "flex", "flex-wrap": "wrap", "align-items": "center" });
		for (const gap of arms.gap.split(" ")) expect(Number.isInteger(pixels(gap)), `a ${gap} gap`).toBe(true);
		const blank = rule("mythic-bastionland.css", ".bastionland-page .bastionland-spark__arm .bastionland-blank");
		expect(Number.isInteger(pixels(blank.height))).toBe(true);
		// As much over the words as the underline takes under them.
		expect(blank.padding).toBe("1px 0.2rem 0");
		expect(rule("mythic-bastionland.css", ".bastionland-page .bastionland-blank")["border-bottom"]).toMatch(/^1px /);
		// Nothing else of the row's own moves a part of it up or down.
		const own = rules.filter(({ selectors }) => selectors.some((selector) => /bastionland-spark__(arms?|rarity)\b/.test(selector) && !/\.bastionland-blank$/.test(selector)));
		const moved = own.filter(({ body }) => /(^|;|\s)(height|min-height|line-height|padding|padding-(top|bottom|block)|vertical-align|top|transform|translate):/.test(body));
		expect(moved.map(({ selectors }) => selectors.join(", "))).toEqual([]);
	});
});
