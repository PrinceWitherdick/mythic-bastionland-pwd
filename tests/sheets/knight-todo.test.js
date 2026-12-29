import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const read = (path) => readFileSync(join(root, path), "utf8").replace(/\r/g, "");
const lang = JSON.parse(read("languages/en.json"));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

const handlebars = Handlebars.create();
handlebars.registerHelper("localize", (key) => lookup(key) ?? key);
handlebars.registerPartial("bastionland.table-sentence", read("templates/actor/parts/table-sentence.hbs"));

/** The Still to do line of the Knight's page, on its own. */
const sheet = read("templates/actor/knight-sheet.hbs");
const start = sheet.indexOf("{{#if todo.length}}");
const line = handlebars.compile(sheet.slice(start, sheet.indexOf("{{/if}}", sheet.indexOf("</nav>", start)) + "{{/if}}".length));

const tableStep = { key: "table", action: "openKnightTable", type: "", icon: "fa-dice-d6", label: "Roll on What Is in the Sack?", hint: "Roll once" };

describe("the Still to do line on the Knight's page", () => {
	it("stands between the header and the pages, so it shows whichever page is open", () => {
		expect(start).toBeGreaterThan(sheet.indexOf("</header>"));
		expect(start).toBeLessThan(sheet.indexOf('data-tab="knight"'));
		// The Squire's page and the empty page of a Knight still to be chosen have nothing to finish.
		for (const other of ["squire-sheet", "knight-unchosen"]) expect(read(`templates/actor/${other}.hbs`)).not.toContain("bastionland-todo");
	});

	it("draws nothing once there's nothing left to do", () => {
		expect(line({ todo: [] }).trim()).toBe("");
		expect(line({}).trim()).toBe("");
	});

	it("gives each thing a button for the sheet action that does it", () => {
		const html = line({ todo: [{ key: "ability", action: "createItem", type: "ability", icon: "fa-feather-pointed", label: "Add your Ability", hint: "One each" }, tableStep] });
		expect(html).toContain(lookup("bastionland.todo.label"));
		expect(html).toMatch(/data-action="createItem" data-todo="ability" data-type="ability" data-tooltip="One each">/);
		expect(html).toMatch(/data-action="openKnightTable" data-todo="table" data-tooltip="Roll once"><i class="fa-solid fa-dice-d6" inert><\/i> <span>Roll on What Is in the Sack\?<\/span>/);
	});

	it("has a label and a hint for every thing the rules can ask for, and the sheet an icon and an action", () => {
		const code = read("module/sheets/KnightSheet.js");
		const rules = read("module/rules/knight-todo.js");
		const keys = [...rules.matchAll(/key: "(\w+)"/g)].map(([, key]) => key);
		expect([...new Set(keys)].sort()).toEqual(["ability", "knight", "knighted", "passion", "table"]);
		for (const key of keys) {
			expect(lookup(`bastionland.todo.${key}.label`), key).toBeTruthy();
			expect(lookup(`bastionland.todo.${key}.hint`), key).toBeTruthy();
			expect(code).toMatch(new RegExp(`\\b${key}: "fa-[\\w-]+"`));
		}
		for (const [, action] of rules.matchAll(/action: "(\w+)"/g)) {
			const own = new RegExp(`\\b${action}: KnightSheet\\.#on`).test(code);
			expect(own || read("module/sheets/BastionlandActorSheet.js").includes(`${action}: BastionlandActorSheet.#on`), action).toBe(true);
		}
	});

	it("shows only to whoever can do them", () => {
		expect(read("module/sheets/KnightSheet.js")).toMatch(/todo: this\.isEditable \? this\.#todoContext\(abilities\.length, passions\.length\) : \[\]/);
	});

	// Set as the action line's buttons are, so its words share their line: tests/styles/icon-centre.test.js holds the buttons'.
	it("sets its opening words as the action line sets a button's", () => {
		const css = read("styles/mythic-bastionland.css");
		const body = (selector) => new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
		const label = body(".bastionland-todo__label");
		const button = body(".bastionland-toolbar.bastionland-toolbar--actions button");
		for (const property of ["padding", "font-size"]) {
			const value = new RegExp(`${property}: ([^;]+);`).exec(button)?.[1];
			expect(value, property).toBeTruthy();
			expect(label).toContain(`${property}: ${value};`);
		}
		expect(label).toContain("font-family: var(--bastionland-font-caps);");
		expect(label).toContain("align-items: center;");
		// A button's words take Foundry's own line; the page's taller one stood these a third of a pixel over them.
		expect(label).toContain("line-height: normal;");
	});
});

describe("the die of a table still to roll", () => {
	const tableLine = handlebars.compile(read("templates/actor/parts/book-table-line.hbs"));
	const renewalDie = handlebars.compile(read("templates/actor/parts/renewal-die.hbs"));

	it("says so under the possession, and stops once every column is rolled", () => {
		const waiting = tableLine({ tooltip: "Roll on it", unrolled: true, results: [] });
		expect(waiting).toMatch(/class="bastionland-item__book-roll is-due"/);
		expect(waiting).toContain('<span class="bastionland-item__unrolled">To roll</span>');
		const rolled = tableLine({ tooltip: "Roll on it", unrolled: false, results: [{ column: "Found on", entry: "A hill" }] });
		expect(rolled).not.toContain("is-due");
		expect(rolled).not.toContain("To roll");
	});

	it("says so in the aside of a table that comes round again, in place of Due", () => {
		const waiting = renewalDie({ due: true, unrolled: true, tooltip: "Roll on it" });
		expect(waiting).toContain('<span class="bastionland-item__unrolled">To roll</span>');
		expect(waiting).not.toContain("bastionland-item__due");
		expect(renewalDie({ due: true, tooltip: "Time to roll again" })).toContain(`<span class="bastionland-item__due">${lookup("bastionland.knightTable.renewal.dueMark")}</span>`);
		expect(renewalDie({ due: false, tooltip: "Roll on it" })).not.toContain("bastionland-item__due");
	});

	// Measured offline at 1x, 1.25x and 1.5x: in the Caps face its small capitals hung 2px under the die's middle.
	it("says so in the face of the words around it, not the Caps face Due is set in", () => {
		const css = read("styles/gm-toolkit.css");
		const body = /\.bastionland-item__unrolled \{([^}]*)\}/.exec(css)?.[1] ?? "";
		expect(body).toContain("margin-inline-start: 0.25em;");
		expect(body).not.toMatch(/font-family|top:|translate/);
	});

	it("is marked only for whoever can roll it", () => {
		expect(read("module/sheets/KnightSheet.js")).toContain("unrolled: this.isEditable && tableUnrolled(stored).length > 0");
	});
});
