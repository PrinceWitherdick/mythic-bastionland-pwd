import { knightTypeFromName, presetEntry } from "./creation.js";
import { isKnight } from "./knight-types.js";

/**
 * A Knight made ahead of the game for a player to pick up (p6): the GM makes
 * them with Create Actor and gives them to a player, who chooses the Knight
 * themself. Until somebody does, the sheet is an empty page with a button for
 * the chooser; see templates/actor/knight-unchosen.hbs.
 *
 * The GM may say which Knight they are first, as where the players rolled
 * theirs at the table: it's written where a chosen Knight's is, in
 * `system.knightType`, so nobody else can become that Knight meanwhile, and
 * the chooser then rolls only the rest.
 */

/** Set on a Knight made blank, and cleared once they're chosen or filled in by hand. */
export const UNCHOSEN_FLAG = "unchosen";

/** The player a GM gave the Knight to, whose sheet opens for them. Cleared once it has. */
export const OFFERED_FLAG = "offeredTo";

/**
 * Whether a Knight is being made blank, as the Create Actor form makes one: a
 * name, a type and a folder, with no system data, items or effects. A Knight
 * that arrives whole, from a compendium, the chooser or as a Squire, brings
 * them along.
 * @param {object} data What the Actor is being created from.
 * @returns {boolean}
 */
export function isBlankKnightData(data) {
	return isKnight(data) && !data.system && !data.items?.length && !data.effects?.length;
}

/**
 * The player who holds a Knight: the first one who isn't a GM and owns them.
 * @param {Record<string, number>} ownership The Actor's ownership.
 * @param {{id: string, isGM: boolean}[]} users
 * @param {number} owner The Owner level.
 * @returns {string} Their id, or "" where no player does.
 */
export function playerHolding(ownership, users, owner) {
	return users.find((user) => !user.isGM && ownership?.[user.id] >= owner)?.id ?? "";
}

/**
 * @typedef {object} PresetOption One Knight in the list a Referee sets a blank Knight from.
 * @property {string} value     What the sheet keeps them as, such as "Lantern".
 * @property {string} label     Their name, after their roll for a Knight of the book, and who has them where somebody does.
 * @property {boolean} selected Whether the blank Knight is set to be them.
 * @property {boolean} disabled Whether another character already is them, or the player couldn't be shown them.
 */

/**
 * The Knights a Referee may set a blank Knight to be, for the list on its
 * empty page: the book's in book order, then any the Referee wrote. A Knight
 * another character is can't be set, and says whose; nor can a written one the
 * player couldn't be shown in the chooser. One with no name, as the book's are
 * before it's imported, is left out.
 * @param {object} [choices]
 * @param {{d6: number, d12: number, roll: string, knight: object|null}[]} [choices.book]
 * @param {{roll: string, knight: object|null}[]} [choices.own] Each by their ref (rules/knight-refs.js).
 * @param {Map<string, string>} [choices.taken] From takenKnights, without the blank Knight themself.
 * @param {(knight: object) => boolean} [choices.ready] Whether a written Knight may be shown to the player.
 * @param {string} [choices.current] What the blank Knight is set to be, or "".
 * @param {(name: string) => string} [takenLabel] Says who has a Knight.
 * @param {string} [unreadyLabel] Says a written Knight isn't ready for players.
 * @returns {{book: PresetOption[], own: PresetOption[], other: string}} `other` is what they're set to be
 *   where no Knight listed is called that, as after the rulebook is taken out of the world.
 */
export function presetOptions({ book = [], own = [], taken = new Map(), ready = () => true, current = "" } = {}, takenLabel = (name) => name, unreadyLabel = "") {
	const set = presetEntry(current, [...book, ...own]);
	const option = (entry, prefix) => {
		const { name } = entry.knight;
		const selected = entry === set;
		const takenBy = selected ? null : taken.get(entry.roll);
		// Said of the one they're set to be too, as where the Referee took that Knight back from the players since.
		const unready = Boolean(entry.knight.own) && !ready(entry.knight);
		const why = takenBy ? takenLabel(takenBy) : unready ? unreadyLabel : "";
		return {
			value: knightTypeFromName(name),
			label: `${prefix}${name}${why ? ` (${why})` : ""}`,
			selected,
			disabled: Boolean(takenBy) || (unready && !selected)
		};
	};
	const named = (entry) => Boolean(entry.knight?.name);
	return {
		book: book.filter(named).map((entry) => option(entry, `${entry.d6}-${entry.d12} `)),
		own: own.filter(named).map((entry) => option(entry, "")),
		other: set ? "" : knightTypeFromName(current)
	};
}

/**
 * The ownership that gives a Knight to one player in place of whoever held
 * them. The players who did go back to the default; the GMs and the default
 * are left as they were.
 * @param {Record<string, number>} ownership The Actor's ownership.
 * @param {string} userId The player to give them to, or "" for nobody.
 * @param {{id: string, isGM: boolean}[]} users
 * @param {number} owner The Owner level.
 * @returns {Record<string, number>}
 */
export function ownershipGivenTo(ownership, userId, users, owner) {
	const given = { ...ownership };
	for (const user of users) if (!user.isGM && given[user.id] >= owner) delete given[user.id];
	if (userId) given[userId] = owner;
	return given;
}
