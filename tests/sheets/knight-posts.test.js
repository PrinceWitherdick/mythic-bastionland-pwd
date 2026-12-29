import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r/g, "");
const lang = JSON.parse(read("languages/en.json"));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

const handlebars = Handlebars.create();
handlebars.registerHelper("checked", (value) => (value ? "checked" : ""));
handlebars.registerHelper("localize", (key) => lookup(key) ?? key);
handlebars.registerHelper("or", (...values) => values.slice(0, -1).some(Boolean));

/** The Posts block of the Knight's page, on its own. */
const sheet = read("templates/actor/knight-sheet.hbs");
const start = sheet.lastIndexOf("<section", sheet.indexOf('data-block="posts"'));
const block = handlebars.compile(sheet.slice(start, sheet.indexOf("</section>", start) + "</section>".length));

const row = (more = {}) => ({ domainId: "d1", domain: "Bramblewatch", opens: true, member: "", post: "Steward", unproven: "", leave: null, ...more });

describe("the Posts block on the Knight's page", () => {
	it("says the Knight holds nothing, and offers a seat where there's one to take", () => {
		const html = block({ posts: { rows: [], canTake: true } });
		expect(html).toContain(lookup("bastionland.posts.empty"));
		expect(html).toContain('data-action="takeSeat"');
		expect(block({ posts: { rows: [], canTake: false } })).not.toContain('data-action="takeSeat"');
	});

	// The user's call (2026-12-24): founding a Domain is here, not in the title bar.
	it("offers to found a Domain while the Knight rules none, beside Take a Seat or alone", () => {
		const alone = block({ posts: { rows: [], canTake: false, canFound: true } });
		expect(alone).toContain('data-action="foundDomain"');
		expect(alone).toContain(lookup("bastionland.posts.found"));
		expect(alone).toContain(`data-tooltip="${lookup("bastionland.posts.foundHint")}"`);
		expect(alone).not.toContain('data-action="takeSeat"');
		const both = block({ posts: { rows: [], canTake: true, canFound: true } });
		expect(both.match(/class="bastionland-adds"/g)).toHaveLength(1);
		expect(both.indexOf('data-action="takeSeat"')).toBeLessThan(both.indexOf('data-action="foundDomain"'));
		// A ruler has the Domain as a row to open instead, and with nothing to offer there's no empty line of buttons.
		const ruling = block({ posts: { rows: [row({ post: "Ruler" })], canTake: false, canFound: false } });
		expect(ruling).not.toContain("foundDomain");
		expect(ruling).not.toContain("bastionland-adds");
	});

	it("names the Domain, opening it for whoever can see it, and the post held there", () => {
		const html = block({ posts: { rows: [row()], canTake: false } });
		expect(html).toContain('data-domain-id="d1"');
		expect(html).toMatch(/data-action="openPostDomain">Bramblewatch</);
		expect(html).toContain("<strong>Steward</strong>");
		expect(block({ posts: { rows: [row({ opens: false })] } })).not.toContain("openPostDomain");
	});

	// The user's call: hovering a post says what it is, in the book's words once the PDF is imported.
	it("says what the post is on hover, and nothing where there's no line for it", () => {
		expect(block({ posts: { rows: [row({ postHint: "Rules in your absence" })] } })).toContain('<strong data-tooltip="Rules in your absence">Steward</strong>');
		expect(block({ posts: { rows: [row({ postHint: "" })] } })).toContain("<strong>Steward</strong>");
	});

	// postHint's own lines and postsByStanding's order are tested in tests/actions and tests/rules court.test.js.
	it("takes each post's line from the Domain sheet's own keys, every one of them read from the book", () => {
		const code = read("module/sheets/KnightSheet.js");
		expect(code).toMatch(/import \{[^}]*\bpostHint\b[^}]*\} from "\.\.\/actions\/court\.js"/);
		expect(code).toMatch(/import \{[^}]*\bpostsByStanding\b[^}]*\} from "\.\.\/rules\/court\.js"/);
		const prints = read("module/rules/book-prints.js");
		for (const key of ["steward", "marshal", "sheriff", "envoy", "circle"]) expect(prints).toContain(`"domain.council.${key}.hint"`);
		for (const role of ["retainer", "courtier", "petitioner", "seer"]) expect(prints).toContain(`"domain.court.roles.${role}.hint"`);
	});

	it("marks a post the Knight's Rank isn't worthy of yet, and lets whoever holds the Domain give it up", () => {
		const html = block({ posts: { rows: [row({ unproven: "Holds it too soon", leave: { action: "leaveSeat", label: "Leave the Seat" } })] } });
		expect(html).toContain('data-tooltip="Holds it too soon"');
		expect(html).toContain(lookup("bastionland.posts.unproven"));
		expect(html).toContain('data-action="leaveSeat"');
		expect(block({ posts: { rows: [row()] } })).not.toContain("bastionland-item__controls");
	});

	it("keeps its own place when the sheet is narrow", () => {
		expect(sheet).toMatch(/data-block="posts" style="--bastionland-narrow-order: \d+"/);
	});
});

describe("the window to take a seat", () => {
	const page = handlebars.compile(read("templates/dialogs/council-seat.hbs"));
	const seat = (value, more = {}) => ({ value, name: value, detail: "", checked: false, ...more });

	it("is one radio list across every Domain, a fieldset each, and one choice made", () => {
		const html = page({
			intro: "Which seat?",
			columns: 2,
			domains: [
				{ name: "Bramblewatch", seats: [seat("d1:steward", { checked: true, detail: "Held by Coll" }), seat("d1:circle")] },
				{ name: "Hollin", seats: [seat("d2:steward")] }
			]
		});
		expect(html.match(/<fieldset/g)).toHaveLength(2);
		expect(html.match(/type="radio" name="seat"/g)).toHaveLength(3);
		expect(html.match(/checked/g)).toHaveLength(1);
		expect(html).toContain("<legend>Hollin</legend>");
		expect(html).toContain("Held by Coll");
		// The fieldsets stand in a grid, as many columns as it's told.
		expect(html).toContain('<div class="bastionland-council-seat__domains" style="--seat-columns: 2">');
		// The window's width counts the same gap the grid has (seatWindow).
		expect(read("styles/chat.css")).toMatch(/\.bastionland-council-seat__domains \{[^}]*gap: 0\.6rem;/);
		expect(read("module/actions/court.js")).toContain("const SEAT_GAP_REM = 0.6;");
	});
});
