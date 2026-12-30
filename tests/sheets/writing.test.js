import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_LONGEST, AUTOSAVE_REST, WritingMixin, onlyWriting } from "../../module/sheets/writing.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const flatten = (object, path = "") => Object.entries(object).reduce((flat, [key, value]) => {
	const at = path ? `${path}.${key}` : key;
	return value && typeof value === "object" && !Array.isArray(value) ? { ...flat, ...flatten(value, at) } : { ...flat, [at]: value };
}, {});

/** What Foundry hands a sheet's render after an update. */
const updated = (renderData) => ({ renderContext: "updateActor", renderData: { _id: "k", _stats: { modifiedTime: 1 }, ...renderData } });
const NOTES = updated({ system: { notes: "<p>Hi</p>" } });
const HURT = updated({ system: { virtues: { vig: { value: 4 } } } });

/** Marks a save as the writer's own, so a time advance under way doesn't take it for its. */
const BY_HAND = { [SYSTEM_ID]: { byHand: true } };

let page;
let sheet;
let editor;

/**
 * Foundry's prose-mirror, as far as a sheet deals with it: it says it opened, and shut, that it changed if it
 * differs from how it opened, then that it closed. `view` is its HTML view, which v13's leaves out of its value.
 */
function openEditor(name, kept) {
	let active = true;
	const made = {
		name,
		value: kept,
		view: null,
		localName: "prose-mirror",
		ownerDocument: page,
		querySelector(selector) {
			return selector.includes("code-mirror") ? this.view : { click: () => Object.assign(this, { value: this.view.value, view: null }) };
		},
		matches: (selector) => selector === "prose-mirror",
		closest(selector) {
			return selector.startsWith("prose-mirror") ? this : null;
		},
		contains: (element) => element === "words",
		get isOpen() {
			return active;
		},
		set open(_open) {
			active = false;
			if (this.value !== kept) sheet._onChangeForm({}, { type: "change", target: this });
			this.view = null;
			sheet.hear("close", { target: this });
		}
	};
	sheet.hear("open", { target: made });
	return made;
}

beforeEach(() => {
	vi.useFakeTimers();
	page = { activeElement: "words", querySelector: () => null };
	globalThis.foundry = { utils: { flattenObject: flatten, getProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object) } };
	globalThis.ProseMirror = { Plugin: class { constructor(spec) { this.spec = spec; } } };
	globalThis.game = { user: { id: "me" } };
	globalThis.ui = { notifications: { error: vi.fn() } };

	class DocumentSheetV2 {
		tabGroups = { primary: "chronicle" };
		isEditable = true;
		drawn = [];
		submitted = [];
		heard = {};
		document = { id: "k", system: { notes: "" }, update: vi.fn(async () => {}) };
		element = {
			querySelectorAll: () => (editor?.isOpen ? [editor] : []),
			addEventListener: (type, listener) => (this.heard[type] = listener)
		};

		hear(type, event) {
			this.heard[type]?.(event);
		}

		_attachFrameListeners() {}
		_canRender() {}
		async _onRender() {}
		async _preClose() {}
		async render(options) {
			if (this._canRender(options) === false) return;
			this.drawn.push(options);
			await this._onRender({}, options);
		}

		changeTab(tab, group) {
			this.tabGroups[group] = tab;
		}

		_onChangeForm(_config, event) {
			this.submitted.push(this._processFormData(event, {}, { object: { "system.gold": 3, "system.vig": 12 } }));
		}

		_processFormData(_event, _form, formData) {
			return formData.object;
		}
	}

	sheet = new (WritingMixin(DocumentSheetV2))();
	sheet._attachFrameListeners();
	editor = openEditor("system.notes", "");
});

afterEach(() => {
	vi.useRealTimers();
	for (const name of ["foundry", "ProseMirror", "game", "ui"]) delete globalThis[name];
});

/** Write in the editor, as its plugin hears it. */
function write(text) {
	const event = { plugins: {} };
	sheet.hear("plugins", event);
	editor.value = text;
	event.plugins.bastionlandAutosave.spec.view().update({ state: { doc: { eq: () => false } } }, { doc: {} });
}

describe("rich text on a sheet", () => {
	it("is saved once the pen rests, with the editor left open", () => {
		write("<p>H</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST - 1);
		write("<p>Hi</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST - 1);
		expect(sheet.document.update).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
		expect(editor.isOpen).toBe(true);
	});

	it("is saved before long by someone who never rests", () => {
		for (let wrote = 0; wrote <= AUTOSAVE_LONGEST; wrote += 1000) {
			write(`<p>${wrote}</p>`);
			vi.advanceTimersByTime(1000);
		}
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
	});

	it("is saved as its page is turned, and as the sheet is closed", async () => {
		editor.value = "<p>Hi</p>";
		sheet.changeTab("knight", "primary");
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
		expect(editor.isOpen).toBe(false);

		editor = openEditor("system.notes", "");
		editor.value = "<p>Ho</p>";
		await sheet._preClose({});
		expect(sheet.document.update).toHaveBeenLastCalledWith({ "system.notes": "<p>Ho</p>" }, BY_HAND);
	});

	it("is saved as it was before when that's put back after an autosave, once the autosave has landed", async () => {
		let land;
		sheet.document.update.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
		write("<p>Hi</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		write("");
		editor.open = false;
		// Foundry would drop it as changing nothing while the document still holds the old text.
		await vi.advanceTimersByTimeAsync(0);
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
		land();
		await vi.advanceTimersByTimeAsync(0);
		expect(sheet.document.update.mock.calls.map(([changes]) => changes)).toEqual([{ "system.notes": "<p>Hi</p>" }, { "system.notes": "" }]);
	});

	it("is saved again as it's left when the autosave failed", async () => {
		sheet.document.update.mockRejectedValueOnce(new Error("no"));
		write("<p>Hi</p>");
		await vi.advanceTimersByTimeAsync(AUTOSAVE_REST);
		expect(ui.notifications.error).toHaveBeenCalledTimes(1);
		editor.open = false;
		expect(sheet.document.update).toHaveBeenCalledTimes(2);
	});

	it("is saved from the editor's HTML view, which v13 leaves out of its value and throws away", async () => {
		editor.view = { value: "<p>Hi</p>" };
		sheet.hear("input", { target: { closest: () => editor.view } });
		await vi.advanceTimersByTimeAsync(AUTOSAVE_REST);
		expect(sheet.document.update).toHaveBeenLastCalledWith({ "system.notes": "<p>Hi</p>" }, BY_HAND);
		editor.view.value = "<p>Ho</p>";
		sheet.changeTab("knight", "primary");
		await vi.advanceTimersByTimeAsync(0);
		expect(sheet.document.update).toHaveBeenLastCalledWith({ "system.notes": "<p>Ho</p>" }, BY_HAND);
		expect(sheet.document.update).toHaveBeenCalledTimes(2);
	});

	it("leaves a secret's Reveal button to Foundry", () => {
		sheet._onChangeForm({}, { type: "change", target: { localName: "secret-block", closest: () => editor } });
		expect(sheet.submitted).toHaveLength(1);
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("isn't written again when nothing changed, nor by someone who can't edit it", () => {
		sheet.document.system.notes = "<p>Hi</p>";
		editor = openEditor("system.notes", "<p>Hi</p>");
		sheet.changeTab("knight", "primary");
		editor = openEditor("system.notes", "");
		editor.value = "<p>Ho</p>";
		sheet.isEditable = false;
		sheet.changeTab("chronicle", "primary");
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("is left to its window's own button on something not added yet", () => {
		sheet.document.id = null;
		write("<p>Hi</p>");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		sheet.changeTab("knight", "primary");
		expect(sheet.document.update).not.toHaveBeenCalled();
		expect(editor.isOpen).toBe(true);
	});
});

describe("a redraw while someone is writing", () => {
	it("waits until they stop, then is made once", () => {
		sheet.render(HURT);
		sheet.render(NOTES);
		expect(sheet.drawn).toEqual([]);
		editor.open = false;
		expect(sheet.drawn).toEqual([{}]);
	});

	it("never shuts the editor for its own saving, wherever they're looking", () => {
		write("<p>Hi</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		page.activeElement = null;
		sheet.render(NOTES);
		expect(editor.isOpen).toBe(true);
		editor.open = false;
		expect(sheet.drawn).toHaveLength(1);
	});

	it("knows its own saving though the server tidied the text, by who last changed the document", () => {
		write("<p>Hi</p >");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		page.activeElement = null;
		sheet.document._stats = { lastModifiedBy: "me" };
		sheet.render(NOTES);
		expect(editor.isOpen).toBe(true);
		sheet.document._stats.lastModifiedBy = "you";
		sheet.render(NOTES);
		expect(editor.isOpen).toBe(false);
	});

	it("shows what someone else wrote in the same text, and never saves the old over it", () => {
		page.activeElement = null;
		sheet.document.system.notes = "<p>Hi</p>";
		sheet.render(NOTES);
		expect(editor.isOpen).toBe(false);
		expect(sheet.drawn).toEqual([NOTES]);
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("saves and shuts an editor left open by someone gone elsewhere", () => {
		page.activeElement = null;
		editor.value = "<p>Hi</p>";
		sheet.render(HURT);
		expect(sheet.document.update).toHaveBeenCalledWith({ "system.notes": "<p>Hi</p>" }, BY_HAND);
		expect(editor.isOpen).toBe(false);
		expect(sheet.drawn).toEqual([HURT]);
	});

	it("waits on a window the editor's toolbar opened", () => {
		page.activeElement = null;
		page.querySelector = () => ({});
		sheet.render(HURT);
		expect(editor.isOpen).toBe(true);
	});

	it("is made soon after they click elsewhere on the sheet", () => {
		sheet.render(HURT);
		page.activeElement = null;
		sheet.hear("focusout", {});
		expect(sheet.drawn).toEqual([]);
		vi.advanceTimersByTime(1000);
		expect(sheet.drawn).toHaveLength(1);
	});

	it("goes ahead for a part the editor isn't in", () => {
		sheet.parts = { time: { contains: () => false }, notes: { contains: () => true } };
		sheet.render({ parts: ["time"] });
		sheet.render({ parts: ["notes"] });
		expect(sheet.drawn).toEqual([{ parts: ["time"] }]);
	});

	it("keeps the fields it left behind from being sent back over what changed", async () => {
		const gold = { type: "change", target: { name: "system.gold" } };
		sheet._onChangeForm({}, gold);
		sheet.render(HURT);
		sheet._onChangeForm({}, gold);
		editor.open = false;
		await Promise.resolve();
		sheet._onChangeForm({}, gold);
		const whole = { "system.gold": 3, "system.vig": 12 };
		expect(sheet.submitted).toEqual([whole, { "system.gold": 3 }, whole]);
	});
});

describe("onlyWriting", () => {
	it("knows a note's own saving, a Knight's Ledger with it, from any other change", () => {
		const own = (options) => onlyWriting(options, ["system.notes"], flatten);
		expect(own(NOTES)).toBe(true);
		expect(own(updated({ system: { notes: "x" }, flags: { [SYSTEM_ID]: { ledger: [{}] } } }))).toBe(true);
		expect(own(HURT)).toBe(false);
		expect(own(updated({ system: { notes: "x", gold: 1 } }))).toBe(false);
		expect(own({ renderContext: "updateitems", renderData: [{ _id: "a" }] })).toBe(false);
		expect(own({})).toBe(false);
	});
});
