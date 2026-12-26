/**
 * What an optional rule has a Landmark ask beside what the book does, as a
 * button on the card or the page that shows it. Each rule registers its own as
 * the system starts, so the Landmarks (actions/landmarks.js) needn't know the
 * rules themselves.
 */

/**
 * @typedef {object} LandmarkOffer
 * @property {string} key Unlike any of LANDMARK_OFFERS.
 * @property {(type: string) => boolean} offeredBy Whether that type of Landmark offers it now: false while its rule isn't in use.
 * @property {(type: string) => string} label On its button.
 * @property {string} icon On its button.
 * @property {(type: string|null) => Promise<unknown>} run What taking it up does. Null where the card names no hex.
 */

/** @type {Map<string, LandmarkOffer>} By key. */
const offers = new Map();

/**
 * Add an offer. One of the same key replaces the one before.
 * @param {LandmarkOffer} offer
 */
export function addLandmarkOffer(offer) {
	offers.set(offer.key, Object.freeze({ ...offer }));
}

/** @returns {LandmarkOffer|null} */
export const addedLandmarkOffer = (key) => offers.get(key) ?? null;

/** @returns {LandmarkOffer[]} Those a type of Landmark makes now, in the order they were added. */
export const addedLandmarkOffers = (type) => [...offers.values()].filter((offer) => offer.offeredBy(type));
