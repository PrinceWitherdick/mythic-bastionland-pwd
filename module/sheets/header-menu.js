import { isV13 } from "../compat.js";

/** Foundry's own action for the passport button it hangs beside Close. */
const COPY_UUID = "copyUuid";

/**
 * Offer an entry in the menu under Toggle Controls on the sheets of actors
 * this user owns, for a rule the sheets needn't know of. Called during init.
 * @param {(actor: Actor) => {action: string, icon: string, label: string, onClick: () => unknown}|null} entryFor
 *   The entry for that actor as they stand now, or null for none.
 */
export function addActorMenuEntry(entryFor) {
	Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
		const actor = app.document;
		const entry = actor?.documentName === "Actor" && actor.isOwner ? entryFor(actor) : null;
		if (entry) controls.push(entry);
	});
}

/**
 * Moves Foundry's Copy Document UUID button out of a sheet's title bar and
 * into the menu under Toggle Controls, last of its entries. A sheet with an
 * entry of its own to add there overrides `_getHeaderControls`.
 * @template {typeof foundry.applications.api.DocumentSheetV2} T
 * @param {T} Base
 * @returns {T}
 */
export const HeaderMenuMixin = (Base) => class extends Base {
	/** @override */
	async _renderFrame(options) {
		const frame = await super._renderFrame(options);
		// Taken down once drawn, since v13 writes the button straight into the frame.
		frame.querySelector(`.window-header > [data-action=${COPY_UUID}]`)?.remove();
		return frame;
	}

	/** @override */
	_getHeaderControls() {
		const controls = super._getHeaderControls();
		// Something not saved yet has no UUID, and Foundry offers no button for it either.
		if (this.document.id) controls.push({
			action: COPY_UUID,
			icon: "fa-solid fa-passport",
			label: isV13() ? "SHEETS.CopyUuid" : "APPLICATION.ACTIONS.CopyUuid"
		});
		return controls;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// v14 asks for the entries as the menu opens. v13 writes them with the frame, so one
		// that comes and goes with the document, such as New Knight, would be left as it was.
		if (isV13() && this.hasFrame && !options.isFirstRender) this._updateFrame({ window: {} });
	}
};
