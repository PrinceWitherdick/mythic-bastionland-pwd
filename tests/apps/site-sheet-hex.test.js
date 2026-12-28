import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { emptySite, markPoint } from "../../module/rules/sites.js";
import { SYSTEM_ID } from "../../module/system-id.js";

// A new Site is deleted if its window closes on it blank. Choosing its hex folds that window away, where it can be
// closed with the map still waiting for a click.

vi.mock("../../module/apps/ask-hex.js", () => ({ askForHex: vi.fn() }));
vi.mock("../../module/apps/TravelsPlaces.js", () => ({ openHex: vi.fn() }));
vi.mock("../../module/actions/travels.js", () => ({ travelsRealmChoice: vi.fn(), viewAndShowHex: vi.fn() }));
vi.mock("../../module/actions/realm.js", () => ({ isRealmScene: (scene) => Boolean(scene?.realm), sceneGeometry: vi.fn() }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: vi.fn() }));
vi.mock("../../module/actions/site-hex.js", () => ({ setSiteHex: vi.fn(async () => {}), siteHex: vi.fn(), siteHexFlag: vi.fn(), siteHexWords: vi.fn() }));
vi.mock("../../module/actions/site-journals.js", () => ({ hasSiteJournal: vi.fn(), openSiteJournal: vi.fn() }));
vi.mock("../../module/actions/site-pictures.js", () => ({ announceSitePicture: vi.fn(), openSitePicture: vi.fn() }));
vi.mock("../../module/actions/choose-picture.js", () => ({ choosePicture: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/chat/hex-target.js", () => ({ hexTarget: vi.fn(), ringHexesOnHover: vi.fn() }));
vi.mock("../../module/sheets/header-menu.js", () => ({ HeaderMenuMixin: (Base) => Base }));
vi.mock("../../module/sheets/viewable.js", () => ({ ViewableMixin: (Base) => Base }));
vi.mock("../../module/apps/keep-draft.js", () => ({ KeepDraftMixin: (Base) => Base }));
vi.mock("../../module/apps/ui.js", () => ({
	addDirectoryButton: vi.fn(),
	confirmDelete: vi.fn(),
	confirmDialog: vi.fn(),
	pictureOf: vi.fn(),
	renderWhenIdle: vi.fn(),
	undoRedoKey: vi.fn()
}));

const { askForHex } = await import("../../module/apps/ask-hex.js");
const { setSiteHex } = await import("../../module/actions/site-hex.js");

const vale = { id: "vale", name: "The Vale", realm: true };
const hex = { col: 3, row: 4 };

let SiteSheet;
let journal;
let entry;
let sheet;
/** Answers the map's question. */
let answer;

const chooseHex = () => SiteSheet.DEFAULT_OPTIONS.actions.chooseHex.call(sheet);
/** Close the window, as Foundry does. */
const close = () => {
	sheet.rendered = false;
	sheet._onClose({});
};
/** Whatever a close set going has been done. */
const settled = () => new Promise((resolve) => { setTimeout(resolve); });

beforeAll(async () => {
	vi.stubGlobal("foundry", {
		applications: {
			api: {
				DocumentSheetV2: class {
					rendered = true;

					_onClose() {}
				},
				HandlebarsApplicationMixin: (Base) => Base
			}
		},
		utils: {}
	});
	vi.stubGlobal("Hooks", { on: vi.fn(), off: vi.fn() });
	vi.stubGlobal("canvas", { scene: vale });
	({ SiteSheet } = await import("../../module/apps/SiteSheet.js"));
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
	vi.clearAllMocks();
	journal = new Map();
	entry = {
		id: "site",
		name: "sites.defaultName",
		flags: { [SYSTEM_ID]: { site: emptySite() } },
		collection: journal,
		delete: vi.fn(async () => { journal.delete("site"); })
	};
	journal.set(entry.id, entry);
	vi.stubGlobal("game", { user: { isGM: true }, journal });
	sheet = new SiteSheet();
	sheet.document = entry;
	// As New Site opens it.
	sheet.discardIfBlank = true;
	askForHex.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
});

describe("a new Site while its hex is chosen", () => {
	it("is kept, and put in the hex, though its window was closed before the click", async () => {
		const choosing = chooseHex();
		close();
		await settled();
		expect(entry.delete).not.toHaveBeenCalled();
		answer(hex);
		await choosing;
		expect(setSiteHex).toHaveBeenCalledWith(entry, { scene: vale, hex });
		await settled();
		expect(entry.delete).not.toHaveBeenCalled();
	});

	it("is deleted where its window was closed and no hex was given", async () => {
		const choosing = chooseHex();
		close();
		answer(null);
		await choosing;
		await settled();
		expect(setSiteHex).not.toHaveBeenCalled();
		expect(entry.delete).toHaveBeenCalledOnce();
	});

	it("is deleted as ever on closing blank after they gave up, and kept once something is on it", async () => {
		const choosing = chooseHex();
		answer(null);
		await choosing;
		expect(sheet.discardIfBlank).toBe(true);
		entry.flags[SYSTEM_ID].site = markPoint(emptySite(), "centre", "treasure");
		close();
		await settled();
		expect(entry.delete).not.toHaveBeenCalled();
		sheet.discardIfBlank = true;
		entry.flags[SYSTEM_ID].site = emptySite();
		close();
		await settled();
		expect(entry.delete).toHaveBeenCalledOnce();
	});

	it("is kept on closing once it has been given a hex", async () => {
		const choosing = chooseHex();
		answer(hex);
		await choosing;
		close();
		await settled();
		expect(entry.delete).not.toHaveBeenCalled();
	});

	it("is written to no more where it was deleted from the sidebar meanwhile", async () => {
		const choosing = chooseHex();
		journal.delete("site");
		answer(hex);
		await choosing;
		expect(setSiteHex).not.toHaveBeenCalled();
	});
});

describe("a Site's map after a reload", () => {
	it("comes back in the mode it was in, with what was selected", () => {
		sheet.isEditable = true;
		expect(sheet.keptView).toEqual({ mode: "draw", selected: null });
		sheet.takeUpView({ mode: "reveal", selected: null });
		expect(sheet.keptView).toEqual({ mode: "reveal", selected: null });
		const selected = { type: "point", key: "centre" };
		sheet.takeUpView({ mode: "draw", selected });
		expect(sheet.keptView).toEqual({ mode: "draw", selected });
		// A mode there's no such thing as changes nothing.
		sheet.takeUpView({ mode: "gone" });
		expect(sheet.keptView).toEqual({ mode: "draw", selected: null });
	});

	it("keeps nothing for a player, who has only the map", () => {
		sheet.isEditable = false;
		expect(sheet.keptView).toBeNull();
	});
});
