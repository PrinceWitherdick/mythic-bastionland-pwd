/**
 * The Knights and Seers to choose from: the book's, from the art index, and
 * the ones the Referee wrote that this user may see. Kept apart from
 * art-index.js, which own-knights.js mustn't import, and asked for only where
 * a Knight or Seer is looked up to be chosen or filled in, never where the
 * art index is written back or read for the book alone.
 */
import { findByRoll, loadArtIndex } from "../book-art/art-index.js";
import { spreads } from "../rules/book-art.js";
import { takenKnights } from "../rules/creation.js";
import { findByRef, refOf } from "../rules/knight-refs.js";
import { withOwnKnights } from "../rules/own-knights.js";
import { allowsDuplicateKnights, knightRows } from "./knights.js";
import { ownKnightIndexEntries } from "./own-knights.js";

/**
 * @param {object|null} [index] The art index, when it's been loaded already.
 * @returns {Promise<object>} The art index with the written Knights and Seers after the book's.
 *   Without an import, there are only the written ones.
 */
export async function knightIndex(index) {
	return withOwnKnights(index === undefined ? await loadArtIndex() : index, ownKnightIndexEntries());
}

/**
 * @typedef {object} KnightEntry One Knight there is to choose.
 * @property {number} [d6]     Of the book's alone, as is `d12`.
 * @property {number} [d12]
 * @property {string} roll     Their ref (rules/knight-refs.js).
 * @property {number|null} page
 * @property {object|null} knight Null for a roll the import hasn't named.
 * @property {object|null} seer
 */

/**
 * Every Knight there is to choose: the book's in book order, with whatever the
 * art index knows of each, then the written ones sharing no book Knight's
 * name, as the two would be one on a sheet.
 * @param {object|null} index The art index.
 * @returns {{book: KnightEntry[], own: KnightEntry[]}} The written ones are those this user may choose.
 */
export function knightEntries(index) {
	const { knights, seers } = withOwnKnights(index, ownKnightIndexEntries());
	return {
		book: spreads().map(({ d6, d12, roll, knightPage }) => ({ d6, d12, roll, page: knightPage, knight: findByRoll(knights, roll), seer: findByRoll(seers, roll) })),
		own: knights.filter((knight) => knight.own).map((knight) => {
			const roll = refOf(knight);
			return { roll, page: null, knight, seer: findByRef(seers, roll) };
		})
	};
}

/**
 * Who already is which of the Knights there are to choose.
 * @param {{book: KnightEntry[], own: KnightEntry[]}} entries From knightEntries.
 * @param {string|null} [exceptId] The Knight being chosen for, who is never in their own way.
 * @returns {Map<string, string>} From takenKnights; empty where the Referee lets two characters be the same Knight,
 *   and for a practice Knight, who may be anybody.
 */
export function takenEntries({ book, own }, exceptId = null) {
	if (allowsDuplicateKnights(exceptId ? game.actors?.get(exceptId) : null)) return new Map();
	return takenKnights(knightRows(), [...book, ...own].map((entry) => entry.knight).filter(Boolean), exceptId);
}
