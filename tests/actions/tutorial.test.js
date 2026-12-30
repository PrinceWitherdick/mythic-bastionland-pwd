import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLAYED_HOOK } from "../../module/played.js";
import { LAST_LESSON_FLAG, PROGRESS_FLAG, lessonById, practiceFlags } from "../../module/rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../../module/rules/unchosen-knight.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { PLACES_ID, SESSION_END_ID } from "../../module/window-ids.js";

vi.mock("../../module/apps/tutorial-ring.js", () => ({ clearRing: vi.fn(), isLaidOut: vi.fn((element) => !element.unseen), ringAround: vi.fn() }));
vi.mock("../../module/apps/realm-tour.js", () => ({ showSidebarTab: vi.fn(async () => {}) }));
vi.mock("../../module/apps/SparkTables.js", () => ({ drawSparkTables: vi.fn() }));
vi.mock("../../module/apps/TravelsPlaces.js", () => ({ openHex: vi.fn(async () => {}) }));
vi.mock("../../module/apps/places-hex.js", () => ({ placesChosenHex: vi.fn(() => null) }));
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: vi.fn(async () => ({ knights: [{ roll: "1-01" }] })) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/compat.js", () => ({ deletionUpdate: (path) => ({ [`${path}:gone`]: null }) }));
vi.mock("../../module/tutorial/ground.js", () => ({
	freshField: vi.fn(async () => true),
	hasField: vi.fn(() => true),
	hasGround: vi.fn(() => true),
	isBlankKnight: vi.fn((actor) => Boolean(actor?.blank)),
	practiceActor: vi.fn(),
	practiceRole: vi.fn((actor) => actor?.role ?? null),
	practiceScene: vi.fn()
}));
vi.mock("../../module/actions/calendar.js", () => ({ CALENDAR_HOOK: "calendar" }));
vi.mock("../../module/actions/company.js", () => ({ COMPANY_FLAG: "company", companyTokenHex: vi.fn(() => ({ col: 3, row: 4 })), findCompanyToken: vi.fn() }));
vi.mock("../../module/actions/gm-toolkit.js", () => ({ openGmToolkit: vi.fn(), theGmToolkit: vi.fn(() => null) }));
vi.mock("../../module/actions/journey.js", () => ({ movesAsCompany: vi.fn(() => true) }));
vi.mock("../../module/actions/time-capture.js", () => ({ advanceOver: vi.fn(async () => {}), advanceRecords: vi.fn(() => []), ownAdvanceId: vi.fn(() => null) }));
vi.mock("../../module/actions/time-undo.js", () => ({ undoAdvance: vi.fn(async () => true) }));

const { clearRing, ringAround } = await import("../../module/apps/tutorial-ring.js");
const { showSidebarTab } = await import("../../module/apps/realm-tour.js");
const { drawSparkTables } = await import("../../module/apps/SparkTables.js");
const { openHex } = await import("../../module/apps/TravelsPlaces.js");
const { placesChosenHex } = await import("../../module/apps/places-hex.js");
const { warn } = await import("../../module/chat/cards.js");
const ground = await import("../../module/tutorial/ground.js");
const { findCompanyToken } = await import("../../module/actions/company.js");
const { openGmToolkit } = await import("../../module/actions/gm-toolkit.js");
const { advanceOver, advanceRecords, ownAdvanceId } = await import("../../module/actions/time-capture.js");
const { undoAdvance } = await import("../../module/actions/time-undo.js");

let tutorial;
let hooks;
let listeners;
let flag;
/** The lesson the user's flag says was last open. */
let lastFlag;

const knight = { id: "k", role: "knight" };
const foe = { id: "f", role: "foe" };

/** Every hook's listeners, called in turn. */
const fire = (name, ...args) => (hooks[name] ?? []).forEach((fn) => fn(...args));

/** What was written to the user under one of the system's flags, in order. */
const writes = (key) => game.user.update.mock.calls.map(([changes]) => changes[`flags.${SYSTEM_ID}.${key}`]).filter((value) => value !== undefined);

/** The steps of a lesson done so far. */
const done = (lessonId) => tutorial.progress()[lessonId] ?? [];

/** A window's classes, as its element lists them. */
const classes = (...names) => ({ contains: (name) => names.includes(name) });

beforeEach(async () => {
	vi.resetModules();
	hooks = {};
	listeners = {};
	flag = undefined;
	lastFlag = undefined;
	globalThis.Hooks = {
		on: vi.fn((name, fn) => { (hooks[name] ??= []).push(fn); }),
		callAll: vi.fn((name, ...args) => fire(name, ...args))
	};
	globalThis.foundry = {
		utils: {
			deepClone: (value) => structuredClone(value),
			getProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object),
			hasProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object) !== undefined
		},
		applications: { instances: new Map() }
	};
	globalThis.game = {
		user: { id: "u1", isGM: true, getFlag: (scope, key) => (scope !== SYSTEM_ID ? undefined : key === PROGRESS_FLAG ? flag : key === LAST_LESSON_FLAG ? lastFlag : undefined), update: vi.fn(async () => {}) },
		users: { activeGM: { id: "gm" } }
	};
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.canvas = { scene: null, animatePan: vi.fn(async () => {}), ping: vi.fn() };
	globalThis.document = { addEventListener: vi.fn((kind, fn) => { listeners[kind] = fn; }) };
	globalThis.Element = class {};
	tutorial = await import("../../module/actions/tutorial.js");
});

afterEach(() => {
	for (const key of ["Hooks", "foundry", "game", "ui", "canvas", "document", "Element", "fromUuidSync"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("ticking a lesson's steps", () => {
	it("ticks nothing while the Tutorial is shut", () => {
		tutorial.hear({ kind: "save", who: "knight" });
		expect(tutorial.progress()).toEqual({});
		expect(game.user.update).not.toHaveBeenCalled();
	});

	it("ticks the open lesson's steps, keeps them on the user, and tells the window", () => {
		tutorial.setLessonOpen("sheet");
		tutorial.hear({ kind: "save", who: "knight" });
		expect(done("sheet")).toEqual(["save"]);
		expect(game.user.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.${PROGRESS_FLAG}`]: { sheet: ["save"] } });
		expect(Hooks.callAll).toHaveBeenCalledWith(tutorial.TUTORIAL_HOOK);
		// A second of the same writes nothing more.
		tutorial.hear({ kind: "save", who: "knight" });
		expect(writes(PROGRESS_FLAG)).toHaveLength(1);
	});

	it("leaves another lesson's steps alone, and somebody else's Knight", () => {
		tutorial.setLessonOpen("sheet");
		tutorial.hear({ kind: "attack", who: "knight" });
		tutorial.hear({ kind: "save", who: null });
		expect(tutorial.progress()).toEqual({});
	});

	it("starts from what the user had done before", () => {
		flag = { sheet: ["open"] };
		tutorial.setLessonOpen("sheet");
		tutorial.hear({ kind: "rest", who: "knight" });
		expect(done("sheet")).toEqual(["open", "rest"]);
	});

	it("takes the ring off the button of a step just done, not off a later one's", () => {
		tutorial.setLessonOpen("sheet");
		clearRing.mockClear();
		tutorial.markSteps("sheet", ["rest"]);
		expect(clearRing).not.toHaveBeenCalled();
		tutorial.markSteps("sheet", ["open"]);
		expect(clearRing).toHaveBeenCalledTimes(1);
	});

	it("plays a lesson again by taking its steps off the user", async () => {
		tutorial.setLessonOpen("sheet");
		tutorial.markSteps("sheet", ["open"]);
		await tutorial.restartLesson("sheet");
		expect(tutorial.progress()).toEqual({});
		expect(game.user.update).toHaveBeenLastCalledWith({ [`flags.${SYSTEM_ID}.${PROGRESS_FLAG}.sheet:gone`]: null });
		expect(ground.freshField).not.toHaveBeenCalled();
	});

	it("stands the field fresh before warfare is played again, since a routed Warband makes no Attack", async () => {
		tutorial.setLessonOpen("warfare");
		tutorial.markSteps("warfare", ["field"]);
		ground.freshField.mockImplementationOnce(async () => {
			expect(done("warfare")).toEqual(["field"]);
			return true;
		});
		await tutorial.restartLesson("warfare");
		expect(ground.freshField).toHaveBeenCalledOnce();
		expect(done("warfare")).toEqual([]);
	});

	it("goes on if the user can't be written to", async () => {
		const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
		tutorial.setLessonOpen("sheet");
		game.user.update.mockRejectedValueOnce(new Error("no"));
		await tutorial.markSteps("sheet", ["open"]);
		expect(done("sheet")).toEqual(["open"]);
		expect(warned).toHaveBeenCalled();
		warned.mockRestore();
	});
});

describe("the lesson last open", () => {
	it("is kept on the user as a lesson is opened, once, and left be when the window shuts", () => {
		expect(tutorial.lessonLastOpen()).toBeNull();
		tutorial.setLessonOpen("combat");
		expect(tutorial.lessonLastOpen()).toBe("combat");
		expect(writes(LAST_LESSON_FLAG)).toEqual(["combat"]);
		// Drawn again on the same lesson, as every tick redraws the window, nothing more is written.
		tutorial.setLessonOpen("combat");
		tutorial.setLessonOpen(null);
		expect(tutorial.lessonLastOpen()).toBe("combat");
		expect(writes(LAST_LESSON_FLAG)).toEqual(["combat"]);
		tutorial.setLessonOpen("travel");
		expect(writes(LAST_LESSON_FLAG)).toEqual(["combat", "travel"]);
	});

	it("is read from the user after a reload, and not written back unchanged", () => {
		lastFlag = "fight";
		expect(tutorial.lessonLastOpen()).toBe("fight");
		tutorial.setLessonOpen("fight");
		expect(game.user.update).not.toHaveBeenCalled();
	});

	it("still opens the lesson if it can't be kept", async () => {
		const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
		game.user.update.mockRejectedValueOnce(new Error("no"));
		tutorial.setLessonOpen("sheet");
		expect(tutorial.lessonLastOpen()).toBe("sheet");
		// Open, so what is played ticks its steps.
		tutorial.hear({ kind: "save", who: "knight" });
		expect(tutorial.progress().sheet).toBeDefined();
		await vi.waitFor(() => expect(warned).toHaveBeenCalled());
		warned.mockRestore();
	});
});

describe("hearing what is played", () => {
	beforeEach(() => tutorial.listenForPlay());

	it("hears a Save, a rest and a blow taken by this learner's own Knight or foe", () => {
		tutorial.setLessonOpen("sheet");
		fire(PLAYED_HOOK, "save", { actor: knight });
		fire(PLAYED_HOOK, "rest", { actor: knight });
		expect(done("sheet")).toEqual(["save", "rest"]);
		tutorial.setLessonOpen("combat");
		fire(PLAYED_HOOK, "damage", { actor: foe });
		fire(PLAYED_HOOK, "damage", { actor: { id: "x" } });
		expect(done("combat")).toEqual(["apply"]);
	});

	it("hears an Attack by who made it, and a target by who was picked", () => {
		globalThis.fromUuidSync = (uuid) => ({ "Actor.k": knight, "Token.f": { actor: foe } })[uuid] ?? null;
		tutorial.setLessonOpen("combat");
		fire("targetToken", { id: "u2" }, { actor: foe }, true);
		fire("targetToken", { id: "u1" }, { actor: foe }, false);
		expect(done("combat")).toEqual([]);
		fire("targetToken", { id: "u1" }, { actor: foe }, true);
		fire("createChatMessage", { flags: { [SYSTEM_ID]: { attack: { attacker: "Actor.k" } } } });
		fire("createChatMessage", { flags: {} });
		expect(done("combat")).toEqual(["target", "attack"]);
		fire("createChatMessage", { flags: { [SYSTEM_ID]: { attack: { attacker: "Token.f" } } } });
		expect(done("combat")).toContain("struck");
	});

	it("hears the practice Scene come into view, and the Company moved on it by this user", () => {
		tutorial.setLessonOpen("travel");
		canvas.scene = { flags: practiceFlags("realm") };
		fire("canvasReady");
		const company = { parent: canvas.scene };
		fire("moveToken", company, {}, {}, { id: "u2" });
		expect(done("travel")).toEqual(["realm"]);
		fire("moveToken", company, {}, {}, { id: "u1" });
		// A move on a Realm of the campaign's is no part of the lesson.
		fire("moveToken", { parent: { flags: {} } }, {}, {}, { id: "u1" });
		expect(done("travel")).toEqual(["realm", "move"]);
	});

	it("hears a Knight chosen, a Realm made, the Company set down, and a Combat begun and ended", () => {
		tutorial.setLessonOpen("makeKnight");
		fire("updateActor", knight, { flags: { [SYSTEM_ID]: { [UNCHOSEN_FLAG]: false } } });
		expect(done("makeKnight")).toEqual(["apply"]);

		tutorial.setLessonOpen("makeRealm");
		fire("createScene", { flags: { [SYSTEM_ID]: { realm: { version: 1 }, ...practiceFlags("realm")[SYSTEM_ID] } } });
		expect(done("makeRealm")).toEqual([]);
		fire("createScene", { flags: { [SYSTEM_ID]: { realm: { version: 1 } } } });
		fire("createToken", { flags: { [SYSTEM_ID]: { company: true } }, parent: { flags: {} } });
		expect(done("makeRealm")).toEqual(["make", "company"]);

		tutorial.setLessonOpen("fight");
		fire("combatStart");
		fire("deleteCombat");
		expect(done("fight")).toEqual(["begin", "end"]);
	});

	it("hears a window opened and the page it shows", () => {
		tutorial.setLessonOpen("toolkit");
		fire("renderApplicationV2", { id: "x", element: { classList: classes() }, document: { type: "gmToolkit" }, tabGroups: { primary: "myths" } });
		expect(done("toolkit")).toEqual(["open", "myths"]);

		expect(tutorial.windowOf({ id: PLACES_ID, element: { classList: classes() } })).toEqual({ window: "places" });
		expect(tutorial.windowOf({ id: SESSION_END_ID, element: { classList: classes() } })).toEqual({ window: "sessionEnd" });
		expect(tutorial.windowOf({ id: "c", element: { classList: classes("bastionland-knight-chooser") } })).toEqual({ window: "chooser" });
		expect(tutorial.windowOf({ id: "k", element: { classList: classes() }, document: knight, tabGroups: { primary: "property" } })).toEqual({ window: "knight", sheet: "knight", tab: "property" });
		// A sheet of the campaign's is nothing to a lesson.
		expect(tutorial.windowOf({ id: "r", element: { classList: classes() }, document: { id: "real" } })).toBeNull();
		expect(tutorial.windowOf(null)).toBeNull();
	});

	it("hears a click on the very button a step names, and a sheet's page turned", () => {
		const target = Object.assign(new Element(), { closest: (selector) => (selector.includes("rollLuck") ? {} : null) });
		tutorial.setLessonOpen("sheet");
		listeners.click({ type: "click", target });
		expect(done("sheet")).toEqual(["luck"]);

		const rail = { dataset: { tab: "property" }, closest: () => ({ id: "sheet1" }) };
		foundry.applications.instances.set("sheet1", { id: "sheet1", element: { classList: { contains: () => false } }, document: knight, tabGroups: { primary: "knight" } });
		const tab = Object.assign(new Element(), { closest: (selector) => (selector.includes("tab-rail") ? rail : null) });
		listeners.click({ type: "click", target: tab });
		expect(done("sheet")).toEqual(["luck", "property"]);
		// Shut, the page isn't listened to at all.
		tutorial.setLessonOpen(null);
		expect(() => listeners.click({ type: "click", target })).not.toThrow();
	});
});

describe("warfare played through", () => {
	const actors = Object.fromEntries(["knight", "warband", "rival", "gate", "engine"].map((role) => [role, { id: role, role }]));
	const attack = (attacker, at, more = {}) => fire("createChatMessage", {
		flags: { [SYSTEM_ID]: { attack: { attacker: `Actor.${attacker}`, targets: at.map((role) => ({ uuid: `Token.${role}`, name: role })), ...more } } }
	});

	beforeEach(() => {
		globalThis.fromUuidSync = (uuid) => {
			const [kind, role] = uuid.split(".");
			return kind === "Token" ? { actor: actors[role] } : actors[role] ?? null;
		};
		tutorial.listenForPlay();
		tutorial.setLessonOpen("warfare");
	});

	it("hears whom a blow was at, whether it was a Blast, and whether a Warband was led", () => {
		attack("rival", ["knight"], { blast: true });
		attack("knight", ["rival"]);
		expect(done("warfare")).toEqual(["individuals"]);
		attack("warband", ["rival"]);
		expect(done("warfare")).toHaveLength(1);
		attack("warband", ["rival"], { leader: { uuid: "Actor.knight", name: "Knight" } });
		attack("knight", ["rival"], { blast: true });
		expect(done("warfare")).toEqual(["individuals", "lead", "blast"]);
	});

	it("hears a blow at several, or at nobody, as one at none of them", () => {
		attack("knight", ["rival", "gate"]);
		attack("knight", []);
		expect(done("warfare")).toEqual([]);
	});

	it("hears Damage only where it could harm them, and the Upkeep rolled", () => {
		fire(PLAYED_HOOK, "damage", { actor: actors.rival, outcome: "unharmed" });
		fire(PLAYED_HOOK, "damage", { actor: actors.gate, outcome: "unharmed" });
		// One Knight's blow that can't harm a Warband is a step of its own.
		expect(done("warfare")).toEqual(["lone"]);
		fire(PLAYED_HOOK, "damage", { actor: actors.rival, outcome: "wounded" });
		// Turned aside by its Armour, the engine's blow was still made.
		fire(PLAYED_HOOK, "damage", { actor: actors.gate, outcome: "none" });
		fire(PLAYED_HOOK, "damage", { actor: actors.warband, outcome: "evaded" });
		fire(PLAYED_HOOK, "save", { actor: actors.rival });
		fire(PLAYED_HOOK, "upkeep", { actor: actors.warband });
		expect(done("warfare")).toEqual(["lone", "harm", "siege", "shared", "morale", "upkeep"]);
	});
});

describe("a session played through", () => {
	const practice = { flags: practiceFlags("realm") };
	const campaign = { flags: {} };

	beforeEach(() => {
		tutorial.listenForPlay();
		tutorial.setLessonOpen("session");
	});

	it("hears the players told, the roll made, an Omen marked and a Spark kept, on the practice Realm alone", () => {
		for (const kind of ["told", "wilderness", "omen", "spark"]) fire(PLAYED_HOOK, kind, { scene: campaign });
		expect(done("session")).toEqual([]);
		for (const kind of ["told", "wilderness", "omen", "spark"]) fire(PLAYED_HOOK, kind, { scene: practice });
		expect(done("session")).toEqual(["tell", "roll", "omen", "sparks"]);
	});

	it("hears the hex opened in Places, and the session's end opened to be read", () => {
		fire("renderApplicationV2", { id: PLACES_ID, element: { classList: classes() } });
		fire("renderApplicationV2", { id: SESSION_END_ID, element: { classList: classes() } });
		expect(done("session")).toEqual(["hex", "end"]);
	});

	it("offers nothing back when the roll stayed in its Phase", async () => {
		fire(PLAYED_HOOK, "wilderness", { scene: practice });
		tutorial.markSteps("session", lessonById("session").steps.map((step) => step.id));
		expect(await tutorial.offerLessonUndo()).toBe(false);
		expect(undoAdvance).not.toHaveBeenCalled();
	});
});

describe("time moved in a lesson", () => {
	/** Move time on as an advance does: the calendar turns first, and the record is written once all it does is done. */
	function advance(id, kept = []) {
		ownAdvanceId.mockReturnValue(id);
		fire("calendar", { phase: "afternoon", day: 1 }, { phase: "morning", day: 1 });
		ownAdvanceId.mockReturnValue(null);
		advanceRecords.mockReturnValue([...kept, { id }]);
	}

	beforeEach(() => {
		ownAdvanceId.mockReturnValue(null);
		advanceRecords.mockReturnValue([{ id: "campaign" }]);
		tutorial.listenForPlay();
		tutorial.setLessonOpen("time");
	});

	// In the session's lesson time moves if Move On is pressed, and not the roll that stays.
	it.each(["time", "session"])("is offered back when the %s lesson is finished with an advance of its own still standing", async (lessonId) => {
		const all = lessonById(lessonId).steps.map((step) => step.id);
		tutorial.setLessonOpen(lessonId);
		advance("a1", [{ id: "campaign" }]);
		tutorial.markSteps(lessonId, all.slice(0, -1));
		expect(undoAdvance).not.toHaveBeenCalled();
		tutorial.markSteps(lessonId, all.slice(-1));
		await vi.waitFor(() => expect(undoAdvance).toHaveBeenCalledWith("a1"));
	});

	it("isn't offered once the lesson's own Undo took it back", async () => {
		advance("a1");
		fire(PLAYED_HOOK, "undone", { record: "a1" });
		expect(done("time")).toEqual(["phase", "undo"]);
		expect(await tutorial.offerLessonUndo()).toBe(false);
		expect(undoAdvance).not.toHaveBeenCalled();
	});

	it("is never offered for an advance the lesson didn't make", async () => {
		advanceRecords.mockReturnValue([{ id: "campaign" }]);
		expect(await tutorial.offerLessonUndo()).toBe(false);
		// Nor when a later advance, made outside the lesson, is the newest.
		advance("a1", [{ id: "campaign" }]);
		advanceRecords.mockReturnValue([{ id: "campaign" }, { id: "a1" }, { id: "later" }]);
		expect(await tutorial.offerLessonUndo()).toBe(false);
		expect(undoAdvance).not.toHaveBeenCalled();
	});

	it("is never offered for time another Referee moved while the lesson was open", async () => {
		fire("calendar", { phase: "afternoon", day: 1 }, { phase: "morning", day: 1 });
		advanceRecords.mockReturnValue([{ id: "campaign" }, { id: "theirs" }]);
		expect(await tutorial.offerLessonUndo()).toBe(false);
		expect(undoAdvance).not.toHaveBeenCalled();
	});

	it("is offered once the advance that finished the lesson is over and has its record", async () => {
		let over;
		advanceOver.mockReturnValueOnce(new Promise((resolve) => (over = resolve)));
		ownAdvanceId.mockReturnValue("a1");
		fire("calendar", { phase: "afternoon", day: 1 }, { phase: "morning", day: 1 });
		const offered = tutorial.offerLessonUndo();
		await Promise.resolve();
		expect(undoAdvance).not.toHaveBeenCalled();
		advanceRecords.mockReturnValue([{ id: "campaign" }, { id: "a1" }]);
		over();
		expect(await offered).toBe(true);
		expect(undoAdvance).toHaveBeenCalledWith("a1");
	});

	it("is offered for each advance the lesson made, newest first, until one is kept", async () => {
		let records = [];
		const make = (id) => {
			advance(id);
			records.push({ id });
		};
		const start = () => {
			records = [{ id: "campaign" }];
			for (const id of ["a1", "a2", "a3"]) make(id);
			advanceRecords.mockImplementation(() => records);
		};
		undoAdvance.mockImplementation(async () => Boolean(records.pop()));
		start();
		// One undone in the lesson leaves the others the lesson's.
		records.pop();
		fire(PLAYED_HOOK, "undone", { record: "a3" });
		expect(await tutorial.offerLessonUndo()).toBe(true);
		expect(undoAdvance.mock.calls.map(([id]) => id)).toEqual(["a2", "a1"]);
		undoAdvance.mockReset();
		undoAdvance.mockResolvedValue(false);
		start();
		expect(await tutorial.offerLessonUndo()).toBe(false);
		expect(undoAdvance).toHaveBeenCalledTimes(1);
		undoAdvance.mockReset();
		undoAdvance.mockResolvedValue(true);
	});
});

describe("what a lesson needs", () => {
	it("is read from the ground, this user's practice Knight, the book and who is connected", async () => {
		ground.practiceActor.mockReturnValue({ blank: true });
		expect(await tutorial.lessonMeans()).toEqual({ ground: true, kit: true, knight: false, field: true, book: true, referee: true });
		ground.practiceActor.mockReturnValue({ blank: false });
		game.users.activeGM = null;
		expect(await tutorial.lessonMeans()).toMatchObject({ knight: true, referee: false });
		ground.practiceActor.mockReturnValue(null);
		expect(await tutorial.lessonMeans()).toMatchObject({ kit: false, knight: false });
	});
});

describe("Show Me", () => {
	const step = (show) => ({ id: "s", show });

	it("opens the practice Knight's sheet at the page and rings the button on it", async () => {
		const button = {};
		const sheet = { render: vi.fn(async () => {}), bringToFront: vi.fn(), element: { querySelectorAll: vi.fn(() => [button]) } };
		ground.practiceActor.mockReturnValue({ sheet });
		expect(await tutorial.showStep(step({ open: "knight", tab: "property", selector: "[data-action='postItem']" }))).toBe(true);
		expect(ground.practiceActor).toHaveBeenCalledWith("knight");
		expect(sheet.render).toHaveBeenCalledWith({ force: true, tab: "property" });
		expect(sheet.element.querySelectorAll).toHaveBeenCalledWith("[data-action='postItem']");
		expect(ringAround).toHaveBeenCalledWith(button);
	});

	it("passes over the same button on a page of the sheet not in view", async () => {
		const buttons = [{ unseen: true }, { id: "seen" }];
		const sheet = { render: vi.fn(async () => {}), element: { querySelectorAll: () => buttons } };
		ground.practiceActor.mockReturnValue({ sheet });
		expect(await tutorial.showStep(step({ open: "knight", tab: "property", selector: "[data-action='postItem']" }))).toBe(true);
		expect(ringAround).toHaveBeenCalledWith(buttons[1]);
	});

	it("says so where the only such button is on a page not in view", async () => {
		const sheet = { render: vi.fn(async () => {}), element: { querySelectorAll: () => [{ unseen: true }] } };
		ground.practiceActor.mockReturnValue({ sheet });
		expect(await tutorial.showStep(step({ open: "knight", selector: "[data-action='postItem']" }))).toBe(false);
		expect(warn).toHaveBeenCalledWith("tutorial.notShown");
		expect(ringAround).not.toHaveBeenCalled();
	});

	it("goes to the field before opening the sheet of what stands on it", async () => {
		const scene = { id: "field", view: vi.fn(async () => {}) };
		const button = {};
		const sheet = { render: vi.fn(async () => {}), element: { querySelectorAll: () => [button] } };
		ground.practiceScene.mockReturnValue(scene);
		ground.practiceActor.mockReturnValue({ sheet });
		expect(await tutorial.showStep(lessonById("warfare").steps.find((each) => each.id === "siege"))).toBe(true);
		expect(ground.practiceScene).toHaveBeenCalledWith("field");
		expect(ground.practiceActor).toHaveBeenCalledWith("engine");
		expect(scene.view).toHaveBeenCalled();
		expect(ringAround).toHaveBeenCalledWith(button);
	});

	it("rings the last of several, as the newest card in chat is", async () => {
		const cards = [{ id: 1 }, { id: 2 }];
		document.querySelectorAll = vi.fn(() => cards);
		await tutorial.showStep(step({ sidebar: "chat", selector: ".card", last: true }));
		expect(showSidebarTab).toHaveBeenCalledWith("chat");
		expect(ringAround).toHaveBeenCalledWith(cards[1]);
	});

	it("opens the Toolkit at its page", async () => {
		openGmToolkit.mockResolvedValue({ element: { querySelectorAll: () => [] } });
		expect(await tutorial.showStep(step({ open: "toolkit", tab: "time" }))).toBe(true);
		expect(openGmToolkit).toHaveBeenCalledWith("time", { scene: null });
	});

	it("goes to the practice Scene and shows where a Token stands", async () => {
		const scene = { id: "realm", view: vi.fn(async () => {}), tokens: [] };
		ground.practiceScene.mockReturnValue(scene);
		findCompanyToken.mockReturnValue({ object: { center: { x: 10, y: 20 } } });
		expect(await tutorial.showStep(step({ scene: "realm", token: "company" }))).toBe(true);
		expect(scene.view).toHaveBeenCalled();
		expect(canvas.animatePan).toHaveBeenCalledWith(expect.objectContaining({ x: 10, y: 20 }));
		expect(canvas.ping).toHaveBeenCalledWith({ x: 10, y: 20 });
		// Already there, the Scene isn't drawn again, and the step that sent them there is ticked all the same.
		canvas.scene = { ...scene, flags: practiceFlags("realm") };
		tutorial.setLessonOpen(null);
		tutorial.setLessonOpen("sheet");
		tutorial.setLessonOpen("travel");
		expect(done("travel")).toEqual(["realm"]);
		await tutorial.restartLesson("travel");
		await tutorial.showStep(step({ scene: "realm", token: "company" }));
		expect(scene.view).toHaveBeenCalledTimes(1);
		expect(done("travel")).toEqual(["realm"]);
	});

	it("stands on the practice Realm before opening what reads the Scene in view", async () => {
		const order = [];
		const scene = { id: "realm", view: vi.fn(async () => { order.push("scene"); }) };
		ground.practiceScene.mockReturnValue(scene);
		const card = {};
		openGmToolkit.mockImplementation(async () => {
			order.push("toolkit");
			return { element: { querySelectorAll: () => [card] } };
		});
		expect(await tutorial.showStep(step({ scene: "realm", open: "toolkit", tab: "myths", selector: ".myth" }))).toBe(true);
		expect(ground.practiceScene).toHaveBeenCalledWith("realm");
		expect(order).toEqual(["scene", "toolkit"]);
		// Turned to it, whichever Realm the Referee had chosen there by hand.
		expect(openGmToolkit).toHaveBeenCalledWith("myths", { scene });
		expect(ringAround).toHaveBeenCalledWith(card);
		// With no ground set out, nothing of the campaign's is opened in its place.
		openGmToolkit.mockClear();
		ground.practiceScene.mockReturnValue(null);
		expect(await tutorial.showStep(step({ scene: "realm", open: "toolkit", tab: "myths" }))).toBe(false);
		expect(openGmToolkit).not.toHaveBeenCalled();
	});

	it("opens the Spark Tables and rings a table's dice once they are drawn", async () => {
		const dice = {};
		const tables = { element: { querySelectorAll: vi.fn(() => [dice]) } };
		drawSparkTables.mockResolvedValue(tables);
		expect(await tutorial.showStep(step({ open: "sparks", selector: "[data-action='roll']" }))).toBe(true);
		// The first of the book's pages, whichever the window was left at.
		expect(drawSparkTables).toHaveBeenCalledWith({ page: "nature" });
		expect(tables.element.querySelectorAll).toHaveBeenCalledWith("[data-action='roll']");
		expect(ringAround).toHaveBeenCalledWith(dice);
	});

	it("turns Places from a hex of the campaign's before a Spark Table is rolled", async () => {
		const scene = { id: "realm", view: vi.fn(async () => {}) };
		const spark = () => tutorial.showStep(step({ scene: "realm", open: "sparks", selector: "x" }));
		ground.practiceScene.mockReturnValue(scene);
		drawSparkTables.mockResolvedValue({ element: { querySelectorAll: () => [{}] } });
		placesChosenHex.mockReturnValue({ scene: { id: "campaign" }, hex: { col: 1, row: 1 } });
		await spark();
		expect(openHex).toHaveBeenCalledWith({ scene, hex: { col: 3, row: 4 } });
		openHex.mockClear();
		for (const at of [null, { scene, hex: { col: 1, row: 1 } }]) {
			placesChosenHex.mockReturnValue(at);
			await spark();
		}
		expect(openHex).not.toHaveBeenCalled();
	});

	it("says so when the button isn't on screen yet, or there's no ground to go to", async () => {
		document.querySelectorAll = vi.fn(() => []);
		expect(await tutorial.showStep(step({ selector: ".nowhere" }))).toBe(false);
		ground.practiceScene.mockReturnValue(null);
		expect(await tutorial.showStep(step({ scene: "yard", token: "foe" }))).toBe(false);
		ground.practiceActor.mockReturnValue(null);
		expect(await tutorial.showStep(step({ open: "knight" }))).toBe(false);
		expect(warn).toHaveBeenCalledTimes(3);
		expect(warn).toHaveBeenCalledWith("tutorial.notShown");
		expect(ringAround).not.toHaveBeenCalled();
	});

	it("has nothing to show for a step that names nothing", async () => {
		expect(await tutorial.showStep(step(null))).toBe(false);
		expect(await tutorial.showStep(null)).toBe(false);
	});
});
