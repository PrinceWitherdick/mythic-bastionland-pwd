/**
 * The Knightly Grind: ways to wear the Knights down further, for a table that
 * wants a harder road. They aren't the book's: they follow "The Knightly
 * Grind", a post on the blog of the game's author (bastionland.com, 2025),
 * who calls them mostly untested and likely to break. Each costs a d6 from one
 * Virtue.
 *
 *   Burdens, which the Referee calls on
 *     Sorrow  something bad happened        SPI
 *     Ache    something bad is happening    VIG
 *     Dread   something bad is coming       CLA
 *
 *   Landmarks that grind, beside what they already do
 *     a Curse  CLA        a Ruin  SPI
 *
 *   Costly actions, which a Knight chooses to pay for
 *     Exert    VIG  a Gambit they perform counts as a Strong Gambit
 *     Commune  CLA  a Phase asleep brings a dream from a Seer they know
 *     Rally    SPI  an action that lifts Fatigue from one ally
 *
 * A costly action that leaves its Virtue at 0 fails. Pure, so it can be tested
 * without Foundry.
 */

/** What every part of the Grind costs. */
export const GRIND_LOSS = "1d6";

const kinds = (...entries) => Object.freeze(entries.map(([key, virtue]) => Object.freeze({ key, virtue })));

/** The Burdens, in the order their letters spell. */
export const BURDENS = kinds(["sorrow", "spi"], ["ache", "vig"], ["dread", "cla"]);

/** The Landmarks that cost a Virtue to find, beside a Hazard, which the book already has cost one. */
export const LANDMARK_TOLLS = kinds(["curse", "cla"], ["ruin", "spi"]);

/** What a Curse or a Ruin offers beside what it already does, where the Grind is in use: its toll taken, on the card or page that found it. */
export const GRIND_TOLL_OFFER = "grindToll";

/**
 * @param {string|undefined} type A Landmark's type.
 * @returns {{key: string, virtue: string}|null} The toll finding it takes, or null for one that takes none.
 */
export const landmarkToll = (type) => LANDMARK_TOLLS.find((each) => each.key === type) ?? null;

/** The actor flag a Knight carries from paying to Exert until the Attack it's for is made. */
export const EXERT_FLAG = "exerted";

/** What a Knight can pay a Virtue for. */
export const COSTLY_ACTIONS = kinds(["exert", "vig"], ["commune", "cla"], ["rally", "spi"]);

/**
 * @param {string} key One of BURDENS' or LANDMARK_TOLLS' keys.
 * @returns {{key: string, virtue: string, kind: "burden"|"toll"}|null} What the Referee calls on, or null for anything else.
 */
export function grindCalled(key) {
	const burden = BURDENS.find((each) => each.key === key);
	if (burden) return { ...burden, kind: "burden" };
	const toll = LANDMARK_TOLLS.find((each) => each.key === key);
	return toll ? { ...toll, kind: "toll" } : null;
}

/**
 * @param {number} left What the Virtue stands at once the cost is paid.
 * @returns {boolean} Whether a costly action fails, its cost having emptied the Virtue.
 */
export const costlyFails = (left) => !(Number(left) > 0);
