import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let company;
let dice;
let saves;

vi.mock("../../module/apps/ui.js", () => ({ renderOpenWindows: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (_key, fallback) => fallback }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));
vi.mock("../../module/actions/calendar.js", () => ({ calendarLabel: () => "now", getCalendar: () => ({}) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company) }));
vi.mock("../../module/actions/saves.js", () => ({
	evaluateSave: vi.fn(async (actor, virtue) => {
		const total = saves.shift() ?? 10;
		const value = actor.system.virtues[virtue].value;
		return { virtue, value, roll: { total }, passed: total <= value };
	})
}));

const { postCard } = await import("../../module/chat/cards.js");
const { updateActors } = await import("../../module/actions/actor-updates.js");
const { chooseCompany } = await import("../../module/actions/time.js");
const { feastPursuits } = await import("../../module/actions/feast-pursuits.js");

const knight = (name) => ({ name, system: { virtues: { vig: { value: 10 }, cla: { value: 8 }, spi: { value: 3 } } } });

beforeEach(() => {
	company = [];
	dice = [];
	saves = [];
	globalThis.game = { user: { isGM: true } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = dice.shift() ?? 4;
		}

		async evaluate() {
			return this;
		}
	};
	vi.mocked(postCard).mockClear();
	vi.mocked(updateActors).mockClear();
	vi.mocked(chooseCompany).mockClear();
});

afterEach(() => {
	for (const key of ["game", "ui", "Roll"]) delete globalThis[key];
});

describe("feastPursuits", () => {
	it("asks what each of the Company gave the feast to, and tells how each went on one card", async () => {
		const [isolde, tal] = [knight("Isolde"), knight("Tal")];
		company = [{ actor: isolde, pursuit: "whispers" }, { actor: tal, pursuit: "charm" }];
		dice = [2, 6];
		const entries = await feastPursuits();
		expect(vi.mocked(chooseCompany).mock.calls[0][0].pursuits).toEqual(["mirth", "whispers", "charm"]);
		// Whispers' middling result calls for a CLA Save, told beside it; Charm's best for one the table doesn't see.
		expect(entries).toEqual([
			{ name: "Isolde", lines: [
				'feastPursuits.line {"pursuit":"time.pursuits.whispers.label","d6":2,"result":"feastPursuits.results.whispers.middling"}',
				'feastPursuits.saves.whispers.middling.failed {"virtue":"virtues.cla.abbr","total":10,"target":8}'
			] },
			{ name: "Tal", lines: ['feastPursuits.line {"pursuit":"time.pursuits.charm.label","d6":6,"result":"feastPursuits.results.charm.best"}'] }
		]);
		expect(postCard).toHaveBeenCalledTimes(2);
		expect(vi.mocked(postCard).mock.calls[0].slice(1, 3)).toEqual(["report", { title: "feastPursuits.title", tagline: "now", entries, hint: "feastPursuits.hint" }]);
		expect(vi.mocked(postCard).mock.calls[0][3].rolls).toHaveLength(3);
		expect(updateActors).not.toHaveBeenCalled();
	});

	it("keeps the Save for a Charm that went well on a card for the Referees alone", async () => {
		const tal = knight("Tal");
		company = [{ actor: tal, pursuit: "charm" }];
		dice = [5];
		saves = [2];
		await feastPursuits();
		const [, unseen] = vi.mocked(postCard).mock.calls;
		expect(unseen[2]).toMatchObject({ title: "feastPursuits.unseen.title", entries: [{ name: "Tal", lines: ['feastPursuits.saves.charm.best.passed {"virtue":"virtues.spi.abbr","total":2,"target":3}'] }] });
		expect(unseen[3]).toMatchObject({ mode: "gm", rolls: [{ total: 2 }] });
		// The table's card carries the d6 alone.
		expect(vi.mocked(postCard).mock.calls[0][3].rolls).toHaveLength(1);
	});

	it("rolls the open Saves on the table's card: Mirth's VIG, and Charm's SPI for a blunder", async () => {
		company = [{ actor: knight("Isolde"), pursuit: "mirth" }, { actor: knight("Tal"), pursuit: "charm" }, { actor: { name: "A Guest", system: {} }, pursuit: "mirth" }];
		dice = [3, 1, 2];
		saves = [4, 9];
		const entries = await feastPursuits();
		expect(entries.map(({ lines }) => lines[1])).toEqual([
			'feastPursuits.saves.mirth.middling.passed {"virtue":"virtues.vig.abbr","total":4,"target":10}',
			'feastPursuits.saves.charm.worst.failed {"virtue":"virtues.spi.abbr","total":9,"target":3}',
			undefined
		]);
		expect(postCard).toHaveBeenCalledTimes(1);
	});

	it("takes a d12 from each Virtue of whoever took Mirth too far, never below nothing", async () => {
		const isolde = knight("Isolde");
		company = [{ actor: isolde, pursuit: "mirth" }];
		dice = [1, 4, 12, 7];
		const [{ lines }] = await feastPursuits();
		expect(lines).toHaveLength(4);
		expect(updateActors).toHaveBeenCalledWith([[isolde, { "system.virtues.vig.value": 6, "system.virtues.cla.value": 0, "system.virtues.spi.value": 0 }]], { cause: "feast" });
		expect(vi.mocked(postCard).mock.calls[0][3].rolls).toHaveLength(4);
	});

	it("rolls nothing for those given no pursuit, or with the window closed", async () => {
		company = [{ actor: knight("Isolde"), pursuit: null }];
		await expect(feastPursuits()).resolves.toBeNull();
		expect(ui.notifications.info).toHaveBeenCalledWith("feastPursuits.nobody");
		company = null;
		await expect(feastPursuits()).resolves.toBeNull();
		expect(ui.notifications.info).toHaveBeenCalledTimes(1);
		expect(postCard).not.toHaveBeenCalled();
	});

	it("is the Referee's to roll", async () => {
		game.user.isGM = false;
		await expect(feastPursuits()).resolves.toBeNull();
		expect(chooseCompany).not.toHaveBeenCalled();
	});
});
