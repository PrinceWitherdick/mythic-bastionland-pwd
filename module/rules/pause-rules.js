/**
 * The Basic Rules (p8) shown one at a time while the game is paused: which
 * there are, and which is up when.
 *
 * Every client works out the same card from the time of day, so the whole
 * table reads the same rule at once, whoever joined late, and nothing is sent
 * between them. Someone who taps for the next is ahead until the table catches up,
 * and someone who holds a card by pointing at it rejoins the table as they let go. The cards are shuffled into a deck, dealt to its end, and
 * shuffled again.
 *
 * Pure, so the dealing can be tested without Foundry.
 */
import { createRandom } from "./random.js";

/**
 * The cards, in the book's order. Of Attacks, only what Impaired and Blast mean
 * is here: its steps only make sense read together. Damage is cut by what the blow comes to, each card with
 * the sentence it follows on from, so it can be read alone. A card's heading is
 * `pauseRules.cards.<id>.title` in the language file, and its words are the
 * book's own, under the key wordsKey gives (book-prints.js).
 */
export const PAUSE_CARDS = Object.freeze([
	"saves",
	"virtues",
	"turns",
	"surprise",
	"reaction",
	"exposed",
	"feats",
	"death",
	"impaired",
	"blast",
	"evade",
	"scar",
	"wounded",
	"mortalWound",
	"slain"
]);

/** Cards that say just what a rule word's popup does, and so take its words (module/rulebook/keyword-tips.js). */
const AS_KEYWORD = Object.freeze(["impaired", "blast"]);

/** @param {string} id @returns {string} The key, under `bastionland`, a card's words are read into. */
export const wordsKey = (id) => (AS_KEYWORD.includes(id) ? `keywords.${id}` : `pauseRules.cards.${id}.text`);

/** How long each card is up, in milliseconds: long enough to read the longest twice, unhurried. */
export const CARD_MS = 30_000;

/** The least time the first card of a pause is up. With less of its turn left, the next is shown early instead. */
export const FIRST_CARD_MS = 12_000;

/** @param {number} now The time of day. @returns {number} The turn whose card is up. */
export const turnAt = (now) => Math.floor(now / CARD_MS);

/** @param {number} now The time of day as the game is paused. @returns {number} The turn to open on. */
export const firstTurn = (now) => turnAt(now + FIRST_CARD_MS);

/** The longest a card nobody holds is up. Longer than a turn, so the table catches up with someone who tapped ahead of it. */
export const LONGEST_MS = 2 * CARD_MS;

/** @param {number} turn The turn up now. @param {number} now @returns {number} How long until the next, in milliseconds. */
export const untilNextTurn = (turn, now) => Math.min(LONGEST_MS, Math.max(0, ((turn + 1) * CARD_MS) - now));

/**
 * One deck, shuffled.
 * @param {string[]} cards
 * @param {number} deck Which deck, counted from the start of time.
 */
const shuffled = (cards, deck) => createRandom(`pause-${deck}`).shuffle(cards);

/**
 * The turn that follows one, by the clock: the table's own, for a card held or
 * a page left in the background while turns went by. Should the table have come
 * round to the very card that was up, the one after it.
 * @param {number} turn The turn up now.
 * @param {number} now
 * @param {string[]} [cards] Those with words to show.
 * @returns {number}
 */
export function nextTurn(turn, now, cards = PAUSE_CARDS) {
	const next = Math.max(turn + 1, turnAt(now));
	return cardFor(next, cards) === cardFor(turn, cards) ? next + 1 : next;
}

/**
 * The card for a turn.
 * @param {number} turn From turnAt.
 * @param {string[]} [cards] Those with words to show.
 * @returns {string|null} Null with no cards.
 */
export function cardFor(turn, cards = PAUSE_CARDS) {
	if (!cards.length) return null;
	const deck = Math.floor(turn / cards.length);
	const order = shuffled(cards, deck);
	// The last card of one deck isn't dealt again as the first of the next. Of two cards, swapping would only move the repeat.
	if (cards.length > 2 && order[0] === shuffled(cards, deck - 1).at(-1)) [order[0], order[1]] = [order[1], order[0]];
	return order[turn - (deck * cards.length)];
}
