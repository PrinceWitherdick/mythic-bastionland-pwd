import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BOOK_TABLE, MOST_ROWS, normaliseWildernessTables } from "../../module/rules/wilderness-table.js";

class FakeApplication {}
let stored;
globalThis.foundry = { applications: { api: { ApplicationV2: FakeApplication, HandlebarsApplicationMixin: (Base) => class extends Base {} } } };
globalThis.game = {
	i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}` },
	settings: { get: () => stored, set: async (_system, _key, value) => { stored = value; } },
	tables: [{ uuid: "RollTable.b", name: "Roads" }, { uuid: "RollTable.a", name: "Beasts" }],
	packs: [{ metadata: { type: "RollTable" }, visible: true, title: "Supplement", index: [{ uuid: "Compendium.s.t.RollTable.c", name: "Weather" }] }, { metadata: { type: "Actor" }, visible: true, title: "NPCs", index: [] }]
};
globalThis.fromUuidSync = (uuid) => game.tables.find((table) => table.uuid === uuid) ?? null;

// The question, answered when the test says so.
let answer;
vi.mock("../../module/apps/ui.js", () => ({
	confirmDialog: vi.fn(),
	confirmDelete: () => new Promise((resolve) => { answer = resolve; }),
	renderWhenIdle: () => {},
	singletonOpener: () => () => null
}));

const { WildernessTables, foundAgain, readWildernessTables, rollTableGroups, wildernessTableWarnings, wildernessTablesView } = await import("../../module/apps/WildernessTables.js");
const { setWildernessTables, wildernessByTheBook, wildernessTablesShown } = await import("../../module/actions/wilderness-table.js");

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const own = normaliseWildernessTables({
	main: { ...BOOK_TABLE, die: 12, rows: [...BOOK_TABLE.rows, { from: 7, to: 9, brings: "words", text: "The Wyrm stirs" }, { from: 10, to: 10, brings: "words", draw: "RollTable.a" }, { from: 20, to: 20, brings: "twice" }] },
	others: [{ die: 8, rolls: "both", terrain: ["bog"], seasons: ["winter"], rows: [] }, { die: 4, rows: [] }]
});

beforeEach(() => {
	stored = null;
});

describe("the Wilderness Roll window", () => {
	it("draws each table's die, terrains, Seasons and results as they stand", () => {
		const hb = Handlebars.create();
		hb.registerHelper("localize", (key) => key);
		hb.registerHelper("checked", (value) => (value ? "checked" : ""));
		hb.registerHelper("disabled", (value) => (value ? "disabled" : ""));
		const html = hb.compile(read("templates/apps/wilderness-tables.hbs"))({ tables: wildernessTablesView(own), byTheBook: false });
		expect(html.match(/data-table="/g)).toHaveLength(3);
		expect(html.match(/data-row="/g)).toHaveLength(6);
		expect(html).toContain('<option value="12" selected>d12</option>');
		expect(html).toContain('value="bog" checked');
		expect(html).toContain('value="The Wyrm stirs"');
		expect(html).toContain('<option value="RollTable.a" selected>Beasts</option>');
		// The main table is for everywhere else, so it can't be told where, or taken away.
		expect(html.match(/data-action="removeTable"/g)).toHaveLength(2);
		expect(html).toContain("bastionland.realm.wilderness.table.mainElse");
		expect(wildernessTablesView(normaliseWildernessTables(null))[0].usedWhen).toBe("bastionland.realm.wilderness.table.mainAlone");
	});

	it("offers the world's Roll Tables and each compendium's, and still lists a chosen one that's gone", () => {
		const groups = rollTableGroups("");
		expect(groups.map(({ tables }) => tables.map(({ name }) => name))).toEqual([["Beasts", "Roads"], ["Weather"]]);
		expect(rollTableGroups("RollTable.zzz").at(-1).tables).toEqual([expect.objectContaining({ uuid: "RollTable.zzz", selected: true })]);
	});

	it("says a table for nowhere is never used", () => {
		expect(wildernessTableWarnings(own.others[1], false)[0]).toEqual({ text: "bastionland.realm.wilderness.table.notes.nowhere", warning: false });
		expect(wildernessTableWarnings(normaliseWildernessTables(null).main, true)).toEqual([]);
	});

	it("marks in red the numbers a smaller die can't roll, and warns of them first", () => {
		const { main } = normaliseWildernessTables({ main: { ...BOOK_TABLE, die: 4 } });
		const [rows] = wildernessTablesView({ main, others: [] }).map((table) => table.rows);
		expect(rows.map(({ fromBeyond, toBeyond }) => [fromBeyond, toBeyond])).toEqual([[false, false], [false, false], [false, true]]);
		expect(wildernessTableWarnings(main, true)[0]).toEqual({ text: expect.stringContaining('"numbers":"5–6","die":"d4"'), warning: true });
	});

	it("stops adding results at the most a table holds, and tables at the most there can be, saying why", () => {
		const hb = Handlebars.create();
		hb.registerHelper("localize", (key) => key);
		hb.registerHelper("checked", (value) => (value ? "checked" : ""));
		hb.registerHelper("disabled", (value) => (value ? "disabled" : ""));
		const template = hb.compile(read("templates/apps/wilderness-tables.hbs"));
		const rows = Array.from({ length: MOST_ROWS }, (_, at) => ({ from: at + 1, to: at + 1, brings: "words" }));
		const full = normaliseWildernessTables({ main: { die: 100, rows }, others: [] });
		const [view] = wildernessTablesView(full);
		expect(view.full).toBe(true);
		expect(view.notes.at(-1).text).toContain("notes.fullRows");
		expect(wildernessTablesView(own)[0].full).toBe(false);
		const html = template({ tables: [view], full: true, fullTables: "at most" });
		expect(html).toMatch(/data-action="addRow" disabled/);
		expect(html).toMatch(/data-action="addTable" disabled/);
		expect(html).toContain('<p class="hint">at most</p>');
		expect(template({ tables: wildernessTablesView(own), full: false })).not.toMatch(/data-action="add(Row|Table)" disabled/);
	});

	it("reads a range box emptied on the way to a new number as the number it had", () => {
		const control = (value, defaultValue = value) => ({ value, defaultValue });
		const holder = (fields, more = {}) => ({ querySelector: (selector) => fields[selector.match(/data-field="(\w+)"/)[1]] ?? null, ...more });
		const rowOf = (from, to) => holder({ from, to, brings: control("landmark"), when: control("any"), text: control(""), draw: control("") });
		const rows = [rowOf(control("1"), control("3")), rowOf(control("4"), control("", "6")), rowOf(control("", "7"), control("0", "9"))];
		const tableOf = holder({ die: control("12"), rolls: control("once") }, { querySelectorAll: (selector) => (selector === "[data-row]" ? rows : []) });
		const page = { querySelectorAll: () => [tableOf] };
		expect(readWildernessTables(page).main.rows.map(({ from, to }) => [from, to])).toEqual([[1, 3], [4, 6], [7, 9]]);
	});

	it("is offered on the Referee's Settings page", () => {
		expect(read("module/rules/settings-tab.js")).toContain('menus: ["wildernessTables", "realmAppearance", "welcome"]');
	});
});

describe("removing a result or a table, asked about first", () => {
	const row = (from, text) => ({ from, to: from, brings: "words", when: "any", text, draw: "" });
	const four = () => normaliseWildernessTables({ main: { die: 6, rows: [row(1, "one"), row(2, "two"), row(3, "three"), row(4, "four")] }, others: [{ die: 8, terrain: ["bog"], rows: [row(1, "bog")] }, { die: 4, seasons: ["winter"], rows: [row(1, "snow")] }] });
	const words = () => stored.main.rows.map(({ text }) => text);

	/** The window's page as far as removing goes: its tables and rows, with a bin to press on each. */
	function pageOf({ main, others }) {
		const control = (value, checked = true) => ({ value: String(value), defaultValue: String(value), checked });
		const bins = new Set();
		const tables = [main, ...others].map((table, index) => {
			const element = {
				dataset: { table: String(index) },
				querySelector: (selector) => (selector === "[data-table-name]" ? { textContent: `table ${index}` } : control(table[selector.match(/data-field="(\w+)"/)[1]])),
				querySelectorAll: (selector) => (selector === "[data-row]" ? rows : table[selector.match(/data-field="(\w+)"/)[1]].map((key) => control(key)))
			};
			const rows = table.rows.map((each, at) => {
				const line = { dataset: { row: String(at) }, querySelector: (selector) => control(each[selector.match(/data-field="(\w+)"/)[1]]) };
				line.bin = { closest: (selector) => (selector === "[data-row]" ? line : element) };
				bins.add(line.bin);
				return line;
			});
			element.bin = { closest: () => element };
			bins.add(element.bin);
			return Object.assign(element, { rows });
		});
		return { tables, querySelectorAll: () => tables, contains: (target) => bins.has(target) };
	}

	/** The window, open on the tables kept, and drawn again from them as it is live. */
	function open() {
		const app = new WildernessTables();
		app.draw = () => {
			app.page = pageOf(normaliseWildernessTables(stored));
			app.element = { querySelector: () => app.page };
		};
		app.render = app.draw;
		app.press = (action, target) => {
			const done = WildernessTables.DEFAULT_OPTIONS.actions[action].call(app, null, target);
			return { yes: answer, done };
		};
		app.draw();
		return app;
	}

	beforeEach(() => {
		stored = four();
		foundry.utils = { escapeHTML: (text) => text };
		globalThis.ui = { notifications: { warn: vi.fn() } };
	});

	it("removes each result asked about, though another is removed while its question is open", async () => {
		const app = open();
		const rows = app.page.tables[0].rows;
		const third = app.press("removeRow", rows[2].bin);
		const first = app.press("removeRow", rows[0].bin);
		first.yes(true);
		await first.done;
		expect(words()).toEqual(["two", "three", "four"]);
		third.yes(true);
		await third.done;
		expect(words()).toEqual(["two", "four"]);
		expect(ui.notifications.warn).not.toHaveBeenCalled();
	});

	it("removes nothing on a no", async () => {
		const app = open();
		const asked = app.press("removeRow", app.page.tables[0].rows[0].bin);
		asked.yes(false);
		await asked.done;
		expect(words()).toHaveLength(4);
	});

	it("removes nothing, and says so, where the window was closed or another Referee changed the result", async () => {
		const app = open();
		const closed = app.press("removeRow", app.page.tables[0].rows[0].bin);
		app.element = null;
		closed.yes(true);
		await closed.done;
		app.draw();
		const changed = app.press("removeRow", app.page.tables[0].rows[0].bin);
		stored.main.rows[0].text = "something else";
		app.draw();
		changed.yes(true);
		await changed.done;
		expect(words()).toHaveLength(4);
		expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
	});

	it("removes the table asked about, wherever it's moved to", async () => {
		const app = open();
		const winter = app.press("removeTable", app.page.tables[2].bin);
		const bog = app.press("removeTable", app.page.tables[1].bin);
		bog.yes(true);
		await bog.done;
		winter.yes(true);
		await winter.done;
		expect(stored.others).toEqual([]);
		expect(words()).toHaveLength(4);
	});

	it("never takes the main table for a copy of it that's gone", () => {
		const { main } = four();
		expect(foundAgain([main, main], [main], { index: 1 })).toBeNull();
		expect(foundAgain([main, main], [main], { index: 1, at: 0 })).toBeNull();
		expect(foundAgain([main, main], [main, main], { index: 1, at: 2 })).toEqual({ index: 1, at: 2 });
	});
});

describe("the tables kept in the world", () => {
	it("are kept as nothing at all while they're the book's", async () => {
		await setWildernessTables(own);
		expect(wildernessByTheBook()).toBe(false);
		await setWildernessTables(null);
		expect(stored).toEqual({});
		expect(wildernessByTheBook()).toBe(true);
	});

	it("stand in the book's place beside the map, what the Referee wrote for them alone", async () => {
		expect(wildernessTablesShown({ isGM: true })).toBeNull();
		await setWildernessTables(own);
		const texts = (reader) => wildernessTablesShown(reader)[0].rows.map(({ band, text }) => `${band}: ${text}`).join("\n");
		expect(texts({ isGM: true })).toContain("7–9: The Wyrm stirs");
		expect(texts({ isGM: true })).toContain("10: Beasts");
		expect(texts({ isGM: false })).not.toMatch(/Wyrm|Beasts/);
		// Neither a result the dice never reach nor a table for nowhere.
		expect(texts({ isGM: true })).not.toContain("20");
		expect(wildernessTablesShown({ isGM: true })).toHaveLength(2);
	});

	it("show only the numbers each result is read for, where results overlap", async () => {
		await setWildernessTables({ main: { die: 6, rows: [{ from: 3, to: 6, brings: "landmark" }, { from: 1, to: 4, brings: "allClear" }] } });
		expect(wildernessTablesShown()[0].rows.map(({ band, text }) => `${band}: ${text}`)).toEqual([
			"1–2: bastionland.realm.wilderness.table.brings.allClear",
			"3–6: bastionland.realm.wilderness.table.brings.landmark"
		]);
	});
});
