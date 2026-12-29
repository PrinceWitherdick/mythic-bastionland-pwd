import { isActiveGM } from "../active-gm.js";
import { SYSTEM_ID } from "../system-id.js";

/** The colour of the Journal folders the system makes: the hexes', the Sites' and their entries'. */
export const JOURNAL_FOLDER_COLOR = "#5a5046";

/** The flag that marks the Actors folder NPCs are kept in, so renaming or moving it is safe. */
export const NPC_FOLDER_FLAG = "npcFolder";

/** The flag that marks a Knight's own Actors folder. It holds the Knight's id. */
export const KNIGHT_FOLDER_FLAG = "knight";

/** The flag that marks the Actors folder every Knight of the Company's folder is in. */
export const COMPANY_FOLDER_FLAG = "company";

/**
 * @param {string} type The documents it holds, such as "JournalEntry".
 * @param {string} key The flag that marks it.
 * @param {unknown} value What the flag holds.
 * @returns {Folder|null} The folder the flag marks, if there's one.
 */
export const findFlaggedFolder = (type, key, value) => game.folders?.find((folder) => folder.type === type && folder.getFlag(SYSTEM_ID, key) === value) ?? null;

/**
 * A flagged folder still under the name the system once gave it takes the
 * one it gives now, by the active GM. One the Referee named for themselves
 * is left as they named it.
 * @param {string} type The documents it holds.
 * @param {string} key The flag that marks it.
 * @param {string} oldName
 * @param {string} newName
 * @returns {Promise<Folder|null>} The folder renamed, if it was.
 */
export async function renameOldFlaggedFolder(type, key, oldName, newName) {
	if (!isActiveGM()) return null;
	const folder = findFlaggedFolder(type, key, true);
	if (folder?.name !== oldName || oldName === newName) return null;
	return folder.update({ name: newName });
}

/**
 * Move actors into a folder in one go, rather than a write apiece.
 * @param {Actor[]} actors Any there already stay as they are.
 * @param {string|null} folder Its id, or null for the top of the directory.
 */
export async function moveActors(actors, folder) {
	const moves = actors.filter((actor) => (actor.folder?.id ?? null) !== folder).map((actor) => ({ _id: actor.id, folder }));
	if (moves.length) await Actor.implementation.updateDocuments(moves);
}

/**
 * A folder found by one of the system's flags, so it's found again whatever
 * it's renamed to or moved under, and made the first time it's wanted.
 * @param {string} type The documents it holds, such as "JournalEntry".
 * @param {string} key The flag that marks it.
 * @param {unknown} value What the flag holds.
 * @param {object} data The rest of the folder made when there's none: its name, colour and so on.
 * @returns {Promise<Folder|null>} Null when it couldn't be made, so what goes in it goes at the top level instead.
 */
export async function flaggedFolder(type, key, value, data) {
	const existing = findFlaggedFolder(type, key, value);
	if (existing) return existing;
	try {
		return await foundry.utils.getDocumentClass("Folder").create({ ...data, type, flags: { [SYSTEM_ID]: { [key]: value } } });
	} catch (error) {
		console.warn(`${SYSTEM_ID} | Couldn't make the folder ${data.name}`, error);
		return null;
	}
}
