import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addSitePicture, applySiteForm, emptySite, markPoint, showSitePicture } from "../../module/rules/sites.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (file) => readFileSync(join(root, file), "utf8");

vi.mock("../../module/chat/cards.js", () => ({
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: vi.fn(),
	postCard: vi.fn()
}));
vi.mock("../../module/apps/ui.js", () => ({ addDirectoryButton: vi.fn() }));
vi.mock("../../module/actions/folders.js", () => ({ JOURNAL_FOLDER_COLOR: "#000000", flaggedFolder: vi.fn() }));
const openArt = vi.fn((art) => art);
vi.mock("../../module/apps/ArtPopout.js", () => ({ openArt: (...args) => openArt(...args) }));

const { announceSitePicture, openSitePicture, playersCanOpenSite } = await import("../../module/actions/site-pictures.js");

// Invented paths, as a FilePicker would hand them over.
const gate = { id: "p1", src: "worlds/vale/gate.webp" };
const hoard = { id: "p2", src: "worlds/vale/hoard.webp" };

/** Which players can open the Site, by their id. */
let observers;
/** Who else is signed in. */
let others;
const emit = vi.fn();

/** A Site's entry, with the gate shown and captioned and the treasure's hoard still the Referee's own. */
function fakeEntry({ isOwner = true } = {}) {
	let site = markPoint(emptySite(), "centre", "treasure");
	site = addSitePicture(addSitePicture(site, null, gate), "centre", hoard);
	site = showSitePicture(applySiteForm(site, { captions: { p1: "The gate" } }), "p1", true);
	return {
		id: "site1",
		name: "The Barrow of Kings",
		isOwner,
		flags: { [SYSTEM_ID]: { site } },
		testUserPermission: (user) => observers.has(user.id)
	};
}

beforeEach(() => {
	observers = new Set(["ann", "bo"]);
	others = [{ id: "ann", active: true, isSelf: false, isGM: false }];
	const users = () => [{ id: "gm", active: true, isSelf: true, isGM: true }, ...others, { id: "bo", active: false, isSelf: false, isGM: false }];
	globalThis.game = {
		user: { id: "gm", isGM: true },
		users: { some: (test) => users().some(test), filter: (test) => users().filter(test) },
		socket: { emit }
	};
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.ui;
	vi.clearAllMocks();
});

describe("showing the players a picture of a Site", () => {
	it("opens it on their screens under the Site's name, where they can all open the Site", () => {
		const entry = fakeEntry();
		expect(playersCanOpenSite(entry)).toBe(true);
		announceSitePicture(entry, { src: gate.src, caption: "The gate" });
		expect(emit).toHaveBeenCalledWith("shareImage", { image: gate.src, title: "The Barrow of Kings", caption: "The gate", showTitle: true });
		expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringMatching(/^sitePictures\.shown /));
	});

	it("keeps the Site's name to the Referee while any player can't open it, and says they can't look again yet", () => {
		// One who isn't signed in counts: the picture waits for them as well.
		observers.delete("bo");
		const entry = fakeEntry();
		expect(playersCanOpenSite(entry)).toBe(false);
		announceSitePicture(entry, { src: gate.src });
		expect(emit).toHaveBeenCalledWith("shareImage", { image: gate.src, title: "sitePictures.untitled", caption: "", showTitle: true });
		expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringMatching(/^sitePictures\.shownNotShared /));
	});

	it("sends nothing with no one else signed in, and says where the picture waits", () => {
		others = [];
		announceSitePicture(fakeEntry(), { src: gate.src });
		expect(ui.notifications.info).toHaveBeenLastCalledWith(expect.stringMatching(/^sitePictures\.keptForLater /));
		observers.clear();
		announceSitePicture(fakeEntry(), { src: gate.src });
		expect(ui.notifications.info).toHaveBeenLastCalledWith(expect.stringMatching(/^sitePictures\.keptNotShared /));
		expect(emit).not.toHaveBeenCalled();
	});
});

describe("opening a picture of a Site larger", () => {
	it("opens any of them for whoever may change the Site, with their own way of showing it", async () => {
		const share = vi.fn();
		const art = await openSitePicture(fakeEntry(), "p2", { share });
		expect(art).toMatchObject({ key: "site1-p2", src: hoard.src, title: "The Barrow of Kings", caption: "" });
		art.share();
		expect(share).toHaveBeenCalled();
		expect(await openSitePicture(fakeEntry(), "nobody")).toBeNull();
	});

	it("opens only what they were shown for a player, with no way of showing it", async () => {
		const entry = fakeEntry({ isOwner: false });
		expect(await openSitePicture(entry, "p2", { share: vi.fn() })).toBeNull();
		const art = await openSitePicture(entry, "p1", { share: vi.fn() });
		expect(art).toMatchObject({ key: "site1-p1", src: gate.src, caption: "The gate", share: null });
	});
});

describe("the Site's window", () => {
	const sheet = read("module/apps/SiteSheet.js");
	const key = read("templates/apps/site-key.hbs");
	const map = read("templates/apps/site-map.hbs");
	const tiles = read("templates/apps/parts/picture-tiles.hbs");
	const shown = read("templates/apps/parts/shown-pictures.hbs");

	it("has an action for every button its templates draw", () => {
		const actions = new Set([...sheet.matchAll(/^\t\t\t(\w+): SiteSheet\.#on\w+,?$/gm)].map(([, action]) => action));
		for (const action of ["addPicture", "openPicture", "showPicture", "hidePicture", "removePicture"]) expect(actions, action).toContain(action);
		const drawn = [key, map, tiles, shown, read("templates/apps/site-toolbar.hbs")].flatMap((template) => [...template.matchAll(/data-action="([^"{]+)"/g)].map(([, action]) => action));
		for (const action of drawn) expect(actions, action).toContain(action);
	});

	it("names the Site's hex under its own name, and keeps it out of the form and of Undo", () => {
		expect(key.indexOf("bastionland.siteHex.label")).toBeGreaterThan(key.indexOf('name="name"'));
		expect(key.indexOf("bastionland.siteHex.label")).toBeLessThan(key.indexOf('name="notes"'));
		const hex = key.slice(key.indexOf("{{#with place}}"), key.indexOf("{{/with}}"));
		expect(hex).not.toMatch(/ name="/);
		for (const action of ["#onChooseHex", "#onLeaveHex"]) {
			const body = sheet.slice(sheet.lastIndexOf(`${action}() {`), sheet.indexOf("\n\t}\n", sheet.lastIndexOf(`${action}() {`)));
			expect(body, action).toContain("setSiteHex(this.document");
			expect(body, action).not.toContain("#write(");
		}
	});

	it("keeps the Referee's pictures under the Site's notes and under each point's words, each captioned by its id", () => {
		expect(key.indexOf("bastionland.pictures.heading")).toBeGreaterThan(key.indexOf('name="notes"'));
		expect(key.indexOf("bastionland.pictures.heading")).toBeLessThan(key.indexOf("bastionland.sites.entrances.heading"));
		expect(tiles).toMatch(/<li class="bastionland-hex-pictures__tile bastionland-reveal-host" data-picture="\{\{id\}\}">/);
		expect(tiles).toMatch(/name="captions\.\{\{id\}\}" value="\{\{caption\}\}" maxlength="\{\{\.\.\/maxCaption\}\}"/);
		// One for the Site, and one under each point's own words.
		expect(key.match(/\{\{> "bastionland\.picture-tiles" pictures /g)).toHaveLength(2);
		expect(key).toMatch(/<textarea name="\{\{name\}\}" rows="2" placeholder="\{\{placeholder\}\}" aria-label="\{\{fieldLabel\}\}">\{\{text\}\}<\/textarea>\s*\{\{> "bastionland\.picture-tiles" pictures /);
		expect(key).toMatch(/data-action="addPicture" data-point="\{\{key\}\}"/);
	});

	it("draws each picture with its own words and where the players look again, and nothing where there are none", () => {
		const H = Handlebars.create();
		H.registerHelper("localize", (name) => name);
		H.registerPartial("tiles", tiles);
		const draw = H.compile('{{> tiles pictures listClass="own" showHint="show.hint" removeHint="remove.hint"}}');
		const html = draw({ pictures: { maxCaption: 120, list: [{ id: "p1", src: "a.webp", caption: "The gate", shown: false }, { id: "p2", src: "b.webp", caption: "", shown: true }] } });
		expect(html).toContain('<ul class="bastionland-hex-pictures own">');
		expect(html).toContain('name="captions.p1" value="The gate" maxlength="120"');
		expect(html.match(/data-action="removePicture"[^>]*data-tooltip="remove\.hint"/g)).toHaveLength(2);
		expect(html.match(/data-action="showPicture" data-tooltip="show\.hint"/g)).toHaveLength(1);
		expect(html.match(/data-action="hidePicture"/g)).toHaveLength(1);
		expect(draw({ pictures: { maxCaption: 120, list: [] } }).trim()).toBe("");
	});

	it("gives players only what they were shown, to open larger and nothing more", () => {
		expect(map).toMatch(/\{\{#if pictures\.length\}\}\s*<section class="bastionland-site__shown">/);
		expect(map).toContain('{{> "bastionland.shown-pictures" pictures=pictures}}');
		for (const template of [map, shown]) {
			expect(template).not.toMatch(/data-action="(show|hide|remove|add)Picture"/);
			expect(template).not.toMatch(/name="captions/);
		}
		// Foundry disables every control for someone who can't change the Site: these stay live.
		expect(shown).toMatch(/data-action="openPicture" data-viewable /);
		expect(sheet).toMatch(/class SiteSheet extends ViewableMixin\(/);
		expect(sheet).toContain("pictures: shownSitePictures(site),");
	});

	it("shows a picture only once its write has landed", () => {
		expect(sheet).toMatch(/await this\.#write\(\(site\) => showSitePicture\(site, id, true\)\);\s*const picture = findSitePicture\(readSite\(this\.document\), id\);[\s\S]{0,120}if \(picture\?\.shown\) announceSitePicture\(this\.document, picture\);/);
	});
});
