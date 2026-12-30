/**
 * A box of plain text is saved by its window once the browser says it changed,
 * which it says as the box is left. A window closed with Escape, or lost to a
 * reload, with the cursor still in the box never hears of what was typed. Here
 * the window is told as well once the typing rests, and as it closes, the same
 * way the browser tells it.
 *
 * Only boxes of prose: a name or a number half typed isn't one to act on.
 */
import { RestTimer } from "../sheets/writing.js";
import { TYPING, renderWhenIdle } from "./ui.js";

/** A box of plain text someone may write in. */
const BOX = "textarea:not(:disabled):not([readonly])";

/**
 * Tell a window of what's typed in its boxes of plain text once the typing
 * rests, or before long if it never does.
 * @param {HTMLElement} root The window, which outlasts each redraw of what's in it.
 * @returns {{finish: () => void, inUse: () => HTMLTextAreaElement|null}} `finish` tells it at once of what's
 *   typed in the box in use, as when the window closes. `inUse` gives the box the cursor is in, if it's been typed in.
 */
export function saveAsTyped(root) {
	/** @type {HTMLTextAreaElement|null} The box typed in. */
	let typing = null;
	/** @type {WeakMap<HTMLElement, string>} What each box held when its window was last told of it. */
	const told = new WeakMap();
	/** @type {WeakSet<HTMLElement>} The boxes typed in since they were drawn. */
	const used = new WeakSet();

	const stop = () => {
		rest.stop();
		typing = null;
	};

	/**
	 * @returns {HTMLTextAreaElement|null} The box drawn in place of the one typed in, the window having been drawn
	 *   again meanwhile: the one of its name, wherever the cursor has gone since, or failing that the one it's in.
	 *   What was typed is put back in it (keep-draft.js), which the browser never calls a change as it's left.
	 */
	const drawnInPlace = () => {
		const named = typing?.name ? [...root.querySelectorAll(BOX)].find((box) => box.name === typing.name) : null;
		return named ?? root.querySelector(`${BOX}:focus`);
	};

	/** Say the box in use changed, as the browser does when it's left, if it holds anything its window hasn't heard of. */
	const finish = () => {
		const box = typing?.isConnected ? typing : drawnInPlace();
		stop();
		// It may have been locked since.
		if (!box?.matches(BOX) || box.value === (told.get(box) ?? box.defaultValue)) return;
		box.dispatchEvent(new Event("change", { bubbles: true }));
	};

	const rest = new RestTimer(finish);

	root.addEventListener("input", (event) => {
		const box = event.target;
		if (!box?.matches?.(BOX)) return;
		typing = box;
		used.add(box);
		rest.wrote();
	});
	// Heard before the window hears it, whoever says so: the browser as the box is left, or `finish`.
	root.addEventListener("change", (event) => {
		const box = event.target;
		if (!box?.matches?.(BOX)) return;
		told.set(box, box.value);
		if (box === typing) stop();
	}, { capture: true });

	const inUse = () => {
		const box = root.querySelector(`${BOX}:focus`);
		return box && used.has(box) ? box : null;
	};

	return { finish, inUse };
}

/**
 * A window whose boxes of plain text save as they're typed in, and as it closes.
 * Each box must already save when the browser says it changed. A redraw must
 * leave the box in use alone, by waiting on it (`renderWhenIdle`) or by
 * putting back what's typed (keep-draft.js). A sheet drawn again by each save of
 * its own document needs neither for the save of a box typed in: that redraw
 * waits here until the box is left.
 * @template {typeof foundry.applications.api.ApplicationV2} T
 * @param {T} Base
 * @returns {T}
 */
export const SaveAsTypedMixin = (Base) => class extends Base {
	/** @type {ReturnType<typeof saveAsTyped>|null} */
	#typed = null;

	/**
	 * A sheet is drawn again by each save of its document, and a box saved as it's typed in would be drawn again
	 * under the cursor: as tall as it was first drawn, with nothing left for Ctrl+Z to undo, and cutting off a
	 * letter still being composed. So the redraw of the part it's in waits until it's left, which is when a box
	 * saved only as it's left was drawn again. The rest is drawn at once, and so is anyone else's change.
	 * @override
	 */
	_canRender(options) {
		const allowed = super._canRender(options);
		const box = this.#typed?.inUse();
		if (allowed === false || !box || options.force || !this.#ownSaving(options)) return allowed;
		const parts = options.parts ?? Object.keys(this.parts ?? {});
		const held = parts.filter((part) => this.parts?.[part]?.contains(box));
		if (!held.length) return allowed;
		const others = parts.filter((part) => !held.includes(part));
		if (others.length) this.render({ ...options, parts: others });
		renderWhenIdle(this, { parts: held, busy: TYPING });
		return false;
	}

	/**
	 * @param {object} options A render's.
	 * @returns {boolean} Whether it comes of this user's own change to the window's document, as the saving of a box does.
	 */
	#ownSaving(options) {
		const document = this.document;
		return Boolean(document) && options.renderContext === `update${document.documentName}` && document._stats?.lastModifiedBy === game.user.id;
	}

	/** @override */
	_attachFrameListeners() {
		super._attachFrameListeners();
		this.#typed = saveAsTyped(this.element);
	}

	/** @override */
	async _preClose(options) {
		this.#typed?.finish();
		await super._preClose(options);
	}

	/**
	 * The window's frame is let go once it's shut, and what listened on it with it.
	 * @override
	 */
	_tearDown(options) {
		super._tearDown(options);
		this.#typed = null;
	}
};
