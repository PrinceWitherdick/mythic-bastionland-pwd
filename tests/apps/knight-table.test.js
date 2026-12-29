import { beforeEach, describe, expect, it, vi } from "vitest";

/** A Knight's table is rolled once, when they're made: losing what it gave asks first. */

class FakeApplication {}
const confirm = vi.fn();
globalThis.foundry = {
	applications: { api: { ApplicationV2: FakeApplication, HandlebarsApplicationMixin: (Base) => class extends Base {} } },
	utils: { escapeHTML: (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;") }
};

vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: (...args) => confirm(...args) }));
vi.mock("../../module/apps/roll-spin.js", () => ({ spinTable: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/actions/knight-tables.js", () => ({ rollKnightTable: vi.fn(), setKnightTableRows: vi.fn() }));

const { rollKnightTable, setKnightTableRows } = await import("../../module/actions/knight-tables.js");
const { KnightTable } = await import("../../module/apps/KnightTable.js");
const { rollTable, pickRow } = KnightTable.DEFAULT_OPTIONS.actions;

// Names and text here are invented so no book text lives in the repository.
const windowFor = (rolls, itemName = "Sack (see below)") => new KnightTable({
	id: "k",
	name: "Sir <Ash>",
	type: "knight",
	system: {
		bookTable: {
			knight: "Sack",
			page: 40,
			name: "What Is in the Sack?",
			columns: ["Found on...", "Smells of..."],
			rows: [1, 2, 3, 4, 5, 6].map((row) => [`Found ${row}`, `Smell ${row}`]),
			rolls
		}
	},
	items: { contents: [{ id: "i", name: itemName, type: "gear", sort: 0, system: {} }] }
});
const roll = (app, column) => rollTable.call(app, null, { dataset: column === undefined ? {} : { column: String(column) } });
const pick = (app, column, row) => pickRow.call(app, null, { dataset: { column: String(column), row: String(row) } });
const said = () => confirm.mock.calls[0][0].message.join("\n");
const save = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	globalThis.game = { user: { isGM: false } };
	confirm.mockResolvedValue(false);
	rollKnightTable.mockResolvedValue({ results: [], card: Promise.resolve(), save });
});

describe("rolling on a Knight's table", () => {
	it("doesn't ask the first time, whole or a column at a time", async () => {
		await roll(windowFor([0, 0]));
		await roll(windowFor([3, 0]), 1);
		expect(confirm).not.toHaveBeenCalled();
		expect(save).toHaveBeenCalledTimes(2);
	});

	it("shows a player what they'd lose and sends them to the Referee, and rolls nothing unless they go on", async () => {
		await roll(windowFor([2, 5]));
		expect(said()).toContain('<li><span class="bastionland-as-named">Found on</span>: <strong>Found 2</strong></li><li><span class="bastionland-as-named">Smells of</span>: <strong>Smell 5</strong></li>');
		expect(said()).toContain("Sir &lt;Ash&gt;");
		// Names, so a rule word in one isn't given its popup.
		expect(said()).toMatch(/bastionland-as-named.{0,4}>What Is in the Sack\?</);
		expect(said()).toContain("knightTable.replace.askReferee");
		expect(rollKnightTable).not.toHaveBeenCalled();
	});

	it("rolls once they say to", async () => {
		confirm.mockResolvedValue(true);
		await roll(windowFor([2, 5]));
		expect(save).toHaveBeenCalledOnce();
	});

	it("lists only the results that would go", async () => {
		await roll(windowFor([2, 5]), 1);
		expect(said()).not.toContain("Found 2");
		expect(said()).toContain("Smell 5");
	});

	it("asks a Referee too, without sending them to themself", async () => {
		game.user.isGM = true;
		await roll(windowFor([2, 5]));
		expect(confirm).toHaveBeenCalledOnce();
		expect(said()).not.toContain("askReferee");
	});

	it("never asks on a table that comes round again", async () => {
		await roll(windowFor([2, 5], "Sack (see below, refill each new Season)"));
		expect(confirm).not.toHaveBeenCalled();
		expect(save).toHaveBeenCalledOnce();
	});

	it("asks once however often it's clicked, and can be asked again after", async () => {
		const app = windowFor([2, 5]);
		await Promise.all([roll(app), roll(app), pick(app, 0, 4)]);
		expect(confirm).toHaveBeenCalledOnce();
		await roll(app);
		expect(confirm).toHaveBeenCalledTimes(2);
	});
});

describe("taking an entry by hand", () => {
	it("doesn't ask in a column with nothing in it", async () => {
		const app = windowFor([0, 5]);
		await pick(app, 0, 4);
		expect(confirm).not.toHaveBeenCalled();
		expect(setKnightTableRows).toHaveBeenCalledWith(app.knight, [0], [4]);
	});

	it("asks before replacing a result, and before clearing one", async () => {
		const app = windowFor([2, 5]);
		await pick(app, 0, 4);
		expect(said()).toContain('knightTable.replace.take {"entry":"Found 4"}');
		await pick(app, 0, 2);
		expect(confirm.mock.calls[1][0].yes.label).toBe("knightTable.replace.yes.clear");
		expect(setKnightTableRows).not.toHaveBeenCalled();
		confirm.mockResolvedValue(true);
		await pick(app, 0, 2);
		expect(setKnightTableRows).toHaveBeenCalledWith(app.knight, [0], [0]);
	});
});
