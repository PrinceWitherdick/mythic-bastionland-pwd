import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm } from "../../module/rules/realm.js";
import { hexCentre, hexKey, realmGeometry } from "../../module/rules/realm-geometry.js";
import { placeFeature } from "../../module/rules/realm-edits.js";
import { practiceFlags } from "../../module/rules/tutorial.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry();
const mythHex = { col: 4, row: 5 };
const wildHex = { col: 8, row: 8 };

/** The Realm, the calendar, the world's settings, the next d6, who rides with the Company, and where its Token stands. */
let realm;
let calendar;
let settings;
let d6;
/** What any other formula comes to, in turn. */
let dice;
let company;
/** Whether the Referee has said the Company is worthy of the City Quest. */
let worthiness;
let companyAt;

vi.mock("../../module/actions/realm.js", () => ({
	getRealm: () => ({ realm }),
	isRealmScene: (scene) => Boolean(scene?.isRealm),
	sceneGeometry: () => g
}));
vi.mock("../../module/actions/myth-notes.js", () => ({ liveRealm: (_scene, whole) => whole }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ ...calendar }) }));
vi.mock("../../module/actions/company.js", () => ({ findCompanyToken: () => (companyAt ? { getCenterPoint: () => hexCentre(g, companyAt) } : null) }));
vi.mock("../../module/actions/journey.js", () => ({ heldBackFrom: () => false }));
vi.mock("../../module/actions/solo.js", () => ({ keptFromMe: () => false }));
vi.mock("../../module/actions/knights.js", () => ({ inCompany: (actor) => company.includes(actor), sidesWithCompany: () => false }));
vi.mock("../../module/actions/city-quest.js", () => ({
	cityOmensSeen: () => [],
	cityQuestSetWorthy: () => worthiness,
	drawCityOmen: vi.fn(async () => ({ roll: {}, omen: 4, ends: false, before: 0 })),
	postCityOmen: vi.fn(async () => {})
}));
vi.mock("../../module/actions/landmarks.js", () => ({ landmarkOfferView: () => ({}), nameLandmarkFromPrompt: async () => null, strikeOffCourse: vi.fn() }));
vi.mock("../../module/actions/timeline-events.js", () => ({ omensMet: () => ({}), timelineLandmarkFound: async () => null }));
vi.mock("../../module/actions/omen-scenes.js", () => ({ omenSceneChips: () => [], omenSceneIds: () => [] }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: (hex) => hexKey(hex) }));
vi.mock("../../module/chat/hex-target.js", () => ({ hexTarget: () => ({}) }));
vi.mock("../../module/apps/ui.js", () => ({ chooseDialog: vi.fn() }));
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => null, mythEntry: () => ({ name: "The Wyvern", page: 33, entry: null }), seerEntry: () => ({}) }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => {}), t: (key) => key }));

const { wildernessRoll } = await import("../../module/actions/wilderness.js");
const { markOmenOnEntering, phaseRollAt } = await import("../../module/actions/phase-roll.js");
const { drawCityOmen, postCityOmen } = await import("../../module/actions/city-quest.js");
const { strikeOffCourse } = await import("../../module/actions/landmarks.js");
const { postCard } = await import("../../module/chat/cards.js");

const scene = { id: "realm", isRealm: true, tokens: [], updateEmbeddedDocuments: vi.fn(async () => {}) };
const wholeCard = () => vi.mocked(postCard).mock.calls.find(([, kind]) => kind === "wilderness");
/** The card's one result, as by the book. */
const card = () => wholeCard()?.[2].results[0];

beforeEach(() => {
	vi.clearAllMocks();
	realm = placeFeature(emptyRealm(g, "wild"), g, mythHex, { kind: "myth", number: 2, d6: 1, d12: 5, omen: 1 });
	realm.myths[0].id = "t2";
	calendar = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
	settings = new Map();
	d6 = 4;
	dice = new Map();
	company = [];
	worthiness = "auto";
	companyAt = null;
	globalThis.game = {
		user: { isGM: true },
		actors: { filter: (test) => company.filter(test) },
		settings: {
			get: (_system, key) => settings.get(key) ?? null,
			set: vi.fn(async (_system, key, value) => settings.set(key, value))
		}
	};
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
		}
		async evaluate() {
			this.total = this.formula === "1d6" ? d6 : dice.get(this.formula)?.shift() ?? 1;
			return this;
		}
	};
});

describe("a Phase ended in a Myth's own hex (p18)", () => {
	it("shows the Myth's next Omen with no roll, and says the Knights get the drop on it", async () => {
		const outcome = await wildernessRoll({ scene, hex: mythHex, phase: "morning", mode: "travel" });
		expect(outcome).toMatchObject({ result: "mythHex", omen: 2, d6: null });
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Tile", [{ _id: "t2", [`flags.${SYSTEM_ID}.realm.omen`]: 2 }], {});
		expect(card().drop).toBe("realm.wilderness.drop");
	});

	it("gives no drop for an Omen shown as the Company comes in, or once all six are seen", async () => {
		await wildernessRoll({ scene, hex: mythHex });
		expect(card().drop).toBeNull();
		vi.clearAllMocks();
		realm.myths[0].omen = 6;
		await wildernessRoll({ scene, hex: mythHex, phase: "morning", mode: "travel" });
		expect(card().drop).toBeNull();
	});
});

describe("an Omen shown as the Company came into a Myth's hex (p27)", () => {
	it("counts for that hex and Phase only, so ending the Phase there shows no second one", async () => {
		await markOmenOnEntering(scene, mythHex);
		expect(phaseRollAt(scene, mythHex)).not.toBeNull();
		expect(phaseRollAt(scene, wildHex)).toBeNull();
		expect(phaseRollAt({ id: "other" }, mythHex)).toBeNull();
		expect(phaseRollAt(scene, mythHex, { ...calendar, phase: "midday" })).toBeNull();
	});

	it("stays met when a later roll in the same Phase and hex shows none", async () => {
		const said = () => settings.get("omenEntered").omen;
		await markOmenOnEntering(scene, mythHex, { omen: true });
		await markOmenOnEntering(scene, mythHex, { omen: false });
		expect(said()).toBe(true);
		// Another Phase, hex or Realm starts afresh.
		await markOmenOnEntering(scene, mythHex, { when: { ...calendar, phase: "midday" }, omen: false });
		expect(said()).toBe(false);
		await markOmenOnEntering(scene, mythHex, { omen: true });
		await markOmenOnEntering(scene, wildHex, { omen: false });
		expect(said()).toBe(false);
		await markOmenOnEntering(scene, mythHex, { omen: true });
		await markOmenOnEntering({ id: "other" }, mythHex, { omen: false });
		expect(said()).toBe(false);
	});

	it("is nothing before any Omen has shown on entering", () => {
		expect(phaseRollAt(scene, mythHex)).toBeNull();
	});
});

describe("a Wilderness Roll the Referee makes by hand, before the Phase ends", () => {
	it("is kept as this Phase's roll for the Company's hex, so the Phase's end doesn't tick another", async () => {
		companyAt = wildHex;
		await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(phaseRollAt(scene, wildHex)).not.toBeNull();
		expect(phaseRollAt(scene, wildHex, { ...calendar, phase: "afternoon" })).toBeNull();
	});

	it("isn't kept when it's the Phase's end making it, or for a hex the Company isn't in", async () => {
		companyAt = wildHex;
		await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" });
		expect(phaseRollAt(scene, wildHex)).toBeNull();
		await wildernessRoll({ scene, hex: mythHex });
		expect(phaseRollAt(scene, mythHex)).toBeNull();
	});
});

describe("a Phase's Wilderness Roll made first, the Phase standing till it's played out (p18)", () => {
	it("is kept as the Phase's roll, with how the Phase was spent, as made by its end", async () => {
		await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "camp", stay: true });
		expect(phaseRollAt(scene, wildHex)).toMatchObject({ mode: "camp", ended: true });
		expect(phaseRollAt(scene, mythHex)).toBeNull();
		expect(phaseRollAt(scene, wildHex, { ...calendar, phase: "afternoon" })).toBeNull();
	});

	it("shows a Myth's Omen as one met at the Phase's end", async () => {
		await wildernessRoll({ scene, hex: mythHex, phase: "morning", mode: "travel", stay: true });
		expect(card().drop).toBe("realm.wilderness.drop");
		expect(phaseRollAt(scene, mythHex)).toMatchObject({ omen: true, ended: true });
	});

	it("stays so whatever a later roll in the same Phase and hex says", async () => {
		await markOmenOnEntering(scene, wildHex, { mode: "camp", ended: true });
		await markOmenOnEntering(scene, wildHex, { omen: false });
		expect(phaseRollAt(scene, wildHex)).toMatchObject({ mode: "camp", ended: true });
	});

	it("says whose roll it is on its card, and a roll by hand says nothing of it", async () => {
		await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel", stay: true });
		expect(wholeCard()[2].ends).toBe("realm.wilderness.ends");
		vi.mocked(postCard).mockClear();
		await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(wholeCard()[2].ends).toBeNull();
	});

	it("keeps how the Phase was spent from a roll by hand, but nothing from merely coming into a Myth's hex", async () => {
		companyAt = wildHex;
		await wildernessRoll({ scene, hex: wildHex, mode: "camp" });
		expect(phaseRollAt(scene, wildHex)).toMatchObject({ mode: "camp" });
		expect(phaseRollAt(scene, wildHex).ended).toBe(false);
		await wildernessRoll({ scene, hex: mythHex, enteredAt: calendar });
		expect(phaseRollAt(scene, mythHex).mode).toBeNull();
	});
});

describe("a Company with a Knight-Radiant, on the City Quest (p172)", () => {
	it("meets an Omen of the City on a 1, and no Myth's Omen is spent", async () => {
		company = [{ system: { rank: "radiant" } }];
		d6 = 1;
		const outcome = await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" });
		expect(outcome).toEqual({ result: "randomOmen", d6: 1 });
		expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
		expect(drawCityOmen).toHaveBeenCalledTimes(1);
		expect(postCityOmen).toHaveBeenCalledTimes(1);
		expect(card().cityQuest).toBe("cityQuest.wildernessHint");
	});

	it("meets a Myth's Omen on a 1 when nobody in the Company is a Knight-Radiant", async () => {
		company = [{ system: { rank: "knight" } }];
		d6 = 1;
		const outcome = await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" });
		expect(outcome).toMatchObject({ result: "randomOmen", omen: 2 });
		expect(drawCityOmen).not.toHaveBeenCalled();
	});

	it("meets a Myth's Omen when the only Knight-Radiant is Slain", async () => {
		company = [{ system: { rank: "radiant", slain: true } }];
		d6 = 1;
		const outcome = await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" });
		expect(outcome).toMatchObject({ result: "randomOmen", omen: 2 });
		expect(drawCityOmen).not.toHaveBeenCalled();
	});

	it("does as the Referee says, worthy or not, whoever rides", async () => {
		d6 = 1;
		worthiness = "worthy";
		company = [{ system: { rank: "tenant" } }];
		expect(await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" })).toEqual({ result: "randomOmen", d6: 1 });
		expect(drawCityOmen).toHaveBeenCalledTimes(1);
		worthiness = "unworthy";
		company = [{ system: { rank: "radiant" } }];
		expect(await wildernessRoll({ scene, hex: wildHex, phase: "morning", mode: "travel" })).toMatchObject({ result: "randomOmen", omen: 2 });
		expect(drawCityOmen).toHaveBeenCalledTimes(1);
	});
});

describe("two Omens of the City on one roll of the Referee's own table", () => {
	it("goes back to the Myths once the first has ended the quest", async () => {
		company = [{ system: { rank: "radiant" } }];
		settings.set("wildernessTables", { main: { die: 12, rolls: "both", terrain: [], seasons: [], rows: [{ from: 1, to: 12, brings: "randomOmen", when: "any", text: "", draw: "" }] } });
		const last = { roll: {}, omen: 24, ends: true, before: 23 };
		vi.mocked(drawCityOmen).mockResolvedValueOnce(last).mockResolvedValueOnce(null);
		const { outcomes } = await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(outcomes[0]).toEqual({ result: "randomOmen", d6: 1 });
		expect(outcomes[1]).toMatchObject({ result: "randomOmen", omen: 2 });
		expect(wholeCard()[2].results.map(({ cityQuest }) => cityQuest)).toEqual(["cityQuest.wildernessHint", null]);
		expect(postCityOmen).toHaveBeenCalledTimes(1);
		expect(postCityOmen).toHaveBeenCalledWith(last);
	});
});

describe("a Wilderness Roll on the practice Realm", () => {
	/** The practice Realm, keeping its flags as a Scene does. */
	const practiceRealm = () => {
		const flags = practiceFlags("realm")[SYSTEM_ID];
		return {
			id: "practice",
			isRealm: true,
			flags: { [SYSTEM_ID]: flags },
			tokens: [],
			getFlag: (_scope, key) => flags[key],
			setFlag: vi.fn(async (_scope, key, value) => (flags[key] = value)),
			updateEmbeddedDocuments: vi.fn(async () => [])
		};
	};

	it("is kept as the Phase's on that Scene, leaving the campaign's own roll as it was", async () => {
		await markOmenOnEntering(scene, wildHex, { omen: true });
		const campaign = settings.get("omenEntered");
		const practice = practiceRealm();
		await wildernessRoll({ scene: practice, hex: wildHex, mode: "travel", stay: true });
		expect(settings.get("omenEntered")).toBe(campaign);
		expect(phaseRollAt(practice, wildHex)).toMatchObject({ ended: true, mode: "travel" });
		expect(phaseRollAt(scene, wildHex)).toMatchObject({ omen: true, ended: false });
	});

	it("spends no Omen of the City, and its Curse throws nobody off course", async () => {
		globalThis.canvas = { scene: null };
		worthiness = "worthy";
		d6 = 1;
		await wildernessRoll({ scene: practiceRealm(), hex: wildHex, mode: "travel" });
		expect(drawCityOmen).not.toHaveBeenCalled();
		d6 = 4;
		realm = placeFeature(realm, g, wildHex, { kind: "landmark", type: "curse", revealed: true });
		companyAt = wildHex;
		expect((await wildernessRoll({ scene: practiceRealm(), hex: wildHex, mode: "travel" })).result).toBe("landmark");
		expect(strikeOffCourse).not.toHaveBeenCalled();
	});
});

describe("a Curse met on a Wilderness Roll (p14)", () => {
	beforeEach(() => {
		realm = placeFeature(realm, g, wildHex, { kind: "landmark", type: "curse", revealed: true });
		globalThis.canvas = { scene: null };
	});

	it("throws the Company off course where it stands there", async () => {
		companyAt = wildHex;
		const outcome = await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(outcome.result).toBe("landmark");
		expect(strikeOffCourse).toHaveBeenCalledTimes(1);
	});

	it("leaves the Company on course when the Referee rolls for a hex it isn't in", async () => {
		companyAt = { col: 2, row: 2 };
		const outcome = await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(outcome.result).toBe("landmark");
		expect(strikeOffCourse).not.toHaveBeenCalled();
	});

	it("takes it for the Company's own roll where no Token says where the Company is", async () => {
		await wildernessRoll({ scene, hex: wildHex, mode: "travel" });
		expect(strikeOffCourse).toHaveBeenCalledTimes(1);
	});
});

describe("a Referee's own Wilderness Roll", () => {
	const row = (from, to, brings, more = {}) => ({ from, to, brings, when: "any", text: "", draw: "", ...more });
	const table = (rows, more = {}) => ({ die: 12, rolls: "once", terrain: [], seasons: [], rows, ...more });
	const roll = (options = {}) => wildernessRoll({ scene, hex: wildHex, mode: "travel", ...options });

	it("rolls the table's die, and shows the Referee's words for what it brings", async () => {
		settings.set("wildernessTables", { main: table([row(1, 1, "randomOmen"), row(9, 12, "words", { text: " A toll is asked " })]) });
		dice.set("1d12", [11]);
		expect(await roll()).toMatchObject({ result: "words", d6: 11 });
		expect(card()).toMatchObject({ d6: 11, result: "A toll is asked", drawn: null });
		expect(wholeCard()[2].table).toBe("realm.wilderness.table.rolledOn");
		expect(wholeCard()[3].rolls.map(({ formula }) => formula)).toEqual(["1d12"]);
	});

	it("makes a die in the Referee's words one to roll from the card, for the Referee alone", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "words", { text: "d4 wolves, or [[/r 2d6]] crows" })]) });
		await roll();
		expect(card().result).toBe("[[/gmr 1d4]]{d4} wolves, or [[/r 2d6]] crows");
	});

	it("says nothing of a table on the book's d6", async () => {
		await roll();
		expect(wholeCard()[2].table).toBeNull();
		expect(wholeCard()[2].results).toHaveLength(1);
	});

	it("uses the table for the hex's terrain or the Season", async () => {
		settings.set("wildernessTables", { main: table([]), others: [table([row(1, 8, "words", { text: "Wolves" })], { die: 8, seasons: ["winter"] })] });
		calendar.season = "winter";
		dice.set("1d8", [3]);
		await roll();
		expect(card().result).toBe("Wolves");
		expect(wholeCard()[2].table).toBe("realm.wilderness.table.rolledFor");
	});

	it("counts both results of a table rolled twice, a Myth's Omens following on", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "nearestOmen")], { rolls: "both" }) });
		scene.updateEmbeddedDocuments.mockImplementation(async (_type, [update]) => {
			realm.myths[0].omen = update[`flags.${SYSTEM_ID}.realm.omen`];
		});
		const outcome = await roll();
		scene.updateEmbeddedDocuments.mockImplementation(async () => {});
		expect(outcome.result).toBe("several");
		expect(outcome.outcomes.map(({ omen }) => omen)).toEqual([2, 3]);
		expect(wholeCard()[2].results).toHaveLength(2);
		expect(vi.mocked(postCard).mock.calls.filter(([, kind]) => kind === "wilderness")).toHaveLength(1);
	});

	it("rolls twice more where a result says so, rolling that result over when it comes again", async () => {
		settings.set("wildernessTables", { main: table([row(12, 12, "twice"), row(2, 2, "words", { text: "Two" }), row(3, 3, "words", { text: "Three" })]) });
		dice.set("1d12", [12, 12, 2, 3]);
		const { outcomes } = await roll();
		expect(outcomes.map(({ d6: rolled }) => rolled)).toEqual([12, 2, 3]);
	});

	it("doesn't roll for ever on a table of nothing else", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "twice")]) });
		const { outcomes } = await roll();
		expect(outcomes.map(({ result }) => result)).toEqual(["twice", "allClear", "allClear"]);
	});

	it("finds the hex's Landmark once, however often the dice turn it up", async () => {
		realm = placeFeature(realm, g, wildHex, { kind: "landmark", type: "monument" });
		realm.landmarks[0].id = "l1";
		settings.set("wildernessTables", { main: table([row(1, 12, "landmark")], { rolls: "both" }) });
		const { outcomes } = await roll();
		expect(outcomes.map(({ result }) => result)).toEqual(["landmark", "landmarkAgain"]);
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledTimes(1);
	});

	it("draws from a Roll Table without a card of its own, its dice on this one", async () => {
		const drawnRoll = { formula: "1d20", total: 7 };
		const draw = vi.fn(async () => ({ roll: drawnRoll, results: [{ getHTML: async () => "<p>A lost hound</p>" }] }));
		globalThis.fromUuid = vi.fn(async () => ({ documentName: "RollTable", name: "Meetings", draw }));
		settings.set("wildernessTables", { main: table([row(1, 12, "words", { draw: "RollTable.r1" })]) });
		await roll();
		expect(draw).toHaveBeenCalledWith({ displayChat: false });
		expect(card()).toMatchObject({ result: "Meetings", drawn: { html: ["<p>A lost hound</p>"], none: null } });
		expect(wholeCard()[3].rolls).toContain(drawnRoll);
	});

	it("says so where the Roll Table is gone or has nothing left", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "words", { draw: "RollTable.r1" })]) });
		globalThis.fromUuid = vi.fn(async () => null);
		await roll();
		expect(card()).toMatchObject({ result: "realm.wilderness.results.words", drawn: { none: "realm.wilderness.table.drawGone" } });
		vi.mocked(postCard).mockClear();
		globalThis.fromUuid = vi.fn(async () => ({ documentName: "RollTable", name: "Meetings", draw: async () => ({ roll: {}, results: [] }) }));
		await roll();
		expect(card().drawn).toMatchObject({ none: "realm.wilderness.table.drawEmpty", reset: null });
	});

	it("still posts the card, saying so, where the Roll Table can't be drawn from", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "words", { draw: "RollTable.r1" })]) });
		const draw = vi.fn(async () => {
			throw new Error("Unable to parse the formula");
		});
		globalThis.fromUuid = vi.fn(async () => ({ documentName: "RollTable", name: "Meetings", draw }));
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		await roll();
		expect(card()).toMatchObject({ result: "realm.wilderness.results.words", drawn: { html: [], none: "realm.wilderness.table.drawFailed", reset: null } });
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});

	it("offers to reset a world Roll Table whose every result has been drawn", async () => {
		settings.set("wildernessTables", { main: table([row(1, 12, "words", { draw: "RollTable.r1" })]) });
		const results = { size: 2, some: (test) => [{ drawn: true }, { drawn: true }].some(test) };
		const usedUp = { documentName: "RollTable", name: "Meetings", replacement: false, pack: null, results, draw: async () => ({ roll: {}, results: [] }) };
		globalThis.fromUuid = vi.fn(async () => usedUp);
		await roll();
		expect(card().drawn).toMatchObject({ none: "realm.wilderness.table.drawUsedUp", reset: { uuid: "RollTable.r1", label: "realm.wilderness.table.reset.button" } });
		// One in a compendium keeps no marks, so it can't be used up.
		vi.mocked(postCard).mockClear();
		globalThis.fromUuid = vi.fn(async () => ({ ...usedUp, pack: "world.tables" }));
		await roll();
		expect(card().drawn).toMatchObject({ none: "realm.wilderness.table.drawEmpty", reset: null });
	});
});
