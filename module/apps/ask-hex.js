import { sceneGeometry } from "../actions/realm.js";
import { pickHexAside } from "../canvas/hex-pick.js";
import { hexNumbering } from "../rules/hex-numbers.js";
import { inRealm } from "../rules/realm-geometry.js";
import { shownRange, storedHex } from "../rules/realm-growth.js";
import { inputDialog } from "./ui.js";

/** The windows waiting on an answer, so a second click doesn't ask twice. */
const asking = new WeakSet();

/**
 * Ask the Referee for a hex of a Realm: clicked on the map while the Realm is
 * the Scene there, the window that asks folding out of the way meanwhile, or
 * else given by its column and row.
 * @param {foundry.applications.api.ApplicationV2} app The window that asks.
 * @param {Scene} scene The Realm.
 * @param {object} words
 * @param {string} words.pick What the notification asks for, on the map.
 * @param {(hex: {col: number, row: number}) => string} words.label What the word over the hex under the pointer says.
 * @param {string} words.title The dialog's title, where there's no map to click.
 * @param {string} words.icon  The dialog's icon.
 * @param {string} words.ok    The dialog's button.
 * @returns {Promise<{col: number, row: number}|null>} Null if they gave up, gave a hex outside the Realm, or are still
 *   being asked by this window.
 */
export async function askForHex(app, scene, words) {
	if (asking.has(app)) return null;
	asking.add(app);
	try {
		return await askOnce(app, scene, words);
	} finally {
		asking.delete(app);
	}
}

/** @type {typeof askForHex} */
async function askOnce(app, scene, { pick, label, title, icon, ok }) {
	if (canvas?.ready && canvas.scene?.id === scene.id) return pickHexAside(app, scene, { message: pick, label });
	const g = sceneGeometry(scene);
	const numbering = hexNumbering(scene);
	const answer = await inputDialog({
		title,
		icon,
		template: "track-hex",
		// The numbers the hexes are shown by, which run below 1 on a map grown north or west with its numbers kept.
		context: shownRange(g, numbering),
		ok: { label: ok, icon }
	});
	const hex = answer && storedHex({ col: Number(answer.col), row: Number(answer.row) }, numbering);
	return inRealm(g, hex) ? hex : null;
}
