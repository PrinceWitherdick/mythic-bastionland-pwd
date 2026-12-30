import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_LONGEST, AUTOSAVE_REST, SENT_WAIT, WritingMixin, addToSharedNote, canWriteTogether, onlyWriting, registerWritingHooks } from "../../module/sheets/writing.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { root } from "../repo-files.js";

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
		// How often its HTML view was shut by its button, which puts what's typed there into the text.
		shut: 0,
		// How often it was opened again once shut: told it's open, Foundry's starts a new editor.
		reopened: 0,
		localName: "prose-mirror",
		ownerDocument: page,
		hasAttribute: () => false,
		querySelector(selector) {
			return selector.includes("code-mirror") ? this.view : { click: () => Object.assign(this, { value: this.view.value, view: null, shut: this.shut + 1 }) };
		},
		matches: (selector) => selector === "prose-mirror" || (selector.startsWith("prose-mirror.active") && active),
		closest(selector) {
			return selector.startsWith("prose-mirror") ? this : null;
		},
		contains: (element) => element === "words",
		isConnected: true,
		get isOpen() {
			return active;
		},
		// Told it isn't open, it asks whether it may save, and shuts if nobody says no.
		set open(open) {
			if (open && !active) this.reopened += 1;
			if (open || !active) return;
			const asked = { target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
			sheet.hear("save", asked);
			if (asked.defaultPrevented) return;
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
	globalThis.ProseMirror = {
		Plugin: class { constructor(spec) { this.spec = spec; } },
		dom: { serializeString: (content) => `<p>${content}</p>` },
		// What Foundry's editors of a note written together are still to send one another.
		collab: { sendableSteps: (state) => (state.unsent ? {} : null) }
	};
	globalThis.game = { user: { id: "me" }, i18n: { localize: (key) => key } };
	globalThis.ui = { notifications: { error: vi.fn(), warn: vi.fn() } };

	class DocumentSheetV2 {
		tabGroups = { primary: "chronicle" };
		isEditable = true;
		drawn = [];
		submitted = [];
		heard = {};
		document = { id: "k", uuid: "Actor.k", system: { notes: "" }, update: vi.fn(async () => {}) };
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
	for (const name of ["foundry", "ProseMirror", "game", "ui", "Hooks"]) delete globalThis[name];
});

/**
 * The plugin the sheet gives an editor as it opens.
 * @param {object} [state] What the editor holds, for the sheet to know the editor's own view of its text by.
 * @returns {object} The plugin's spec.
 */
function plugin(state) {
	const event = { plugins: {} };
	sheet.hear("plugins", event);
	const { spec } = event.plugins.bastionlandAutosave;
	if (state) spec.view({ dom: { closest: () => editor }, state });
	return spec;
}

/**
 * Write in the editor, as its plugin hears it.
 * @param {string} text
 * @param {boolean} [theirs] Whether someone else wrote it, in a note written together: Foundry marks such a change.
 */
function write(text, theirs = false) {
	const spec = plugin();
	editor.value = text;
	spec.appendTransaction([{ docChanged: true, getMeta: (key) => (theirs && key === "rebased" ? 0 : undefined) }]);
	spec.view({ dom: { closest: () => null } }).update({ state: { doc: { eq: () => false } } }, { doc: {} });
}

/** Make the editor one that several people write in at once. */
function writeTogether() {
	editor.hasAttribute = (name) => name === "collaborate";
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

describe("a note written together", () => {
	beforeEach(writeTogether);

	it("is marked so on a Chronicle, with the Actor Foundry keeps its editors in step by", () => {
		const chronicle = readFileSync(join(root, "templates/actor/parts/chronicle-tab.hbs"), "utf8");
		expect(chronicle).toContain('{{#if writtenTogether}} data-document-uuid="{{actor.uuid}}" collaborate{{/if}}');
		expect(readFileSync(join(root, "module/sheets/KnightSheet.js"), "utf8")).toContain("writtenTogether: canWriteTogether(this.actor)");
	});

	it("can't be a Token's own Actor's, nor one in a compendium, nor one not added yet", () => {
		expect(canWriteTogether({ id: "k" })).toBe(true);
		expect(canWriteTogether({ id: "k", isToken: true })).toBe(false);
		expect(canWriteTogether({ id: "k", pack: "world.knights" })).toBe(false);
		expect(canWriteTogether({ id: null })).toBe(false);
		expect(canWriteTogether(null)).toBe(false);
	});

	it("saves a writer's own words as any note's", () => {
		write("<p>Hi</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
	});

	it("leaves someone else's words to them to save", () => {
		write("<p>Hi</p>", true);
		vi.advanceTimersByTime(AUTOSAVE_REST);
		// Their own save lands.
		sheet.document.system.notes = "<p>Hi</p>";
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		editor.open = false;
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("saves someone else's words from here when their own save never comes", () => {
		write("<p>H</p>", true);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST - 1);
		write("<p>Hi</p>", true);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST - 1);
		expect(sheet.document.update).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
	});

	it("saves their words with a writer's own, once that writer's pen rests", () => {
		write("<p>Mine</p>");
		vi.advanceTimersByTime(AUTOSAVE_REST - 1);
		write("<p>Mine, theirs</p>", true);
		vi.advanceTimersByTime(1);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Mine, theirs</p>" }, BY_HAND]]);
	});

	it("keeps its editor open through the others' saving, wherever its writer is looking", () => {
		page.activeElement = null;
		sheet.document.system.notes = "<p>Hi</p>";
		sheet.render(NOTES);
		expect(editor.isOpen).toBe(true);
		expect(sheet.drawn).toEqual([]);
		editor.open = false;
		expect(sheet.drawn).toEqual([NOTES]);
	});

	it("is still shut by any other change, once its writer has gone elsewhere", () => {
		page.activeElement = null;
		sheet.render(HURT);
		expect(editor.isOpen).toBe(false);
		expect(sheet.drawn).toEqual([HURT]);
	});

	it("is swept away unsaved when Foundry starts an editor afresh that fell too far behind the others", () => {
		write("<p>Out of date</p>");
		sheet.render({ force: true, resync: true });
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update).not.toHaveBeenCalled();
		expect(sheet.drawn).toEqual([{ force: true, resync: true }]);
	});

	it("is saved as the editor holds it once Foundry has locked the HTML view someone else wrote under", async () => {
		plugin({ doc: { content: "Theirs" } });
		// v14's editor gives its HTML view's text as its own while that view is there, and keeps it as it shuts.
		editor.view = { value: "<p>Old</p>", disabled: true, remove: () => Object.assign(editor, { view: null, value: "<p>Theirs</p>" }) };
		editor.value = "<p>Old</p>";
		sheet.changeTab("knight", "primary");
		// A second save, of the text the editor kept, would wait on the first.
		await vi.advanceTimersByTimeAsync(0);
		expect(editor.shut).toBe(0);
		expect(editor.value).toBe("<p>Theirs</p>");
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Theirs</p>" }, BY_HAND]]);
	});

	it("leaves an HTML view still its writer's own for the editor to shut", () => {
		const remove = vi.fn();
		editor.view = { value: "<p>Hi</p>", remove };
		editor.value = "<p>Hi</p>";
		sheet.changeTab("knight", "primary");
		expect(remove).not.toHaveBeenCalled();
	});

	it("is saved from here when someone saved other words, then put its own back and never saved them", () => {
		// They wrote, and saved it.
		write("<p>Theirs</p>", true);
		sheet.document.system.notes = "<p>Theirs</p>";
		sheet._onNoteSaved(() => "<p>Theirs</p>");
		// They took it out again, and were gone before saving that.
		write("", true);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "" }, BY_HAND]]);
	});

	it("is saved before long when what someone else saved is less than its editor holds", () => {
		write("<p>Theirs, and more</p>", true);
		sheet.document.system.notes = "<p>Theirs</p>";
		sheet._onNoteSaved(() => "<p>Theirs</p>");
		// They write no more, and never save the rest.
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Theirs, and more</p>" }, BY_HAND]]);
	});

	it("isn't saved from here when someone else saved all its editor holds", () => {
		write("<p>Theirs</p>", true);
		sheet.document.system.notes = "<p>Theirs</p>";
		sheet._onNoteSaved(() => "<p>Theirs</p>");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		editor.open = false;
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("learns what the note holds from Foundry's own saving of it", () => {
		write("<p>Theirs</p>", true);
		sheet.document.system.notes = "<p>Theirs</p>";
		sheet._onAutosave("<p>Theirs</p>");
		write("", true);
		// What it says of some other note isn't this one's.
		sheet._onAutosave("<p>Elsewhere</p>");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "" }, BY_HAND]]);
	});

	it("leaves a note written alone out of what someone else saved", () => {
		editor.hasAttribute = () => false;
		sheet.document.system.notes = "<p>Theirs</p>";
		sheet._onNoteSaved(() => "<p>Theirs</p>");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		editor.open = false;
		expect(sheet.document.update).not.toHaveBeenCalled();
	});

	it("has its HTML view shut as it's left on v14 as well, for the others' editors to hear of it", () => {
		editor.view = { value: "<p>Hi</p>" };
		editor.value = "<p>Hi</p>";
		sheet.changeTab("knight", "primary");
		expect(editor.shut).toBe(1);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
	});
});

describe("a note written together, as its editor is shut", () => {
	let state;

	beforeEach(() => {
		writeTogether();
		// The last letters typed are still on their way to the others' editors.
		state = { unsent: true, doc: { content: "Hi" } };
		plugin(state);
		editor.value = "<p>Hi</p>";
	});

	it("waits until the others' editors have its writer's last words, then is saved and shut", () => {
		sheet.changeTab("knight", "primary");
		vi.advanceTimersByTime(1000);
		expect(editor.isOpen).toBe(true);
		expect(sheet.document.update).not.toHaveBeenCalled();
		state.unsent = false;
		vi.advanceTimersByTime(50);
		expect(editor.isOpen).toBe(false);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
	});

	it("shuts before long though they never get them", () => {
		sheet.changeTab("knight", "primary");
		vi.advanceTimersByTime(SENT_WAIT - 1);
		expect(editor.isOpen).toBe(true);
		vi.advanceTimersByTime(50);
		expect(editor.isOpen).toBe(false);
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
	});

	it("shuts at once when nothing is on its way", () => {
		state.unsent = false;
		sheet.changeTab("knight", "primary");
		expect(editor.isOpen).toBe(false);
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
	});

	it("keeps its sheet from closing under it", async () => {
		let closed = false;
		const closing = sheet._preClose({}).then(() => (closed = true));
		await vi.advanceTimersByTimeAsync(1000);
		expect(closed).toBe(false);
		state.unsent = false;
		await vi.advanceTimersByTimeAsync(50);
		await closing;
		expect(closed).toBe(true);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "<p>Hi</p>" }, BY_HAND]]);
	});

	it("keeps a redraw waiting, made once it's shut", () => {
		page.activeElement = null;
		sheet.render(HURT);
		expect(sheet.drawn).toEqual([]);
		expect(editor.isOpen).toBe(true);
		state.unsent = false;
		vi.advanceTimersByTime(50);
		expect(editor.isOpen).toBe(false);
		expect(sheet.drawn).toEqual([HURT]);
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
	});

	it("is left to shut at once when written alone", () => {
		editor.hasAttribute = () => false;
		sheet.changeTab("knight", "primary");
		expect(editor.isOpen).toBe(false);
	});

	it("stays shut when a second save shut it once the others had its writer's words", () => {
		sheet.changeTab("knight", "primary");
		state.unsent = false;
		// Its Save button, or Ctrl+S again, before the sheet next looks.
		editor.open = false;
		expect(editor.isOpen).toBe(false);
		vi.advanceTimersByTime(50);
		expect(editor.reopened).toBe(0);
		expect(sheet.document.update).toHaveBeenCalledTimes(1);
	});

	it("lets go of a redraw that waited once its sheet is closing, though one asked for by force", async () => {
		page.activeElement = null;
		sheet.render({ force: true });
		expect(sheet.drawn).toEqual([]);
		const closing = sheet._preClose({});
		state.unsent = false;
		await vi.advanceTimersByTimeAsync(50);
		await closing;
		expect(editor.isOpen).toBe(false);
		// Foundry would open a closed sheet again for a redraw asked for by force.
		expect(sheet.drawn).toEqual([]);
	});

	it("makes a redraw that waits again once its sheet is open again", async () => {
		const closing = sheet._preClose({});
		await vi.advanceTimersByTimeAsync(SENT_WAIT);
		await closing;
		await sheet.render({ force: true });
		editor = openEditor("system.notes", "");
		sheet.render(HURT);
		editor.open = false;
		expect(sheet.drawn).toEqual([{ force: true }, {}]);
	});
});

describe("words added to a note written together from outside its editors", () => {
	let view;
	let heard;
	let sent;

	beforeEach(() => {
		writeTogether();
		heard = {};
		sent = [];
		globalThis.Hooks = { on: (name, handler) => (heard[name] = handler) };
		game.socket = { on: (name, handler) => (heard[name] = handler), emit: (...args) => sent.push(args) };
		game.user.can = () => true;
		game.users = { get: (id) => ({ id }) };
		registerWritingHooks();
		// The editor's own view of its text, which adds them at its foot.
		view = {
			dom: { closest: () => editor },
			state: { doc: { content: { size: 7 } }, tr: { insert: (at, content) => ({ at, content }) } },
			dispatch: vi.fn()
		};
		plugin().view(view);
		globalThis.ProseMirror.dom.parseString = (html) => ({ content: html });
	});

	afterEach(() => {
		// Nobody is writing in it any more.
		heard["pm.usersEditing"]("Actor.k#system.notes", []);
	});

	/** An Actor with the sheet open, which only `owner` may write. */
	const actor = (owner = "you") => ({ id: "k", apps: { 1: sheet }, testUserPermission: (user) => user.id === owner });

	it("go in through the editor open on it, at its foot, as the note itself is written", () => {
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(view.dispatch.mock.calls).toEqual([[{ at: 7, content: "<p>A mark</p>" }]]);
		expect(sent).toEqual([[`system.${SYSTEM_ID}`, { noteAdded: { actor: "k", name: "system.notes", html: "<p>A mark</p>" } }]]);
	});

	it("are a blow's lasting mark, the one thing the system writes in a Chronicle itself", () => {
		const damage = readFileSync(join(root, "module/actions/damage.js"), "utf8");
		expect(damage).toContain('addToSharedNote(actor, "system.notes", mark);\n\treturn { "system.notes": `${actor.system.notes}${mark}` };');
	});

	it("go in through the editor of the first of those writing in it, and no other's", () => {
		heard["pm.usersEditing"]("Actor.k#system.notes", ["me", "you"]);
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(view.dispatch).toHaveBeenCalledTimes(1);
		heard["pm.usersEditing"]("Actor.k#system.notes", ["you", "me", "zed"]);
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(view.dispatch).toHaveBeenCalledTimes(2);
		heard["pm.usersEditing"]("Actor.k#system.notes", ["a", "me"]);
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(view.dispatch).toHaveBeenCalledTimes(2);
	});

	it("go in when someone else added them, if that one may write the note", () => {
		game.actors = { get: (id) => (id === "k" ? actor("you") : undefined) };
		const added = { noteAdded: { actor: "k", name: "system.notes", html: "<p>A mark</p>" } };
		heard[`system.${SYSTEM_ID}`](added, "another");
		heard[`system.${SYSTEM_ID}`]({ noteAdded: { ...added.noteAdded, actor: "gone" } }, "you");
		heard[`system.${SYSTEM_ID}`]({ noteAdded: { ...added.noteAdded, html: 7 } }, "you");
		heard[`system.${SYSTEM_ID}`]({ strawLift: {} }, "you");
		expect(view.dispatch).not.toHaveBeenCalled();
		heard[`system.${SYSTEM_ID}`](added, "you");
		expect(view.dispatch).toHaveBeenCalledTimes(1);
	});

	it("put an HTML view still its writer's own into the text first, and leave one Foundry locked", () => {
		editor.view = { value: "<p>Hi</p>" };
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(editor.shut).toBe(1);
		editor.view = { value: "<p>Old</p>", disabled: true };
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(editor.shut).toBe(1);
		expect(view.dispatch).toHaveBeenCalledTimes(2);
	});

	it("are left to the note's own write where no editor is open on it, or it's written alone, or it's another note", () => {
		addToSharedNote(actor(), "system.seerNotes", "<p>A mark</p>");
		editor.hasAttribute = () => false;
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		writeTogether();
		editor.open = false;
		addToSharedNote(actor(), "system.notes", "<p>A mark</p>");
		expect(view.dispatch).not.toHaveBeenCalled();
		// A Token's own Actor's notes, and a compendium's, are never written together.
		addToSharedNote({ ...actor(), isToken: true }, "system.notes", "<p>A mark</p>");
		expect(sent).toHaveLength(3);
	});

	it("tell the editors open on a note of someone else's saving of it, and of nobody else's change", () => {
		const saved = { system: { notes: "<p>Theirs</p>" } };
		write("<p>Theirs</p>", true);
		sheet.document.system.notes = "<p>Theirs</p>";
		// This user's own saving, and a change that's nobody's writing, tell it nothing.
		heard.updateActor(actor(), saved, BY_HAND, "me");
		heard.updateActor(actor(), saved, {}, "you");
		write("", true);
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update).not.toHaveBeenCalled();
		heard.updateActor(actor(), saved, BY_HAND, "you");
		vi.advanceTimersByTime(AUTOSAVE_LONGEST);
		expect(sheet.document.update.mock.calls).toEqual([[{ "system.notes": "" }, BY_HAND]]);
	});
});

describe("a picture pasted in a note written together", () => {
	/** Foundry's own plugin, which uploads pasted pictures. */
	const FOUNDRYS = {};

	/** What Foundry gives an editor as it opens, the plugin that uploads pasted pictures among them. */
	const opened = (uuid, mayUpload) => {
		const heard = {};
		globalThis.Hooks = { on: (name, handler) => (heard[name] = handler) };
		game.user.can = (permission) => permission === "FILES_UPLOAD" && mayUpload;
		registerWritingHooks();
		const plugins = { menu: {}, images: FOUNDRYS };
		heard.createProseMirrorEditor(uuid, plugins, {});
		expect(Object.keys(plugins)).toEqual(["menu", "images"]);
		return plugins.images;
	};

	it("is uploaded as a file by someone who may upload", () => {
		expect(opened("Actor.k#system.notes", true)).toBe(FOUNDRYS);
	});

	it("is left out for someone who may not, whom Foundry would refuse, and the words pasted with it kept", () => {
		const { transformPastedHTML } = opened("Actor.k#system.notes", false).spec.props;
		const picture = `<img alt="A map" src="data:image/png;base64,${"A".repeat(4000)}">`;
		expect(transformPastedHTML(`<p>Hi</p>${picture}<p>Ho</p><IMG SRC='data:image/webp;base64,AAAA'>`)).toBe("<p>Hi</p><p>Ho</p>");
		expect(ui.notifications.warn.mock.calls).toEqual([["bastionland.sheet.chroniclePictureLeftOut"]]);
		// A step of the writing with a picture inside it would go to everyone writing in the note with each letter after.
		expect(readFileSync(join(root, "languages/en.json"), "utf8")).toContain('"chroniclePictureLeftOut"');
	});

	it("is kept when it's a file somewhere, or a link, and nothing is said of words without one", () => {
		const { transformPastedHTML } = opened("Actor.k#system.notes", false).spec.props;
		const words = '<p>Hi</p><img src="worlds/mythic/map.webp"><img src="https://example.com/data:map.png">';
		expect(transformPastedHTML(words)).toBe(words);
		expect(ui.notifications.warn).not.toHaveBeenCalled();
	});

	it("is left to Foundry in a journal's page, and in any editor of its own", () => {
		expect(opened("JournalEntry.j.JournalEntryPage.p#text.content", false)).toBe(FOUNDRYS);
		expect(opened("ProseMirror.abc", false)).toBe(FOUNDRYS);
	});
});

describe("a note written alone", () => {
	it("leaves v14's HTML view be as it's left, its text being the editor's own already", () => {
		editor.view = { value: "<p>Hi</p>" };
		editor.value = "<p>Hi</p>";
		sheet.changeTab("knight", "primary");
		expect(editor.shut).toBe(0);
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
