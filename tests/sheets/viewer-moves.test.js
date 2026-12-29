import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withBookText } from "../../module/rules/book-text.js";

const root = join(import.meta.dirname, "../..");
const lang = withBookText(JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

let BastionlandActorSheet;

/** Just enough of Foundry for the actor sheet to load. */
function installFoundryStubs() {
	class ActorSheetV2 {
		/** Foundry's own, which disables every control in the window. */
		_toggleDisabled(disabled) {
			for (const element of this.form.elements) element.disabled = disabled;
		}
	}

	globalThis.foundry = {
		applications: {
			api: { HandlebarsApplicationMixin: (Base) => class extends Base {} },
			sheets: { ActorSheetV2, ItemSheetV2: class {} },
			handlebars: { renderTemplate: vi.fn(async (_path, context) => context) }
		}
	};
	globalThis.game = {
		i18n: {
			localize: (key) => lookup(key) ?? key,
			format: (key, data) => Object.entries(data).reduce((text, [name, value]) => text.replace(`{${name}}`, value), lookup(key) ?? key)
		},
		settings: { get: () => "public" }
	};
}

// The sheet's graph is most of the system, so it's loaded once, over stubs that stay for the whole file:
// whatever the graph kept hold of as it loaded is what every test sees.
beforeAll(async () => {
	installFoundryStubs();
	({ BastionlandActorSheet } = await import("../../module/sheets/BastionlandActorSheet.js"));
});

afterAll(() => {
	delete globalThis.foundry;
	delete globalThis.game;
});

describe("buttons that only post to chat", () => {
	const buttons = readFileSync(join(root, "templates/actor/parts/item-row.hbs"), "utf8").match(/<button\b[^>]*data-action="postItem"[^>]*>/g);

	it("are marked for viewers to keep", () => {
		// An item row has two: its own, and the one before a table's die sat inside the aside.
		expect(buttons).toHaveLength(2);
		for (const button of buttons) {
			expect(button).toContain("data-viewable");
			expect(button).not.toContain("disabled");
		}
	});
});

describe("the Feats and Gambits on a sheet", () => {
	it("are read, not clicked, since both are used in an Attack", () => {
		for (const name of ["feat-list", "gambit-list"]) {
			const list = readFileSync(join(root, `templates/actor/parts/${name}.hbs`), "utf8");
			expect(list, name).not.toMatch(/<button|data-action/);
		}
	});

	it("say nothing more on hover, but for the rule words in the hints under the Gambits", () => {
		const read = (path) => readFileSync(join(root, path), "utf8");
		for (const name of ["feat-list", "gambit-list"]) expect(read(`templates/actor/parts/${name}.hbs`), name).not.toContain("data-tooltip");
		// The Feats' heading is the Knight sheet's own.
		expect(read("templates/actor/knight-sheet.hbs")).toMatch(/<h2 class="bastionland-heading">\{\{localize "bastionland\.feats\.label"\}\}/);
		// The hints are outside the list, which is all the rule-word popups pass over.
		const gambits = read("templates/actor/parts/gambit-list.hbs");
		expect(gambits.indexOf("bastionland-hint")).toBeGreaterThan(gambits.indexOf("</ul>"));
		for (const name of ["feat", "gambit"]) expect(read(`templates/actor/parts/${name}-list.hbs`)).toContain(`<ul class="bastionland-${name}s bastionland-as-named">`);
	});
});

describe("a sheet the user can only view", () => {
	it("keeps the rows that post to chat live, and nothing else", () => {
		const viewable = { dataset: { viewable: "" }, disabled: false };
		const edit = { dataset: {}, disabled: false };
		const sheet = Object.create(BastionlandActorSheet.prototype);
		Object.defineProperty(sheet, "form", {
			value: { elements: [viewable, edit], querySelectorAll: () => [viewable] }
		});

		sheet._toggleDisabled(true);
		expect(viewable.disabled).toBe(false);
		expect(edit.disabled).toBe(true);
	});

	it("lets nobody but its owner or the Referee drag a possession off it", () => {
		// Foundry's sheets drag only `.draggable` (dragSelector), on v13 and v14 alike, so a row a viewer
		// sees without the class can't be picked up, nor shows the hand that says it can.
		const row = readFileSync(join(root, "templates/actor/parts/item-row.hbs"), "utf8").match(/<li\b[^>]*>/)[0];
		expect(row).toContain("{{#if @root.editable}} draggable{{/if}}");
	});
});
