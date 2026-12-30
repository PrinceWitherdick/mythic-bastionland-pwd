import { isV13 } from "../compat.js";

/*
 * A sheet that saves as each field changes is drawn again by its own save,
 * and drawing puts every field back to its saved value. Foundry puts the focus
 * back, but not what was being typed in the next field meanwhile. These keep
 * that, from a part's `_preSyncPartState` to its `_syncPartState`.
 *
 * A box of prose saves as it's typed in (save-as-typed.js), and the redraw its
 * own save makes waits until it's left. Someone else's change still draws the
 * sheet again under the cursor, maybe with nothing unsaved in the box: the
 * cursor is put back where it was all the same, and the box scrolled as it was.
 */

/**
 * Note what's typed and not yet saved in the field in use, and which folds are
 * open: v14 keeps a `details[data-sync]` open or shut itself, v13 doesn't.
 * @param {HTMLElement} priorElement The part as it was.
 * @param {object} state The state Foundry carries across the redraw.
 */
export function noteDraft(priorElement, state) {
	if (isV13()) state.folds = Object.fromEntries([...priorElement.querySelectorAll("details[data-sync]")].map((fold) => [fold.dataset.sync, fold.open]));
	const field = priorElement.querySelector(":is(input, textarea):focus");
	if (!field?.name) return;
	if (field.value !== field.defaultValue) {
		state.draft = { name: field.name, value: field.value, start: field.selectionStart, end: field.selectionEnd };
	}
	if (field.localName === "textarea") {
		state.caret = { name: field.name, start: field.selectionStart, end: field.selectionEnd, scroll: field.scrollTop };
	}
}

/**
 * Put back what `noteDraft` noted, over the part drawn afresh.
 * @param {HTMLElement} newElement The part as now drawn.
 * @param {object} state
 */
export function putBackDraft(newElement, state) {
	for (const [id, open] of Object.entries(state.folds ?? {})) {
		const fold = newElement.querySelector(`details[data-sync="${id}"]`);
		if (fold) fold.open = open;
	}
	// Both are of the one field that was in use.
	const kept = state.caret ?? state.draft;
	const field = kept && [...newElement.querySelectorAll(":is(input, textarea)[name]")].find(({ name }) => name === kept.name);
	if (!field) return;
	if (state.draft) field.value = state.draft.value;
	// Someone else's words may have made it shorter meanwhile.
	const within = (place) => Math.min(place, field.value.length);
	field.setSelectionRange?.(within(kept.start), within(kept.end));
	if (state.caret) field.scrollTop = state.caret.scroll;
}

/**
 * A sheet that keeps what's typed, and its folds, across each redraw.
 * @param {typeof foundry.applications.api.ApplicationV2} Base
 */
export const KeepDraftMixin = (Base) => class extends Base {
	/** @override */
	_preSyncPartState(partId, newElement, priorElement, state) {
		super._preSyncPartState(partId, newElement, priorElement, state);
		noteDraft(priorElement, state);
	}

	/** @override */
	_syncPartState(partId, newElement, priorElement, state) {
		super._syncPartState(partId, newElement, priorElement, state);
		putBackDraft(newElement, state);
	}
};
