/**
 * What a Landmark asks of the travellers who find it (Creating a Realm, p14).
 * Four of the six do something: a Monument restores SPI as a Sacrament would, a
 * Hazard is pushed through for d6 in a Virtue, a Curse throws the Company off
 * course so the next travelling Phase counts as travelling blind (p18), and a
 * Ruin echoes a Myth the Realm isn't playing out now. Dwellings and Sanctums
 * are places rather than demands, and a Sanctum's Seer is already rolled when
 * the Realm is made. Pure, so it can be tested without Foundry.
 */
import { BOOK_LANDMARK_TYPES, HIDDEN_LANDMARK, LANDMARK_TYPES, OWN_LANDMARK, PAIRED_LANDMARK, SEASONAL_LANDMARK, isLandmarkVariant } from "./realm.js";
import { GRIND_TOLL_OFFER, landmarkToll } from "./knightly-grind.js";
import { isCalendar, nextPhase, samePhase } from "./time.js";

/** What a Landmark offers the Company, each a button on the card that found it. */
export const LANDMARK_OFFERS = Object.freeze(["restoreSpirit", "pushThrough", "echoMyth", "goBack"]);

/**
 * @typedef {object} LandmarkEffect
 * @property {string|null} offer   One of LANDMARK_OFFERS, or null where the Landmark asks nothing.
 * @property {string|null} also    A second of LANDMARK_OFFERS, where the Landmark leaves a choice.
 * @property {string|null} virtue  The Virtue it restores or costs, where it touches one.
 * @property {boolean} offCourse   Whether finding it throws the Company off course.
 * @property {string|null} icon    On the offer's button.
 * @property {string|null} alsoIcon On the second offer's button.
 */

const effect = ({ offer = null, also = null, virtue = null, offCourse = false, icon = null, alsoIcon = null } = {}) =>
	Object.freeze({ offer, also, virtue, offCourse, icon, alsoIcon });

/** What the Landmarks that ask something of the Company ask. */
const ASKING = {
	monument: effect({ offer: "restoreSpirit", virtue: "spi", icon: "fa-solid fa-hands-praying" }),
	// Pushing through costs d6 of a Virtue, most often VIG, so VIG is offered and the Referee may
	// choose another, or the Company turns back. Devising a solution is the players' own, with no button.
	hazard: effect({
		offer: "pushThrough",
		also: "goBack",
		virtue: "vig",
		icon: "fa-solid fa-mountain-sun",
		alsoIcon: "fa-solid fa-person-walking-arrow-loop-left"
	}),
	curse: effect({ offCourse: true, icon: "fa-solid fa-eye-low-vision" }),
	ruin: effect({ offer: "echoMyth", icon: "fa-solid fa-dice" })
};

/**
 * Each Landmark type's effect, by type. Dwellings and Sanctums, the Referee's
 * own, and the blog's six ask nothing the card can do: their notes say what follows.
 */
export const LANDMARK_EFFECTS = Object.freeze(Object.fromEntries(LANDMARK_TYPES.map((type) => [type, ASKING[type] ?? effect()])));

/**
 * @param {string} type One of LANDMARK_TYPES.
 * @returns {LandmarkEffect|null} Null for anything that isn't a Landmark type.
 */
export const landmarkEffect = (type) => (LANDMARK_TYPES.includes(type) ? LANDMARK_EFFECTS[type] : null);

/**
 * @param {string|undefined} type One of LANDMARK_TYPES, or nothing where no Landmark stands.
 * @param {object} [world]
 * @param {boolean} [world.grind] The Knightly Grind is in use (rules/knightly-grind.js), so a Curse and a Ruin take a toll too.
 * @returns {string[]} The LANDMARK_OFFERS it makes, the main one first, and the Grind's toll last: none for a type that asks nothing.
 */
export function landmarkOffers(type, { grind = false } = {}) {
	const effect = landmarkEffect(type);
	if (!effect) return [];
	return [effect.offer, effect.also, grind && landmarkToll(type) ? GRIND_TOLL_OFFER : null].filter(Boolean);
}

/**
 * @param {unknown} offer
 * @returns {boolean} Whether a card's button names something a Landmark can offer.
 */
export const isLandmarkOffer = (offer) => LANDMARK_OFFERS.includes(offer) || offer === GRIND_TOLL_OFFER;

/**
 * @param {string} type One of LANDMARK_TYPES.
 * @returns {boolean} Whether finding it throws the Company off course (p14).
 */
export const throwsOffCourse = (type) => Boolean(landmarkEffect(type)?.offCourse);

/**
 * @param {string} type
 * @returns {boolean} Whether a Myth's page prompts a name for this kind: only the book's six are along its foot.
 */
export const hasBookPrompt = (type) => BOOK_LANDMARK_TYPES.includes(type);

/**
 * Whether a Wilderness Roll that turns up a Landmark (4 to 6, p18) turns up
 * this one. The blog's say how they're found: a Pond only on a 6 (on the
 * Referee's own table, the highest result that brings the Landmark), a Grotto
 * never, as only a local's directions lead to it, and a Willow only in its own
 * Season. Every other Landmark is found as the book has it.
 * @param {{type: string, variant?: string}} landmark
 * @param {{d6?: number|null, season?: string|null, highest?: number|null}} [roll] `highest` is the result
 *   a Pond is found on: null where nothing brings the Landmark.
 * @returns {boolean}
 */
export function landmarkMet(landmark, { d6 = null, season = null, highest = 6 } = {}) {
	if (landmark.type === PAIRED_LANDMARK) return highest !== null && d6 === highest;
	if (landmark.type === HIDDEN_LANDMARK) return false;
	if (landmark.type === SEASONAL_LANDMARK) return Boolean(season) && landmark.variant === season;
	return true;
}

/**
 * Whether a Landmark is found by looking for it rather than on a Wilderness
 * Roll: a Phase's sweep of its Hex, or a sight of it from a vantage point
 * (p19, p197). Every Landmark of the book is. Of the blog's, a Pond is found
 * only on a Wilderness Roll of 6, a Grotto only by a local's directions, and
 * a Willow stands only in its own Season.
 * @param {{type: string, variant?: string}} landmark
 * @param {string|null} [season] Now.
 * @returns {boolean}
 */
export const landmarkSeen = (landmark, season = null) => landmarkMet(landmark, { season });

/**
 * Whether the people of a Realm tell of a Landmark when asked (p19). The
 * Referee's own marker is theirs, not the land's, and a Willow out of its
 * Season isn't standing to be told of. A Grotto is, since only a local's
 * directions lead to it, and a Pond, which wandering seldom finds.
 * @param {{type: string, variant?: string}} landmark
 * @param {string|null} [season] Now.
 * @returns {boolean}
 */
export function landmarkToldOf(landmark, season = null) {
	if (landmark.type === OWN_LANDMARK) return false;
	return landmark.type !== SEASONAL_LANDMARK || (Boolean(season) && landmark.variant === season);
}

/**
 * @param {{type: string, variant?: string}} landmark
 * @returns {string} The key for what to call it: its variant's name where it
 *   has one ("Red Fountain"), else its kind's.
 */
export const landmarkLabelKey = ({ type, variant }) =>
	isLandmarkVariant(type, variant) ? `realm.landmarks.variants.${type}.${variant}.label` : `realm.landmarks.${type}`;

/**
 * @param {{type: string, variant?: string, name?: string}} landmark
 * @param {(key: string) => string} t The language's words for a key.
 * @returns {string} The Landmark's name, or what it is where it has none.
 */
export const landmarkName = (landmark, t) => landmark.name || t(landmarkLabelKey(landmark));

/**
 * The prompt a Myth's page gives a Landmark of this type: each page prints one
 * of every type along its foot, "Dwelling: Shepherd fields ~ Sanctum: …" (p14).
 * @param {{label: string, value: string}[]|null} prompts From the Myth's page.
 * @param {string} type One of LANDMARK_TYPES.
 * @returns {string|null}
 */
export function landmarkPrompt(prompts, type) {
	if (!hasBookPrompt(type) || !Array.isArray(prompts)) return null;
	return prompts.find((prompt) => prompt.label?.trim().toLowerCase() === type)?.value?.trim() || null;
}

/**
 * How the Company stands after a Curse threw them off course:
 * - `pending` while the Phase it struck in runs on, so the blind Phase is still to come.
 * - `live` in the Phase that follows, where travel counts as travelling blind.
 * - `lapsed` once that Phase has passed, or the calendar was set elsewhere.
 */
export const OFF_COURSE_STATES = Object.freeze(["pending", "live", "lapsed"]);

/**
 * The states worth a word to the Referee. A lapsed Curse is simply let go, so
 * nothing is written for it.
 */
export const OFF_COURSE_SHOWN = Object.freeze(["pending", "live"]);

export { samePhase };

/**
 * Where a Curse's blight stands now.
 * @param {unknown} struck  The calendar when the Curse was found, as stored.
 * @param {import("./time.js").Calendar} now
 * @returns {"pending"|"live"|"lapsed"|null} Null when no Curse is being carried.
 */
export function offCourseState(struck, now) {
	if (!isCalendar(struck) || !isCalendar(now)) return null;
	if (samePhase(struck, now)) return "pending";
	if (samePhase(nextPhase(struck), now)) return "live";
	return "lapsed";
}

/**
 * @param {unknown} struck From storage.
 * @param {import("./time.js").Calendar} now
 * @returns {boolean} Whether the blight is worth a word to the Referee.
 */
export function offCourseShown(struck, now) {
	return OFF_COURSE_SHOWN.includes(offCourseState(struck, now));
}
