import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { emptySite, markPoint, revealPoint } from "../../module/rules/sites.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry({ cols: 8, rows: 8 });
const PATH = `flags.${SYSTEM_ID}.siteHex`;

/** What the window that asks is answered with. */
let answer;
vi.mock("../../module/apps/ui.js", () => ({ addDirectoryButton: vi.fn(), inputDialog: vi.fn(async () => answer) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key}:${Object.values(data).join("|")}` : key) }));
vi.mock("../../module/compat.js", async (original) => ({ ...(await original()), deletionUpdate: (path) => ({ [path]: "<gone>" }) }));
vi.mock("../../module/actions/folders.js", () => ({ JOURNAL_FOLDER_COLOR: "#000000", flaggedFolder: vi.fn(async () => ({ id: "folder" })) }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: (hex) => `Column ${hex.col}, Row ${hex.row}` }));
vi.mock("../../module/actions/realm.js", () => ({ isRealmScene: (scene) => Boolean(scene?.realm), sceneGeometry: () => g }));

const { inputDialog } = await import("../../module/apps/ui.js");
const { anySites, chooseSitesHere, setSiteHex, siteChangeShows, siteHex, siteHexWords, sitesInHex, sitesOpenToMe } = await import("../../module/actions/site-hex.js");
const { newSite, siteFoundWords } = await import("../../module/actions/sites.js");

const vale = { id: "vale", name: "The Vale", realm: true };
const moor = { id: "moor", name: "The Moor", realm: true };
const tavern = { id: "tavern", name: "A Tavern" };
const at = { col: 3, row: 4 };

let shared;
let journal;
const updateDocuments = vi.fn(async () => []);
const create = vi.fn(async (data) => ({ ...data, id: "made", sheet: { render: vi.fn() } }));

/** A Site's entry, in a hex of a Realm where one is given. */
const site = (id, name, link = null) => ({
	id,
	uuid: `JournalEntry.${id}`,
	name,
	flags: { [SYSTEM_ID]: { site: emptySite(), ...(link ? { siteHex: link } : {}) } },
	testUserPermission: () => shared.has(id),
	update: vi.fn(async () => {})
});

beforeEach(() => {
	vi.clearAllMocks();
	answer = null;
	shared = new Set();
	const entries = [
		site("tomb", "The Tomb", { scene: "vale", hex: "3,4" }),
		site("chapel", "A Chapel", { scene: "vale", hex: "3,4" }),
		site("wood", "The Wood", { scene: "moor", hex: "3,4" }),
		site("cave", "The Cave"),
		{ id: "notes", name: "Session notes", flags: {} }
	];
	journal = Object.assign(entries, { get: (id) => entries.find((entry) => entry.id === id), has: (id) => entries.some((entry) => entry.id === id) });
	globalThis.game = {
		user: { isGM: true },
		i18n: { lang: "en" },
		journal,
		scenes: new Map([vale, moor, tavern].map((scene) => [scene.id, scene]))
	};
	globalThis.foundry = { utils: { getDocumentClass: () => ({ updateDocuments, create }) } };
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.foundry;
});

describe("the hex a Site is in", () => {
	it("is read off its entry, and is none where the Site has none", () => {
		expect(siteHex(journal.get("tomb"))).toEqual({ scene: vale, hex: at });
		expect(siteHex(journal.get("cave"))).toBeNull();
	});

	it("is none once its Realm is deleted, is no Realm, or has no such hex", () => {
		expect(siteHex(site("a", "A", { scene: "gone", hex: "3,4" }))).toBeNull();
		expect(siteHex(site("a", "A", { scene: "tavern", hex: "3,4" }))).toBeNull();
		expect(siteHex(site("a", "A", { scene: "vale", hex: "9,4" }))).toBeNull();
		expect(siteHex(site("a", "A", { scene: "vale", hex: "" }))).toBeNull();
	});

	it("is named with its Realm only when another is being looked at", () => {
		expect(siteHexWords({ scene: vale, hex: at }, vale)).toBe("Column 3, Row 4");
		expect(siteHexWords({ scene: vale, hex: at }, moor)).toBe("siteHex.inRealm:Column 3, Row 4|The Vale");
		expect(siteHexWords({ scene: vale, hex: at })).toContain("The Vale");
	});

	it("is written beside the Site, and taken off without touching the Site", async () => {
		const cave = journal.get("cave");
		await setSiteHex(cave, { scene: moor, hex: { col: 1, row: 2 } });
		expect(cave.update).toHaveBeenCalledWith({ [PATH]: { scene: "moor", hex: "1,2" } });
		await setSiteHex(cave, null);
		expect(cave.update).toHaveBeenLastCalledWith({ [PATH]: "<gone>" });
	});

	it("is a GM's to say, and only of a Site", async () => {
		await setSiteHex(journal.get("notes"), { scene: vale, hex: at });
		game.user.isGM = false;
		await setSiteHex(journal.get("cave"), { scene: vale, hex: at });
		expect(journal.get("cave").update).not.toHaveBeenCalled();
		expect(await chooseSitesHere(vale, at)).toBe(false);
		expect(inputDialog).not.toHaveBeenCalled();
	});
});

describe("the Sites in a hex", () => {
	it("are listed by name, from that Realm's hex alone", () => {
		expect(sitesInHex(vale, at).map(({ id }) => id)).toEqual(["chapel", "tomb"]);
		expect(sitesInHex(vale, { col: 1, row: 1 })).toEqual([]);
		expect(sitesInHex(moor, at).map(({ id }) => id)).toEqual(["wood"]);
		expect(anySites()).toBe(true);
	});

	it("are a player's only once shared, told by name and nothing else", () => {
		game.user.isGM = false;
		expect(sitesOpenToMe(vale, at)).toEqual([]);
		shared.add("tomb");
		expect(sitesOpenToMe(vale, at)).toEqual([{ uuid: "JournalEntry.tomb", name: "The Tomb" }]);
	});

	it("can have a new one drawn in them, and New Site elsewhere is in none", async () => {
		await newSite({ scene: vale, hex: at });
		expect(create.mock.calls[0][0].flags[SYSTEM_ID]).toEqual({ site: emptySite(), siteHex: { scene: "vale", hex: "3,4" } });
		await newSite();
		expect(create.mock.calls[1][0].flags[SYSTEM_ID]).toEqual({ site: emptySite() });
	});

	it("say how many of their points are found, to the Referee", () => {
		expect(siteFoundWords(emptySite())).toBe("gmToolkit.places.siteEmpty");
		const drawn = markPoint(markPoint(emptySite(), "centre", "danger"), "top", "feature");
		expect(siteFoundWords(revealPoint(drawn, "centre", true))).toBe("gmToolkit.places.siteFound:1|2");
	});
});

describe("whether a change to a Site shows on the page of a hex", () => {
	const flags = (data) => ({ flags: { [SYSTEM_ID]: data } });
	const shows = (id, changes) => siteChangeShows(journal.get(id), changes, "vale", "3,4");

	it("is so for one in that hex renamed, shared or, to the Referee, explored", () => {
		expect(shows("tomb", { name: "The Old Tomb" })).toBe(true);
		expect(shows("tomb", { ownership: { default: 2 } })).toBe(true);
		expect(shows("tomb", flags({ site: { points: { centre: { found: true } } } }))).toBe(true);
		game.user.isGM = false;
		expect(shows("tomb", flags({ site: { points: { centre: { found: true } } } }))).toBe(false);
	});

	it("isn't so for the rest of what's written on it, nor for a Site anywhere else", () => {
		expect(shows("tomb", flags({ site: { notes: "Wet." } }))).toBe(false);
		expect(shows("wood", { name: "The Dark Wood" })).toBe(false);
		expect(shows("cave", { name: "The Deep Cave" })).toBe(false);
	});

	it("is always so for one moved, whose last hex isn't told", () => {
		expect(shows("wood", flags({ siteHex: { scene: "moor", hex: "3,4" } }))).toBe(true);
		expect(shows("cave", flags({ "-=siteHex": null }))).toBe(true);
	});
});

describe("choosing which Sites are in a hex", () => {
	it("ticks those here, and says where each of the others is", async () => {
		await chooseSitesHere(vale, at);
		expect(inputDialog.mock.calls[0][0].context.sites.map(({ id, checked, detail }) => ({ id, checked, detail }))).toEqual([
			{ id: "chapel", checked: true, detail: "" },
			{ id: "cave", checked: false, detail: "" },
			{ id: "tomb", checked: true, detail: "" },
			{ id: "wood", checked: false, detail: "siteHex.choose.at:siteHex.inRealm:Column 3, Row 4|The Moor" }
		]);
		// Closed with no answer, nothing moves.
		expect(updateDocuments).not.toHaveBeenCalled();
	});

	it("moves only the Sites whose tick changed, in one write", async () => {
		answer = { "site-chapel": true, "site-tomb": false, "site-wood": true, "site-cave": false };
		expect(await chooseSitesHere(vale, at)).toBe(true);
		expect(updateDocuments).toHaveBeenCalledTimes(1);
		expect(updateDocuments).toHaveBeenCalledWith([
			{ _id: "tomb", [PATH]: "<gone>" },
			{ _id: "wood", [PATH]: { scene: "vale", hex: "3,4" } }
		]);
	});

	it("writes nothing where no tick changed", async () => {
		answer = { "site-chapel": true, "site-tomb": true };
		expect(await chooseSitesHere(vale, at)).toBe(false);
		expect(updateDocuments).not.toHaveBeenCalled();
	});
});
