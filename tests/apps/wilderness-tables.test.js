import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { beforeEach, describe, expect, it } from "vitest";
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

const { readWildernessTables, rollTableGroups, wildernessTableWarnings, wildernessTablesView } = await import("../../module/apps/WildernessTables.js");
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
