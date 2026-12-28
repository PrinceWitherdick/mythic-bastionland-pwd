import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Just enough of ApplicationV2: a render reads the context, and the window is open until closed. */
class FakeApplication {
	rendered = false;
	// The name box alone: what the window looks for in itself.
	box = { value: "", addEventListener: (_type, listener) => (this.type = (value) => listener({ currentTarget: { value } })) };
	// What they carry: a tick box for each thing offered, a box of words for each one ticked, and the list of rarities.
	ticks = [];
	words = [];
	limit = null;
	like = null;
	element = {
		querySelector: (selector) => {
			if (selector === "input[name=personName]") return this.box;
			if (selector === "select[name=armsLimit]") return this.limit;
			if (selector === "select[name=guardLike]") return this.like;
			const type = /^input\[data-arms-text="(\w+)"\]$/.exec(selector)?.[1];
			return this.words.find((box) => box.dataset.armsText === type) ?? null;
		},
		querySelectorAll: (selector) => ({ "input[data-arms-text]": this.words, "input[data-arms-carries]": this.ticks })[selector] ?? []
	};
	bringToFront = vi.fn();

	/** A box, tick box or list as the window wires it: `set` is what the user does to it. */
	static control(dataset = {}, value = "") {
		const control = {
			dataset,
			value,
			addEventListener: (_type, listener) => (control.set = (change) => listener({ currentTarget: Object.assign(control, change) }))
		};
		return control;
	}

	async _prepareContext() {
		return {};
	}

	async render() {
		this.context = await this._prepareContext({});
		const arms = this.context.arms ?? [];
		this.ticks = arms.map(({ type }) => FakeApplication.control({ armsCarries: type }));
		this.words = arms.filter(({ on }) => on).map(({ type, text }) => FakeApplication.control({ armsText: type }, text));
		this.limit = this.context.armed ? FakeApplication.control() : null;
		// The list of the book's hirelings, beside a ticked Guard.
		const examples = arms.find(({ on, examples: list }) => on && list)?.examples;
		this.like = examples ? FakeApplication.control({}, examples.find(({ selected }) => selected)?.key ?? "") : null;
		this.rendered = true;
		await this._onRender(this.context, {});
		return this;
	}

	async close() {
		this.rendered = false;
		this._onClose({});
	}

	async _onRender() {}

	_onClose() {}
}
globalThis.foundry = { applications: { api: { ApplicationV2: FakeApplication, HandlebarsApplicationMixin: (Base) => class extends Base {} } } };

let names = 0;

// What Roll a Person remembers of its tick boxes and list, and what the book's compendium holds. Invented.
const ticked = { virtues: false, guard: false, weapon: false, armour: false };
// Each roll of their Virtues is one higher than the last.
let virtueRolls = 0;
let rarest = "common";
const bookGoods = () => ({
	weapon: [{ text: "Cudgel (d6)", rarity: "common" }, { text: "Pike (d10, Long)", rarity: "common" }, { text: "Greatblade (2d10, Long)", rarity: "rare" }],
	armour: [{ text: "Targe (d4, A1)", rarity: "common" }, { text: "Jack (A1)", rarity: "uncommon" }],
	guard: [{ key: "p", name: "Porter", guard: 2 }, { key: "w", name: "Watchman", guard: 3 }, { key: "b", name: "Hired blade", guard: 7 }]
});
let goods = bookGoods();

// Invented, so no book text lives in the repository.
const page = {
	key: "people",
	page: 24,
	tables: [
		{ name: "P0", columns: ["Left", "Right"], rows: [["a1", "b1"], ["a2", "b2"]] },
		{ name: "P1", columns: ["Left", "Right"], rows: [["c1", "d1"], ["c2", "d2"]] }
	]
};

vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: (hex) => `${hex.col},${hex.row}` }));
vi.mock("../../module/actions/people.js", () => ({
	// Each name rolled is the next one along.
	namesForHex: vi.fn(() => [`Name ${++names}`]),
	peopleTables: vi.fn(async () => page),
	saveHexPerson: vi.fn(async () => ({ name: "Wren" }))
}));
vi.mock("../../module/actions/person-arms.js", () => ({
	armsLimit: () => rarest,
	bookArms: vi.fn(async (type) => goods[type]),
	bookHolds: vi.fn(async () => ({ types: Object.keys(goods).filter((type) => goods[type].length), guards: goods.guard })),
	carries: (type) => ticked[type],
	rollPersonVirtues: vi.fn(async () => `VIG ${10 + ++virtueRolls}, CLA 9, SPI 14`),
	setArmsLimit: vi.fn(async (rarity) => {
		rarest = rarity;
	}),
	setCarries: vi.fn(async (type, on) => {
		ticked[type] = on;
	})
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/apps/SparkTables.js", () => ({
	animates: () => true,
	wireAnimateBox: vi.fn(),
	// Every column asked for lands on row 2.
	rollPicks: vi.fn(async (tables, taken, { table, column }) => {
		for (const [index, rows] of taken.entries()) {
			if (table !== undefined && Number(table) !== index) continue;
			for (const at of rows.keys()) if (column === undefined || Number(column) === at) rows[at] = 2;
		}
		return true;
	})
}));

const { RollPerson, openRollPerson } = await import("../../module/apps/RollPerson.js");
const { rollPicks } = await import("../../module/apps/SparkTables.js");
const { namesForHex, saveHexPerson } = await import("../../module/actions/people.js");
const { bookArms, rollPersonVirtues } = await import("../../module/actions/person-arms.js");

const scene = { id: "realm" };
const hex = { col: 3, row: 4 };
const { pickRow, rollArms, rollName, rollPick, save } = RollPerson.DEFAULT_OPTIONS.actions;
/** The tick box, the box of words, or what the window shows of one thing they may carry. */
const tick = (type) => app.ticks.find((box) => box.dataset.armsCarries === type);
const words = (type) => app.words.find((box) => box.dataset.armsText === type);
const shown = (type) => app.context.arms.find((arm) => arm.type === type);
const rolled = (app) => app.context.tables.map((table) => table.rows.map((row) => row.entries.map((entry) => entry.rolled)));

let app;
beforeEach(async () => {
	await app?.close();
	vi.mocked(rollPicks).mockClear();
	vi.mocked(saveHexPerson).mockClear();
	vi.mocked(namesForHex).mockClear();
	names = 0;
	Object.assign(ticked, { virtues: false, guard: false, weapon: false, armour: false });
	virtueRolls = 0;
	vi.mocked(rollPersonVirtues).mockClear();
	rarest = "common";
	goods = bookGoods();
	// Every roll takes the first thing it may.
	vi.spyOn(Math, "random").mockReturnValue(0);
	app = await openRollPerson({ scene, hex });
});
afterEach(() => vi.restoreAllMocks());

describe("Roll a Person", () => {
	it("opens on the People tables alone, every one rolled", () => {
		expect(rollPicks).toHaveBeenCalledOnce();
		const [tables, , which] = vi.mocked(rollPicks).mock.calls[0];
		expect(tables).toBe(page.tables);
		expect(which).toEqual({});
		expect(app.context.tables.map((table) => table.name)).toEqual(["P0", "P1"]);
		expect(rolled(app)).toEqual([[[false, false], [true, true]], [[false, false], [true, true]]]);
		expect(app.context.nothingTaken).toBe(false);
	});

	it("comes forward as it stands when opened again for the same hex, and starts afresh for another", async () => {
		await openRollPerson({ scene, hex });
		expect(rollPicks).toHaveBeenCalledOnce();
		expect(app.bringToFront).toHaveBeenCalledOnce();

		await pickRow.call(app, null, { dataset: { table: "0", column: "0", row: "1" } });
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(rollPicks).toHaveBeenCalledTimes(2);
		expect(rolled(app)[0][0]).toEqual([false, false]);
	});

	it("rolls one table or one column again, and takes an entry by hand or lets it go", async () => {
		await pickRow.call(app, null, { dataset: { table: "1", column: "1", row: "1" } });
		expect(rolled(app)[1].map((row) => row[1])).toEqual([true, false]);
		await pickRow.call(app, null, { dataset: { table: "1", column: "1", row: "1" } });
		expect(rolled(app)[1].map((row) => row[1])).toEqual([false, false]);

		await rollPick.call(app, null, { dataset: { table: "1", column: "1" } });
		expect(vi.mocked(rollPicks).mock.calls.at(-1)[2]).toMatchObject({ table: "1", column: "1" });
		expect(rolled(app)[1].map((row) => row[1])).toEqual([false, true]);
	});

	it("can't save with nothing taken", async () => {
		for (const table of ["0", "1"]) for (const column of ["0", "1"]) await pickRow.call(app, null, { dataset: { table, column, row: "2" } });
		expect(app.context.nothingTaken).toBe(true);
	});

	it("saves what's taken to the hex it was opened for, and closes", async () => {
		await pickRow.call(app, null, { dataset: { table: "0", column: "0", row: "1" } });
		await save.call(app);
		expect(saveHexPerson).toHaveBeenCalledWith({ scene, hex, page, taken: [[1, 2], [2, 2]], name: "Name 1", arms: [] });
		expect(app.rendered).toBe(false);
	});

	it("comes with a name, which its die rolls again, passing over the one showing", async () => {
		expect(app.context.name).toBe("Name 1");
		await rollName.call(app);
		expect(namesForHex).toHaveBeenLastCalledWith(scene, hex, 1, ["Name 1"]);
		expect(app.box.value).toBe("Name 2");
		await save.call(app);
		expect(vi.mocked(saveHexPerson).mock.calls[0][0].name).toBe("Name 2");
	});

	it("keeps a name that's typed while the tables are rolled again, and starts another hex with a new one", async () => {
		app.type("Wren");
		await rollPick.call(app, null, { dataset: {} });
		expect(app.context.name).toBe("Wren");
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(app.context.name).toBe("Name 2");
	});

	it("offers Virtues, a Guard, a weapon and armour, none ticked, with no box or list of rarities until one is", () => {
		expect(app.context.arms).toMatchObject([
			{ type: "virtues", on: false, text: "", hint: "people.window.arms.virtues.hint", short: false, examples: null },
			{ type: "guard", on: false, text: "", hint: "people.window.arms.guard.hint", short: true },
			{ type: "weapon", on: false, text: "", hint: "people.window.arms.hint" },
			{ type: "armour", on: false, text: "", hint: "people.window.arms.hint" }
		]);
		expect(rollPersonVirtues).not.toHaveBeenCalled();
		expect(app.context.armed).toBe(false);
		expect(app.words).toEqual([]);
		expect(app.limit).toBeNull();
	});

	it("hands them one of the book's common weapons once ticked, and the next person too", async () => {
		await tick("weapon").set({ checked: true });
		expect(shown("weapon")).toMatchObject({ on: true, text: "Cudgel (d6)" });
		expect(shown("armour")).toMatchObject({ on: false, text: "" });
		expect(app.context.armed).toBe(true);

		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(shown("weapon")).toMatchObject({ on: true, text: "Cudgel (d6)" });
		expect(shown("armour").on).toBe(false);
	});

	it("reads the book's weapons only as one is first rolled, and once for each person", async () => {
		vi.mocked(bookArms).mockClear();
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		await tick("virtues").set({ checked: true });
		await tick("guard").set({ checked: true });
		expect(bookArms).not.toHaveBeenCalled();
		await tick("weapon").set({ checked: true });
		await rollArms.call(app, null, { dataset: { type: "weapon" } });
		expect(vi.mocked(bookArms).mock.calls).toEqual([["weapon"]]);
	});

	it("rolls another with its die, never the one showing, and nothing rarer than the list says", async () => {
		await tick("weapon").set({ checked: true });
		await tick("armour").set({ checked: true });
		await rollArms.call(app, null, { dataset: { type: "weapon" } });
		expect(words("weapon").value).toBe("Pike (d10, Long)");
		await rollArms.call(app, null, { dataset: { type: "weapon" } });
		expect(words("weapon").value).toBe("Cudgel (d6)");

		// The book's one common piece of armour is all its die gives, until the list lets in the next rarity.
		await rollArms.call(app, null, { dataset: { type: "armour" } });
		expect(words("armour").value).toBe("Targe (d4, A1)");
		expect(app.context.rarities).toEqual([
			{ key: "common", label: "goods.rarities.common", selected: true },
			{ key: "uncommon", label: "goods.rarities.uncommon", selected: false },
			{ key: "rare", label: "goods.rarities.rare", selected: false }
		]);
		await app.limit.set({ value: "uncommon" });
		expect(words("armour").value).toBe("Targe (d4, A1)");
		await rollArms.call(app, null, { dataset: { type: "armour" } });
		expect(words("armour").value).toBe("Jack (A1)");
	});

	it("keeps what's written over them while the tables are rolled again, and when the box is cleared and ticked again", async () => {
		await tick("weapon").set({ checked: true });
		words("weapon").set({ value: "A rusty billhook" });
		await rollPick.call(app, null, { dataset: {} });
		expect(shown("weapon").text).toBe("A rusty billhook");
		await tick("weapon").set({ checked: false });
		expect(app.words).toEqual([]);
		await tick("weapon").set({ checked: true });
		expect(shown("weapon").text).toBe("A rusty billhook");
	});

	it("saves what's ticked with them, and leaves out what isn't", async () => {
		await tick("weapon").set({ checked: true });
		await tick("armour").set({ checked: true });
		words("armour").set({ value: "Targe and jack" });
		await tick("weapon").set({ checked: false });
		await save.call(app);
		expect(vi.mocked(saveHexPerson).mock.calls[0][0].arms).toEqual([{ label: "people.window.arms.armour.trait", text: "Targe and jack" }]);
	});

	it("rolls their Virtues once ticked, again with the die, and for the next person, with no list of rarities for them", async () => {
		await tick("virtues").set({ checked: true });
		expect(shown("virtues")).toMatchObject({ on: true, text: "VIG 11, CLA 9, SPI 14" });
		// How rare is asked only of a weapon or armour.
		expect(app.context.armed).toBe(false);
		expect(app.limit).toBeNull();
		await rollArms.call(app, null, { dataset: { type: "virtues" } });
		expect(words("virtues").value).toBe("VIG 12, CLA 9, SPI 14");

		// What's written over them stays while the box is cleared and ticked again, with no dice thrown.
		words("virtues").set({ value: "VIG 15, CLA 8, SPI 7" });
		await tick("virtues").set({ checked: false });
		await tick("virtues").set({ checked: true });
		expect(shown("virtues").text).toBe("VIG 15, CLA 8, SPI 7");
		expect(rollPersonVirtues).toHaveBeenCalledTimes(2);

		await save.call(app);
		expect(vi.mocked(saveHexPerson).mock.calls[0][0].arms).toEqual([{ label: "people.window.arms.virtues.trait", text: "VIG 15, CLA 8, SPI 7" }]);
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(shown("virtues")).toMatchObject({ on: true, text: "VIG 13, CLA 9, SPI 14" });
	});

	it("takes the Guard of one of the book's hirelings once ticked, another with the die, and any of them from the list", async () => {
		await tick("guard").set({ checked: true });
		expect(shown("guard")).toMatchObject({ on: true, text: "2", short: true, placeholder: "people.window.arms.guard.placeholder" });
		expect(shown("guard").examples).toEqual([
			{ key: "p", label: 'people.window.arms.guard.example {"name":"Porter","guard":2}', selected: true },
			{ key: "w", label: 'people.window.arms.guard.example {"name":"Watchman","guard":3}', selected: false },
			{ key: "b", label: 'people.window.arms.guard.example {"name":"Hired blade","guard":7}', selected: false }
		]);
		// How rare is asked only of a weapon or armour.
		expect(app.limit).toBeNull();

		// The die never takes the one showing, and the list follows it.
		await rollArms.call(app, null, { dataset: { type: "guard" } });
		expect([words("guard").value, app.like.value]).toEqual(["3", "w"]);
		// Picked from the list, an example's Guard goes in the box; the list's heading changes nothing.
		app.like.set({ value: "b" });
		expect(words("guard").value).toBe("7");
		app.like.set({ value: "" });
		expect(words("guard").value).toBe("7");
		// Written by hand, it's nobody's of the book's.
		words("guard").set({ value: "5" });
		expect(app.like.value).toBe("");
		await rollPick.call(app, null, { dataset: {} });
		expect(shown("guard")).toMatchObject({ text: "5" });
		expect(shown("guard").examples.some(({ selected }) => selected)).toBe(false);

		await save.call(app);
		expect(vi.mocked(saveHexPerson).mock.calls[0][0].arms).toEqual([{ label: "people.window.arms.guard.trait", text: "5" }]);
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(shown("guard")).toMatchObject({ on: true, text: "2" });
	});

	it("offers only what the book's compendiums hold, and Virtues all the same", async () => {
		goods = { weapon: [], armour: bookGoods().armour, guard: [] };
		ticked.guard = true;
		ticked.weapon = true;
		await openRollPerson({ scene, hex: { col: 5, row: 5 } });
		expect(app.context.arms.map((arm) => arm.type)).toEqual(["virtues", "armour"]);
		expect(app.context.armed).toBe(false);
		await save.call(app);
		expect(vi.mocked(saveHexPerson).mock.calls[0][0].arms).toEqual([]);
	});

	it("opens from the Lay of the Land's Roll a Person", () => {
		const root = join(import.meta.dirname, "..", "..");
		expect(readFileSync(join(root, "module/apps/hex-gm-part.js"), "utf8")).toContain("rollPerson: ({ scene, hex }) => openRollPerson({ scene, hex }),");
		expect(readFileSync(join(root, "templates/apps/roll-person.hbs"), "utf8")).toContain('{{> "bastionland.spark-pick-tables"}}');
	});
});
