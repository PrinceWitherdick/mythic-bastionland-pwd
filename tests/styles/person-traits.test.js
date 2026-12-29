import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { declarations } from "../mocks/css.js";

const root = join(import.meta.dirname, "..", "..");
const read = (...path) => readFileSync(join(root, ...path), "utf8");
const page = read("styles", "mythic-bastionland.css");
const chat = read("styles", "chat.css");
const part = read("templates", "apps", "parts", "person-traits.hbs");

/** What one rule declares, by its exact selector. */
const rule = declarations;

describe("what's told of a person", () => {
	it("is drawn by one part, in a hex's list and on a chat card alike", () => {
		expect(read("mythic-bastionland.js")).toContain('"bastionland.person-traits": templatePath("apps/parts/person-traits.hbs")');
		expect(read("templates", "apps", "parts", "hex-spark.hbs")).toContain('{{> "bastionland.person-traits" person}}');
		expect(read("templates", "chat", "people.hbs")).toContain('{{> "bastionland.person-traits"}}');
	});

	it("puts the tables told apart over those that read on as one, then their figures and what they've heard", () => {
		const order = ["{{#each keyed}}", "{{#each phrases}}", "{{stats}}", "{{heard}}"].map((piece) => part.indexOf(piece));
		expect(order.every((at) => at >= 0)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		// Two lists, so a word that stands after a heading is never beside one that stands without.
		expect(part).toContain('<ul class="bastionland-person__traits bastionland-person__traits--keyed">');
		expect(part.match(/<ul class="bastionland-person__traits[ "]/g)).toHaveLength(2);
	});

	it("stands a table behind a mark, its name said aloud and shown when pointed at but not written beside it", () => {
		expect(part).toContain('{{#*inline "personMark"}}{{#if icon}}<i class="{{icon}}" inert></i>{{else}}<span class="bastionland-person__key">{{label}}</span>{{/if}}{{/inline}}');
		expect(part).toContain('{{#if icon}} data-tooltip="{{label}}" aria-label="{{label}}: {{#if parts}}{{#each parts}}{{key}} {{text}}{{#unless @last}}, {{/unless}}{{/each}}{{else}}{{text}}{{/if}}"{{/if}}');
		// The table's name and nothing more: a tooltip never gives a page.
		expect(part).not.toMatch(/data-tooltip="[^"]*page/i);
	});

	it("stands each word under the heading of the column it came from, the mark before the first, and words kept together as they are", () => {
		expect(part).toContain('<span class="bastionland-person__part">{{#if @first}}{{> personMark ..}}{{/if}}<span class="bastionland-person__words"><span class="bastionland-person__key">{{key}}</span> {{text}}</span></span>');
		expect(part).toContain('<span class="bastionland-person__part">{{> personMark}}<span class="bastionland-person__words">{{text}}</span></span>');
		expect(part).toContain('<li class="bastionland-person__trait{{#if minor}} is-minor{{/if}}"');
	});

	it("lays the tables on two columns: a whole row for one told apart, half for one that reads on, in the order written", () => {
		const traits = rule(page, ".bastionland-person__traits");
		expect(traits).toMatchObject({ display: "grid", "grid-template-columns": "var(--person-columns)", "list-style": "none" });
		expect(traits["grid-auto-flow"]).toBeUndefined();
		// The row's own columns are the list's, gap and all, so its second word stands in the list's second column.
		const wide = rule(page, ".bastionland-person__traits--keyed > .bastionland-person__trait");
		expect(wide).toMatchObject({ "grid-column": "1 / -1", display: "grid", "grid-template-columns": "var(--person-columns)" });
		expect(wide.gap).toBe("0 var(--person-gap)");
		expect(traits.gap).toMatch(/ var\(--person-gap\)$/);
		expect(rule(page, ".bastionland-person__traits--keyed .bastionland-person__part:only-child")["grid-column"]).toBe("1 / -1");
	});

	it("sets each mark on the baseline of its words, paler for the last looked for", () => {
		expect(rule(page, ".bastionland-person__part")).toMatchObject({ display: "flex", "align-items": "baseline" });
		expect(rule(page, ".bastionland-person__trait").color).toBe("var(--bastionland-ink)");
		expect(rule(page, ".bastionland-person__trait.is-minor").color).toBe("var(--bastionland-ink-soft)");
	});

	it("stacks the words where there's no room for two, and holds two tables to a row where there's room for four", () => {
		const narrow = /@container \(max-width: [0-9.]+rem\) \{[\s\S]*?\n\}/.exec(page.slice(page.indexOf(".bastionland-person__told {")))?.[0] ?? "";
		expect(narrow).toMatch(/\.bastionland-person__traits,\s*\.bastionland-person__traits--keyed > \.bastionland-person__trait \{\s*grid-template-columns: minmax\(0, 1fr\);/);
		expect(narrow).toMatch(/\.bastionland-person__traits--keyed \.bastionland-person__part:not\(:first-child\) \{\s*padding-left: var\(--person-mark\);/);
		expect(rule(page, ".bastionland-person__told")["container-type"]).toBe("inline-size");
		expect(page).toMatch(/@container \(min-width: 40rem\) \{\s*\.bastionland-person__traits \{\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
	});

	it("keeps Foundry's margin off its entries, as every list laid in rows does", () => {
		const rows = /:is\(([^)]*)\) > li \{\r?\n\tmargin: 0;/.exec(page);
		expect(rows?.[1]).toContain(".bastionland-person__traits");
	});

	it("draws no mark or word under the floor, and every mark in the same room", () => {
		// The mark's room and the gap after it are what the first column is wider by.
		expect(rule(page, ".bastionland-person__part > i")).toMatchObject({ "font-size": "var(--bastionland-font-floor)", width: "calc(var(--person-mark) - 0.4rem)" });
		expect(rule(page, ".bastionland-person__part").gap).toBe("0.4rem");
		expect(rule(page, ".bastionland-person__key")["font-size"]).toBe("var(--bastionland-font-note)");
	});

	it("draws how they look and sound no larger than the rest: they lead by coming first", () => {
		for (const sheet of [page, chat]) expect(sheet).not.toMatch(/\.bastionland-person__traits(--\w+)?( [^{,]*)? \{[^}]*font-size/);
	});

	it("hands a hex's people the People page's tables, which tell the words they keep run together apart", () => {
		const pane = read("module", "apps", "hex-gm-part.js");
		expect(pane).toContain("const peopleTables = sparkTablesOf(index, PEOPLE_PAGE)?.tables ?? [];");
		expect(pane).toContain("sparkView(spark, peopleTables)");
		expect(read("module", "actions", "hex-lore.js")).toContain("personLayout(person.traits, armsLabels(t), tables)");
	});

	it("lays a chat card's people out as a hex's, but for even columns, a card having no width to spare", () => {
		expect(rule(chat, ".bastionland-card__person .bastionland-person__traits")).toEqual({ "--person-columns": "repeat(2, minmax(0, 1fr))" });
		expect(chat).not.toMatch(/\.bastionland-person__(trait|part|words|key)\b[^{]*\{/);
	});

	it("spaces its parts by the gap, whatever margin a page or a card gives a paragraph or a list", () => {
		expect(rule(page, ".bastionland-person__told")).toMatchObject({ display: "flex", "flex-direction": "column" });
		expect(rule(page, ".bastionland-person__told > *").margin).toBe("0");
	});
});
