/**
 * Feast Pursuits: what each of the Company gave a feast to, once the game
 * turns from its moments to the rest of the night. They aren't the book's:
 * they follow "Mythic Feasts", a post on the blog of the game's author
 * (bastionland.com, 2025), where each Knight chooses a pursuit and rolls a d6,
 * read as the Referee's other tables are: 1 the worst, 2-3 middling, 4-6 the best.
 *
 *   Mirth     being a good, lively guest
 *   Whispers  gathering what's said, at the risk of a breach of manners
 *   Charm     making an impression on one person
 *
 * Mirth's worst is taken off the sheet, a d12 from each Virtue, and the Saves
 * four of the results call for are rolled: one of them, for a Charm that went
 * well, by the Referee where the table can't see. The rest is told, for the
 * table to play. Pure, so it can be tested without Foundry.
 */
import { d6Band } from "./referee-rolls.js";
import { VIRTUES } from "./virtues.js";

/** The world setting that brings Feast Pursuits in. */
export const FEAST_PURSUITS_SETTING = "feastPursuits";

/** The pursuits, in the order the post gives them. Wording lives under `bastionland.time.pursuits` and `bastionland.feastPursuits`. */
export const FEAST_PURSUITS = Object.freeze(["mirth", "whispers", "charm"]);

/** How a pursuit goes, in the order a d6 reads them: 1, 2-3, 4-6. */
export const FEAST_RESULTS = Object.freeze(["worst", "middling", "best"]);

/**
 * The Save a result calls for, by pursuit and result. One marked secret is the
 * Referee's to make unseen: whether somebody Charmed means well by them.
 */
export const FEAST_SAVES = Object.freeze({
	mirth: Object.freeze({ middling: Object.freeze({ virtue: "vig" }) }),
	whispers: Object.freeze({ middling: Object.freeze({ virtue: "cla" }) }),
	charm: Object.freeze({ worst: Object.freeze({ virtue: "spi" }), best: Object.freeze({ virtue: "spi", secret: true }) })
});

/** What taking Mirth too far costs each Virtue, rolled apart for each. */
export const MIRTH_LOSS = "1d12";

/**
 * Read a Knight's d6 for the pursuit they chose.
 * @param {string} pursuit One of FEAST_PURSUITS.
 * @param {number} d6
 * @returns {{result: string, losses: {virtue: string, dice: string}[], save: {virtue: string, secret?: boolean}|null}|null}
 *   One of FEAST_RESULTS, what comes off their Virtues, and the Save it calls for; null for a pursuit that isn't one.
 */
export function feastOutcome(pursuit, d6) {
	if (!FEAST_PURSUITS.includes(pursuit)) return null;
	const result = FEAST_RESULTS[d6Band(d6)];
	const losses = pursuit === "mirth" && result === "worst" ? VIRTUES.map((virtue) => ({ virtue, dice: MIRTH_LOSS })) : [];
	return { result, losses, save: FEAST_SAVES[pursuit][result] ?? null };
}
