/**
 * Rich text saves itself. Foundry keeps what's written in an editor only once
 * its save button is pressed: turn to another page of the sheet and the editor
 * is left open out of sight, until the next redraw sweeps it away with all that
 * was written in it. Here it's saved as it's written, and whenever its page is left.
 *
 * A note marked `collaborate` is written by several people at once, each seeing
 * the others' words as they come: Foundry keeps their editors in step, and here
 * each saves what they wrote themselves.
 */
import { LEDGER_FLAG } from "../rules/ledger.js";
import { BY_HAND_OPTION } from "../rules/time-undo.js";
import { SYSTEM_ID } from "../system-id.js";

/** How long the pen rests before what's written is saved, in milliseconds. */
export const AUTOSAVE_REST = 2000;

/** The longest writing goes unsaved when the pen never rests. */
export const AUTOSAVE_LONGEST = 15000;

/** Saves what's written once the pen rests, or before long if it never does. */
export class RestTimer {
	/** @type {() => void} */
	#save;

	/** @type {ReturnType<typeof setTimeout>|null} */
	#timer = null;

	/** @type {number|null} When the first word not yet saved was written. */
	#since = null;

	/** @param {() => void} save Saves what's written. */
	constructor(save) {
		this.#save = save;
	}

	/**
	 * Something was written.
	 * @param {boolean} [theirs] Whether someone else wrote it, in a note written together. They save their own
	 *   words: it's saved from here only if, well after their pen rests, the note still doesn't hold them.
	 */
	wrote(theirs = false) {
		// Words of this writer's own are waiting, and theirs are saved with them.
		if (theirs && this.#since !== null) return;
		const now = Date.now();
		if (!theirs) this.#since ??= now;
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.stop();
			this.#save();
		}, theirs ? AUTOSAVE_LONGEST : Math.max(0, Math.min(AUTOSAVE_REST, this.#since + AUTOSAVE_LONGEST - now)));
	}

	/** Nothing is left to save. */
	stop() {
		clearTimeout(this.#timer);
		this.#timer = null;
		this.#since = null;
	}
}

/**
 * The longest a note written together waits, as its editor is shut, for the others' editors to have its writer's
 * last words. It's seldom more than a moment: only the letters typed just before haven't been sent on yet.
 */
export const SENT_WAIT = 3000;

/** How often it looks whether they have them. */
const SENT_RECHECK = 50;

/** How long after the editor is left a waiting redraw is made, so a click elsewhere on the sheet lands first. */
const LEFT_DELAY = 250;

/** An editor being written in, rather than one showing its text with a button to open it. */
const OPEN_EDITOR = "prose-mirror.active[name]";

/** The box an editor's HTML view is typed in, while that's open. */
const HTML_VIEW = ":scope > code-mirror";

/** What the editor's own toolbar opens outside it: its drop-downs, and the windows for a link, a picture or a table. */
const TOOLBAR_OPENED = "dialog.menu-dialog, #prosemirror-dropdown";

/** What Foundry marks a change to the text with when it's someone else's, come from the server. */
const THEIRS = "rebased";

/**
 * Foundry keeps the editors of a note written together in step by the document it finds under the note's own
 * address, which it can't for a Token's own Actor or one in a compendium.
 * @param {object} document
 * @returns {boolean} Whether its notes can be written by several people at once.
 */
export const canWriteTogether = (document) => Boolean(document?.id) && !document.isToken && !document.pack;

/** How Foundry names the editor of a note of an Actor's written together: only such an editor's name has a `#`. */
const SHARED_NOTES = /^Actor\.[^.#]+#/;

/** A picture kept inside the text itself, as one pasted with other words comes. */
const INLINE_PICTURE = /<img\b[^>]*\bsrc\s*=\s*["']?data:[^>]*>/gi;

/** What's said when one is left out. */
const PICTURE_LEFT_OUT = "bastionland.sheet.chroniclePictureLeftOut";

/**
 * @param {string} html What's pasted or dropped in an editor.
 * @returns {string} It without the pictures kept inside it, said if there were any.
 */
function withoutPictures(html) {
	const kept = html.replace(INLINE_PICTURE, "");
	if (kept !== html) ui.notifications.warn(game.i18n.localize(PICTURE_LEFT_OUT));
	return kept;
}

/** What this system's own messages between those signed in go by. */
const SOCKET = `system.${SYSTEM_ID}`;

/**
 * @type {Map<string, string[]>} Who is writing in each note written together, by Foundry's name for its editor,
 *   as its server last told this user: it tells those writing in the note whenever one comes or goes.
 */
const writers = new Map();

/**
 * @param {object} actor
 * @param {string} method A sheet's.
 * @param {...unknown} args
 */
function tellSheets(actor, method, ...args) {
	for (const app of Object.values(actor?.apps ?? {})) app[method]?.(...args);
}

/**
 * Add words to a note of an Actor's that may be written together, as a blow's lasting mark is added to a
 * Chronicle. The editors open on such a note never hear of a change made to it from outside them, and the next
 * of them to save would save over it: so one of them is given the words as well, and the rest have them from it.
 * Call it just before the update that adds the same words to the note.
 * @param {Actor} actor
 * @param {string} name The note's field.
 * @param {string} html The words added at its foot.
 */
export function addToSharedNote(actor, name, html) {
	if (!canWriteTogether(actor)) return;
	game.socket?.emit(SOCKET, { noteAdded: { actor: actor.id, name, html } });
	tellSheets(actor, "_addToNote", name, html);
}

/**
 * Someone added words to a note that may be open here.
 * @param {{noteAdded?: {actor: string, name: string, html: string}}} message
 * @param {string} userId Who sent it.
 */
function onSocket(message, userId) {
	const added = message?.noteAdded;
	if (!added || typeof added.name !== "string" || typeof added.html !== "string") return;
	const actor = game.actors?.get(added.actor);
	const sender = game.users?.get(userId);
	// Only someone who may write the note itself adds to it.
	if (!actor || !sender || !actor.testUserPermission(sender, "OWNER")) return;
	tellSheets(actor, "_addToNote", added.name, added.html);
}

/**
 * A note written together names its Actor to Foundry, which then uploads every picture pasted or dropped in it
 * as a file of the world's. Most players may not upload, and Foundry refuses theirs with an error. Theirs are
 * left out instead, and the words pasted with them kept: a picture kept inside the text would be sent to
 * everyone writing in the note again with each letter typed after it.
 *
 * Called during init.
 */
export function registerWritingHooks() {
	Hooks.on("createProseMirrorEditor", (uuid, plugins) => {
		if (!SHARED_NOTES.test(uuid) || game.user.can("FILES_UPLOAD")) return;
		plugins.images = new globalThis.ProseMirror.Plugin({ props: { transformPastedHTML: withoutPictures } });
	});
	// A save of someone else's own writing: the editors open on the note here learn what it now holds.
	Hooks.on("updateActor", (actor, changed, options, userId) => {
		if (userId === game.user.id || !options?.[SYSTEM_ID]?.[BY_HAND_OPTION]) return;
		tellSheets(actor, "_onNoteSaved", (name) => foundry.utils.getProperty(changed, name));
	});
	game.socket?.on("pm.usersEditing", (uuid, users) => writers.set(uuid, users));
	game.socket?.on(SOCKET, onSocket);
}

/**
 * @param {HTMLElement} editor
 * @returns {boolean} Whether several people may write in it at once, each seeing the others' words as they come.
 */
const shared = (editor) => editor.hasAttribute("collaborate");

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
 * Saves a sheet's rich text as it's written, and when its page or the sheet is
 * left. A redraw would shut the editor on whoever is writing, so it waits until they stop.
 * @template {typeof foundry.applications.api.DocumentSheetV2} T
 * @param {T} Base
 * @returns {T}
 */
export const WritingMixin = (Base) => class extends Base {
	/** Saves what's written in the open editors once the pen rests. */
	#rest = new RestTimer(() => {
		for (const editor of this.#openEditors()) this.#save(editor);
	});

	/** @type {object|null} The options of the redraw to make once the writing stops. */
	#missed = null;

	/** Whether the sheet's other fields may show less than the document now holds, a redraw for them having waited. */
	#stale = false;

	/** Whether the sheet is closing: a redraw that waited is let go, as one asked for by force would open it again. */
	#closing = false;

	/** @type {WeakMap<HTMLElement, string>} What each editor held when it opened or was last saved: anything else in it is unsaved. */
	#kept = new WeakMap();

	/** @type {Map<string, string>} What this sheet last saved in each field, to know its own saving from someone else's. */
	#sent = new Map();

	/** @type {Promise<void>|null} The save on its way. */
	#sending = null;

	/** @type {WeakMap<HTMLElement, object>} Each open editor's own view of its text. */
	#views = new WeakMap();

	/**
	 * @type {Map<HTMLElement, {sent: boolean, shut: Promise<void>}>} Editors of a note written together that were
	 *   asked to shut, and wait to until the others' editors have their writer's last words.
	 */
	#leaving = new Map();

	/**
	 * @param {HTMLElement} editor
	 * @returns {boolean} Whether some of what was written in it is still to reach the others writing in the note.
	 */
	#unsent(editor) {
		const view = this.#views.get(editor);
		return shared(editor) && Boolean(view && globalThis.ProseMirror.collab.sendableSteps(view.state));
	}

	/**
	 * Shut an editor once the others writing in its note have its writer's last words, or before long if they
	 * never do. Shut at once, it would be saved with words theirs never got, and their next saving would be
	 * without them.
	 * @param {HTMLElement} editor
	 */
	#leave(editor) {
		if (this.#leaving.has(editor)) return;
		const leaving = { sent: false, shut: null };
		const since = Date.now();
		leaving.shut = new Promise((resolve) => {
			const looking = setInterval(() => {
				if (editor.isConnected && this.#unsent(editor) && Date.now() - since < SENT_WAIT) return;
				clearInterval(looking);
				leaving.sent = true;
				// Asked again, it shuts, on v13 as on v14: only being told it isn't open makes v13's save. One shut
				// meanwhile, by a save that found nothing left to send, would open again at being told it's open.
				if (editor.isConnected && editor.matches(OPEN_EDITOR)) {
					editor.open = true;
					editor.open = false;
				}
				this.#leaving.delete(editor);
				resolve();
			}, SENT_RECHECK);
		});
		this.#leaving.set(editor, leaving);
	}

	/**
	 * @param {HTMLElement} editor
	 * @returns {string} What's written in it. v13's editor leaves out what's typed in its HTML view until that's
	 *   shut. Foundry locks that view once someone else writes in the same note, and what it held is theirs no more.
	 */
	#textOf(editor) {
		const html = editor.querySelector(HTML_VIEW);
		if (!html) return editor.value;
		if (!html.disabled) return html.value;
		const view = this.#views.get(editor);
		return view ? globalThis.ProseMirror.dom.serializeString(view.state.doc.content) : editor.value;
	}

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
		const value = this.#textOf(editor);
		const stands = foundry.utils.getProperty(this.document, name);
		const kept = this.#kept.has(editor) ? this.#kept.get(editor) : stands;
		if (!this.isEditable || kept === value) return;
		this.#kept.set(editor, value);
		// Whoever wrote beside them has saved it already.
		if (shared(editor) && !this.#sending && stands === value) return;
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

	/**
	 * Something was written: save it once the pen rests, or before long if it never does.
	 * @param {boolean} [theirs] Whether someone else wrote it, in a note written together.
	 */
	#written(theirs = false) {
		// Something not added yet is saved whole, by its window's own button.
		if (this.document.id) this.#rest.wrote(theirs);
	}

	/** Shut any editor left open, saving what's in it. */
	_finishWriting() {
		if (!this.document.id) return;
		for (const editor of this.#openEditors()) {
			// v13 throws away what's typed in the HTML view unless that's shut first, as its own button does. In a
			// note written together it's shut on v14 as well, or the others' editors would never hear of it.
			const html = editor.querySelector(HTML_VIEW);
			if (html && !html.disabled && (shared(editor) || html.value !== editor.value)) editor.querySelector("[data-action=\"source-code\"]")?.click();
			// Shut, it says so, and is saved as when its save button is pressed.
			editor.open = false;
		}
		this.#rest.stop();
	}

	/** Make the redraw that waited on the writing, if one did. */
	#drawMissed() {
		if (this.#closing) this.#missed = null;
		if (!this.#missed || this.#openEditors().length) return;
		const options = this.#missed;
		this.#missed = null;
		this.render(options);
	}

	/**
	 * A redraw waits while someone is writing. Its own saving never shuts an
	 * editor; any other change does once whoever had it open has gone elsewhere,
	 * someone else's to the same text included, or the old text would be saved over theirs.
	 * A note written together is the one text that isn't so: its editor holds the others' words already.
	 * @override
	 */
	_canRender(options) {
		const allowed = super._canRender(options);
		if (allowed === false || !this.document.id) return allowed;
		// Foundry found this editor too far behind the others to catch up, and draws the sheet again to start it
		// afresh. What it held is out of date, and is swept away unsaved: Foundry has put it on the clipboard.
		if (options.resync) {
			this.#rest.stop();
			this.#missed = null;
			return allowed;
		}
		const editors = this.#openEditors(options.parts);
		if (!editors.length) return allowed;
		// The texts a change to which the editor has already: its own saving, or that of someone writing beside them.
		const holds = (editor) => shared(editor) || this.#isOwn(editor.name, foundry.utils.getProperty(options.renderData ?? {}, editor.name));
		const names = editors.filter(holds).map((editor) => editor.name);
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
		// An editor still sending the others its writer's last words shuts in a moment, and the redraw is made then.
		if (editors.some((editor) => this.#leaving.has(editor))) {
			this.#missed = { ...options };
			this.#stale = true;
			return false;
		}
		return allowed;
	}

	/** @override */
	async _onRender(context, options) {
		this.#stale = false;
		this.#closing = false;
		await super._onRender(context, options);
	}

	/**
	 * A note written together was saved by someone else writing in it, or by Foundry's server for them all. It
	 * now holds that, and anything else in its editor here is unsaved, though this sheet may have saved the same
	 * words before.
	 * @param {(name: string) => unknown} held What a field was saved as, if it was.
	 */
	_onNoteSaved(held) {
		for (const editor of this.#openEditors()) {
			const text = shared(editor) ? held(editor.name) : undefined;
			if (typeof text !== "string") continue;
			this.#kept.set(editor, text);
			// Words it didn't have are saved from here before long, should whoever wrote them never save them.
			if (this.#textOf(editor) !== text) this.#written(true);
		}
	}

	/**
	 * Foundry's server saves a note written together itself every so often, and says so here once it has.
	 * @param {string} html What the note now holds.
	 */
	_onAutosave(html) {
		super._onAutosave?.(html);
		this._onNoteSaved((name) => (foundry.utils.getProperty(this.document, name) === html ? html : undefined));
	}

	/**
	 * Words added to a note written together from outside its editors (addToSharedNote) go in through the one
	 * open here, if this user is the first of those writing in it: Foundry hands them on to the others' editors,
	 * and they're saved as anything written is.
	 * @param {string} name The note's field.
	 * @param {string} html The words, added at its foot.
	 */
	_addToNote(name, html) {
		for (const editor of this.#openEditors()) {
			if (editor.name !== name || !shared(editor) || !this.#views.has(editor)) continue;
			const writing = writers.get(`${this.document.uuid}#${name}`) ?? [];
			if (writing.length && [...writing].sort()[0] !== game.user.id) continue;
			// An HTML view still this writer's own is put into the text first, or shutting it would put the text back as it was.
			const source = editor.querySelector(HTML_VIEW);
			if (source && !source.disabled) editor.querySelector("[data-action=\"source-code\"]")?.click();
			const view = this.#views.get(editor);
			const { doc, tr } = view.state;
			view.dispatch(tr.insert(doc.content.size, globalThis.ProseMirror.dom.parseString(html).content));
		}
	}

	/** @override */
	_attachFrameListeners() {
		super._attachFrameListeners();
		// Fired as an editor opens, for what it should have besides Foundry's own.
		this.element.addEventListener("plugins", (event) => {
			// Whether the last change to the text was someone else's, in a note written together.
			let theirs = false;
			event.plugins.bastionlandAutosave = new globalThis.ProseMirror.Plugin({
				appendTransaction: (transactions) => {
					const changes = transactions.filter((transaction) => transaction.docChanged);
					if (changes.length) theirs = changes.every((transaction) => transaction.getMeta(THEIRS) !== undefined);
					return null;
				},
				view: (opened) => {
					const editor = opened.dom.closest("prose-mirror");
					if (editor) this.#views.set(editor, opened);
					return {
						update: (view, before) => {
							if (!view.state.doc.eq(before.doc)) this.#written(theirs);
						}
					};
				}
			});
		});
		// Heard on its way down, as it doesn't bubble.
		this.element.addEventListener("open", (event) => {
			if (event.target.matches?.("prose-mirror")) this.#kept.set(event.target, event.target.value);
		}, { capture: true });
		// Asked of an editor about to shut, by its button, by its page being turned or by the sheet closing.
		this.element.addEventListener("save", (event) => {
			const editor = event.target;
			if (!editor.matches?.("prose-mirror")) return;
			if (!this.#leaving.get(editor)?.sent && this.#unsent(editor)) {
				event.preventDefault();
				this.#leave(editor);
				return;
			}
			// It shuts now, and v14's takes its text from its HTML view while that's there. One Foundry locked holds
			// the note as it was before someone else wrote in it, which would be kept as the editor's text, and saved.
			const html = editor.querySelector(HTML_VIEW);
			if (html?.disabled) html.remove();
		});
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
		this.#closing = true;
		this._finishWriting();
		// Closed under an editor still sending its last words, the sheet would take them with it unsaved.
		await Promise.all([...this.#leaving.values()].map((leaving) => leaving.shut));
		this.#missed = null;
		await super._preClose(options);
	}
};
