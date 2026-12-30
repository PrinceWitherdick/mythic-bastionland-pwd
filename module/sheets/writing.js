/**
 * Rich text saves itself. Foundry keeps what's written in an editor only once
 * its save button is pressed: turn to another page of the sheet and the editor
 * is left open out of sight, until the next redraw sweeps it away with all that
 * was written in it. Here it's saved as it's written, and whenever its page is left.
 */
import { LEDGER_FLAG } from "../rules/ledger.js";
import { BY_HAND_OPTION } from "../rules/time-undo.js";
import { SYSTEM_ID } from "../system-id.js";

/** How long the pen rests before what's written is saved, in milliseconds. */
export const AUTOSAVE_REST = 2000;

/** The longest writing goes unsaved when the pen never rests. */
export const AUTOSAVE_LONGEST = 15000;

/** How long after the editor is left a waiting redraw is made, so a click elsewhere on the sheet lands first. */
const LEFT_DELAY = 250;

/** An editor being written in, rather than one showing its text with a button to open it. */
const OPEN_EDITOR = "prose-mirror.active[name]";

/** The box an editor's HTML view is typed in, while that's open. */
const HTML_VIEW = ":scope > code-mirror";

/** What the editor's own toolbar opens outside it: its drop-downs, and the windows for a link, a picture or a table. */
const TOOLBAR_OPENED = "dialog.menu-dialog, #prosemirror-dropdown";

/**
 * @param {object} [options] A render's.
 * @param {string[]} names The fields being written in.
 * @param {(object: object) => object} flatten Foundry's flattenObject.
 * @returns {boolean} Whether the change behind the render is only to those fields, as their own saving is.
 */
export function onlyWriting(options, names, flatten) {
	const { renderContext, renderData } = options ?? {};
	if (!renderContext?.startsWith("update") || !renderData || Array.isArray(renderData)) return false;
	// A Knight's Ledger is written in the same update as the change it tells of.
	const ledger = `flags.${SYSTEM_ID}.${LEDGER_FLAG}`;
	const beside = (path) => path === "_id" || path === "_stats" || path.startsWith("_stats.") || path === ledger;
	const paths = Object.keys(flatten(renderData)).filter((path) => !beside(path));
	return paths.length > 0 && paths.every((path) => names.includes(path));
}

/**
 * @param {HTMLElement} editor
 * @returns {string} What's written in it. v13's editor leaves out what's typed in its HTML view until that's shut.
 */
const textOf = (editor) => editor.querySelector(HTML_VIEW)?.value ?? editor.value;

/**
 * Saves a sheet's rich text as it's written, and when its page or the sheet is
 * left. A redraw would shut the editor on whoever is writing, so it waits until they stop.
 * @template {typeof foundry.applications.api.DocumentSheetV2} T
 * @param {T} Base
 * @returns {T}
 */
export const WritingMixin = (Base) => class extends Base {
	/** @type {ReturnType<typeof setTimeout>|null} Saves what's written once the pen rests. */
	#saving = null;

	/** @type {number|null} When the first word not yet saved was written. */
	#unsavedSince = null;

	/** @type {object|null} The options of the redraw to make once the writing stops. */
	#missed = null;

	/** Whether the sheet's other fields may show less than the document now holds, a redraw for them having waited. */
	#stale = false;

	/** @type {WeakMap<HTMLElement, string>} What each editor held when it opened or was last saved: anything else in it is unsaved. */
	#kept = new WeakMap();

	/** @type {Map<string, string>} What this sheet last saved in each field, to know its own saving from someone else's. */
	#sent = new Map();

	/** @type {Promise<void>|null} The save on its way. */
	#sending = null;

	/**
	 * @param {string[]} [parts] Only those inside these parts of the sheet.
	 * @returns {HTMLElement[]} The editors open.
	 */
	#openEditors(parts) {
		const open = [...(this.element?.querySelectorAll?.(OPEN_EDITOR) ?? [])];
		return parts ? open.filter((editor) => parts.some((part) => this.parts?.[part]?.contains(editor))) : open;
	}

	/** @returns {boolean} Whether someone is writing in it now, or in something its toolbar opened. */
	#inHand(editor) {
		const page = editor.ownerDocument;
		return editor.contains(page.activeElement) || Boolean(page.querySelector(TOOLBAR_OPENED));
	}

	/**
	 * Save one rich text field and nothing else, if anything unsaved is in it.
	 * The whole form would put every other field back to what it showed when the
	 * writing began.
	 * @param {HTMLElement} editor
	 */
	async #save(editor) {
		const { name } = editor;
		const value = textOf(editor);
		const kept = this.#kept.has(editor) ? this.#kept.get(editor) : foundry.utils.getProperty(this.document, name);
		if (!this.isEditable || kept === value) return;
		this.#kept.set(editor, value);
		const sending = (this.#sending = this.#send(name, value, this.#sending));
		if (!(await sending) && this.#kept.get(editor) === value) this.#kept.delete(editor);
		if (this.#sending === sending) this.#sending = null;
	}

	/**
	 * @param {string} name
	 * @param {string} value
	 * @param {Promise<unknown>|null} before The save on its way, which this one waits on: until it lands, Foundry
	 *   would drop one that puts the text back as it was, as changing nothing.
	 * @returns {Promise<boolean>} Whether it was saved.
	 */
	async #send(name, value, before) {
		if (before) await before;
		this.#sent.set(name, value);
		try {
			await this.document.update({ [name]: value }, { [SYSTEM_ID]: { [BY_HAND_OPTION]: true } });
			return true;
		} catch (error) {
			ui.notifications.error(error, { console: true });
			return false;
		}
	}

	/**
	 * Whether a change to a field is this sheet's own saving come back. The
	 * server may tidy the HTML on the way, so failing the text itself, who last
	 * changed the document tells: a Token's own Actor doesn't say.
	 * @param {string} name
	 * @param {string} value What the field now holds.
	 * @returns {boolean}
	 */
	#isOwn(name, value) {
		if (!this.#sent.has(name)) return false;
		return this.#sent.get(name) === value || (!this.document.isToken && this.document._stats?.lastModifiedBy === game.user.id);
	}

	#stopTimer() {
		clearTimeout(this.#saving);
		this.#saving = null;
		this.#unsavedSince = null;
	}

	/** Something was written: save it once the pen rests, or before long if it never does. */
	#written() {
		// Something not added yet is saved whole, by its window's own button.
		if (!this.document.id) return;
		const now = Date.now();
		this.#unsavedSince ??= now;
		clearTimeout(this.#saving);
		this.#saving = setTimeout(() => {
			this.#stopTimer();
			for (const editor of this.#openEditors()) this.#save(editor);
		}, Math.max(0, Math.min(AUTOSAVE_REST, this.#unsavedSince + AUTOSAVE_LONGEST - now)));
	}

	/** Shut any editor left open, saving what's in it. */
	_finishWriting() {
		if (!this.document.id) return;
		for (const editor of this.#openEditors()) {
			// v13 throws away what's typed in the HTML view unless that's shut first, as its own button does.
			const view = editor.querySelector(HTML_VIEW);
			if (view && view.value !== editor.value) editor.querySelector("[data-action=\"source-code\"]")?.click();
			// Shut, it says so, and is saved as when its save button is pressed.
			editor.open = false;
		}
		this.#stopTimer();
	}

	/** Make the redraw that waited on the writing, if one did. */
	#drawMissed() {
		if (!this.#missed || this.#openEditors().length) return;
		const options = this.#missed;
		this.#missed = null;
		this.render(options);
	}

	/**
	 * A redraw waits while someone is writing. Its own saving never shuts an
	 * editor; any other change does once whoever had it open has gone elsewhere,
	 * someone else's to the same text included, or the old text would be saved over theirs.
	 * @override
	 */
	_canRender(options) {
		const allowed = super._canRender(options);
		if (allowed === false || !this.document.id) return allowed;
		const editors = this.#openEditors(options.parts);
		if (!editors.length) return allowed;
		const names = editors.map((editor) => editor.name).filter((name) => this.#isOwn(name, foundry.utils.getProperty(options.renderData ?? {}, name)));
		const own = onlyWriting(options, names, foundry.utils.flattenObject);
		if (!options.force && (own || editors.some((editor) => this.#inHand(editor)))) {
			if (own) this.#missed ??= { renderContext: options.renderContext, renderData: options.renderData };
			else {
				this.#missed = {};
				this.#stale = true;
			}
			return false;
		}
		// This redraw does for the one that waited.
		this.#missed = null;
		this._finishWriting();
		return allowed;
	}

	/** @override */
	async _onRender(context, options) {
		this.#stale = false;
		await super._onRender(context, options);
	}

	/** @override */
	_attachFrameListeners() {
		super._attachFrameListeners();
		// Fired as an editor opens, for what it should have besides Foundry's own.
		this.element.addEventListener("plugins", (event) => {
			event.plugins.bastionlandAutosave = new globalThis.ProseMirror.Plugin({
				view: () => ({
					update: (view, before) => {
						if (!view.state.doc.eq(before.doc)) this.#written();
					}
				})
			});
		});
		// Heard on its way down, as it doesn't bubble.
		this.element.addEventListener("open", (event) => {
			if (event.target.matches?.("prose-mirror")) this.#kept.set(event.target, event.target.value);
		}, { capture: true });
		// The editor's HTML view is a box of its own, which the editor doesn't hear typed in.
		this.element.addEventListener("input", (event) => {
			if (event.target.closest?.(`${OPEN_EDITOR} > code-mirror`)) this.#written();
		});
		this.element.addEventListener("close", (event) => {
			if (!event.target.matches?.("prose-mirror")) return;
			// An editor says it changed only when it differs from how it opened, though it may have been saved since.
			if (this.document.id) this.#save(event.target);
			this.#drawMissed();
		});
		this.element.addEventListener("focusout", () => {
			if (!this.#stale) return;
			setTimeout(() => {
				const editors = this.#openEditors();
				if (this.#stale && editors.length && !editors.some((editor) => this.#inHand(editor))) this._finishWriting();
			}, LEFT_DELAY);
		});
	}

	/** @override */
	_onChangeForm(formConfig, event) {
		const editor = event.target?.closest?.("prose-mirror[name]");
		// A secret's Reveal button sits inside the editor, and is Foundry's to answer.
		if (!editor || !this.document.id || event.target.localName === "secret-block") return super._onChangeForm(formConfig, event);
		return this.#save(editor);
	}

	/**
	 * With a redraw waiting, only the field just changed is sent: the rest may
	 * still show what they held before, such as VIG since lost to a blow.
	 * @override
	 */
	_processFormData(event, form, formData) {
		const name = event?.type === "change" ? event.target?.name : null;
		if (!this.#stale || !name || !Object.hasOwn(formData.object, name)) return super._processFormData(event, form, formData);
		return super._processFormData(event, form, { object: { [name]: formData.object[name] } });
	}

	/** @override */
	changeTab(tab, group, options) {
		if (this.tabGroups?.[group] !== tab) this._finishWriting();
		super.changeTab(tab, group, options);
	}

	/** @override */
	async _preClose(options) {
		this._finishWriting();
		await super._preClose(options);
	}
};
