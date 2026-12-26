/**
 * What a Strange Knight's Curse and Roar hold over a fight's turns (the blog's
 * "Strange Knights"), read back off the card the Feat was told on, as a landed
 * Gambit's mark is (rules/gambit-marks.js), so nothing is written to anybody:
 *
 *   Curse  its target counts as Exposed, from the Knight's next turn until the
 *          target's own next turn begins
 *   Roar   each ally has +1 Armour and +d6 on their Attacks, until the
 *          Knight's next turn begins; several Roars add up
 *
 * Outside a Combat nobody has a next turn, so there the table keeps count.
 * Pure, so it can be tested without Foundry.
 */
import { comparePlaces, nextTurn, placeNow } from "./gambit-marks.js";

/** The Feats that outlast the turn they're used on. */
export const FEAT_MARKS = Object.freeze(["curse", "roar"]);

/** What one Roar gives an ally. */
export const ROAR_ARMOUR = 1;
export const ROAR_DIE = 6;

/**
 * @typedef {object} FeatMark What a card keeps of a Feat that lasts.
 * @property {string} key One of FEAT_MARKS.
 * @property {string} by The Knight's actor UUID.
 * @property {string} byName
 * @property {{combat: string, round: number, turn: number, combatant: string|null}} place Where the Combat stood.
 * @property {string|null} target Who is Cursed, by their actor's UUID. Null for a Roar.
 * @property {string[]} [cleared] Those whose sheet cleared it early, by actor UUID.
 */

/**
 * @param {unknown} kept A card's flag.
 * @returns {FeatMark|null}
 */
export function readFeatMark(kept) {
	if (!kept || !FEAT_MARKS.includes(kept.key) || !kept.place?.combat || typeof kept.by !== "string") return null;
	return kept.key === "curse" && typeof kept.target !== "string" ? null : kept;
}

/**
 * When a Feat's mark begins and stops holding.
 * @param {FeatMark} mark
 * @param {object} turns
 * @param {number|null} turns.byTurn The Knight's place in the turn order now.
 * @param {number|null} [turns.targetTurn] The Cursed foe's.
 * @param {(id: string) => number|null} [turns.turnOfCombatant] As placeNow takes it.
 * @returns {{from: import("./gambit-marks.js").Place, until: import("./gambit-marks.js").Place}}
 */
export function featMarkSpan(mark, { byTurn = null, targetTurn = null, turnOfCombatant = () => null }) {
	const laid = placeNow(mark.place, turnOfCombatant);
	// A Knight who has left the fight has no next turn in it, so the next round's beginning stands for it.
	const next = Number.isInteger(byTurn) ? nextTurn(laid, byTurn) : { round: laid.round + 1, turn: 0 };
	if (mark.key === "roar") return { from: laid, until: next };
	return { from: next, until: Number.isInteger(targetTurn) ? nextTurn(next, targetTurn) : { round: next.round + 1, turn: next.turn } };
}

/**
 * @param {FeatMark} mark
 * @param {{from: object, until: object}} span From featMarkSpan.
 * @param {{combat: string, round: number, turn: number}|null} now
 * @returns {boolean} Whether it holds now, in the Combat it was used in.
 */
export const featMarkHolds = (mark, span, now) => Boolean(now) && now.combat === mark.place.combat
	&& comparePlaces(now, span.from) >= 0 && comparePlaces(now, span.until) < 0;

/** @param {{key: string}[]} marks From marksOn. @returns {boolean} Whether a Curse has them Exposed. */
export const cursedExposed = (marks) => marks.some((mark) => mark.key === "curse");

/** @param {{key: string}[]} marks @returns {number} The Armour their allies' Roars give them now. */
export const roarArmour = (marks) => marks.filter((mark) => mark.key === "roar").length * ROAR_ARMOUR;
