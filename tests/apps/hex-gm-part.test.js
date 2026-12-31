import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm } from "../../module/rules/realm.js";
import { PEOPLE_PAGE } from "../../module/rules/people.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const g = realmGeometry({ cols: 8, rows: 8 });
const hex = { col: 3, row: 4 };
const scene = { id: "realm" };

const writeHexNote = vi.fn();
const writeHexSecret = vi.fn();
const renameLandmark = vi.fn();
const openHexEditor = vi.fn();
const rollHexSparkSet = vi.fn(async () => []);
const twoRolls = { note: "Smoke to the north.", sparks: [{ id: "s1" }, { id: "s2" }] };
let heldRecord = twoRolls;

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/exploration.js", () => ({ takeExplorationAct: vi.fn() }));
const forgetHexSpark = vi.fn();
const editHexPerson = vi.fn();
/** What the next window asked for answers, and what each was asked with. */
const inputDialog = vi.fn();
/** Whether the Referee is sure, each time they're asked. */
const confirmDelete = vi.fn(async () => true);
const editHexSparks = vi.fn();
vi.mock("../../module/apps/ui.js", async (original) => ({ ...(await original()), inputDialog: (...args) => inputDialog(...args), confirmDelete: (...args) => confirmDelete(...args) }));
vi.mock("../../module/actions/hex-lore.js", () => ({
	editHexPerson: (...args) => editHexPerson(...args),
	editHexSparks: (...args) => editHexSparks(...args),
	forgetHexSpark: (...args) => forgetHexSpark(...args),
	getHexRecord: () => heldRecord,
	hexFeatures: () => [],
	renameHexSpark: vi.fn(),
	rollHexSparkSet: (...args) => rollHexSparkSet(...args),
	sparkView: (spark) => spark,
	tellPlayersAboutHex: vi.fn(),
	writeHexNote: (...args) => writeHexNote(...args),
	writeHexSecret: (...args) => writeHexSecret(...args)
}));
vi.mock("../../module/actions/hex-journals.js", () => ({ hexJournalsOn: () => true, openHexJournal: vi.fn() }));
/** The Referee's pictures of the hex, as hexPicturesContext would hand them over. */
let heldPictures = [];
const pictures = { add: vi.fn(), show: vi.fn(), hide: vi.fn(), remove: vi.fn(), caption: vi.fn() };
vi.mock("../../module/actions/hex-shared.js", async (original) => ({ ...(await original()), hideHexPicture: (...args) => pictures.hide(...args) }));
vi.mock("../../module/actions/hex-pictures.js", () => ({
	addHexPicture: (...args) => pictures.add(...args),
	hexPicturesContext: () => ({ list: heldPictures, full: false, max: 12, maxCaption: 120 }),
	removeHexPicture: (...args) => pictures.remove(...args),
	showHexPictureToPlayers: (...args) => pictures.show(...args),
	writeHexPictureCaption: (...args) => pictures.caption(...args)
}));
let heldBack = false;
vi.mock("../../module/actions/journey.js", () => ({ getHexVisits: () => null, heldBackFrom: () => heldBack, markHexVisited: vi.fn() }));
vi.mock("../../module/actions/landmarks.js", () => ({
	landmarkOfferView: vi.fn(() => null),
	renameLandmark: (...args) => renameLandmark(...args),
	rerollLandmarkName: vi.fn(),
	takeLandmarkOffer: vi.fn()
}));
vi.mock("../../module/actions/people.js", () => ({ rollUpHolding: vi.fn() }));
let heldRealm = emptyRealm(g);
vi.mock("../../module/actions/realm.js", () => ({
	getRealm: (one) => (one === scene ? { realm: heldRealm } : null),
	isDrawingRealm: () => false,
	sceneGeometry: () => g,
	stepRealmHistory: vi.fn()
}));
vi.mock("../../module/actions/referee-rolls.js", () => ({ rollRefereeTable: vi.fn() }));
let solo = false;
/** The Realm's Fog of War, as its store would hand it over. */
let fog = null;
const toggleRealmFogAt = vi.fn();
/** The Sites in the hex, and whether the world has any. */
let heldSites = [];
let worldSites = false;
const newSite = vi.fn();
const chooseSitesHere = vi.fn();
vi.mock("../../module/actions/site-hex.js", () => ({
	anySites: () => worldSites,
	chooseSitesHere: (...args) => chooseSitesHere(...args),
	siteHexFlag: () => null,
	sitesInHex: () => heldSites,
	sitesOpenToMe: () => []
}));
vi.mock("../../module/actions/sites.js", () => ({ SITE_HEX_FLAG: "siteHex", isSiteEntry: () => true, newSite: (...args) => newSite(...args), readSite: (entry) => entry.site, siteFoundWords: (site) => `${site.found} found` }));
vi.mock("../../module/actions/realm-fog.js", () => ({
	realmFogOn: () => Boolean(fog?.on),
	hexFoggedForPlayers: (scene, hex) => Boolean(fog?.on) && !fog.hexes[`${hex.col},${hex.row}`]?.lifted,
	toggleRealmFogAt: (...args) => toggleRealmFogAt(...args)
}));
vi.mock("../../module/actions/solo.js", () => ({ secretsKeptOn: () => solo, realmKnown: (realm) => realm }));
vi.mock("../../module/actions/wilderness.js", () => ({ wildernessRoll: vi.fn(), findCompany: vi.fn(() => ({ hex: null, split: false })) }));
const stepHexOmen = vi.fn();
const rollHexSeer = vi.fn(async () => {});
vi.mock("../../module/apps/hex-edit.js", () => ({
	HEX_FEATURE_ACTIONS: {
		rollSeer: ({ scene, hex }) => rollHexSeer(scene, hex),
		omenStep: ({ scene, hex }, target) => stepHexOmen(scene, hex, target.dataset.step),
		toggleReveal: vi.fn()
	}
}));
let heldActors = [];
vi.mock("../../module/actions/myth-cast.js", () => ({ castActors: () => heldActors, castKey: () => "1-01" }));
let heldRulers = [];
const grantHolding = vi.fn();
const openHoldingDomain = vi.fn();
vi.mock("../../module/actions/holding-ruler.js", () => ({
	grantHolding: (...args) => grantHolding(...args),
	isVacant: ({ domain, knight }) => !knight && !domain.system.ruler.trim(),
	openHoldingDomain: (...args) => openHoldingDomain(...args),
	rulersOf: () => heldRulers
}));
const openSeerChooser = vi.fn();
vi.mock("../../module/apps/SeerChooser.js", () => ({ openSeerChooser: (...args) => openSeerChooser(...args) }));
const showMyth = vi.fn();
vi.mock("../../module/actions/gm-toolkit.js", () => ({ openGmToolkit: vi.fn(), theGmToolkit: () => ({ sheet: { showMyth } }) }));
vi.mock("../../module/apps/hex-forget.js", () => ({
	HEX_FORGET_ACTIONS: { forgetHex: vi.fn() },
	hexForgetContext: () => ({ nothing: false })
}));
vi.mock("../../module/apps/HexEditor.js", () => ({ openHexEditor: (...args) => openHexEditor(...args) }));
vi.mock("../../module/apps/hex-rename.js", () => ({ wirePersonRename: vi.fn() }));
vi.mock("../../module/apps/RollPerson.js", () => ({ openRollPerson: vi.fn() }));
vi.mock("../../module/actions/calendar.js", () => ({ momentLabel: (when) => when.label }));

const { HEX_GM_ACTIONS, hexGmContext, hexGmHeaderButtons, hexGmState, openingTab, sparkTab, writeHexGmField } = await import("../../module/apps/hex-gm-part.js");

const view = { openable: true, barriers: [], told: [] };

beforeEach(() => {
	globalThis.game = { user: { isGM: true } };
});

afterEach(() => {
	heldRecord = twoRolls;
	heldRealm = emptyRealm(g);
	heldActors = [];
	heldRulers = [];
	heldPictures = [];
	heldSites = [];
	worldSites = false;
	solo = false;
	delete globalThis.game;
	vi.clearAllMocks();
});

describe("the Lay of the Land, the GM's part of a hex in Places", () => {
	it("is drawn for a GM alone", () => {
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() })).not.toBeNull();
		game.user.isGM = false;
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() })).toBeNull();
	});

	it("holds the GM's note to change, the rolls newest first, and what there is to forget", () => {
		const part = hexGmContext({ scene, hex, view, index: { spark: [{}] }, state: hexGmState() });
		expect(part.note).toBe("Smoke to the north.");
		expect(part.land.goes.flatMap((go) => go.sparks.map((spark) => spark.id))).toEqual(["s2", "s1"]);
		expect(part.forget).toEqual({ nothing: false });
		// The hex itself is changed in a window of its own, opened from the pen beside its terrain.
		expect(part).not.toHaveProperty("edit");
		expect(part.journal).toBe(true);
	});

	it("holds the GM's secrets in a box of their own, which says nothing of whether the players were told", () => {
		heldRecord = { note: "", secret: "The miller lies.", sparks: [] };
		const part = hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(part.secret).toBe("The miller lies.");
		expect(part.note).toBe("");
		expect(part.told.state).toBe("none");
		// Said under the box's name, where typing doesn't hide it as it hides a placeholder.
		expect(read("templates/apps/parts/hex-gm.hbs")).toMatch(/\{\{localize "bastionland\.hexLore\.secretLabel"\}\}<\/label>\s*<p class="bastionland-hint" id="\{\{@root\.partId\}\}-secret-hint">\{\{localize "bastionland\.hexLore\.secretHint"\}\}<\/p>/);
	});

	it("shows each go of rolls as one row dated when it was made, newest first", () => {
		heldRecord = {
			note: "",
			sparks: [
				{ id: "a", table: "Ground", batch: "x", when: "Morning" },
				{ id: "b", table: "Sky", batch: "x", when: "Morning" },
				{ id: "c", table: "Mood", batch: "y", when: "Noon" },
				{ id: "d", table: "Ground", batch: "z", when: "Night" }
			]
		};
		const part = hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(part.land.goes).toEqual([
			{ ids: "d", when: "Night", sparks: [heldRecord.sparks[3]] },
			{ ids: "c", when: "Noon", sparks: [heldRecord.sparks[2]] },
			{ ids: "b,a", when: "Morning", sparks: [heldRecord.sparks[1], heldRecord.sparks[0]] }
		]);
		expect(part.land.count).toBe(4);
	});

	it("keeps every person met here in full, whenever they were rolled", () => {
		heldRecord = {
			note: "",
			sparks: [
				{ id: "p1", table: "A person", batch: "x", person: true },
				{ id: "a", table: "Ground", batch: "x" },
				{ id: "p2", table: "A person", batch: "y", person: true },
				{ id: "b", table: "Sky", batch: "z" }
			]
		};
		const part = hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(part.people.map((spark) => spark.id)).toEqual(["p2", "p1"]);
		expect(part.land.goes.map((go) => go.sparks.map((spark) => spark.id))).toEqual([["b"], ["a"]]);
	});

	it("sorts what's kept into tabs: people, the land, and the Holding where one stands", () => {
		expect(sparkTab({ person: true, page: "civilisation" }, true)).toBe("people");
		expect(sparkTab({ page: "people" }, false)).toBe("people");
		expect(sparkTab({ page: "civilisation" }, true)).toBe("holding");
		// With no Holding here, a roll on the Civilisation tables is read with the land.
		expect(sparkTab({ page: "civilisation" }, false)).toBe("land");
		expect(sparkTab({ page: "nature" }, true)).toBe("land");
		expect(sparkTab({ page: "combat" }, true)).toBe("land");
	});

	it("has a tab for the people and the land, and for a Landmark or Holding only where the hex has one", () => {
		const keys = (part) => part.tabs.map(({ key }) => key);
		const bare = hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(keys(bare)).toEqual(["people", "land"]);
		expect(bare.holding).toBeNull();
		expect(bare.landmark).toBeNull();
		heldRealm = { ...emptyRealm(g), holdings: [{ hex, style: "town" }], landmarks: [{ hex, type: "sanctum" }] };
		heldRecord = {
			note: "",
			sparks: [
				{ id: "h1", page: "civilisation", table: "Holding", batch: "x" },
				{ id: "p1", page: "people", table: "A person", batch: "x", person: true },
				{ id: "n1", page: "nature", table: "Ground", batch: "y" }
			]
		};
		const full = hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(keys(full)).toEqual(["people", "land", "landmark", "holding"]);
		// The Landmark's tab is named by its type.
		expect(full.tabs[2].label).toBe("realm.landmarks.sanctum");
		expect(full.tabs.map(({ count }) => count)).toEqual([1, 1, 0, 1]);
		expect(full.holding.goes.flatMap((go) => go.sparks.map((spark) => spark.id))).toEqual(["h1"]);
		expect(full.land.goes.flatMap((go) => go.sparks.map((spark) => spark.id))).toEqual(["n1"]);
	});

	it("opens on the tab last chosen, or the land's where this hex hasn't that tab", () => {
		const state = { ...hexGmState(), tab: "people" };
		const part = hexGmContext({ scene, hex, view, index: null, state });
		expect(part.tab).toBe("people");
		expect(part.tabs.filter(({ active }) => active).map(({ key }) => key)).toEqual(["people"]);
		// Chosen, as a click on the tab in a hex with a Holding chooses it.
		state.tab = "holding";
		state.showing = "holding";
		expect(hexGmContext({ scene, hex, view, index: null, state }).tab).toBe("land");
		// The choice is kept for the next hex that has a Holding.
		expect(state.tab).toBe("holding");
	});

	it("opens a hex where something stands on its tab, unless another than the land's was chosen", () => {
		const all = { people: true, land: true, myth: true, landmark: false, holding: true };
		expect(openingTab(all, "land")).toBe("myth");
		expect(openingTab({ ...all, myth: false }, "land")).toBe("holding");
		expect(openingTab({ ...all, myth: false, holding: false, landmark: true }, "land")).toBe("landmark");
		expect(openingTab({ ...all, myth: false, holding: false }, "land")).toBe("land");
		expect(openingTab(all, "people")).toBe("people");
		expect(openingTab(all, "holding")).toBe("holding");
		// The hex drawn again after a roll stays on the tab it's on, the land's included.
		expect(openingTab(all, "land", "land")).toBe("land");
		expect(openingTab(all, "land", "myth")).toBe("myth");
	});

	it("keeps the hex on its tab when drawn again, and turns to what stands in the next", () => {
		heldRealm = { ...emptyRealm(g), myths: [{ number: 2, hex, d6: 1, d12: 1, omen: 2, revealed: false }] };
		const state = hexGmState();
		expect(hexGmContext({ scene, hex, view, index: null, state }).tab).toBe("myth");
		expect(state.tab).toBe("land");
		// Chosen The Land here, and drawn again after a roll on it.
		state.tab = "land";
		state.showing = "land";
		expect(hexGmContext({ scene, hex, view, index: null, state }).tab).toBe("land");
	});

	it("says under the note whether what the players were last told is out of date, with Tell the players where they're behind", () => {
		const told = [{ id: "b", note: "Smoke to the north.", when: { label: "Spring" } }, { id: "a", note: "Smoke.", when: null }];
		const part = hexGmContext({ scene, hex, view: { ...view, told }, index: null, state: hexGmState() });
		expect(part.told.state).toBe("current");
		expect(part.told.latest).toBe("Smoke to the north.");
		expect(part.told.says.map(({ key, text, tell }) => [key, text, tell])).toEqual([
			["current", "hexGm.told.current", null],
			["stale", "hexGm.told.stale", "hexGm.told.tellAgain"],
			["unsaid", "hexGm.told.unsaid", "hexLore.tell"],
			["kept", "hexGm.told.kept", null]
		]);
		heldRecord = { note: "Smoke and a fire to the north.", sparks: [] };
		expect(hexGmContext({ scene, hex, view: { ...view, told }, index: null, state: hexGmState() }).told.state).toBe("stale");
		// An undated telling is worded without a date.
		const undated = hexGmContext({ scene, hex, view: { ...view, told: [told[1]] }, index: null, state: hexGmState() }).told;
		expect(undated.says.find(({ key }) => key === "stale").text).toBe("hexGm.told.staleUndated");
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).told.state).toBe("unsaid");
	});

	it("names the land of a hex the players don't know, which their part leaves out", () => {
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).terrain).toBeNull();
		expect(hexGmContext({ scene, hex, view: { ...view, openable: false }, index: null, state: hexGmState() })).toHaveProperty("terrain");
	});

	it("saves each field to its own writer as it's changed", () => {
		writeHexGmField(scene, hex, { name: "note", value: "A well." });
		expect(writeHexNote).toHaveBeenCalledWith(scene, hex, "A well.");
		writeHexGmField(scene, hex, { name: "secret", value: "It's dry." });
		expect(writeHexSecret).toHaveBeenCalledWith(scene, hex, "It's dry.");
		expect(writeHexNote).toHaveBeenCalledTimes(1);
		writeHexGmField(scene, hex, { name: "landmarkName", value: "  The Leaning Stone  " });
		expect(renameLandmark).toHaveBeenCalledWith(scene, hex, "The Leaning Stone");
		// The hex's own fields are Edit this hex's, and the players' note is Places' own.
		expect(writeHexGmField(scene, hex, { name: "kind", value: "myth" })).toBeUndefined();
		expect(writeHexGmField(scene, hex, { name: "party", value: "theirs" })).toBeUndefined();
	});

	it("keeps the Referee's pictures under the notes, each shown or taken back by the word under it", async () => {
		heldPictures = [{ id: "p1", src: "worlds/w/castle.webp", caption: "The gatehouse", shown: false }];
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).pictures.list).toEqual(heldPictures);
		// The button pressed stands on its picture's tile, which names the picture.
		const on = (id) => ({ closest: (selector) => (selector === "[data-picture]" ? { dataset: { picture: id } } : null) });
		HEX_GM_ACTIONS.addPicture({ scene, hex });
		expect(pictures.add).toHaveBeenCalledWith(scene, hex);
		HEX_GM_ACTIONS.showPicture({ scene, hex }, on("p1"));
		expect(pictures.show).toHaveBeenCalledWith(scene, hex, "p1");
		HEX_GM_ACTIONS.hidePicture({ scene, hex }, on("p1"));
		expect(pictures.hide).toHaveBeenCalledWith(scene, hex, "p1");
		// Taking one away asks first.
		confirmDelete.mockResolvedValueOnce(false);
		await HEX_GM_ACTIONS.removePicture({ scene, hex }, on("p1"));
		expect(pictures.remove).not.toHaveBeenCalled();
		await HEX_GM_ACTIONS.removePicture({ scene, hex }, on("p1"));
		expect(pictures.remove).toHaveBeenCalledWith(scene, hex, "p1");
		// A caption saves as its box is left, as the note does.
		writeHexGmField(scene, hex, { name: "captions.p1", value: "At dusk" });
		expect(pictures.caption).toHaveBeenCalledWith(scene, hex, "p1", "At dusk");
		const template = read("templates/apps/parts/hex-gm.hbs");
		// Under the Secrets box, over the tabs of rolls.
		expect(template.indexOf("bastionland.pictures.heading")).toBeGreaterThan(template.indexOf('name="secret"'));
		expect(template.indexOf("bastionland.pictures.heading")).toBeLessThan(template.indexOf('role="tablist"'));
		expect(template).toContain('{{> "bastionland.picture-tiles" this ');
		const tiles = read("templates/apps/parts/picture-tiles.hbs");
		expect(tiles).toMatch(/<li class="bastionland-hex-pictures__tile bastionland-reveal-host" data-picture="\{\{id\}\}">/);
		expect(tiles).toMatch(/name="captions\.\{\{id\}\}" value="\{\{caption\}\}" maxlength="\{\{\.\.\/maxCaption\}\}"/);
		// The players read only what they were shown, in their own part; a GM reads theirs here.
		const detail = read("templates/apps/parts/travels-hex-detail.hbs");
		expect(detail).toMatch(/\{\{#unless gm\}\}\{\{#if pictures\.length\}\}\s*<h3 class="bastionland-heading">\{\{localize "bastionland\.pictures\.heading"\}\}<\/h3>/);
		expect(detail).not.toMatch(/data-action="(show|hide|remove|add)Picture"/);
	});

	it("says a Myth's own rule above its Omens, as its card in the Toolkit does", () => {
		const template = read("templates/apps/parts/hex-gm.hbs");
		expect(template).toMatch(/\{\{#if omensNote\}\}<p class="bastionland-hex-lore__hint">\{\{omensNote\}\}<\/p>\{\{\/if\}\}\s*<ul class="bastionland-hex-lore__omens">\s*\{\{#each omens\}\}/);
	});

	it("opens Edit this hex on the hex shown, from the pen beside its terrain", () => {
		HEX_GM_ACTIONS.editHex({ scene, hex });
		expect(openHexEditor).toHaveBeenCalledWith({ scene, hex });
	});

	it("has an action for every button its template draws", () => {
		const template = read("templates/apps/parts/hex-gm.hbs") + read("templates/apps/parts/picture-tiles.hbs");
		const drawn = new Set([...template.matchAll(/data-action="([^"]+)"/g)].map(([, action]) => action));
		// A picture opens larger for a player as well, so that one is the window's own, for anyone.
		expect(drawn.delete("openPicture")).toBe(true);
		expect(read("module/apps/TravelsPlaces.js")).toContain("openPicture: TravelsPlaces.#onOpenPicture,");
		expect(HEX_GM_ACTIONS).not.toHaveProperty("openPicture");
		// So does a Site the Referee has shared.
		expect(drawn.delete("openSite")).toBe(true);
		expect(read("module/apps/TravelsPlaces.js")).toContain("openSite: TravelsPlaces.#onOpenSite,");
		expect(HEX_GM_ACTIONS).not.toHaveProperty("openSite");
		for (const action of drawn) expect(HEX_GM_ACTIONS, action).toHaveProperty(action);
		// And the players' part's own buttons for a GM, the pen that opens Edit this hex among them.
		expect(HEX_GM_ACTIONS).toHaveProperty("markVisited");
		expect(HEX_GM_ACTIONS).toHaveProperty("editHex");
		// And the Journal it hangs in the window's title bar.
		expect(HEX_GM_ACTIONS).toHaveProperty("hexJournal");
	});

	it("lists the Sites in the hex, draws a new one here, and offers those already made only where there are any", () => {
		const part = () => hexGmContext({ scene, hex, view, index: null, state: hexGmState() });
		expect(part()).toMatchObject({ sites: [], anySites: false });
		heldSites = [{ uuid: "JournalEntry.tomb", name: "The Tomb", site: { found: 2 } }];
		worldSites = true;
		expect(part()).toMatchObject({ sites: [{ uuid: "JournalEntry.tomb", name: "The Tomb", found: "2 found" }], anySites: true });
		HEX_GM_ACTIONS.newSiteHere({ scene, hex });
		expect(newSite).toHaveBeenCalledWith({ scene, hex });
		HEX_GM_ACTIONS.chooseSitesHere({ scene, hex });
		expect(chooseSitesHere).toHaveBeenCalledWith(scene, hex);
	});

	it("shows a player the Sites here by name alone, never how much of one there is to find", () => {
		const detail = read("templates/apps/parts/travels-hex-detail.hbs");
		const shared = detail.slice(detail.indexOf("{{#if sites.length}}"), detail.indexOf("travels.party.heading"));
		expect(shared).toContain('data-action="openSite" data-uuid="{{uuid}}"');
		expect(shared).not.toContain("found");
	});

	it("leaves the players' told list to players, a GM reading it in the Lay of the Land", () => {
		const detail = read("templates/apps/parts/travels-hex-detail.hbs");
		expect(detail).toMatch(/\{\{#unless gm\}\}\s*<h3 class="bastionland-heading">\{\{localize "bastionland\.travels\.told\.heading"\}\}<\/h3>/);
		expect(detail).not.toContain("forgetTold");
		expect(read("templates/apps/parts/hex-gm.hbs")).not.toMatch(/forgetTold|data-hex-told/);
	});

	it("rolls a wilderness hex once however often it's clicked", async () => {
		const state = hexGmState();
		const target = { disabled: false };
		await Promise.all([HEX_GM_ACTIONS.rollWildHex({ scene, hex, state }, target), HEX_GM_ACTIONS.rollWildHex({ scene, hex, state }, target)]);
		expect(rollHexSparkSet).toHaveBeenCalledTimes(1);
		expect(rollHexSparkSet).toHaveBeenCalledWith({ scene, hex });
		expect(target.disabled).toBe(false);
	});

	it("has a Myth tab where a Myth stands, with the Omen playing out, the one to come, and its Cast", () => {
		heldRealm = { ...emptyRealm(g), myths: [{ number: 2, hex, d6: 1, d12: 1, omen: 2, revealed: false }] };
		heldActors = [{ uuid: "Actor.a", name: "Ally", myth: "1-01" }];
		const part = hexGmContext({ scene, hex, view, index: null, state: { ...hexGmState(), tab: "myth" } });
		expect(part.tabs.map(({ key }) => key)).toEqual(["people", "land", "myth"]);
		expect(part.tab).toBe("myth");
		expect(part.myth.number).toBe(2);
		expect(part.myth.omens.map(({ label }) => label)).toEqual(["gmToolkit.myths.current", "gmToolkit.myths.next"]);
		expect([part.myth.none, part.myth.all]).toEqual([false, false]);
		// Anyone put in its Cast by hand opens their sheet; the book's Cast waits on Import PDF.
		expect(part.myth.cast).toEqual([{ name: "Ally", uuid: "Actor.a" }]);
		expect(part.myth.castMissing).toBe(true);
		// Played alone, only the Omens met are read.
		solo = true;
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).myth.omens.map(({ label }) => label)).toEqual(["gmToolkit.myths.current"]);
		heldRealm.myths[0].omen = 0;
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).myth.omens).toEqual([]);
	});

	it("offers the Company's rolls, questions and searches only where it stands, played alone", async () => {
		const { findCompany } = await import("../../module/actions/wilderness.js");
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).explore).toBe(true);
		solo = true;
		vi.mocked(findCompany).mockReturnValue({ hex: { col: hex.col + 1, row: hex.row }, split: false });
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).explore).toBe(false);
		vi.mocked(findCompany).mockReturnValue({ hex: { ...hex }, split: false });
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).explore).toBe(true);
		// Its Token stands there, but dire weather may yet keep it out.
		heldBack = true;
		try {
			expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).explore).toBe(false);
		} finally {
			heldBack = false;
		}
		vi.mocked(findCompany).mockReturnValue({ hex: null, split: false });
	});

	it("names a Sanctum's Seer once rolled, and offers the roll", () => {
		heldRealm = { ...emptyRealm(g), landmarks: [{ hex, type: "sanctum" }] };
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).landmark.seer).toEqual({ name: null, roll: "hexGm.seer.roll" });
		heldRealm.landmarks[0].seer = { d6: 2, d12: 3 };
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).landmark.seer).toEqual({ name: "realm.panel.reference", roll: "hexGm.seer.again", make: false });
		heldRealm.landmarks[0].type = "dwelling";
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).landmark.seer).toBeNull();
	});

	it("names who rules a Holding, by Knight and Domain, once it's on the map", () => {
		heldRealm = { ...emptyRealm(g), holdings: [{ id: "tile", hex, style: "castle", seat: false, name: "Ashford" }] };
		heldRulers = [
			{ domain: { uuid: "Actor.d1", name: "Ashford", system: { ruler: "" } }, knight: { uuid: "Actor.k1", name: "Sir Brand" } },
			{ domain: { uuid: "Actor.d2", name: "The Old Claim", system: { ruler: " Dame Wren " } }, knight: null }
		];
		const ruler = hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler;
		expect(ruler.rulers).toEqual([
			{ domain: { uuid: "Actor.d1", name: "Ashford" }, knight: { uuid: "Actor.k1", name: "Sir Brand" }, named: null },
			{ domain: { uuid: "Actor.d2", name: "The Old Claim" }, knight: null, named: "Dame Wren" }
		]);
		expect(ruler.grant).toBe("hexGm.ruler.change");
		expect(ruler.domain.label).toBe("hexGm.ruler.openDomain");
		// A Domain nobody rules yet is there to open, and the Holding still to grant to a first Knight.
		heldRulers = [{ domain: { uuid: "Actor.d1", name: "Ashford", system: { ruler: "" } }, knight: null }];
		const vacant = hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler;
		expect([vacant.domain.label, vacant.grant]).toEqual(["hexGm.ruler.openDomain", "hexGm.ruler.grant"]);
		heldRulers = [];
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler.domain.label).toBe("hexGm.ruler.makeDomain");
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler.grant).toBe("hexGm.ruler.grant");
		// A Holding not yet drawn as a Tile has nothing a Domain can name.
		heldRealm.holdings[0].id = null;
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler).toBeNull();
		heldRealm.holdings = [];
		expect(hexGmContext({ scene, hex, view, index: null, state: hexGmState() }).ruler).toBeNull();
	});

	it("chooses a Sanctum's Seer and grants a Holding from the hex shown", () => {
		HEX_GM_ACTIONS.chooseSeer({ scene, hex });
		expect(openSeerChooser).toHaveBeenCalledWith({ scene, hex });
		HEX_GM_ACTIONS.grantHolding({ scene, hex });
		expect(grantHolding).toHaveBeenCalledWith(scene, hex);
	});

	it("opens the Holding's Domain, once for two clicks", async () => {
		let made;
		openHoldingDomain.mockReturnValueOnce(new Promise((resolve) => { made = resolve; }));
		const at = { scene, hex, state: hexGmState() };
		const first = HEX_GM_ACTIONS.openDomain(at);
		await HEX_GM_ACTIONS.openDomain(at);
		made({});
		await first;
		expect(openHoldingDomain).toHaveBeenCalledTimes(1);
		expect(openHoldingDomain).toHaveBeenCalledWith(scene, hex);
	});

	it("hangs the Holding's Domain in the title bar, to open or to make, and only on a Holding's hex", () => {
		const hung = (domain) => {
			const part = { dataset: domain ? { domain } : {}, hasAttribute: () => true };
			return hexGmHeaderButtons({ querySelector: () => part }).map(({ action, label, tooltip }) => [action, label, tooltip]);
		};
		expect(hung("open").map(([action]) => action)).toEqual(["editHex", "openDomain", "hexJournal"]);
		expect(hung("open")[1]).toEqual(["openDomain", "domain.button", "hexGm.ruler.openDomainHint"]);
		expect(hung("make")[1]).toEqual(["openDomain", "hexGm.ruler.makeDomain", "hexGm.ruler.makeDomainHint"]);
		expect(hung(null).map(([action]) => action)).toEqual(["editHex", "hexJournal"]);
		// The part says which, from who rules the Holding: no ruler context, no Domain to open.
		expect(read("templates/apps/parts/hex-gm.hbs")).toContain('{{#with ruler}} data-domain="{{#if rulers.length}}open{{else}}make{{/if}}"{{/with}}>');
	});

	it("steps the Myth's Omens, rolls the Seer, and opens the Myth in the Toolkit", async () => {
		HEX_GM_ACTIONS.omenStep({ scene, hex }, { dataset: { step: "-1" } });
		expect(stepHexOmen).toHaveBeenCalledWith(scene, hex, "-1");
		await HEX_GM_ACTIONS.rollSeer({ scene, hex, state: hexGmState() });
		expect(rollHexSeer).toHaveBeenCalledWith(scene, hex);
		await HEX_GM_ACTIONS.mythInToolkit({ scene, hex }, { dataset: { myth: "2" } });
		expect(showMyth).toHaveBeenCalledWith(scene, 2);
	});
});

describe("Edit This Person", () => {
	const person = { id: "p1", page: PEOPLE_PAGE, name: "Aldith", person: true, traitCount: 1, entries: ["Manner: Curt", "The Wall"], when: null };
	const edit = () => HEX_GM_ACTIONS.editPerson({ scene, hex }, { dataset: { spark: "p1" } });

	beforeEach(() => {
		heldRecord = { note: "", sparks: [person] };
	});

	it("deletes them from a button beside Save, which Enter never presses, once the Referee is sure", async () => {
		let press;
		const button = { disabled: false, addEventListener: (_type, listener) => { press = listener; } };
		const dialog = { element: { querySelector: (selector) => (selector === 'button[data-action="deletePerson"]' ? button : null) }, close: vi.fn() };
		inputDialog.mockResolvedValue(null);
		await edit();
		const [{ buttons, render }] = inputDialog.mock.calls[0];
		expect(buttons).toEqual([expect.objectContaining({ action: "deletePerson", type: "button", label: "hexGm.editPerson.delete", class: "bastionland-dialog__delete" })]);
		render(null, dialog);

		// On a no the window stays as it was: Foundry, which would close it at the press, never hears of it.
		const event = { stopPropagation: vi.fn() };
		confirmDelete.mockResolvedValueOnce(false);
		await press(event);
		expect(event.stopPropagation).toHaveBeenCalled();
		expect(forgetHexSpark).not.toHaveBeenCalled();
		expect(dialog.close).not.toHaveBeenCalled();
		expect(button.disabled).toBe(false);

		await press(event);
		expect(forgetHexSpark).toHaveBeenCalledWith(scene, hex, "p1");
		expect(dialog.close).toHaveBeenCalledTimes(1);
		expect(editHexPerson).not.toHaveBeenCalled();
		// No box to tick for it as well.
		expect(read("templates/dialogs/hex-person-edit.hbs")).not.toContain("checkbox");
	});

	it("saves what was changed, and leaves them be when it's closed", async () => {
		inputDialog.mockResolvedValue({ name: "Aldith the Curt", "trait-0": "Kind", heard: "" });
		await edit();
		expect(editHexPerson).toHaveBeenCalledWith(scene, hex, "p1", expect.objectContaining({ name: "Aldith the Curt" }));
		editHexPerson.mockClear();
		inputDialog.mockResolvedValue(null);
		await edit();
		expect(editHexPerson).not.toHaveBeenCalled();
		expect(forgetHexSpark).not.toHaveBeenCalled();
	});
});

describe("Edit These Rolls", () => {
	const edit = () => HEX_GM_ACTIONS.editGo({ scene, hex }, { dataset: { sparks: "s1" } });

	beforeEach(() => {
		game.i18n = { lang: "en" };
		heldRecord = { note: "", sparks: [{ id: "s1", table: "Ground", prompt: "Mud", entries: ["Mud"], when: null }] };
	});

	it("asks before forgetting, and on a no keeps the roll as it was reworded", async () => {
		inputDialog.mockResolvedValue({ "prompt-s1": "Deep mud", "forget-s1": true });
		confirmDelete.mockResolvedValueOnce(false);
		await edit();
		expect(editHexSparks).toHaveBeenLastCalledWith(scene, hex, { prompts: { s1: "Deep mud" }, forget: [] });
		await edit();
		expect(editHexSparks).toHaveBeenLastCalledWith(scene, hex, { prompts: { s1: "Deep mud" }, forget: ["s1"] });
	});

	it("asks nothing where no roll is ticked", async () => {
		inputDialog.mockResolvedValue({ "prompt-s1": "Deep mud", "forget-s1": false });
		await edit();
		expect(confirmDelete).not.toHaveBeenCalled();
		expect(editHexSparks).toHaveBeenCalledWith(scene, hex, { prompts: { s1: "Deep mud" }, forget: [] });
	});
});

describe("Places, as a GM's one view of a hex", () => {
	const places = read("module/apps/TravelsPlaces.js");
	const detail = read("templates/apps/parts/travels-hex-detail.hbs");
	const card = read("templates/actor/gm-toolkit/hex-card.hbs");

	it("draws the GM's part under what the players know, for a hex they know or not", () => {
		expect(detail).toMatch(/\{\{\/if\}\}\s*\{\{#with gm\}\}\{\{> "bastionland\.hex-gm"\}\}\{\{\/with\}\}\s*\{\{\/if\}\}\s*<\/aside>/);
		expect(places).toContain("if (game.user.isGM) wireHexGmPart(detail, { scene, hex, state: this.hexGm });");
		// The Journal hangs in the title bar, hung again whenever the hex is drawn; Tell the players ends the line under the note that says they're behind.
		expect(places).toContain('hangHeaderButtons(this.element, "bastionland-places-header", game.user.isGM ? hexGmHeaderButtons(this.element) : []);');
		// No Ping beside them: the crosshair on a hex's row shows it on the map.
		expect(places).not.toContain("pingHex");
		expect(detail).not.toContain('data-action="showTravelsHex"');
		const template = read("templates/apps/parts/hex-gm.hbs");
		expect(template).not.toContain('data-action="hexJournal"');
		// With, while the Fog of War lies over the hex, the box that lifts it as the players are told.
		expect(template).toMatch(/\{\{text\}\}\{\{#if tell\}\} <button type="button" class="bastionland-hex-lore__told-tell" data-action="tellHex">\{\{tell\}\}<\/button>\{\{#if \.\.\/liftFog\}\} <label class="bastionland-hex-lore__told-lift"><input type="checkbox" name="tellLiftsFog">/);
		expect(template.match(/data-action="tellHex"/g)).toHaveLength(1);
	});

	it("is where the Toolkit's places open, one row each with nothing to edit in it", () => {
		expect(card).toContain('data-action="openHex"');
		expect(card).not.toMatch(/<textarea|data-action="(tellHex|rollHexSet|forgetSpark|hexJournal|landmarkOffer)"/);
	});
});

describe("the Fog of War in the Lay of the Land", () => {
	const part = () => hexGmContext({ scene, hex, view, index: null, state: hexGmState() });

	afterEach(() => {
		fog = null;
	});

	it("offers nothing while the Realm has no fog", () => {
		expect(part().fog).toBeNull();
		expect(part().told.liftFog).toBe(false);
	});

	it("offers to lift the fog, beside the visits and as the players are told, where it lies", () => {
		fog = { on: true, holdings: false, hexes: {} };
		expect(part().fog).toEqual({ fogged: true });
		expect(part().told.liftFog).toBe(true);
	});

	it("offers to let it back, and no box beside Tell the players, where it has been lifted", () => {
		fog = { on: true, holdings: false, hexes: { "3,4": { lifted: { by: "hand", at: 1 } } } };
		expect(part().fog).toEqual({ fogged: false });
		expect(part().told.liftFog).toBe(false);
	});

	it("tells the players with the fog lifted only where the box beside the button is ticked", async () => {
		const { tellPlayersAboutHex } = await import("../../module/actions/hex-lore.js");
		const pressed = (checked) => ({
			closest: (selector) => {
				if (selector === ".bastionland-travels-hex__gm") return { querySelector: () => ({ value: "A ford." }) };
				if (selector === "[data-told-say]") return { querySelector: () => (checked === null ? null : { checked }) };
				return null;
			}
		});
		HEX_GM_ACTIONS.tellHex({ scene, hex }, pressed(true));
		HEX_GM_ACTIONS.tellHex({ scene, hex }, pressed(false));
		HEX_GM_ACTIONS.tellHex({ scene, hex }, pressed(null));
		expect(tellPlayersAboutHex.mock.calls.map(([options]) => options.liftFog)).toEqual([true, false, false]);
		expect(tellPlayersAboutHex).toHaveBeenCalledWith({ scene, hex, note: "A ford.", liftFog: true });
	});

	it("lifts or lets back the fog with its own button", () => {
		HEX_GM_ACTIONS.toggleFog({ scene, hex });
		expect(toggleRealmFogAt).toHaveBeenCalledWith(scene, hex);
	});
});
