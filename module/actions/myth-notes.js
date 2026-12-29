import { MYTH_NOTES_VERSION, normaliseMythNotes, withMythNote, withNumbersSwapped, withoutResolved } from "../rules/myth-notes.js";
import { serialWrites } from "../rules/queue.js";
import { deletionEntry, replacementEntry } from "../compat.js";
import { SYSTEM_ID } from "../system-id.js";
import { getRealm, isRealmScene } from "./realm.js";

/**
 * What the GM has written about each Myth of a Realm, and whether the group
 * feels it's resolved (p27), kept on the Realm's Scene.
 */

/** The Scene flag holding the GM's notes on a Realm's Myths. */
export const MYTH_NOTES_FLAG = "mythNotes";

/**
 * @param {Scene|null} scene
 * @returns {import("../rules/myth-notes.js").MythNotes} Empty for a Scene that isn't a Realm.
 */
export function getMythNotes(scene) {
	return normaliseMythNotes(isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, MYTH_NOTES_FLAG) : null);
}

/**
 * The Realm as its living Myths see it: a resolved Myth shows no Omen and
 * nobody tells of it, even in its own hex, until another replaces it (p27).
 * @param {Scene} scene A Realm Scene.
 * @param {object} [realm] The Realm as already read from it, so it isn't read again.
 * @returns {object} The Realm, without its resolved Myths.
 */
export const liveRealm = (scene, realm = getRealm(scene).realm) => withoutResolved(realm, getMythNotes(scene));

/** Myth note writes, taken one at a time. */
const queueMythWrite = serialWrites();

/** @returns {string} An update path into the flag. */
const flagPath = (...parts) => `flags.${SYSTEM_ID}.${MYTH_NOTES_FLAG}.${parts.join(".")}`;

/**
 * What writes one Myth's record. It is written over whole, so a part taken out
 * of it, such as an Omen's last linked Scene, goes.
 * @param {import("../rules/myth-notes.js").MythNotes} notes
 * @param {number} number
 * @returns {[string, unknown]} The update's path and value.
 */
function recordEntry(notes, number) {
	const path = flagPath("myths", String(number));
	const kept = notes.myths[number];
	return kept ? replacementEntry(path, kept) : deletionEntry(path);
}

/**
 * Change what's kept about one Myth, writing that Myth's own path. GMs only.
 * @param {Scene} scene
 * @param {{number: number, d6: number, d12: number}} myth
 * @param {MythNoteChanges|((notes: import("../rules/myth-notes.js").MythNotes) => MythNoteChanges)} changes
 *   Or what to change, worked out from the notes as the write before left them.
 * @returns {Promise<boolean>} Whether anything was written.
 * @typedef {{note?: string, resolved?: boolean, scenes?: import("../rules/omen-scenes.js").OmenScenes, glory?: string[]}} MythNoteChanges
 */
export function editMythNote(scene, myth, changes) {
	if (!game.user.isGM || !isRealmScene(scene) || !myth) return Promise.resolve(false);
	return queueMythWrite(async () => {
		const before = getMythNotes(scene);
		const after = withMythNote(before, myth, typeof changes === "function" ? changes(before) : changes);
		if (after === before) return false;
		const [path, value] = recordEntry(after, myth.number);
		await scene.update({ [flagPath("version")]: MYTH_NOTES_VERSION, [path]: value });
		return true;
	});
}

/**
 * Move what's kept about the Realm's numbers with the Myths that trade them
 * (actions/myth-numbers.js): notes, resolved, linked Scenes, Glory given. GMs
 * only.
 * @param {Scene} scene
 * @param {import("../rules/realm-myths.js").MythTrade[]} trades Made in turn.
 * @returns {Promise<boolean>} Whether anything was written.
 */
export function swapMythNoteNumbers(scene, trades) {
	if (!game.user.isGM || !isRealmScene(scene)) return Promise.resolve(false);
	return queueMythWrite(async () => {
		const before = getMythNotes(scene);
		const after = trades.reduce((notes, { from, to }) => withNumbersSwapped(notes, from, to), before);
		if (after === before) return false;
		const numbers = [...new Set(trades.flatMap(({ from, to }) => [from, to]))];
		await scene.update(Object.fromEntries([[flagPath("version"), MYTH_NOTES_VERSION], ...numbers.map((number) => recordEntry(after, number))]));
		return true;
	});
}
