import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The buttons under what befell a Knight between the Seasons or the Ages:
 * nothing changes till one is pressed, and each says nothing was done, so it
 * stays, where there was nothing to do it to.
 */

let dice;
let picks;
let index;
let realm;
let hex;
let steed;

vi.mock("../../module/chat/cards.js", async (importOriginal) => ({ playsActor: (await importOriginal()).playsActor, postCard: vi.fn(async () => ({ id: "card" })), registerCardButtons: vi.fn(), warn: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/apps/actor-pick.js", () => ({ chooseOne: vi.fn(async (list) => list[picks.shift() ?? 0]) }));
vi.mock("../../module/book-art/art-index.js", () => ({
	loadArtIndex: async () => index,
	sparkTablesOf: (book, key) => book?.spark?.find((page) => page.key === key) ?? null,
	findByRoll: (list, roll) => list?.find((entry) => entry.roll === roll) ?? null,
	seerEntry: (_book, seer) => ({ name: `Seer ${seer.d6}-${seer.d12}` })
}));
vi.mock("../../module/actions/knight-index.js", () => ({ knightIndex: async () => index }));
vi.mock("../../module/canvas/hex-pick.js", () => ({ pickHex: vi.fn(async () => hex) }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ age: 3 }) }));
vi.mock("../../module/actions/glory.js", () => ({ adjustGlory: vi.fn(async () => []), gloryLines: ({ from, to }) => [`${from} to ${to}`] }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: ({ col, row }) => `${col},${row}` }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/property.js", () => ({ knightOwner: () => ({ id: "k1" }), makeCompanions: vi.fn(async () => ({ made: [{ name: "Charger" }], steed: "Actor.charger" })) }));
vi.mock("../../module/actions/realm.js", () => ({
	getRealm: () => ({ realm }),
	sceneGeometry: () => ({ rows: 2, cols: 2 }),
	editRealmByHand: vi.fn(async (_scene, edit) => { realm = edit(realm, { rows: 2, cols: 2 }, {}); return true; })
}));
vi.mock("../../module/rules/realm-edits.js", () => ({ placeFeature: (from, _g, where, feature) => ({ ...from, landmarks: [...from.landmarks, { ...feature, hex: where }] }) }));
vi.mock("../../module/actions/saves.js", () => ({ rollLabelledSave: vi.fn(async (_actor, virtue, { outcome }) => { const save = { virtue, passed: dice.shift() === 1 }; save.outcome = outcome(save); return save; }) }));
vi.mock("../../module/actions/scars.js", () => ({ rollScar: vi.fn(async () => ({ key: "scar" })) }));
vi.mock("../../module/actions/steeds.js", () => ({ steedOf: () => steed, takeSteed: vi.fn(async () => ({ name: "Pick" })) }));
vi.mock("../../module/actions/time.js", () => ({ rollAging: vi.fn(async () => ({})) }));
vi.mock("../../module/actions/wilderness.js", () => ({ companyRealm: () => (realm ? { id: "realm", name: "Realm" } : null) }));

const { postCard, registerCardButtons, warn } = await import("../../module/chat/cards.js");
const { adjustGlory } = await import("../../module/actions/glory.js");
const { rollLabelledSave } = await import("../../module/actions/saves.js");
const { rollScar } = await import("../../module/actions/scars.js");
const { rollAging } = await import("../../module/actions/time.js");
const { betweenButtons, registerBetweenEvents, runBetweenAct } = await import("../../module/actions/between-events.js");

let actor;

const track = (value, max = value) => ({ value, max });

beforeEach(() => {
	dice = [];
	picks = [];
	index = null;
	hex = { col: 1, row: 1 };
	realm = { holdings: [], myths: [], landmarks: [] };
	steed = null;
	actor = {
		uuid: "Actor.k1",
		name: "Isolde",
		items: [],
		system: { age: "mature", glory: 4, gainsGlory: true, guard: track(5, 6), virtues: { vig: track(9, 12), cla: track(10), spi: track(11) } },
		flags: {},
		getFlag: (scope, key) => actor.flags[key],
		update: vi.fn(async () => actor),
		createEmbeddedDocuments: vi.fn(async (_type, data) => data),
		testUserPermission: (user) => user.id === "alys"
	};
	globalThis.fromUuidSync = (uuid) => (uuid === actor.uuid ? actor : null);
	globalThis.canvas = { scene: { id: "realm" } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
		}

		async evaluate() {
			this.total = dice.shift() ?? 1;
			return this;
		}
	};
	vi.clearAllMocks();
});

afterEach(() => {
	for (const key of ["fromUuidSync", "canvas", "Roll"]) delete globalThis[key];
});

/** Press the button an entry's card gives. */
const press = (table, d66, which = 0) => {
	const button = betweenButtons(actor, table, d66)[which];
	return runBetweenAct({ dataset: { [button.data === "between-referee" ? "betweenReferee" : "betweenAct"]: button.act, actActor: button.actor } });
};
const said = () => vi.mocked(postCard).mock.calls.at(-1)[2].text;

describe("the buttons", () => {
	it("are the Knight's player's or the Referee's, and none for a story", () => {
		expect(betweenButtons(actor, "betweenSeasons", 14)).toEqual([]);
		expect(betweenButtons(actor, "betweenAges", 24).map(({ act, data }) => [act, data])).toEqual([["betweenAges.24.0", "between-act"], ["betweenAges.24.1", "between-referee"]]);
		registerBetweenEvents();
		const [theirs, referees] = vi.mocked(registerCardButtons).mock.calls.map(([card]) => card);
		expect([theirs.once, referees.once, referees.gmOnly]).toEqual([true, true, true]);
		const button = { dataset: { actActor: actor.uuid } };
		expect([theirs.mayPress({}, { id: "alys" }, button), theirs.mayPress({}, { id: "ben" }, button)]).toEqual([true, false]);
	});

	it("do nothing for an act or a Knight that isn't there", async () => {
		await expect(runBetweenAct({ dataset: { betweenAct: "betweenSeasons.14.0", actActor: actor.uuid } })).resolves.toBeNull();
		await expect(runBetweenAct({ dataset: { betweenAct: "betweenSeasons.22.0", actActor: "Actor.gone" } })).resolves.toBeNull();
	});
});

describe("what a Season's entries come to", () => {
	it("gives the longsword, or a Remedy unless they've one already", async () => {
		expect(await press("betweenSeasons", 11)).toBeTruthy();
		expect(actor.createEmbeddedDocuments.mock.calls[0][1]).toEqual([{ type: "weapon", name: "blogTables.between.items.longsword", system: { damage: "2d8", equipped: true } }]);
		actor.createEmbeddedDocuments.mockResolvedValueOnce([]);
		expect(await press("betweenSeasons", 23)).toBeNull();
		expect(actor.createEmbeddedDocuments.mock.calls[1][1][0].system).toEqual({ remedy: "vig" });
	});

	it("takes the thing they say was stolen, never gear", async () => {
		expect(await press("betweenSeasons", 16)).toBeNull();
		expect(warn).toHaveBeenCalledWith("blogTables.between.nothingToSteal", { name: "Isolde" });
		const items = ["gear", "weapon", "armour"].map((type) => ({ type, name: type, delete: vi.fn() }));
		actor.items = items;
		picks = [1];
		await press("betweenSeasons", 16);
		expect(items.map((item) => item.delete.mock.calls.length)).toEqual([0, 0, 1]);
	});

	it("kills the steed they ride, where it lives", async () => {
		expect(await press("betweenSeasons", 22)).toBeNull();
		steed = { name: "Grey", system: {}, update: vi.fn() };
		await press("betweenSeasons", 22);
		expect(steed.update).toHaveBeenCalledWith({ "system.slain": true });
	});

	it("rolls an ailment on the book's own table, once it's been read", async () => {
		expect(await press("betweenSeasons", 13)).toBeNull();
		index = { spark: [{ key: "people", tables: [{ name: "Ailment", columns: ["Descriptor", "Symptom"], rows: [["Aye", "Bee"], ["See", "Dee"]] }] }] };
		dice = [2, 1];
		await press("betweenSeasons", 26);
		expect(said()).toContain("See Bee");
	});

	it("wins or loses a Glory by the bard's Save, and says so", async () => {
		dice = [1, 2];
		await expect(press("betweenSeasons", 33)).resolves.toMatchObject({ outcome: "blogTables.between.saves.bard.passed 4 to 5" });
		await expect(press("betweenSeasons", 33)).resolves.toMatchObject({ outcome: "blogTables.between.saves.bard.failed 4 to 3" });
		expect(vi.mocked(adjustGlory).mock.calls.map(([, amount]) => amount)).toEqual([1, -1]);
	});

	it("rolls the wild beast's Scar on a d12", async () => {
		await press("betweenSeasons", 43);
		expect(rollScar).toHaveBeenCalledWith(actor, { faces: 12, known: true });
	});

	it("rolls a new Landmark into a hex that holds nothing", async () => {
		realm.holdings.push({ hex: { col: 1, row: 1 } });
		dice = [3, 1];
		await press("betweenSeasons", 31);
		expect(realm.landmarks).toEqual([expect.objectContaining({ type: "monument", hex: { col: 2, row: 1 }, revealed: true })]);
		realm = null;
		expect(await press("betweenSeasons", 31)).toBeNull();
	});

	it("draws the Seer and the Holding for the Referee alone", async () => {
		expect(await press("betweenSeasons", 12)).toBeNull();
		realm.landmarks.push({ type: "sanctum", seer: { d6: 2, d12: 5 }, hex: { col: 2, row: 2 } });
		await press("betweenSeasons", 12);
		expect(said()).toContain("Seer 2-5");
		expect(vi.mocked(postCard).mock.calls.at(-1)[3].mode).toBe("gm");
		realm.holdings.push({ name: "Fen", hex: { col: 1, row: 2 } });
		await press("betweenSeasons", 65);
		expect(said()).toContain("Fen");
	});
});

describe("what an Age's entries come to", () => {
	it("makes the Save an entry names", async () => {
		dice = [1];
		await expect(press("betweenAges", 24)).resolves.toMatchObject({ virtue: "vig", outcome: "blogTables.between.saves.battle.passed" });
		expect(rollLabelledSave).toHaveBeenCalled();
	});

	it("places a Landmark where the Referee clicks, and never over another", async () => {
		picks = [1];
		await press("betweenAges", 24, 1);
		expect(realm.landmarks).toEqual([expect.objectContaining({ type: "curse", hex })]);
		expect(await press("betweenAges", 46)).toBeNull();
		expect(warn).toHaveBeenCalledWith("blogTables.between.hexTaken");
		globalThis.canvas.scene.id = "elsewhere";
		expect(await press("betweenAges", 35)).toBeNull();
	});

	it("leaves them a visiting Knight's steed, to ride if they're on foot", async () => {
		index = { knights: [{ name: "Walker", property: ["dagger (d6)"] }, { name: "Rider", property: ["Charger (VIG 10, CLA 10, SPI 5, 3GD, d8 trample)"] }] };
		dice = [1];
		await press("betweenAges", 36);
		expect(actor.update).toHaveBeenCalledWith({ "system.steed": "Actor.charger" }, expect.anything());
		expect(said()).toContain("Rider");
		actor.update.mockClear();
		steed = { name: "Grey", system: {} };
		await press("betweenAges", 36);
		expect(actor.update).not.toHaveBeenCalled();
		expect(said()).toContain("done.steedLed");
	});

	it("is cruel by their stage of life", async () => {
		await press("betweenAges", 56);
		expect(rollAging).toHaveBeenCalledWith(actor, "old");
		actor.system.age = "old";
		dice = [6];
		actor.system.virtues.vig.value = 5;
		await press("betweenAges", 56);
		expect(actor.update).toHaveBeenCalledWith({ "system.virtues.vig.value": 2 }, expect.anything());
	});

	it("is good by it too: Mature still, with the Virtues they had, or a Virtue raised", async () => {
		dice = [4];
		await press("betweenAges", 61);
		expect(actor.update).toHaveBeenCalledWith({ "system.virtues.vig.max": 16, "system.virtues.vig.value": 13 }, expect.anything());
		actor.system.age = "old";
		expect(await press("betweenAges", 61)).toBeNull();
		actor.flags.agedFrom = { from: "mature", to: "old", age: 3, virtues: { vig: track(8, 12), cla: track(10), spi: track(11) } };
		await press("betweenAges", 61);
		expect(actor.update).toHaveBeenLastCalledWith({ "system.age": "mature", "system.virtues.vig": track(8, 12), "system.virtues.cla": track(10), "system.virtues.spi": track(11) }, expect.anything());
	});

	it("raises or lowers max GD, never leaving more GD than its max", async () => {
		dice = [3, 4];
		await press("betweenAges", 62);
		expect(actor.update).toHaveBeenLastCalledWith({ "system.guard.max": 9 }, expect.anything());
		await press("betweenAges", 64);
		expect(actor.update).toHaveBeenLastCalledWith({ "system.guard.max": 2, "system.guard.value": 2 }, expect.anything());
	});

	it("rolls a Knight type, and gives a radiant Knight's armour", async () => {
		index = { knights: [{ roll: "3-07", name: "Glass Knight", property: [] }] };
		dice = [3, 7];
		await press("betweenAges", 43);
		expect(said()).toContain("Glass Knight");
		picks = [3];
		await press("betweenAges", 31);
		expect(actor.createEmbeddedDocuments.mock.calls[0][1][0].system).toEqual({ kind: "shield", armour: 1, damage: "d4", equipped: true });
	});

});
