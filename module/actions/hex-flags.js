import { warn } from "../chat/cards.js";
import { deletionEntry, replacementEntry } from "../compat.js";
import { changedHexes } from "../rules/journey.js";
import { keyedSerialWrites } from "../rules/queue.js";
import { SYSTEM_ID } from "../system-id.js";
import { expansionUnderWay, isRealmScene } from "./realm.js";

/**
 * How a Scene flag that keeps something for each hex of a Realm, such as the
 * Lay of the Land's notes or the Company's visits, is changed: one write at a
 * time, and only the hexes that changed, each written whole or taken out, so a
 * change to another hex, or to the Realm itself, isn't written over, and what
 * was rubbed out of a hex really goes. GMs only. Nothing is written while
 * the Realm's map is being expanded (expansionUnderWay), as its hexes move
 * under it: a hex picked before would be written in the wrong place, or the
 * write lost under the expansion's own.
 * @param {object} options
 * @param {string} options.flag The flag, under the system's own.
 * @param {number} options.version Written beside the hexes.
 * @param {(scene: Scene) => {hexes: Record<string, object>}} options.read The flag as it stands.
 * @param {(after: object) => object} [options.besides] Other keys of the flag to write, by their own names.
 * @returns {((scene: Scene, edit: (before: object) => object) => Promise<boolean>) & {change: (edit: (before: object) => object) => HexFlagChange}}
 *   Changes the flag on a Realm Scene by `edit`, which hands back what it was given where nothing changes,
 *   and a new record only for the hexes it changes. Says whether anything was written. Its `change` is the
 *   same edit made up for writeHexFlags, to go in one write with another flag's.
 */
export function hexFlagEditor({ flag, version, read, besides = () => ({}) }) {
	const flagPath = (...parts) => `flags.${SYSTEM_ID}.${flag}.${parts.join(".")}`;
	const change = (edit) => (scene) => {
		const before = read(scene);
		const after = edit(before);
		const keys = after === before ? [] : changedHexes(before, after);
		if (!keys.length) return {};
		const update = { [flagPath("version")]: version };
		for (const [key, value] of Object.entries(besides(after))) update[flagPath(key)] = value;
		// A hex forgotten is a key taken out, rather than an empty record left behind.
		for (const key of keys) {
			const record = after.hexes[key];
			const [path, value] = record ? replacementEntry(flagPath("hexes", key), record) : deletionEntry(flagPath("hexes", key));
			update[path] = value;
		}
		return update;
	};
	return Object.assign((scene, edit) => writeHexFlags(scene, [change(edit)]), { change });
}

/** One queue a Scene for every such flag, so a write to several of them waits on each write to that Scene before it. */
const queues = keyedSerialWrites();

/**
 * @typedef {(scene: Scene) => object} HexFlagChange Reads one flag as it stands and gives its part of the Scene's
 *   update, empty where nothing changes.
 */

/**
 * Change several of these flags in one write, so everybody is sent the Scene
 * once, and all of it is written or none is. GMs only.
 * @param {Scene} scene
 * @param {HexFlagChange[]} changes Each from a hexFlagEditor's `change`, one for a flag.
 * @returns {Promise<boolean>} Whether anything was written.
 */
export function writeHexFlags(scene, changes) {
	if (!game.user.isGM || !isRealmScene(scene)) return Promise.resolve(false);
	if (refusedWhileExpanding(scene)) return Promise.resolve(false);
	return queues(scene.id)(async () => {
		// An expansion begun while this write waited its turn.
		if (refusedWhileExpanding(scene)) return false;
		const update = Object.assign({}, ...changes.map((change) => change(scene)));
		if (!Object.keys(update).length) return false;
		await scene.update(update);
		return true;
	});
}

/**
 * @param {Scene} scene
 * @returns {boolean} Whether the Realm's map is being expanded, the Referee told so.
 */
function refusedWhileExpanding(scene) {
	if (!expansionUnderWay(scene)) return false;
	warn("realm.hexesExpanding");
	return true;
}
