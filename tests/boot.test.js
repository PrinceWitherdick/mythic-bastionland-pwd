import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SETTING_GROUPS } from "../module/rules/settings-tab.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { fileFor } from "./repo-files.js";

/**
 * Just enough of Foundry's globals for the entry module and everything it
 * imports to load and run `init`. Fields record their options so the schema
 * can be inspected.
 */
function installFoundryStubs() {
	class Field {
		constructor(fieldsOrOptions = {}, options = {}) {
			this.fields = fieldsOrOptions;
			this.options = { ...fieldsOrOptions, ...options };
		}
	}
	class TypeDataModel {
		prepareDerivedData() {}
		async _preCreate() {}
		async _preUpdate() {}
	}
	const hooks = {};

	globalThis.foundry = {
		abstract: { TypeDataModel },
		data: {
			fields: {
				ArrayField: Field,
				BooleanField: Field,
				HTMLField: Field,
				NumberField: Field,
				SchemaField: Field,
				StringField: Field,
				TypedObjectField: Field
			}
		},
		applications: {
			api: { ApplicationV2: class {}, DocumentSheetV2: class {}, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: {} },
			apps: { DocumentSheetConfig: { registerSheet: vi.fn() }, ImagePopout: class {} },
			handlebars: { loadTemplates: vi.fn(), renderTemplate: vi.fn() },
			sheets: { ActorSheetV2: class {}, ItemSheetV2: class {}, journal: { JournalEntryPageHandlebarsSheet: class { static EDIT_PARTS = { header: {}, footer: {} }; } } },
			ux: { TextEditor: { implementation: {} } }
		},
		documents: { JournalEntry: class JournalEntry {}, JournalEntryPage: class JournalEntryPage {} },
		nue: { Tour: class Tour {} },
		canvas: {
			placeables: { Token: class Token {} },
			layers: {
				InteractionLayer: class {
					static get layerOptions() {
						return { name: "", zIndex: 0 };
					}
				}
			}
		}
	};
	globalThis.CONFIG = { Actor: { dataModels: {} }, Item: { dataModels: {} }, JournalEntryPage: { dataModels: {} }, Canvas: { layers: {} }, Token: { rulerClass: class TokenRuler {} }, ChatMessage: { documentClass: class ChatMessage {} }, Combatant: { documentClass: class Combatant {} }, Combat: { documentClass: class Combat {} }, Tile: { objectClass: class Tile { get isVisible() { return !this.document.hidden || game.user.isGM; } } }, Drawing: { objectClass: class Drawing {} }, fontDefinitions: {}, queries: {}, TextEditor: { enrichers: [] } };
	globalThis.canvas = { scene: null };
	globalThis.game = { settings: { register: vi.fn(), registerMenu: vi.fn(), get: vi.fn() }, keybindings: { register: vi.fn() }, tours: { register: vi.fn() }, system: {}, user: { isGM: false, getFlag: () => undefined } };
	globalThis.Hooks = {
		once: (name, callback) => { hooks[name] = callback; },
		on: (name, callback) => { hooks[name] = callback; }
	};
	globalThis.Actor = class Actor {};
	globalThis.Item = class Item {};
	globalThis.window = { addEventListener: vi.fn() };
	globalThis.document = {
		body: { append: vi.fn() },
		createElement: () => ({ innerHTML: "", firstElementChild: {} }),
		addEventListener: vi.fn()
	};
	return hooks;
}

describe("system boot", () => {
	let hooks;

	// The entry module imports the whole system, which takes a second or two alone but can run
	// past Vitest's 10s hook limit while the full suite fills every thread, so it gets a minute.
	beforeAll(async () => {
		hooks = installFoundryStubs();
		await import("../mythic-bastionland.js");
		hooks.init();
	}, 60_000);

	it("registers Reopen Sheets on Reload for each browser and follows open sheets", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "restoreOpenSheets", expect.objectContaining({
			scope: "client",
			config: true,
			type: Boolean,
			default: true
		}));
		expect(hooks.renderActorSheetV2).toBeTypeOf("function");
		expect(window.addEventListener).toHaveBeenCalledWith("beforeunload", expect.any(Function));
	});

	/** Places as restoreOpenSheets opens it again: made, then handed what it kept. */
	const reopened = (reopenablePlaces, view) => {
		const app = reopenablePlaces();
		app.takeUpView(view);
		return app;
	};

	it("reopens Places on the hex it was showing, unless its Realm is gone or it's open already", async () => {
		const { reopenablePlaces } = await import("../module/apps/TravelsPlaces.js");
		foundry.applications.instances = new Map();
		game.scenes = new Map([["realm", {}]]);
		const view = { realm: "realm", selected: "3,4" };

		const app = reopened(reopenablePlaces, view);
		expect(app.state).toMatchObject(view);
		expect(app.reveal).toBe(true);
		expect(app.keptView).toMatchObject(view);

		// A chart brought closer stays where it was brought to; a chart shown whole, and a list, go to the hex.
		const zoom = { realm: "realm", box: { x: 400, y: 200, width: 300, height: 350 } };
		for (const [page, list, reveal] of [["chart", { zoom }, false], ["chart", {}, true], ["places", { zoom }, true]]) {
			const chart = reopenablePlaces();
			chart.state.view = page;
			chart.takeUpView({ ...view, list });
			expect(chart.reveal, page).toBe(reveal);
		}

		expect(reopened(reopenablePlaces, { realm: "gone", selected: "3,4" }).state).toMatchObject({ realm: null, selected: null });
		expect(reopenablePlaces().keptView).toBeNull();

		foundry.applications.instances.set("bastionland-travels", app);
		// One open already is given as it is, and restoreOpenSheets hands it no view.
		expect(reopenablePlaces()).toBe(app);
		expect(app.state.selected).toBe("3,4");
		delete foundry.applications.instances;
		delete game.scenes;
	});

	it("reopens Places as it was left inside: the Lay of the Land's tab, and what was typed, picked and folded in the list", async () => {
		const { reopenablePlaces } = await import("../module/apps/TravelsPlaces.js");
		foundry.applications.instances = new Map();
		game.scenes = new Map([["realm", {}]]);

		// As the Referee left it: on the People tab of a hex, the list narrowed, ordered and folded, the chart brought closer.
		const left = reopened(reopenablePlaces, { realm: "realm", selected: "3,4" });
		Object.assign(left.hexGm, { tab: "people", drawn: "3,4", showing: "people" });
		Object.assign(left.state, { search: "mill", filter: "holding", sort: "name", group: "none", kind: "told", folds: { wild: true, spring: false }, more: new Set(["wild"]), route: true, zoom: { realm: "realm", box: { x: 10, y: 20, width: 300, height: 200 } } });
		// A setting holds it as JSON.
		const view = JSON.parse(JSON.stringify(left.keptView));
		expect(view.gm).toEqual({ tab: "people", showing: "people" });

		const app = reopened(reopenablePlaces, view);
		expect(app).not.toBe(left);
		expect(app.hexGm).toMatchObject({ tab: "people", drawn: "3,4", showing: "people" });
		expect(app.state).toMatchObject({ search: "mill", filter: "holding", sort: "name", group: "none", kind: "told", folds: { wild: true, spring: false }, route: true, charted: true });
		expect([...app.state.more]).toEqual(["wild"]);
		expect(app.state.zoom).toEqual({ realm: "realm", box: { x: 10, y: 20, width: 300, height: 200 } });
		expect(JSON.parse(JSON.stringify(app.keptView))).toEqual(view);

		// The tab a hex was on is kept only for the hex it comes back on.
		left.state.selected = "5,5";
		expect(left.keptView.gm).toEqual({ tab: "people", showing: null });

		// Whatever isn't one of the list's own choices, or a tab the Lay of the Land has, is left as the window opens.
		const odd = reopened(reopenablePlaces, { realm: "realm", selected: null, list: { search: 7, filter: "dragons", sort: "random", group: null, kind: "sung", folds: { wild: "yes" }, more: "all", route: "on", zoom: { realm: "elsewhere", box: { x: 1, y: 1, width: 5, height: 5 } } }, gm: { tab: "weather", showing: "people" } });
		expect(odd.state).toMatchObject({ search: "", filter: "", sort: "last", group: "kind", kind: "", folds: {}, route: false, zoom: null, charted: false });
		expect(odd.state.more.size).toBe(0);
		expect(odd.hexGm).toMatchObject({ tab: "land", drawn: null, showing: null });
		// One kept before any of this was: only its Realm and hex.
		expect(reopened(reopenablePlaces, { realm: "realm", selected: "1,1" }).hexGm.tab).toBe("land");
		delete foundry.applications.instances;
		delete game.scenes;
	});

	it("keeps the size Places is dragged to, but not one it opens at, is minimized to, or is shrunk to by a smaller browser", async () => {
		const { TravelsPlaces } = await import("../module/apps/TravelsPlaces.js");
		const Base = foundry.applications.api.ApplicationV2.prototype;
		Object.assign(Base, { _attachFrameListeners() {}, _onClose() {}, _initializeApplicationOptions: () => ({ position: { width: 800, height: 640 } }) });
		const { on, off } = Hooks;
		const { get, set } = game.settings;
		const stored = {};
		Object.assign(Hooks, { on: vi.fn(), off: vi.fn() });
		Object.assign(game.settings, { get: (_scope, key) => stored[key], set: vi.fn((_scope, key, value) => { stored[key] = value; }) });
		game.world = { id: "world-a" };
		foundry.applications.instances = new Map();
		try {
			const app = new TravelsPlaces();
			// The window's corner, which captures the pointer only while it's dragged.
			app.window = { resize: new EventTarget() };
			// The frame, which hears what's typed in the window's boxes of plain text.
			app.element = new EventTarget();
			app._attachFrameListeners();
			const moveTo = (position) => {
				app.position = { ...app.position, ...position };
				app._onPosition?.(app.position);
			};
			const dragTo = (position) => {
				moveTo(position);
				app.window.resize.dispatchEvent(new Event("lostpointercapture"));
			};
			moveTo({ width: 800, height: 640 });
			moveTo({ left: 40 });
			app._onClose({});
			expect(game.settings.set).not.toHaveBeenCalled();
			expect(app._initializeApplicationOptions({}).position).toEqual({ width: 800, height: 640 });

			dragTo({ width: 700.4, height: 900 });
			// Minimized, then the browser made too short for it: the size is still kept.
			moveTo({ width: 200, height: 36 });
			moveTo({ width: 700, height: 900 });
			moveTo({ width: 700, height: 600 });
			app._onClose({});
			expect(stored.placesSizes).toEqual({ "world-a": { window: { width: 700, height: 900 } } });
			// For a Referee too, whose window otherwise opens at least 960 wide.
			game.user.isGM = true;
			expect(app._initializeApplicationOptions({}).position).toEqual({ width: 700, height: 900 });
		} finally {
			game.user.isGM = false;
			Object.assign(Hooks, { on, off });
			Object.assign(game.settings, { get, set });
			for (const name of ["_attachFrameListeners", "_onClose", "_initializeApplicationOptions"]) delete Base[name];
			delete game.world;
			delete foundry.applications.instances;
		}
	});

	it("reopens a Knight's Travels page on the Realm it showed, searched, narrowed and folded as it was", async () => {
		const { KnightSheet } = await import("../module/sheets/KnightSheet.js");
		foundry.utils = { debounce: (fn) => fn };
		const sheet = new KnightSheet();
		const gone = new KnightSheet();
		delete foundry.utils;
		game.scenes = new Map([["realm", {}]]);
		// Nothing to keep till the page has been drawn.
		expect(sheet.keptView).toBeNull();
		const list = { search: "tower", filter: "holding", folds: { heard: true }, route: true };
		sheet.takeUpView({ realm: "realm", list });
		expect(sheet.keptView).toMatchObject({ realm: "realm", list });
		gone.takeUpView({ realm: "gone", list });
		expect(gone.keptView).toBeNull();
		delete game.scenes;
	});

	it("puts the shield's clip paths on the page", () => {
		expect(document.body.append).toHaveBeenCalledOnce();
	});

	it("listens for a dropdown anywhere on the page, so every select drops the system's own list", () => {
		for (const press of ["mousedown", "keydown"]) {
			expect(document.addEventListener).toHaveBeenCalledWith(press, expect.any(Function), true);
		}
	});

	it("offers the sheets' own faces from Foundry's font menus", () => {
		for (const family of ["Bastionland Display", "Bastionland Body", "Bastionland Caps"]) {
			expect(CONFIG.fontDefinitions[family]).toMatchObject({ editor: true });
			expect(CONFIG.fontDefinitions[family].fonts.length).toBeGreaterThan(0);
		}
	});

	it("registers a data model for every document type in system.json", async () => {
		const { default: manifest } = await import("../system.json", { with: { type: "json" } });
		expect(Object.keys(CONFIG.Actor.dataModels).sort()).toEqual(Object.keys(manifest.documentTypes.Actor).sort());
		expect(Object.keys(CONFIG.Item.dataModels).sort()).toEqual(Object.keys(manifest.documentTypes.Item).sort());
		expect(Object.keys(CONFIG.JournalEntryPage.dataModels).sort()).toEqual(Object.keys(manifest.documentTypes.JournalEntryPage).sort());
	});

	it("registers the Knight, NPC, Domain, Structure and item sheets as defaults, an NPC Knight on the Knight's", () => {
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const registered = (documentClass, type) => registerSheet.mock.calls
			.find(([registeredClass, , , options]) => registeredClass === documentClass && options.types.includes(type));
		const [, , knightSheet, knightOptions] = registered(Actor, "knight");
		const [, , npcSheet, npcOptions] = registered(Actor, "npc");
		const [, , domainSheet, domainOptions] = registered(Actor, "domain");
		const [, , structureSheet, structureOptions] = registered(Actor, "structure");
		const [, , itemSheet, itemOptions] = registered(Item, "weapon");

		expect(knightOptions).toMatchObject({ types: ["knight", "npcKnight"], makeDefault: true });
		expect(CONFIG.Actor.dataModels.npcKnight).toBe(CONFIG.Actor.dataModels.knight);
		expect(npcOptions).toMatchObject({ types: ["npc"], makeDefault: true });
		expect(domainOptions).toMatchObject({ types: ["domain"], makeDefault: true });
		expect(structureOptions).toMatchObject({ types: ["structure"], makeDefault: true });
		expect(itemOptions.types.sort()).toEqual(Object.keys(CONFIG.Item.dataModels).sort());

		for (const sheet of [knightSheet, npcSheet, domainSheet, structureSheet, itemSheet]) {
			for (const part of Object.values(sheet.PARTS)) {
				expect(existsSync(fileFor(part.template)), part.template).toBe(true);
			}
		}
	});

	it("gives the world one GM Toolkit, drawn on its own sheet with a page for each part of it", async () => {
		const { GM_TOOLKIT_TYPE } = await import("../module/actions/gm-toolkit.js");
		const { TOOLKIT_TABS } = await import("../module/rules/gm-toolkit.js");
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const [, , toolkitSheet, options] = registerSheet.mock.calls
			.find(([registeredClass, , , sheetOptions]) => registeredClass === Actor && sheetOptions.types.includes(GM_TOOLKIT_TYPE));
		expect(options).toMatchObject({ types: [GM_TOOLKIT_TYPE], makeDefault: true });
		for (const part of Object.values(toolkitSheet.PARTS)) {
			expect(existsSync(fileFor(part.template)), part.template).toBe(true);
		}
		// Every page on the rail has a part to draw it, the GM's own Settings last.
		const tabs = toolkitSheet.TABS.primary.tabs.map((tab) => tab.id);
		expect(tabs).toEqual([...TOOLKIT_TABS, "settings"]);
		for (const tab of tabs) expect(toolkitSheet.PARTS[tab]).toBeDefined();

		// A second toolkit is refused, and the last one is kept.
		expect(hooks.preCreateActor).toBeTypeOf("function");
		expect(hooks.preDeleteActor).toBeTypeOf("function");
		expect(hooks.renderDialogV2).toBeTypeOf("function");
		expect(game.system.api.openGmToolkit).toBeTypeOf("function");
		// Draw Straws, for the Referee's macro.
		expect(game.system.api.drawStraws).toBeTypeOf("function");
		// A Battlefield, for a macro: the Combat tracker's own button is added as the tracker is drawn.
		expect(game.system.api.newBattlefield).toBeTypeOf("function");
		expect(hooks.renderCombatTracker).toBeTypeOf("function");
	});

	it("makes the GM Toolkit each GM's character, so core's own C opens it, and keeps their chat their own", () => {
		// Core's character sheet key does the opening, so the system adds no key of its own.
		expect(game.keybindings.register.mock.calls.map(([, name]) => name)).not.toContain("openGmToolkit");
		expect(hooks.createActor).toBeTypeOf("function");
		expect(hooks.preCreateChatMessage).toBeTypeOf("function");
		// A player never takes it.
		expect(hooks.createActor({ type: "gmToolkit", pack: null }, {}, "someone")).toBeUndefined();
	});

	it("opens a Site's Journal entry on its map, and offers the map to no other entry", async () => {
		const { SITE_SHEET_CLASS } = await import("../module/actions/sites.js");
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const [, scope, siteSheet, options] = registerSheet.mock.calls.find(([registeredClass]) => registeredClass === foundry.documents.JournalEntry);
		expect(options).toMatchObject({ makeDefault: false, canBeDefault: false, label: "bastionland.sites.sheet" });
		// Foundry knows a sheet by its scope and class name, and each Site's entry stores that name.
		expect(`${scope}.${siteSheet.name}`).toBe(SITE_SHEET_CLASS);
		for (const part of Object.values(siteSheet.PARTS)) {
			expect(existsSync(fileFor(part.template)), part.template).toBe(true);
		}
		expect(hooks.renderJournalDirectory).toBeTypeOf("function");
	});

	it("opens a written Myth's Journal entry to be written, and offers that sheet to no other entry", async () => {
		const { OWN_MYTH_SHEET_CLASS } = await import("../module/actions/own-myths.js");
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const registered = registerSheet.mock.calls.filter(([registeredClass]) => registeredClass === foundry.documents.JournalEntry);
		const [, scope, mythSheet, options] = registered.find(([, , sheet]) => sheet.name === "OwnMythSheet");
		expect(options).toMatchObject({ makeDefault: false, canBeDefault: false, label: "bastionland.ownMyth.sheet" });
		// Each written Myth's entry stores the sheet by its scope and class name.
		expect(`${scope}.${mythSheet.name}`).toBe(OWN_MYTH_SHEET_CLASS);
		for (const part of Object.values(mythSheet.PARTS)) {
			expect(existsSync(fileFor(part.template)), part.template).toBe(true);
		}
		expect(game.system.api.newOwnMyth).toBeTypeOf("function");
	});

	it("opens a written Knight's Journal entry to be written, and offers that sheet to no other entry", async () => {
		const { OWN_KNIGHT_SHEET_CLASS } = await import("../module/actions/own-knights.js");
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const registered = registerSheet.mock.calls.filter(([registeredClass]) => registeredClass === foundry.documents.JournalEntry);
		const [, scope, knightSheet, options] = registered.find(([, , sheet]) => sheet.name === "OwnKnightSheet");
		expect(options).toMatchObject({ makeDefault: false, canBeDefault: false, label: "bastionland.ownKnight.sheet" });
		expect(`${scope}.${knightSheet.name}`).toBe(OWN_KNIGHT_SHEET_CLASS);
		for (const part of Object.values(knightSheet.PARTS)) {
			expect(existsSync(fileFor(part.template)), part.template).toBe(true);
		}
		expect(game.system.api.newOwnKnight).toBeTypeOf("function");
	});

	it("preloads partials that exist on disk", () => {
		const [[partials]] = foundry.applications.handlebars.loadTemplates.mock.calls;
		expect(Object.keys(partials)).toEqual(expect.arrayContaining(["bastionland.item-row", "bastionland.add-item", "bastionland.save-result"]));
		for (const path of Object.values(partials)) {
			expect(existsSync(fileFor(path)), path).toBe(true);
		}
	});

	it("wires up Attack cards and lets players ask the GM to record changes on them", () => {
		expect(hooks.renderChatMessageHTML).toBeTypeOf("function");
		expect(CONFIG.queries[`${SYSTEM_ID}.changeAttack`]).toBeTypeOf("function");
		expect(CONFIG.queries[`${SYSTEM_ID}.changeDuel`]).toBeTypeOf("function");
		// The Referee finishes a player's sharing, parting of a Squire, and Remedies.
		for (const name of ["shareOwnership", "releaseSquire", "remedy"]) expect(CONFIG.queries[`${SYSTEM_ID}.${name}`], name).toBeTypeOf("function");
		expect(() => hooks.renderChatMessageHTML({ flags: {} }, { querySelector: () => null, querySelectorAll: () => [] })).not.toThrow();
	});

	it("follows combat turns, so a Warband's leader stops sharing its Damage", () => {
		expect(hooks.combatTurnChange).toBeTypeOf("function");
	});

	it("registers the hidden book art setting and hands the importer and choosers to macros", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "bookArtMacroSeeded", expect.objectContaining({
			scope: "world",
			config: false,
			type: Boolean,
			default: false
		}));
		expect(game.system.api.importBookArt).toBeTypeOf("function");
		expect(game.system.api.openKnightChooser).toBeTypeOf("function");
		expect(game.system.api.newRealm).toBeTypeOf("function");
		expect(game.system.api.wildernessRoll).toBeTypeOf("function");
		expect(game.system.api.rollSurprise).toBeTypeOf("function");
		expect(game.system.api.openRefereeRolls).toBeTypeOf("function");
		expect(game.system.api.rollRefereeTable).toBeTypeOf("function");
		expect(game.system.api.rollLuck).toBeTypeOf("function");
		expect(game.system.api.openSparkTables).toBeTypeOf("function");
		expect(game.system.api.openHexLore).toBeTypeOf("function");
		expect(game.system.api.openTimePanel).toBeTypeOf("function");
		expect(game.system.api.openSessionEnd).toBeTypeOf("function");
		expect(game.system.api.newSite).toBeTypeOf("function");
		// The Myths window is the GM Toolkit's first page now, and macros that open it still do.
		expect(game.system.api.openMythsPanel).toBeTypeOf("function");
		// And the NPC chooser's macros open the NPCs compendium that replaced it.
		expect(game.system.api.openNpcChooser).toBeTypeOf("function");
		expect(game.system.api.rollCityOmen).toBeTypeOf("function");
		expect(game.system.api.awardGlory).toBeTypeOf("function");
		expect(game.system.api.getCalendar).toBeTypeOf("function");
		expect(Object.isFrozen(game.system.api)).toBe(true);
	});

	it("lists every setting marked (Blog) in the Settings tab's blog group, and no other", () => {
		const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../languages/en.json"), "utf8"));
		const words = (key) => String(key ?? "").split(".").reduce((node, part) => node?.[part], lang);
		const marked = game.settings.register.mock.calls.filter(([, , config]) => String(words(config.name)).endsWith("(Blog)"));
		expect(marked.map(([, key]) => key).sort()).toEqual([...SETTING_GROUPS.find(({ id }) => id === "blog").keys].sort());
		for (const [, , config] of marked) expect([config.default, words(config.hint)]).toEqual([false, expect.any(String)]);
	});

	it("has words for every roll and button an optional rule adds, and puts each button somewhere there is", async () => {
		const { REFEREE_PLACES, refereeExtras } = await import("../module/actions/referee-extras.js");
		const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../languages/en.json"), "utf8")).bastionland;
		const words = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
		const reading = vi.spyOn(game.settings, "get").mockReturnValue(true);
		const added = refereeExtras();
		reading.mockRestore();
		for (const { name, detail, icon } of added) expect([words(name), words(detail), icon]).toEqual([expect.any(String), expect.any(String), expect.stringMatching(/^fa-/)]);
		const at = (place) => added.filter((extra) => extra.at?.[place]).sort((one, other) => one.at[place] - other.at[place]).map(({ key }) => key);
		expect(Object.fromEntries(REFEREE_PLACES.map((place) => [place, at(place)]))).toEqual({
			timePage: ["knightlyGrind", "raiderTools", "feastPursuits"],
			feastCard: ["feastPursuits"],
			seasonCard: ["betweenSeasons"],
			ageCard: ["betweenAges"]
		});
		expect(added.flatMap((extra) => Object.keys(extra.at ?? {})).filter((place) => !REFEREE_PLACES.includes(place))).toEqual([]);
	});

	it("gives the rulebook a hotkey, its settings, and a way in for macros", () => {
		expect(game.keybindings.register).toHaveBeenCalledWith(SYSTEM_ID, "openRulebook", expect.objectContaining({
			editable: [{ key: "KeyB" }],
			onDown: expect.any(Function)
		}));
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "rulebookPdf", expect.objectContaining({ scope: "world", config: false, type: String }));
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "rulebookForPlayers", expect.objectContaining({ scope: "world", config: true, default: false }));
		expect(hooks.renderBookReader).toBeTypeOf("function");
		expect(CONFIG.queries[`${SYSTEM_ID}.showRulebookPage`]).toBeTypeOf("function");
		expect(hooks.renderJournalDirectory).toBeTypeOf("function");
		expect(game.system.api.openRulebook).toBeTypeOf("function");
		expect(game.system.api.openRulebookSetup).toBeTypeOf("function");
		expect(game.system.api.toggleRulebook).toBeTypeOf("function");
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "worldSetupDone", expect.objectContaining({ scope: "world", config: false, type: Object }));
	});

	it("gives the GM's Spark Tables the 6 key", () => {
		expect(game.keybindings.register).toHaveBeenCalledWith(SYSTEM_ID, "openSparkTables", expect.objectContaining({
			editable: [{ key: "Digit6" }],
			restricted: true,
			onDown: expect.any(Function)
		}));
	});

	it("welcomes a new world's GM, who can open the Welcome again from the settings", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "showWelcome", expect.objectContaining({ scope: "world", config: false, type: Boolean, default: true }));
		expect(game.settings.registerMenu).toHaveBeenCalledWith(SYSTEM_ID, "welcome", expect.objectContaining({ restricted: true }));
		expect(game.system.api.openWelcome).toBeTypeOf("function");
	});

	it("keeps a query from a player from opening the rulebook", async () => {
		const query = CONFIG.queries[`${SYSTEM_ID}.showRulebookPage`];
		await expect(query({ page: 12 }, { user: { isGM: false } })).resolves.toBe(false);
	});

	it("turns Token Automatic Rotation off by default once core registers it", () => {
		const autoRotate = { default: true };
		game.settings.settings = new Map([["core.tokenAutoRotate", autoRotate]]);
		hooks.setup();
		expect(autoRotate.default).toBe(false);
		delete game.settings.settings;
	});

	it("registers the Tour showing GMs where Realms are made once core's settings are there", () => {
		game.settings.settings = new Map();
		game.tours.register.mockClear();
		hooks.setup();
		expect(game.tours.register).toHaveBeenCalledWith(SYSTEM_ID, "newRealm", expect.any(foundry.nue.Tour));
		delete game.settings.settings;
	});

	it("offers Roll Surprise to GMs in the Combat Tracker's encounter menu", () => {
		const options = [];
		const tracker = { viewed: { combatants: { size: 2 } } };
		hooks.getCombatContextOptions(tracker, options);
		expect(options).toHaveLength(1);
		expect(options[0].label).toBe("bastionland.surprise.title");

		game.user.isGM = true;
		expect(options[0].visible()).toBe(true);
		tracker.viewed = null;
		expect(options[0].visible()).toBe(false);
		game.user.isGM = false;
	});

	it("gives GMs the Realm tools, but only on a Realm Scene", async () => {
		const { REALM_BUTTONS, REALM_TOOLS } = await import("../module/rules/realm.js");
		const { realm } = CONFIG.Canvas.layers;
		expect(realm.group).toBe("interface");
		expect(realm.layerClass.layerOptions.name).toBe("realm");
		expect(hooks.canvasReady).toBeTypeOf("function");

		const realmScene = { flags: { [SYSTEM_ID]: { realm: { size: 160, cols: 12, rows: 12 } } } };
		game.user.isGM = true;
		canvas.scene = { flags: {} };
		expect(realm.layerClass.prepareSceneControls()).toBeNull();

		canvas.scene = realmScene;
		const control = realm.layerClass.prepareSceneControls();
		expect(control).toMatchObject({ name: "realm", layer: "realm", activeTool: "inspect" });
		// The fog brush comes only with the Realm's Fog of War on; its window is always there to turn it on.
		expect(Object.keys(control.tools)).toEqual(REALM_TOOLS.filter((name) => name !== "fog"));
		for (const name of REALM_BUTTONS) expect(control.tools[name].button).toBe(true);
		realmScene.flags[SYSTEM_ID].realmFog = { on: true };
		realmScene.getFlag = (scope, flag) => realmScene.flags[scope]?.[flag];
		expect(Object.keys(realm.layerClass.prepareSceneControls().tools)).toEqual([...REALM_TOOLS]);
		expect(realm.layerClass.prepareSceneControls().tools.fog.button).toBeUndefined();
		delete realmScene.flags[SYSTEM_ID].realmFog;

		game.user.isGM = false;
		expect(realm.layerClass.prepareSceneControls()).toBeNull();
		canvas.scene = null;
	});

	it("picks up the Tokens where its Realm is left for another Scene, and stands till then where it was deleted", () => {
		const { layerClass } = CONFIG.Canvas.layers.realm;
		const had = globalThis.ui;
		const hold = (controls) => { globalThis.ui = { controls }; };
		canvas.tokens = { activate: vi.fn(() => "tokens") };
		game.user.isGM = true;
		try {
			// Foundry wakes the layer last in hand on the next Scene, and draws its controls after.
			canvas.scene = { flags: {} };
			expect(layerClass.prototype.activate.call({})).toBe("tokens");
			hold({ controls: {}, control: { name: "tokens" } });
			expect(layerClass.prepareSceneControls()).toBeNull();

			canvas.scene = null;
			expect(layerClass.prepareSceneControls()).toBeNull();
			hold({ controls: {}, control: { name: "realm" } });
			expect(Object.keys(layerClass.prepareSceneControls().tools)).toEqual(["inspect"]);
			// As the world loads there are none to read.
			hold({ controls: undefined, get control() { throw new TypeError("read too soon"); } });
			expect(layerClass.prepareSceneControls()).toBeNull();
		} finally {
			if (had) globalThis.ui = had;
			else delete globalThis.ui;
			delete canvas.tokens;
			canvas.scene = null;
			game.user.isGM = false;
		}
	});

	it("gives everyone the Company's places: marks they can hide, a window, a double-click and a way to write", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "visitedMarksShown", expect.objectContaining({
			scope: "client",
			config: true,
			type: Boolean,
			default: true
		}));
		expect(CONFIG.queries[`${SYSTEM_ID}.writePartyNote`]).toBeTypeOf("function");
		expect(game.system.api.openPlaces).toBeTypeOf("function");
		expect(window.addEventListener).toHaveBeenCalledWith("dblclick", expect.any(Function));

		// Their buttons sit beside the sidebar now, not among the Token tools.
		expect(hooks.getSceneControlButtons).toBeUndefined();
	});

	it("adds New Realm to the Scenes directory only for GMs, and checks Token moves on Realm Scenes", () => {
		const header = () => {
			const buttons = [];
			return { buttons, querySelector: () => null, append: (...added) => buttons.push(...added) };
		};
		const element = (actions) => ({ querySelector: (selector) => (selector === ".header-actions" ? actions : null) });

		const refused = header();
		game.user.isGM = false;
		hooks.renderSceneDirectory({}, element(refused));
		expect(refused.buttons).toHaveLength(0);

		const allowed = header();
		game.user.isGM = true;
		globalThis.document = {
			createElement: (tag) => ({ tag, append() {}, addEventListener() {} })
		};
		globalThis.game.i18n = { localize: (key) => key };
		hooks.renderSceneDirectory({}, element(allowed));
		expect(allowed.buttons.map((button) => button.className)).toEqual(["bastionland-new-realm"]);
		game.user.isGM = false;
		delete globalThis.document;

		expect(hooks.preMoveToken).toBeTypeOf("function");
		expect(hooks.preMoveToken({ parent: { flags: {} } }, {})).toBe(true);
	});

	it("keeps a Realm's hidden Myths off the Referee's map only in solo play", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "soloPlay", expect.objectContaining({ scope: "world", config: true, type: Boolean, default: false }));
		const Tile = CONFIG.Tile.objectClass;
		const tile = (kind, hidden = true) => Object.assign(new Tile(), { document: { hidden, flags: { [SYSTEM_ID]: { realm: { kind } } } } });
		const solo = (on) => game.settings.get.mockImplementation((_scope, key) => (key === "soloPlay" ? on : undefined));
		const wasGM = game.user.isGM;
		game.user.isGM = true;
		try {
			solo(false);
			expect(tile("myth").isVisible).toBe(true);
			solo(true);
			expect(tile("myth").isVisible).toBe(false);
			expect(tile("landmark").isVisible).toBe(false);
			expect(tile("myth", false).isVisible).toBe(true);
			// What the GM hid by hand is theirs to see.
			expect(tile("holding").isVisible).toBe(true);
		} finally {
			game.user.isGM = wasGM;
			game.settings.get.mockReset();
		}
	});

	it("keeps the hex readout's column and row off until the GM turns them on for the table", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "hexCoordinates", expect.objectContaining({ scope: "world", config: true, type: Boolean, default: true }));
	});

	it("lets each GM say what reaching a new hex should do", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "hexLorePrompt", expect.objectContaining({
			scope: "client",
			config: true,
			type: String,
			default: "open",
			choices: {
				never: "bastionland.hexLore.settings.prompt.modes.never",
				open: "bastionland.hexLore.settings.prompt.modes.open"
			}
		}));
	});

	it("lets the world say whether a hex the Company first rests in is rolled", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "hexLoreFirstArrival", expect.objectContaining({ scope: "world", config: true, type: Boolean, default: true }));
	});

	it("watches for a Company coming to rest somewhere new", () => {
		expect(hooks.moveToken).toBeTypeOf("function");
		// A Scene that is not a Realm is left alone, and the hook returns nothing to await.
		expect(hooks.moveToken({ parent: { flags: {} } }, {})).toBeUndefined();
	});

	it("keeps the world's calendar in a hidden world setting", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "calendar", expect.objectContaining({
			scope: "world",
			config: false,
			type: Object,
			default: { age: 1, year: 1, ageYear: 1, season: "spring", day: 1, phase: "morning" }
		}));
	});

	it("remembers the Omens of the City in a hidden world setting", () => {
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "cityQuest", expect.objectContaining({
			scope: "world",
			config: false,
			type: Object,
			default: { seen: [] }
		}));
	});

	it("adds Referee Rolls, Spark Tables, Time, Sites and the GM Toolkit to the Roll Tables directory only for GMs", () => {
		const header = () => {
			const buttons = [];
			return { buttons, querySelector: () => null, append: (...added) => buttons.push(...added) };
		};
		const element = (actions) => ({ querySelector: (selector) => (selector === ".header-actions" ? actions : null) });

		const refused = header();
		game.user.isGM = false;
		hooks.renderRollTableDirectory({}, element(refused));
		expect(refused.buttons).toHaveLength(0);

		const allowed = header();
		game.user.isGM = true;
		globalThis.document = {
			createElement: (tag) => ({ tag, append() {}, addEventListener() {} })
		};
		globalThis.game.i18n = { localize: (key) => key };
		hooks.renderRollTableDirectory({}, element(allowed));
		expect(allowed.buttons.map((button) => button.className)).toEqual(["bastionland-referee-rolls", "bastionland-spark-tables", "bastionland-time", "bastionland-sites", "bastionland-gm-toolkit"]);
		game.user.isGM = false;
		delete globalThis.document;
	});

	it("adds no buttons to the Actors directory, and opens no chooser when Create Actor makes a Knight", () => {
		expect(hooks.renderActorDirectory).toBeUndefined();

		// A new Knight opens on an empty page with the chooser a click away, so a
		// GM can make one for a player to choose; see tests/sheets/unchosen-knight.test.js.
		const { registerSheet } = foundry.applications.apps.DocumentSheetConfig;
		const sheetFor = (type) => registerSheet.mock.calls.find(([registeredClass, , , options]) => registeredClass === Actor && options.types.includes(type))[2];
		for (const type of ["knight", "npc", "domain", "structure"]) expect(sheetFor(type).prototype._chooseFromBook).toBeUndefined();
	});

	it("leaves the Macro Directory alone for players when the world is ready", async () => {
		expect(hooks.ready).toBeTypeOf("function");
		// A world whose GM hasn't loaded since the Luck Roll macro shipped.
		globalThis.game.macros = { find: () => undefined };
		Object.assign(globalThis.game, { actors: [], users: [] });
		await expect(hooks.ready()).resolves.toBeUndefined();
	});
});

describe("KnightModel", () => {
	it("derives Rank, Armour and conditions from the Knight's state", () => {
		const { knight: KnightModel } = CONFIG.Actor.dataModels;
		const model = Object.assign(new KnightModel(), {
			glory: 7,
			fatigued: true,
			exposed: false,
			mortalWound: false,
			virtues: { vig: { value: 0 }, cla: { value: 4 }, spi: { value: 0 } },
			parent: {
				items: [
					{ type: "armour", system: { kind: "coat", armour: 1, equipped: true } },
					{ type: "armour", system: { kind: "shield", armour: 2, equipped: true } },
					// Only one coat is worn at once, and a piece taken off adds nothing.
					{ type: "armour", system: { kind: "coat", armour: 1, equipped: true } },
					{ type: "armour", system: { kind: "helm", armour: 1, equipped: false } },
					{ type: "gear", system: {} }
				]
			}
		});

		model.prepareDerivedData();

		expect(model.rank).toBe("tenant");
		expect(model.nextRank).toEqual({ key: "dominant", needed: 2 });
		expect(model.armour).toBe(3);
		expect(model.conditions).toEqual({
			fatigued: true,
			exhausted: true,
			exposed: false,
			impaired: true,
			mortalWound: false,
			wounded: false,
			mounted: false,
			slain: false
		});
		expect(model.knowsFeat("deny")).toBe(true);
	});

	it("knows every Feat as a Knight, none as a Squire, and as a Raider only those their choices gave", () => {
		const { knight: KnightModel } = CONFIG.Actor.dataModels;
		const model = (more) => Object.assign(new KnightModel(), { isSquire: false, ...more });
		expect(["smite", "focus", "deny"].map((key) => model({}).knowsFeat(key))).toEqual([true, true, true]);
		expect(model({ isSquire: true }).knowsFeat("smite")).toBe(false);
		const raider = model({ parent: { flags: { [SYSTEM_ID]: { raider: { feats: ["deny"] } } } } });
		const reading = vi.spyOn(game.settings, "get").mockImplementation((_scope, key) => key === "raiderMode");
		expect(["smite", "focus", "deny"].map((key) => raider.knowsFeat(key))).toEqual([false, false, true]);
		// With Raider Mode turned off, they play as any Knight does.
		reading.mockRestore();
		expect(["smite", "focus", "deny"].map((key) => raider.knowsFeat(key))).toEqual([true, true, true]);
	});

	it("lets a Squire perform the one Feat their own telling gave, and bars a Sceptre's wielder the Feat it bars", () => {
		const { knight: KnightModel } = CONFIG.Actor.dataModels;
		const model = (more) => Object.assign(new KnightModel(), { isSquire: false, ...more });
		const squire = model({ isSquire: true, parent: { flags: { [SYSTEM_ID]: { squireFeat: "focus" } } } });
		expect(["smite", "focus", "deny"].map((key) => squire.knowsFeat(key))).toEqual([false, true, false]);
		const mace = (equipped) => ({ type: "weapon", system: { equipped }, flags: { [SYSTEM_ID]: { sceptre: "masterMace" } } });
		const wielder = model({ parent: { flags: {}, items: [mace(true)] } });
		const reading = vi.spyOn(game.settings, "get").mockImplementation((_scope, key) => key === "sceptres");
		expect(["smite", "focus", "deny"].map((key) => wielder.knowsFeat(key))).toEqual([false, true, true]);
		// Carried and not wielded, it bars nothing; nor once the Sceptres are turned off.
		expect(model({ parent: { flags: {}, items: [mace(false)] } }).knowsFeat("smite")).toBe(true);
		reading.mockRestore();
		expect(wielder.knowsFeat("smite")).toBe(true);
	});

	it("is Exposed at CLA 0 even when not marked", () => {
		const { knight: KnightModel } = CONFIG.Actor.dataModels;
		const model = Object.assign(new KnightModel(), {
			glory: 0,
			exposed: false,
			virtues: { vig: { value: 5 }, cla: { value: 0 }, spi: { value: 5 } },
			parent: { items: [] }
		});

		model.prepareDerivedData();

		expect(model.conditions.exposed).toBe(true);
	});

	it("keeps painted heraldry as text that starts blank", () => {
		const schema = CONFIG.Actor.dataModels.knight.defineSchema();
		expect(schema.heraldry.options).toMatchObject({ blank: true, initial: "" });
		expect(schema.heraldryShape.options).toMatchObject({ blank: true, initial: "" });
	});

	it("caps Virtues at 19 in the schema", () => {
		const schema = CONFIG.Actor.dataModels.knight.defineSchema();
		const vig = schema.virtues.fields.vig.fields;
		expect(vig.value.options.max).toBe(19);
		expect(vig.max.options.max).toBe(19);
	});
});

describe("NpcModel", () => {
	const npc = (state) => {
		const { npc: NpcModel } = CONFIG.Actor.dataModels;
		const model = Object.assign(new NpcModel(), {
			scale: "individual",
			fatigued: false,
			exposed: false,
			mortalWound: false,
			virtues: { vig: { value: 10 }, cla: { value: 10 }, spi: { value: 10 } },
			feats: { smite: false, focus: false, deny: false },
			...state
		});
		model.prepareDerivedData();
		return model;
	};

	it("follows a Warband's rout, break and wipe-out from its Mortal Wound, SPI and VIG", () => {
		const warband = npc({ scale: "warband", mortalWound: true, virtues: { vig: { value: 0 }, cla: { value: 4 }, spi: { value: 0 } } });
		expect(warband.warband).toEqual({ routed: true, surrendered: false, broken: true, wipedOut: true });
		expect(warband.conditions).toMatchObject({ exhausted: true, impaired: true, mortalWound: true });
		expect(npc({}).warband).toBeNull();
	});

	it("routs a Warband whose failed Morale sent it running, and knows one that surrendered", () => {
		const standing = { vig: { value: 10 }, cla: { value: 10 }, spi: { value: 7 } };
		expect(npc({ scale: "warband", moraleBroken: "fled", virtues: standing }).warband).toMatchObject({ routed: true, surrendered: false });
		expect(npc({ scale: "warband", moraleBroken: "surrendered", virtues: standing }).warband).toMatchObject({ routed: false, surrendered: true });
	});

	it("knows only the Feats it is marked with", () => {
		const model = npc({ feats: { smite: false, focus: true, deny: false } });
		expect(model.knowsFeat("focus")).toBe(true);
		expect(model.knowsFeat("smite")).toBe(false);
	});

	it("offers only the scales the rules have", () => {
		const schema = CONFIG.Actor.dataModels.npc.defineSchema();
		expect(schema.scale.options.choices).toEqual(["individual", "swarm", "warband"]);
	});
});

describe("GearModel", () => {
	it("lets one Remedy into a create that adds two at once", async () => {
		const { gear: GearModel } = CONFIG.Item.dataModels;
		globalThis.ui = { notifications: { warn: vi.fn() } };
		globalThis.game.i18n = { format: (key) => key };
		const actor = { documentName: "Actor", type: "knight", system: {}, name: "Eve", items: { contents: [] } };
		const remedy = () => Object.assign(new GearModel(), { remedy: "vig", quantity: { value: null, max: null }, parent: { parent: actor } });
		const options = {};

		expect(await remedy()._preCreate({}, options, {})).toBeUndefined();
		expect(await remedy()._preCreate({}, options, {})).toBe(false);
		expect(await remedy()._preCreate({}, {}, {})).toBeUndefined();
	});
});

describe("a specialist weapon", () => {
	it("is one category rarer once made one, though its sheet sends its rarity along", async () => {
		const { weapon: WeaponModel } = CONFIG.Item.dataModels;
		const spear = () => Object.assign(new WeaponModel(), { rarity: "common", specialist: { die: "" }, parent: {} });
		const change = async (system) => {
			const changes = { system };
			await spear()._preUpdate(changes, {}, {});
			return changes.system.rarity;
		};

		expect(await change({ specialist: { die: "d10" } })).toBe("uncommon");
		expect(await change({ specialist: { die: "d10" }, rarity: "common" })).toBe("uncommon");
		expect(await change({ specialist: { die: "d10" }, rarity: "rare" })).toBe("rare");
		expect(await change({ specialist: { die: "" }, rarity: "common" })).toBe("common");
	});

	it("can be renamed, which writes nothing below its system data", async () => {
		const { weapon: WeaponModel } = CONFIG.Item.dataModels;
		const changes = { name: "Boar spear" };
		await Object.assign(new WeaponModel(), { rarity: "common", specialist: { die: "" }, parent: {} })._preUpdate(changes, {}, {});
		expect(changes).toEqual({ name: "Boar spear" });
	});
});

describe("Wounded", () => {
	it("goes once an update makes a Knight's or an NPC's VIG whole", async () => {
		const { knight: KnightModel, npc: NpcModel } = CONFIG.Actor.dataModels;
		for (const Model of [KnightModel, NpcModel]) {
			const model = Object.assign(new Model(), { seer: "", wounded: true, virtues: { vig: { value: 4, max: 9 } } });
			const healed = { system: { virtues: { vig: { value: 9 } } } };
			await model._preUpdate(healed, {}, {});
			expect(healed.system.wounded).toBe(false);
			const hurt = { system: { virtues: { vig: { value: 6 } } } };
			await model._preUpdate(hurt, {}, {});
			expect(hurt.system).not.toHaveProperty("wounded");
		}
	});
});

describe("DomainModel", () => {
	it("musters by the Holding's standing and warns of misrule before it falls", () => {
		const { domain: DomainModel } = CONFIG.Actor.dataModels;
		const domain = (state) => {
			const model = Object.assign(new DomainModel(), { seat: false, crises: [], misrule: false, ...state });
			model.prepareDerivedData();
			return model;
		};

		expect(domain({ seat: true }).muster).toBe(3);
		expect(domain({}).muster).toBe(2);
		expect(domain({ crises: ["chaos", "debt", "panic"] }).misruleDue).toBe(true);
		expect(domain({ crises: ["chaos", "debt", "panic"], misrule: true }).misruleDue).toBe(false);
		expect(domain({ crises: ["chaos"] }).misruleDue).toBe(false);
	});
});

