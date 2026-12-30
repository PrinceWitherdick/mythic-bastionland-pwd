import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SaveAsTypedMixin, saveAsTyped } from "../../module/apps/save-as-typed.js";
import { AUTOSAVE_LONGEST, AUTOSAVE_REST } from "../../module/sheets/writing.js";
import { root } from "../repo-files.js";

const source = (path) => readFileSync(join(root, path), "utf8");

/** Each page with a box of plain text that saves as it's left, and the window that draws it. */
const PAGES = {
	"actor/gm-toolkit/myths.hbs": "module/sheets/GmToolkitSheet.js",
	"actor/gm-toolkit/time.hbs": "module/sheets/GmToolkitSheet.js",
	"apps/own-knight.hbs": "module/apps/OwnEntrySheet.js",
	"apps/own-myth.hbs": "module/apps/OwnEntrySheet.js",
	"apps/parts/hex-gm.hbs": "module/apps/TravelsPlaces.js",
	"apps/parts/travels-hex-detail.hbs": "module/apps/TravelsPlaces.js",
	"apps/site-key.hbs": "module/apps/SiteSheet.js"
};

/** Pages that keep each letter as it's typed, and save by a button. A dialog's boxes are saved by its button too. */
const KEPT_AS_TYPED = ["apps/session-end.hbs"];

let heard;
let focused;
let page;
let typed;
/** The boxes drawn in the window. */
let drawn;

/** A window, as far as its boxes deal with it: what it listens for, its boxes, and the one the cursor is in. */
function makeWindow() {
	const listeners = { input: [], change: [] };
	return {
		addEventListener: (type, listener) => listeners[type].push(listener),
		querySelector: (selector) => (selector.endsWith(":focus") ? focused : null),
		querySelectorAll: () => drawn,
		say: (type, target) => listeners[type].forEach((listener) => listener({ type, target }))
	};
}

/** A box of plain text. Told it changed, it tells its window, which saves what it holds then. */
function makeBox(value = "", { readOnly = false, localName = "textarea", name } = {}) {
	return {
		name,
		value,
		defaultValue: value,
		isConnected: true,
		matches: () => localName === "textarea" && !readOnly,
		dispatchEvent(event) {
			expect(event.type).toBe("change");
			expect(event.bubbles).toBe(true);
			page.say("change", this);
			heard.push(this.value);
		}
	};
}

/** Type in a box, as the browser says it. */
function type(box, text) {
	box.value = text;
	focused = box;
	page.say("input", box);
}

/** Leave a box, as the browser says it of one that changed. */
function leave(box) {
	focused = null;
	page.say("change", box);
	heard.push(box.value);
}

beforeEach(() => {
	vi.useFakeTimers();
	heard = [];
	focused = null;
	drawn = [];
	page = makeWindow();
	typed = saveAsTyped(page);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("a box of plain text", () => {
	it("is saved once the typing rests, with the cursor still in it", () => {
		const box = makeBox();
		type(box, "A");
		vi.advanceTimersByTime(AUTOSAVE_REST - 1);
		type(box, "A tale");
		vi.advanceTimersByTime(AUTOSAVE_REST - 1);
		expect(heard).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(heard).toEqual(["A tale"]);
	});

	it("is saved before long by someone who never rests", () => {
		const box = makeBox();
		for (let wrote = 0; wrote <= AUTOSAVE_LONGEST; wrote += 1000) {
			type(box, `${wrote}`);
			vi.advanceTimersByTime(1000);
		}
		expect(heard).toHaveLength(1);
	});

	it("is saved as its window closes on the cursor", () => {
		const box = makeBox();
		type(box, "A tale");
		typed.finish();
		expect(heard).toEqual(["A tale"]);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(heard).toHaveLength(1);
	});

	it("isn't saved again as it closes, nor as the typing rests, once the browser said it was left", () => {
		const box = makeBox();
		type(box, "A tale");
		leave(box);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		focused = box;
		typed.finish();
		expect(heard).toEqual(["A tale"]);
	});

	it("is saved again once more is typed after a rest", () => {
		const box = makeBox();
		type(box, "A tale");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		type(box, "A tale told");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		expect(heard).toEqual(["A tale", "A tale told"]);
	});

	it("isn't saved when what's typed is put back as it was", () => {
		const box = makeBox("Saved");
		type(box, "Saved!");
		type(box, "Saved");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		typed.finish();
		expect(heard).toEqual([]);
	});

	it("is saved from the box drawn in its place, when the window was drawn again under the cursor", () => {
		const box = makeBox();
		type(box, "A tale");
		box.isConnected = false;
		// What was typed is put back in the new box (keep-draft.js), over what it was drawn with.
		focused = Object.assign(makeBox(""), { value: "A tale" });
		vi.advanceTimersByTime(AUTOSAVE_REST);
		expect(heard).toEqual(["A tale"]);
	});

	it("is saved from the box drawn in its place though the cursor has left that one", () => {
		const box = makeBox("", { name: "verse" });
		type(box, "A tale");
		box.isConnected = false;
		// The browser calls nothing a change that was put in a box rather than typed there, as it's left.
		drawn = [makeBox("", { name: "omens" }), Object.assign(makeBox("", { name: "verse" }), { value: "A tale" })];
		focused = null;
		vi.advanceTimersByTime(AUTOSAVE_REST);
		expect(heard).toEqual(["A tale"]);
	});

	it("isn't saved from a box of the same name drawn for something else, which holds what it was drawn with", () => {
		const box = makeBox("", { name: "notes" });
		type(box, "A tale");
		box.isConnected = false;
		drawn = [makeBox("Another hex", { name: "notes" })];
		focused = null;
		vi.advanceTimersByTime(AUTOSAVE_REST);
		typed.finish();
		expect(heard).toEqual([]);
	});

	it("is in use while the cursor is in it, once it's been typed in", () => {
		const box = makeBox();
		focused = box;
		expect(typed.inUse()).toBeNull();
		type(box, "A tale");
		expect(typed.inUse()).toBe(box);
		vi.advanceTimersByTime(AUTOSAVE_REST);
		expect(typed.inUse()).toBe(box);
		focused = makeBox();
		expect(typed.inUse()).toBeNull();
	});

	it("is left alone when nobody may write in it, and when it's a one-line field", () => {
		type(makeBox("", { readOnly: true }), "A tale");
		type(makeBox("", { localName: "input" }), "Al");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		typed.finish();
		expect(heard).toEqual([]);
	});
});

describe("a sheet drawn again by each save of its document", () => {
	/** What Foundry hands a sheet's render after a change to its document. */
	const SAVED = { renderContext: "updateJournalEntry", renderData: { flags: {} } };
	let sheet;
	let box;

	beforeEach(() => {
		vi.stubGlobal("game", { user: { id: "me" } });
		// Where a waiting redraw looks for the cursor.
		vi.stubGlobal("document", { activeElement: null });
		class Base {
			element = page = makeWindow();
			rendered = true;
			document = { documentName: "JournalEntry", _stats: { lastModifiedBy: "me" } };
			parts = { toolbar: { contains: () => false }, key: { contains: (element) => element === box } };
			draws = [];
			_attachFrameListeners() {}
			_canRender() {}
			render(options = {}) {
				if (this._canRender(options) !== false) this.draws.push(options);
			}
		}
		sheet = new (SaveAsTypedMixin(Base))();
		sheet._attachFrameListeners();
		box = makeBox();
		type(box, "A tale");
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("draws the part a box was typed in only once it's left, and the rest at once", () => {
		globalThis.document.activeElement = box;
		sheet.render({ ...SAVED });
		expect(sheet.draws).toEqual([{ ...SAVED, parts: ["toolbar"] }]);
		// The cursor is still in it: the box keeps its height, its undo and the letter being composed.
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.draws).toHaveLength(1);
		focused = null;
		globalThis.document.activeElement = null;
		vi.advanceTimersByTime(1000);
		expect(sheet.draws).toEqual([{ ...SAVED, parts: ["toolbar"] }, { parts: ["key"] }]);
	});

	it("draws at once for someone else's change, a redraw asked for by force, and one of another part", () => {
		sheet.document._stats.lastModifiedBy = "you";
		sheet.render({ ...SAVED });
		sheet.document._stats.lastModifiedBy = "me";
		sheet.render({ ...SAVED, force: true });
		sheet.render({ ...SAVED, parts: ["toolbar"] });
		sheet.render({ parts: ["key"] });
		expect(sheet.draws).toHaveLength(4);
	});

	it("draws at once when no box is in use, or the cursor is in one never typed in", () => {
		focused = makeBox();
		sheet.render({ ...SAVED });
		focused = null;
		sheet.render({ ...SAVED });
		expect(sheet.draws).toEqual([SAVED, SAVED]);
	});

	it("draws at once in a window with no document of its own", () => {
		delete sheet.document;
		sheet.render({ ...SAVED });
		expect(sheet.draws).toEqual([SAVED]);
	});
});

describe("a window whose boxes save as they're typed in", () => {
	it("listens once on its frame, and tells of the box in use before it closes", async () => {
		const order = [];
		class Base {
			element = page = makeWindow();
			_attachFrameListeners() {
				order.push("frame");
			}
			async _preClose() {
				order.push(`closing with ${heard.length} heard`);
			}
		}
		const app = new (SaveAsTypedMixin(Base))();
		app._attachFrameListeners();
		type(makeBox(), "A tale");
		await app._preClose({});
		expect(heard).toEqual(["A tale"]);
		expect(order).toEqual(["frame", "closing with 1 heard"]);
	});

	it("is each window with a box of plain text that saves as it's left", () => {
		expect(source("module/apps/TravelsPlaces.js")).toContain("class TravelsPlaces extends SaveAsTypedMixin(");
		expect(source("module/apps/SiteSheet.js")).toContain("SaveAsTypedMixin(KeepDraftMixin(");
		expect(source("module/apps/OwnEntrySheet.js")).toContain("SaveAsTypedMixin(KeepDraftMixin(");
		expect(source("module/sheets/GmToolkitSheet.js")).toContain("SaveAsTypedMixin(WritingMixin(");
	});

	it("is the window of every page with a box of plain text, so a new page's is thought of", () => {
		const pages = readdirSync(join(root, "templates"), { recursive: true })
			.map((file) => file.replaceAll("\\", "/"))
			.filter((file) => file.endsWith(".hbs") && !file.startsWith("dialogs/") && source(`templates/${file}`).includes("<textarea"));
		expect(pages.sort()).toEqual([...Object.keys(PAGES), ...KEPT_AS_TYPED].sort());
		for (const window of new Set(Object.values(PAGES))) expect(source(window), window).toContain("SaveAsTypedMixin(");
	});
});
