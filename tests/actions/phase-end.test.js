import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm } from "../../module/rules/realm.js";
import { hexCentre, realmGeometry } from "../../module/rules/realm-geometry.js";
import { COMPANY_TRACK } from "../../module/rules/timeline.js";
import { practiceFlags } from "../../module/rules/tutorial.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry();
const hex = (col, row) => ({ col, row });

/** What the Phase's end answers, and every window asked with the Phase it was asked in. */
let answer;
let asked;
/** The world's calendar, its other settings, and the Realm every Realm Scene holds. */
let calendar;
let settings;
let realm;
/** When the lands suffer dire weather, and what the weather came to. */
let risk;
let weather;
/** The art index Import PDF wrote, which holds the Spark Tables. */
let artIndex;

vi.mock("../../module/apps/ui.js", () => ({
	chooseDialog: vi.fn(async () => null),
	inputDialog: vi.fn(async (options) => {
		asked.push({ ...options, phase: calendar.phase });
		return typeof answer === "function" ? answer(options) : answer;
	})
}));
vi.mock("../../module/chat/cards.js", () => ({
	keyChoices: (keys, _path, { chosen = keys[0] } = {}) => keys.map((key) => ({ key, checked: key === chosen })),
	postCard: vi.fn(async () => ({})),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key)
}));
vi.mock("../../module/actions/realm.js", () => ({
	isRealmScene: (scene) => Boolean(scene?.realm),
	sceneGeometry: () => g,
	getRealm: () => ({ realm })
}));
vi.mock("../../module/actions/calendar.js", () => ({
	getCalendar: () => ({ ...calendar }),
	setCalendar: vi.fn(async (next) => {
		calendar = { ...next };
	}),
	calendarLabel: () => "now"
}));
vi.mock("../../module/book-art/art-index.js", () => ({
	loadArtIndex: async () => artIndex,
	sparkPageOf: (index, key) => index?.spark?.find((page) => page.key === key) ?? null,
	sparkTablesOf: (index, key) => {
		const page = index?.spark?.find((each) => each.key === key);
		return page?.tables?.length ? page : null;
	},
	mythEntry: (_index, myth) => ({ name: `Myth ${myth.number}`, page: 30, entry: null }),
	seerEntry: () => ({ name: "Seer", page: 28 })
}));
vi.mock("../../module/actions/city-quest.js", () => ({ cityOmensSeen: () => [], cityQuestSetWorthy: () => "auto", rollCityOmen: vi.fn() }));
vi.mock("../../module/actions/landmarks.js", () => ({
	landmarkOfferView: () => ({}),
	nameLandmarkFromPrompt: async () => null,
	strikeOffCourse: vi.fn()
}));
vi.mock("../../module/actions/myth-notes.js", () => ({ getMythNotes: () => ({ version: 1, myths: {} }), liveRealm: () => realm }));
vi.mock("../../module/actions/council-tasks.js", () => ({ tasksDueNotices: () => [] }));
vi.mock("../../module/actions/knight-tables.js", () => ({ tableRenewalNotices: () => [] }));
vi.mock("../../module/actions/afflictions.js", () => ({ burnMorningAfflictions: vi.fn(), sufferMorningAfflictions: vi.fn() }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: () => ({}) }));
// What is written on the Timeline, caught before it reaches a journal.
vi.mock("../../module/actions/timeline-record.js", async (importOriginal) => ({
	...(await importOriginal()),
	recordOnTrack: vi.fn(async () => null),
	recordOnTracks: vi.fn(async () => [])
}));
/** Each Knight's steed and followers, by the Knight's id. */
let companions = new Map();
vi.mock("../../module/actions/fallen.js", () => ({
	announceFallenKnight: vi.fn(),
	companionsOf: (actor) => companions.get(actor.id) ?? [],
	worldCompanions: () => []
}));
vi.mock("../../module/actions/referee-rolls.js", () => ({
	direWeatherRisk: () => risk,
	rollRefereeTable: vi.fn(),
	// Solid Fog, whichever table: the first column's eighth entry and the second's twelfth.
	rollSpark: vi.fn(async (table) => ({
		roll: {},
		results: table.columns.map((column, at) => ({ column, roll: [8, 12][at], entry: `${column} ${[8, 12][at]}` })),
		prompt: "rolled"
	})),
	weatherIn: () => weather
}));

const { advancePhase } = await import("../../module/actions/time.js");
const { morningSettled } = await import("../../module/actions/phase-end.js");
const { postCard } = await import("../../module/chat/cards.js");
const { rollRefereeTable } = await import("../../module/actions/referee-rolls.js");
const { announceFallenKnight } = await import("../../module/actions/fallen.js");
const { burnMorningAfflictions, sufferMorningAfflictions } = await import("../../module/actions/afflictions.js");
const { chooseDialog } = await import("../../module/apps/ui.js");
const { wildernessRoll } = await import("../../module/actions/wilderness.js");
const { recordOnTracks } = await import("../../module/actions/timeline-record.js");

/** A Realm Scene with the Company's own Token standing in a hex. */
function realmScene(id, where) {
	const point = hexCentre(g, where);
	const token = { getFlag: (_scope, key) => key === "company", getCenterPoint: () => point };
	return { id, realm: true, flags: { [SYSTEM_ID]: { realm: {} } }, tokens: [token], updateEmbeddedDocuments: vi.fn() };
}

/** Put the Company in a hex of the one Realm, shown on the canvas. */
function standAt(where) {
	const scene = realmScene("realm", where);
	globalThis.canvas = { scene, tokens: { controlled: [] } };
	game.scenes = Object.assign([scene], { active: scene, get: (id) => (id === scene.id ? scene : undefined) });
	return scene;
}

/** A Knight a player owns, whose Virtue updates land on it. */
function knight(id, { vig = 10, cla = 10, spi = 10 } = {}) {
	const actor = {
		id,
		name: id,
		type: "knight",
		hasPlayerOwner: true,
		system: { virtues: { vig: { value: vig }, cla: { value: cla }, spi: { value: spi } } },
		update: vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) actor.system.virtues[path.split(".")[2]].value = value;
		})
	};
	return actor;
}

/** The cards posted with this template. */
const cardsOf = (template) => vi.mocked(postCard).mock.calls.filter(([, name]) => name === template);

beforeEach(() => {
	answer = (options) => ({ mode: options.context.modes.find((mode) => mode.checked).key, wilderness: options.context.wilderness?.checked });
	asked = [];
	calendar = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
	settings = new Map();
	risk = "winter";
	weather = null;
	artIndex = null;
	companions = new Map();
	realm = emptyRealm(g, "wild");
	realm.myths = [{ id: "m1", hex: hex(8, 6), number: 1, d6: 1, d12: 1, omen: 2, revealed: false }];
	realm.holdings = [{ id: "h1", hex: hex(2, 2), style: "castle", seat: true, name: "" }];
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = 5;
		}

		async evaluate() {
			return this;
		}
	};
	globalThis.game = {
		user: { isGM: true },
		actors: [],
		scenes: Object.assign([], { active: null }),
		settings: {
			get: (scope, key) => (scope === SYSTEM_ID ? settings.get(key) ?? null : null),
			set: vi.fn(async (_scope, key, value) => settings.set(key, value))
		}
	};
	globalThis.canvas = { scene: null, tokens: { controlled: [] } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
	vi.mocked(postCard).mockClear();
	vi.mocked(rollRefereeTable).mockClear();
	vi.mocked(recordOnTracks).mockClear();
});

afterEach(() => {
	delete globalThis.Roll;
	delete globalThis.game;
	delete globalThis.canvas;
	delete globalThis.ui;
});

describe("the Phase's end", () => {
	it("asks how the Phase was spent before moving on, and rolls when the Company travelled", async () => {
		standAt(hex(6, 6));
		await advancePhase();
		expect(asked).toHaveLength(1);
		expect(asked[0].phase).toBe("morning");
		expect(asked[0].context.modes.map(({ key, checked }) => [key, checked])).toEqual([["travel", true], ["camp", false], ["indoors", false]]);
		expect(asked[0].context.wilderness).toMatchObject({ offered: true, checked: true });
		expect(asked[0].context.morning).toBeNull();
		expect(cardsOf("wilderness")).toHaveLength(1);
		expect(calendar.phase).toBe("afternoon");
	});

	it("is the practice Company's on the Tutorial's practice Realm, and the campaign's from anywhere else", async () => {
		const campaign = standAt(hex(2, 2));
		const practice = Object.assign(realmScene("practice", hex(6, 6)), {
			flags: { [SYSTEM_ID]: { realm: {}, ...practiceFlags("realm")[SYSTEM_ID] } },
			getFlag: () => undefined,
			setFlag: vi.fn(async () => {})
		});
		const both = [practice, campaign];
		game.scenes = Object.assign(both, { active: campaign, get: (id) => both.find((scene) => scene.id === id) });
		canvas.scene = practice;
		// In the wilds there, so its window offers the roll the lesson asks for, and stays in the Phase for it.
		answer = { mode: "travel", wilderness: true, rollFirst: true };
		await advancePhase();
		expect(asked[0].context.wilderness).toMatchObject({ offered: true });
		expect(asked[0].buttons).toHaveLength(1);
		expect(cardsOf("wilderness")).toHaveLength(1);
		expect(calendar.phase).toBe("morning");
		// The yard is no Realm, so a Phase ended there is the campaign's, whose Company is in its Holding.
		canvas.scene = { id: "yard", flags: practiceFlags("yard"), tokens: [] };
		answer = { mode: "indoors" };
		await advancePhase();
		expect(asked[1].context.wilderness).toMatchObject({ offered: false });
	});

	it("makes no roll for a Phase spent indoors, or with the roll unticked", async () => {
		standAt(hex(6, 6));
		answer = { mode: "indoors", wilderness: true };
		await advancePhase();
		answer = { mode: "travel", wilderness: false };
		await advancePhase();
		expect(cardsOf("wilderness")).toHaveLength(0);
		expect(calendar.phase).toBe("night");
	});

	it("keeps the Phase when the window is closed", async () => {
		standAt(hex(6, 6));
		answer = null;
		expect(await advancePhase()).toBeNull();
		expect(calendar.phase).toBe("morning");
	});

	it("expects a Holding to be spent indoors, with no roll to offer", async () => {
		standAt(hex(2, 2));
		await advancePhase();
		expect(asked[0].context.modes.find(({ checked }) => checked).key).toBe("indoors");
		expect(asked[0].context.wilderness).toMatchObject({ offered: false });
		expect(cardsOf("wilderness")).toHaveLength(0);
	});

	it("shows a Myth's next Omen in its own hex", async () => {
		standAt(hex(8, 6));
		await advancePhase();
		expect(cardsOf("wilderness")[0][2].results[0].result).toBe("realm.wilderness.results.mythHex");
	});

	it("rolls nothing in a hex dire weather may still be keeping the Company out of, played alone", async () => {
		const scene = standAt(hex(6, 6));
		scene.getFlag = (_scope, key) => (key === "heldBack" ? { move: "move1", hexes: ["6,6"] } : undefined);
		await advancePhase();
		expect(cardsOf("wilderness")).toHaveLength(0);
		expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/^realm.wilderness.heldBack/));
		expect(calendar.phase).toBe("afternoon");
	});

	it("moves straight on where no Realm shows the Company and no Night ends", async () => {
		await advancePhase();
		expect(asked).toHaveLength(0);
		expect(calendar.phase).toBe("afternoon");
	});

	it("rolls for a Phase wasted at a Barrier, even setting out from a Holding", async () => {
		const scene = standAt(hex(2, 2));
		await advancePhase({ scene, mode: "travel", atBarrier: true, note: "turned back" });
		expect(asked[0].context.note).toBe("turned back");
		expect(asked[0].context.wilderness).toMatchObject({ offered: true, checked: true });
		expect(cardsOf("wilderness")[0][2].results[0].d6).toBe(5);
	});

	it("starts where Search says, spent exploring", async () => {
		const scene = standAt(hex(6, 6));
		calendar.phase = "night";
		await advancePhase({ scene, mode: "travel" });
		expect(asked[0].context.modes.find(({ checked }) => checked).key).toBe("travel");
	});
});

describe("as Morning comes", () => {
	beforeEach(() => {
		calendar.phase = "night";
	});

	it("expects camping, and costs nothing to a Company that slept", async () => {
		standAt(hex(6, 6));
		game.actors = [knight("Alys")];
		answer = (options) => ({ mode: options.context.modes.find((mode) => mode.checked).key });
		await advancePhase();
		expect(asked[0].context.modes.find(({ checked }) => checked).key).toBe("camp");
		// What travelling costs is said where it's chosen, not among the Morning's ticks.
		expect(readFileSync("templates/dialogs/phase-end.hbs", "utf8")).toMatch(/\{\{#if morning\}\}\s*<p class="hint">\{\{localize "bastionland\.phaseEnd\.spentNight"\}\}/);
		expect(asked[0].context.morning.members).toEqual([{ index: 0, name: "Alys", companion: false, step: 0, needless: false, deprived: false }]);
		expect(cardsOf("report").filter(([, , context]) => context.title === "phaseEnd.morning.title")).toHaveLength(0);
		expect(calendar.phase).toBe("morning");
	});

	it("notes the Morning as settled, so the rules beside the map don't call for its losses again", async () => {
		standAt(hex(6, 6));
		game.actors = [knight("Alys")];
		answer = { mode: "camp" };
		expect(morningSettled(calendar)).toBe(false);
		await advancePhase();
		expect(morningSettled(calendar)).toBe(true);
		// The Morning after is one nobody has asked about yet.
		expect(morningSettled({ ...calendar, day: calendar.day + 1 })).toBe(false);
	});

	it("leaves the Morning unsettled when nobody of the Company was asked about", async () => {
		standAt(hex(6, 6));
		answer = { mode: "camp" };
		await advancePhase();
		expect(morningSettled(calendar)).toBe(false);
	});

	it("takes SPI and CLA for travelling through the Night, and VIG in Winter, on the Morning's own card", async () => {
		standAt(hex(6, 6));
		calendar.season = "winter";
		const alys = knight("Alys");
		game.actors = [alys];
		answer = { mode: "travel" };
		await advancePhase();
		expect(alys.system.virtues).toEqual({ vig: { value: 5 }, cla: { value: 5 }, spi: { value: 5 } });
		expect(cardsOf("report").filter(([, , context]) => context.title === "phaseEnd.morning.title")).toEqual([]);
		const phase = cardsOf("report").filter(([, , context]) => context.sections?.length);
		expect(phase).toHaveLength(1);
		const [section] = phase[0][2].sections;
		expect(section.title).toBe("phaseEnd.morning.title");
		expect(section.entries[0].lines).toHaveLength(3);
		expect(phase[0][3].rolls).toHaveLength(3);
	});

	it("takes each one's own lost sleep and hunger, and remembers who went without", async () => {
		const alys = knight("Alys");
		const bors = knight("Bors");
		game.actors = [alys, bors];
		answer = { mode: "indoors", "nosleep-0": true, "deprived-1": true };
		await advancePhase();
		expect(alys.system.virtues.cla.value).toBe(5);
		expect(bors.system.virtues.vig.value).toBe(5);
		expect(settings.get("deprived")).toEqual(["Bors"]);

		calendar.phase = "night";
		asked = [];
		answer = null;
		await advancePhase();
		expect(asked[0].context.morning.members.map(({ deprived }) => deprived)).toEqual([false, true]);
	});

	it("costs a Knight who needs no food, warmth or sleep only the Night's travel and Winter's VIG, and says so (p122, p18)", async () => {
		standAt(hex(6, 6));
		calendar.season = "winter";
		const alys = knight("Alys");
		alys.items = { contents: [{ type: "ability", system: { needsNothing: true } }] };
		game.actors = [alys, knight("Bors")];
		answer = { mode: "travel", "deprived-0": true };
		await advancePhase();
		expect(asked[0].context.morning.members.map(({ needless }) => needless)).toEqual([true, false]);
		expect(asked[0].context.morning.rules.at(-1)).toContain('"names":"Alys"');
		expect(alys.system.virtues).toEqual({ vig: { value: 5 }, cla: { value: 10 }, spi: { value: 5 } });
		expect(game.actors[1].system.virtues).toEqual({ vig: { value: 5 }, cla: { value: 5 }, spi: { value: 5 } });
	});
	it("lists a Knight's steed and followers under them, who lose only Winter's VIG and lost sleep's CLA (p18)", async () => {
		standAt(hex(6, 6));
		calendar.season = "winter";
		const alys = knight("Alys");
		const steed = { ...knight("Steed"), type: "npc", hasPlayerOwner: false };
		steed.update = vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) steed.system.virtues[path.split(".")[2]].value = value;
		});
		companions.set("Alys", [steed]);
		game.actors = [alys];
		answer = (options) => {
			expect(options.context.morning.members).toEqual([
				{ index: 0, name: "Alys", companion: false, step: 0, needless: false, deprived: false },
				{ index: 1, name: "Steed", companion: true, step: 1, needless: false, deprived: false }
			]);
			expect(options.context.morning.rules).toContain("phaseEnd.morning.rules.companions");
			return { mode: "travel", "deprived-1": true };
		};
		await advancePhase();
		expect(alys.system.virtues).toEqual({ vig: { value: 5 }, cla: { value: 5 }, spi: { value: 5 } });
		expect(steed.system.virtues).toEqual({ vig: { value: 5 }, cla: { value: 5 }, spi: { value: 10 } });
		expect(settings.get("deprived")).toEqual([]);
	});

	it("sets a Squire in under their Knight's steed, with their own pony a step further, and takes all a Knight loses from them", async () => {
		const placed = (name, system = {}) => {
			const actor = knight(name);
			Object.assign(actor, { uuid: `Actor.${name}` });
			Object.assign(actor.system, system);
			return actor;
		};
		const thurstan = placed("Thurstan", { steed: "Actor.Steed", squire: "Actor.Noel" });
		// Served by who the Knight's own sheet names, and by who the Squire's does.
		const noel = placed("Noel", { isSquire: true, serves: "", steed: "Actor.Pony" });
		const second = placed("Second", { isSquire: true, serves: "Actor.Thurstan" });
		const stray = placed("Stray", { isSquire: true, serves: "Actor.Elsewhere" });
		// A second Squire is among the Knight's followers too, and is still listed once, as a Squire.
		companions.set("Thurstan", [placed("Steed"), second, placed("Hound")]);
		companions.set("Noel", [placed("Pony")]);
		game.actors = [noel, second, stray, thurstan];
		answer = { mode: "indoors", "deprived-2": true };
		await advancePhase();
		expect(asked[0].context.morning.members.map(({ name, step, companion }) => [name, step, companion])).toEqual([
			["Stray", 0, false],
			["Thurstan", 0, false],
			["Steed", 1, true],
			["Noel", 1, false],
			["Pony", 2, true],
			["Second", 1, false],
			["Hound", 1, true]
		]);
		expect(settings.get("deprived")).toEqual([]);
		calendar.phase = "night";
		answer = { mode: "indoors", "deprived-3": true };
		await advancePhase();
		expect(noel.system.virtues.vig.value).toBe(5);
		expect(settings.get("deprived")).toEqual(["Noel"]);
	});

	it("lists only the Company's living Knights and whoever serves them, or everybody while no Knight has a player", async () => {
		const placed = (name, hasPlayerOwner, system = {}) => {
			const actor = Object.assign(knight(name), { uuid: `Actor.${name}`, hasPlayerOwner });
			Object.assign(actor.system, system);
			return actor;
		};
		const names = async () => {
			asked = [];
			answer = null;
			await advancePhase();
			return asked[0].context.morning.members.map(({ name }) => name);
		};
		const alys = placed("Alys", true);
		const squire = placed("Squire", false, { isSquire: true, serves: "Actor.Alys" });
		game.actors = [alys, squire, placed("Spare", false), placed("Fallen", true, { slain: true })];
		expect(await names()).toEqual(["Alys", "Squire"]);
		alys.hasPlayerOwner = false;
		expect(await names()).toEqual(["Alys", "Squire", "Spare"]);
	});

	it("leaves those not with the Company alone", async () => {
		const spare = { ...knight("Spare"), hasPlayerOwner: false };
		game.actors = [knight("Alys"), spare];
		answer = { mode: "travel" };
		await advancePhase();
		expect(spare.update).not.toHaveBeenCalled();
	});

	it("lets a hostile Omen met camping keep everybody from sleep, as the Referee says (p18)", async () => {
		standAt(hex(8, 6));
		const alys = knight("Alys");
		game.actors = [alys];
		vi.mocked(chooseDialog).mockResolvedValueOnce("hostile");
		answer = { mode: "camp", wilderness: true };
		await advancePhase();
		expect(vi.mocked(chooseDialog).mock.calls.at(-1)[0].title).toBe("phaseEnd.hostileOmen.title");
		expect(alys.system.virtues.cla.value).toBe(5);
	});

	it("asks after an Omen the Referee rolled by hand earlier in the Night, though the Phase's end rolls nothing more (p18)", async () => {
		const scene = standAt(hex(8, 6));
		const alys = knight("Alys");
		game.actors = [alys];
		await wildernessRoll({ scene, mode: "camp" });
		vi.mocked(chooseDialog).mockClear();
		vi.mocked(chooseDialog).mockResolvedValueOnce("hostile");
		answer = { mode: "camp", wilderness: false };
		await advancePhase();
		expect(vi.mocked(chooseDialog).mock.calls.at(-1)[0].title).toBe("phaseEnd.hostileOmen.title");
		expect(alys.system.virtues.cla.value).toBe(5);
	});

	it("lets the roll be made first and leaves the Phase standing, then remembers it was made and how the Phase was spent (p18)", async () => {
		standAt(hex(6, 6));
		settings.set("nightTravel", { when: { ...calendar }, blind: false });
		answer = { mode: "camp", wilderness: false, rollFirst: true };
		expect(await advancePhase()).toBeNull();
		expect(calendar.phase).toBe("night");
		expect(cardsOf("wilderness")).toHaveLength(1);
		expect(cardsOf("wilderness")[0][2].ends).toContain("time.phases.night");
		expect(cardsOf("report")).toHaveLength(0);

		vi.mocked(postCard).mockClear();
		answer = (options) => ({ mode: options.context.modes.find(({ checked }) => checked).key, wilderness: options.context.wilderness.checked });
		await advancePhase();
		const { context, buttons } = asked[1];
		expect(context.modes.find(({ checked }) => checked).key).toBe("camp");
		expect(context.wilderness.when).toContain("phaseEnd.wilderness.made ");
		expect(context.wilderness.checked).toBe(false);
		expect(buttons).toBeUndefined();
		expect(cardsOf("wilderness")).toHaveLength(0);
		expect(calendar.phase).toBe("morning");
	});

	it("asks whether an Omen rolled first broke the camp's sleep only once the Night ends", async () => {
		standAt(hex(8, 6));
		const alys = knight("Alys");
		game.actors = [alys];
		vi.mocked(chooseDialog).mockClear();
		answer = { mode: "camp", rollFirst: true };
		await advancePhase();
		expect(chooseDialog).not.toHaveBeenCalled();
		expect(alys.update).not.toHaveBeenCalled();
		vi.mocked(chooseDialog).mockResolvedValueOnce("hostile");
		answer = { mode: "camp", wilderness: false };
		await advancePhase();
		expect(asked[1].context.wilderness.when).toContain("phaseEnd.wilderness.omenMade ");
		expect(alys.system.virtues.cla.value).toBe(5);
	});

	it("still asks after an Omen rolled first when another roll made as the Night ends shows none", async () => {
		standAt(hex(8, 6));
		const alys = knight("Alys");
		game.actors = [alys];
		answer = { mode: "camp", rollFirst: true };
		await advancePhase();
		// Nothing left to show: the second roll's 5 is clear.
		realm.myths = [];
		vi.mocked(chooseDialog).mockClear();
		vi.mocked(chooseDialog).mockResolvedValueOnce("hostile");
		answer = { mode: "camp", wilderness: true };
		await advancePhase();
		expect(cardsOf("wilderness")).toHaveLength(2);
		expect(vi.mocked(chooseDialog).mock.calls.at(-1)?.[0].title).toBe("phaseEnd.hostileOmen.title");
		expect(alys.system.virtues.cla.value).toBe(5);
	});

	it("rolls nothing first for a Phase spent indoors", async () => {
		standAt(hex(6, 6));
		answer = { mode: "indoors", rollFirst: true };
		await advancePhase();
		expect(cardsOf("wilderness")).toHaveLength(0);
	});

	it("asks nothing of an Omen when nobody camped, and lets a calm one be", async () => {
		standAt(hex(8, 6));
		const alys = knight("Alys");
		game.actors = [alys];
		vi.mocked(chooseDialog).mockClear();
		answer = { mode: "camp", wilderness: true };
		await advancePhase();
		expect(chooseDialog).toHaveBeenCalledTimes(1);
		expect(alys.update).not.toHaveBeenCalled();
	});

	it("lets nobody outdoors sleep in dire weather", async () => {
		standAt(hex(6, 6));
		weather = "dire";
		const alys = knight("Alys");
		game.actors = [alys];
		answer = { mode: "camp" };
		await advancePhase();
		expect(asked[0].context.morning.rules).toContain("phaseEnd.morning.rules.dire");
		expect(alys.system.virtues.cla.value).toBe(5);
	});

	it("expects travel through a Night the Company was seen moving in", async () => {
		standAt(hex(6, 6));
		settings.set("nightTravel", { when: { ...calendar }, blind: false });
		await advancePhase();
		expect(asked[0].context.modes.find(({ checked }) => checked).key).toBe("travel");
	});
});

describe("the button that makes the roll first", () => {
	const offered = () => asked.at(-1).buttons?.[0] ?? null;

	it("is offered in the Wilderness and in a Myth's hex, says whose roll it is, and leaves Enter to the other button", async () => {
		standAt(hex(6, 6));
		await advancePhase();
		expect(offered().label).toContain("phaseEnd.rollFirst.roll");
		expect(offered().type).toBe("button");
		expect(asked.at(-1).context.wilderness.legend).toContain("phaseEnd.wilderness.legend");
		expect(asked.at(-1).context.wilderness.when).toContain("phaseEnd.wilderness.when");
		standAt(hex(8, 6));
		await advancePhase();
		expect(offered().label).toContain("phaseEnd.rollFirst.omen");
	});

	it("isn't offered in a Holding, at a Barrier, or where no Realm shows the Company", async () => {
		const scene = standAt(hex(2, 2));
		await advancePhase();
		expect(offered()).toBeNull();
		standAt(hex(6, 6));
		await advancePhase({ scene, mode: "travel", atBarrier: true, note: "turned back" });
		expect(offered()).toBeNull();
		canvas.scene = null;
		game.scenes = Object.assign([], { active: null });
		calendar.phase = "night";
		await advancePhase();
		expect(offered()).toBeNull();
	});

	it("stands before the button that moves time on, and can't be pressed while indoors is chosen", async () => {
		standAt(hex(6, 6));
		await advancePhase();
		const changed = [];
		const form = { elements: { mode: { value: "travel" } }, addEventListener: (type, listener) => type === "change" && changed.push(listener) };
		const footer = { prepend: vi.fn() };
		const button = { form, parentElement: footer, disabled: false };
		asked.at(-1).render(null, { element: { querySelector: () => button } });
		expect(footer.prepend).toHaveBeenCalledWith(button);
		expect(button.disabled).toBe(false);
		form.elements.mode.value = "indoors";
		changed.forEach((listener) => listener());
		expect(button.disabled).toBe(true);
	});

	it("hands back the form as it stands, saying the roll comes first", async () => {
		standAt(hex(6, 6));
		await advancePhase();
		globalThis.foundry = { applications: { ux: { FormDataExtended: class {
			constructor(form) {
				this.object = { ...form.values };
			}
		} } } };
		expect(offered().callback(null, { form: { values: { mode: "camp" } } })).toEqual({ mode: "camp", rollFirst: true });
		delete globalThis.foundry;
	});
});

describe("dying untended", () => {
	const wounded = (name, vig = 4, slain = false) => ({ name, type: "knight", system: { mortalWound: true, slain, virtues: { vig: { value: vig } } }, update: vi.fn() });

	it("asks after the Mortally Wounded even with nothing else to ask, and those left ticked die (p8)", async () => {
		const tal = wounded("Tal");
		const moss = wounded("Moss");
		game.actors = [tal, moss, wounded("Already slain", 0, true), { name: "Well", system: { mortalWound: false, virtues: { vig: { value: 9 } } } }];
		const loose = { ...wounded("Bandit"), type: "npc" };
		canvas.scene = { tokens: [{ actorLink: false, actor: loose }, { actorLink: true, actor: tal }] };
		answer = () => ({ "dying-0": true, "dying-1": false, "dying-2": true });
		vi.mocked(announceFallenKnight).mockClear();
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Tal", "Moss", "Bandit"]);
		expect(tal.update).toHaveBeenCalledWith({ "system.virtues.vig.value": 0, "system.mortalWound": false, "system.slain": true, "system.fate": "fallen.fateUntended" }, {});
		expect(moss.update).not.toHaveBeenCalled();
		expect(loose.update).toHaveBeenCalled();
		const died = cardsOf("report").find(([, , context]) => context.title === "phaseEnd.dying.title");
		expect(died[2].entries.map(({ name }) => name)).toEqual(["Tal", "Bandit"]);
		expect(announceFallenKnight).toHaveBeenCalledWith(tal, "slain");
		expect(calendar.phase).toBe("afternoon");
	});

	it("finds the Mortally Wounded placed on a Scene nobody is looking at", async () => {
		game.actors = [];
		const away = { ...wounded("Far bandit"), type: "npc" };
		game.scenes = Object.assign([{ id: "elsewhere", tokens: [{ actorLink: false, actor: away }] }], { active: null });
		canvas.scene = { tokens: [] };
		answer = () => ({ "dying-0": true });
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Far bandit"]);
		expect(away.update).toHaveBeenCalled();
	});

	it("leaves out the practice ground's, on their own sheets or placed on its Scenes", async () => {
		const learner = { ...wounded("Practice Knight"), flags: practiceFlags("knight", "u1") };
		const placed = { ...wounded("Practice bandit"), type: "npc" };
		game.actors = [learner, wounded("Tal")];
		game.scenes = Object.assign([{ id: "yard", flags: practiceFlags("yard"), tokens: [{ actorLink: false, actor: placed }] }], { active: null });
		canvas.scene = game.scenes[0];
		answer = () => ({ "dying-0": true });
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Tal"]);
		expect(learner.update).not.toHaveBeenCalled();
		expect(placed.update).not.toHaveBeenCalled();
	});

	it("never makes an actor for a placed Token that changes nothing of an actor who isn't dying", async () => {
		game.actors = [];
		const base = { name: "Bandit", system: { mortalWound: false, virtues: { vig: { value: 4 } } } };
		const untouched = { actorLink: false, _source: { delta: { system: {} } }, baseActor: base, get actor() { throw new Error("made an actor"); } };
		const hurt = { ...wounded("Hurt bandit"), type: "npc" };
		const changed = { actorLink: false, _source: { delta: { system: { mortalWound: true } } }, baseActor: base, actor: hurt };
		game.scenes = Object.assign([{ id: "elsewhere", tokens: [untouched, changed] }], { active: null });
		canvas.scene = { tokens: [] };
		answer = () => ({ "dying-0": false });
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Hurt bandit"]);
	});

	it("lets those left to die fall as the Night ends, before the Morning's afflictions, which burn on whoever they found", async () => {
		calendar.phase = "night";
		const order = [];
		const tal = wounded("Tal");
		tal.update.mockImplementation(async () => order.push("died"));
		game.actors = [tal];
		canvas.scene = { tokens: [] };
		answer = () => ({ "dying-0": true });
		const sufferers = [{ name: "Ailing" }];
		vi.mocked(sufferMorningAfflictions).mockImplementationOnce(async () => {
			order.push("suffered");
			return { section: null, rolls: [], sufferers };
		});
		vi.mocked(burnMorningAfflictions).mockClear();
		await advancePhase();
		expect(order).toEqual(["died", "suffered"]);
		expect(burnMorningAfflictions).toHaveBeenCalledWith(sufferers);
		expect(calendar.phase).toBe("morning");
	});

	it("doesn't kill again anybody slain since the window was answered", async () => {
		const tal = wounded("Tal");
		game.actors = [tal];
		canvas.scene = { tokens: [] };
		answer = () => {
			tal.system.slain = true;
			return { "dying-0": true };
		};
		vi.mocked(announceFallenKnight).mockClear();
		await advancePhase();
		expect(tal.update).not.toHaveBeenCalled();
		expect(announceFallenKnight).not.toHaveBeenCalled();
		expect(cardsOf("report").filter(([, , context]) => context.title === "phaseEnd.dying.title")).toEqual([]);
	});

	it("asks after somebody dying though Exhausted at VIG 0, who is still alive to die of it (p9)", async () => {
		const spent = wounded("Spent", 0);
		game.actors = [spent];
		canvas.scene = { tokens: [] };
		answer = () => ({ "dying-0": true });
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Spent"]);
		expect(spent.update).toHaveBeenCalledWith(expect.objectContaining({ "system.slain": true }), {});
	});

	it("leaves out a routed Warband, whose Mortal Wound isn't dying (p11)", async () => {
		const routed = { ...wounded("Militia"), type: "npc" };
		routed.system.scale = "warband";
		game.actors = [routed, wounded("Tal")];
		canvas.scene = { tokens: [] };
		answer = () => ({ "dying-0": true });
		await advancePhase();
		expect(asked[0].context.dying.map(({ name }) => name)).toEqual(["Tal"]);
		expect(routed.update).not.toHaveBeenCalled();
	});

	it("lists nobody when nobody is dying", async () => {
		standAt(hex(6, 6));
		await advancePhase();
		expect(asked[0].context.dying).toEqual([]);
	});
});

describe("the weather as a Phase begins", () => {
	it("rolls in Winter out in the Wilderness", async () => {
		standAt(hex(6, 6));
		calendar.season = "winter";
		answer = { mode: "travel", wilderness: false };
		await advancePhase();
		expect(rollRefereeTable).toHaveBeenCalledWith("weather");
	});

	it("rolls no weather in a Holding, out of Winter, or where the lands are never at its mercy", async () => {
		standAt(hex(2, 2));
		calendar.season = "winter";
		await advancePhase();
		standAt(hex(6, 6));
		answer = { mode: "travel", wilderness: false };
		calendar.season = "summer";
		await advancePhase();
		risk = "never";
		calendar.season = "winter";
		await advancePhase();
		expect(rollRefereeTable).not.toHaveBeenCalled();
		risk = "always";
		calendar.season = "summer";
		await advancePhase();
		expect(rollRefereeTable).toHaveBeenCalledOnce();
	});
});

describe("the day's sky and weather", () => {
	/** The Nature page, with its nine tables. */
	const nature = () => ({ key: "nature", name: "Nature", page: 22, tables: Array.from({ length: 9 }, (_, at) => ({ name: `T${at}`, columns: ["A", "B"], rows: [] })) });

	beforeEach(() => {
		calendar.phase = "night";
		artIndex = { spark: [nature()] };
	});

	it("comes ticked as the Night ends, and rolls Sky and Weather onto one card as Morning comes", async () => {
		standAt(hex(6, 6));
		answer = (options) => ({ mode: "camp", sky: options.context.sky });
		await advancePhase();
		expect(asked[0].context.sky).toBe(true);
		const [card] = cardsOf("sky-weather");
		expect(card[2].tables.map(({ name }) => name)).toEqual(["T1", "T3"]);
		expect(calendar.phase).toBe("morning");
		// Solid Fog hides the way until the day is out.
		expect(settings.get("fog")).toEqual({ when: { ...calendar } });
	});

	it("rolls nothing when unticked, or offers nothing by day or before Import PDF", async () => {
		standAt(hex(6, 6));
		answer = { mode: "camp", sky: false };
		await advancePhase();
		expect(cardsOf("sky-weather")).toHaveLength(0);
		answer = { mode: "travel", sky: true };
		await advancePhase();
		expect(asked[1].context.sky).toBe(false);
		calendar.phase = "night";
		artIndex = null;
		await advancePhase();
		expect(asked[2].context.sky).toBe(false);
		expect(cardsOf("sky-weather")).toHaveLength(0);
	});
});

describe("a Holding's Thread as a Morning ends there", () => {
	const kept = () => ({ name: "A Cold Hearth", omens: ["One", "Two"], met: 0, seen: null });

	/** Stand the Company in the Seat of Power, its Thread kept on the Scene as the writes leave it. */
	function atCourt(threads = { h1: kept() }) {
		const scene = standAt(hex(2, 2));
		const store = { version: 1, holdings: structuredClone(threads) };
		scene.getFlag = (_scope, key) => (key === "holdingThreads" ? structuredClone(store) : undefined);
		scene.update = vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) {
				if (path.includes(".holdings.")) store.holdings[path.split(".").at(-1).replace(/^==/, "")] = structuredClone(value);
			}
		});
		return { scene, store };
	}
	const rolls = (total) => {
		globalThis.Roll = class {
			constructor() {
				this.total = total;
			}

			async evaluate() {
				return this;
			}
		};
	};

	beforeEach(() => {
		settings.set("holdingThreads", true);
		answer = (options) => ({ mode: "indoors", thread: options.context.thread });
	});

	it("offers the Thread Roll, ticked, and makes it as the Phase's own before the calendar moves", async () => {
		const { scene, store } = atCourt();
		rolls(2);
		await advancePhase();
		expect(asked[0].context.thread).toBe(true);
		expect(cardsOf("referee-roll").map(([, , context]) => context.name)).toEqual(["holdingThreads.roll.name"]);
		expect(store.holdings.h1).toMatchObject({ met: 1, seen: { day: 1, phase: "morning" } });
		// The Omen that came to pass is a row on the Company's thread and the Realm's, without the Referee's words for it.
		const omens = vi.mocked(recordOnTracks).mock.calls.filter(([, rows]) => [rows].flat().some(({ source }) => source === "omen"));
		expect(omens).toEqual([[[COMPANY_TRACK, scene], [expect.objectContaining({ source: "omen", title: 'timeline.auto.threadOmen {"number":1}' })]]]);
		expect(JSON.stringify(omens[0][1])).not.toContain("One");
		expect(cardsOf("wilderness")).toHaveLength(0);
		expect(calendar.phase).toBe("afternoon");
	});

	it("makes no roll with the tick taken off, and still notes the Company at court", async () => {
		const { store } = atCourt();
		answer = { mode: "indoors" };
		await advancePhase();
		expect(cardsOf("referee-roll")).toHaveLength(0);
		expect(store.holdings.h1).toMatchObject({ met: 0, seen: { day: 1, phase: "morning" } });
	});

	it("offers none as an Afternoon or a Night ends, out in the Wilderness, or where no Thread has more to give", async () => {
		atCourt();
		calendar.phase = "afternoon";
		await advancePhase();
		atCourt({ h1: { ...kept(), met: 2 } });
		calendar = { ...calendar, day: 2, phase: "morning" };
		await advancePhase();
		standAt(hex(6, 6));
		calendar = { ...calendar, day: 3, phase: "morning" };
		answer = { mode: "travel" };
		await advancePhase();
		expect(asked.map(({ context }) => context.thread)).toEqual([false, false, false]);
		expect(cardsOf("referee-roll")).toHaveLength(0);
	});

	it("offers none while Holding Threads aren't in use", async () => {
		const { scene } = atCourt();
		settings.set("holdingThreads", false);
		await advancePhase();
		expect(asked[0].context.thread).toBe(false);
		expect(scene.update).not.toHaveBeenCalled();
	});
});
