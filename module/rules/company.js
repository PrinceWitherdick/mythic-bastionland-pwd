/**
 * Where the Company stands on a Realm. The Knights journey together as one
 * Company (p7), whoever rests or falls along the way, so one Token on the map
 * stands for all of them, and where it begins follows the Start the
 * players chose for the Company (p6). Pure, so it can be tested without
 * Foundry.
 */
import { freshRandom } from "./random.js";
import { STARTS } from "./creation.js";
import { LAKE, terrainAt } from "./realm.js";
import { allHexes, hexKey, neighbours } from "./realm-geometry.js";

/** The Starts, in the book's order. Where the Company begins follows from which one they took. */
export const COMPANY_STARTS = Object.freeze(STARTS.map((start) => start.key));

/** The Scene flag keeping the Start a Realm's Company began with, so Knights made later start the same way. */
export const COMPANY_START_FLAG = "companyStart";

/**
 * The Start a new Knight begins with: the one their Company took (p6). Of the
 * Realms that remember one, the Realm in view is asked first, then the active
 * one, then the Realm made last.
 * @param {{start?: string, viewed?: boolean, active?: boolean}[]} realms Each Realm Scene, in the order they were made.
 * @returns {string|null} One of COMPANY_STARTS, or null where no Realm remembers a Start.
 */
export function realmStart(realms) {
	const known = (realms ?? []).filter((realm) => COMPANY_STARTS.includes(realm?.start));
	return (known.find((realm) => realm.viewed) ?? known.find((realm) => realm.active) ?? known.at(-1))?.start ?? null;
}

/**
 * Where the Company begins, by the Start the players chose (p6).
 *
 * The book only names a place for one Start: a **Courtier** begins at Court,
 * in the Seat of Power. A **Wanderer** comes into the Realm and a **Ruler**'s
 * Knight holds a Holding, but neither says where, so the
 * Referee chooses and nothing is rolled for them. Nor is anything rolled for
 * a Courtier in a Realm with no Seat.
 *
 * @param {object} realm
 * @param {string} start One of COMPANY_STARTS.
 * @returns {{col: number, row: number}|null} The Seat's hex, or null when the Referee chooses.
 */
export function companyStart(realm, start) {
	if (start !== "courtier") return null;
	return realm?.holdings?.find((holding) => holding.seat)?.hex ?? null;
}

/**
 * The hexes a Wanderer's Company might come into the Realm by: those along its
 * edge, short of a neighbour on some side. The book only has them "arrive in
 * the Realm" (p6), so this is the Referee's to reach for, never rolled for
 * them. They may come in over the water, as by boat, unless the Referee asks
 * for dry land. Then, where the whole edge is water, as round an island
 * painted on a map of its own with the sea as Lake, they come ashore on the
 * dry hexes nearest the edge instead. Only a Realm with no dry hex at all
 * leaves them the edge as it is.
 * @param {object|null} realm
 * @param {object} g From realmGeometry.
 * @param {object} [options]
 * @param {boolean} [options.dry] Leave out the hexes that are Lake.
 * @returns {{col: number, row: number}[]} Row by row.
 */
export function arrivalHexes(realm, g, { dry = false } = {}) {
	const hexes = allHexes(g);
	const edge = hexes.filter((hex) => neighbours(g, hex).length < 6);
	if (!dry) return edge;
	const isDry = (hex) => !realm?.terrain || terrainAt(realm, g, hex) !== LAKE;
	if (!hexes.some(isDry)) return edge;
	// Ring by ring inward from the edge, until a ring holds dry land.
	const seen = new Set(edge.map(hexKey));
	let ring = edge;
	while (ring.length && !ring.some(isDry)) {
		ring = ring.flatMap((hex) => neighbours(g, hex).map(({ hex: next }) => next))
			.filter((next) => !seen.has(hexKey(next)) && seen.add(hexKey(next)));
	}
	const shore = new Set(ring.filter(isDry).map(hexKey));
	return hexes.filter((hex) => shore.has(hexKey(hex)));
}

/**
 * One of the hexes along the Realm's edge, at random, for Wanderers to arrive in.
 * @param {object|null} realm
 * @param {object} g From realmGeometry.
 * @param {object} [options]
 * @param {boolean} [options.dry] Never a Lake, as arrivalHexes takes it.
 * @param {ReturnType<import("./random.js").createRandom>} [options.random]
 * @returns {{col: number, row: number}|null} Null for a Realm with no hexes.
 */
export function rollArrival(realm, g, { dry = false, random = freshRandom() } = {}) {
	return random.pick(arrivalHexes(realm, g, { dry })) ?? null;
}

/**
 * Where the button that hands the Referee the Company sits: centred over the
 * Realm's map, above its top edge. A map panned up under the scene navigation
 * pushes the button down to `ceiling`, below the navigation's own buttons, but
 * never past the map itself: wherever the map is, the button is on it or just
 * over it, and never left floating below.
 * @param {{left: number, right: number, top: number, bottom: number}} map The map on screen, in CSS pixels.
 * @param {object} options
 * @param {number} options.width The button's own width, before the interface scale.
 * @param {number} options.height The button's own height, before the interface scale.
 * @param {number} [options.ceiling] The foot of whatever the button must stay clear of at the top of the screen, in CSS pixels.
 * @param {number} [options.gap] Between the button and the map's top, and between the ceiling and the button.
 * @param {number} [options.scale] The interface scale, which the button grows with.
 * @returns {{left: number, top: number}}
 */
export function companyButtonPlacement(map, { width, height, ceiling = 0, gap = 12, scale = 1 }) {
	const [wide, tall, space] = [width, height, gap].map((length) => length * scale);
	const above = map.top - space - tall;
	const clear = Math.max(above, ceiling + space);
	return {
		left: Math.round(((map.left + map.right) / 2) - (wide / 2)),
		// The foot of the map is the lowest it may fall, so it's never adrift below the Realm.
		top: Math.round(Math.min(clear, Math.max(above, map.bottom - space - tall)))
	};
}
