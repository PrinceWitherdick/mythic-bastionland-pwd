/**
 * How a new Realm is set up: the size of its map, and what Creating a Realm
 * (p14) rolls onto it. The book's numbers make a typical Realm, and a Realm of
 * your own needn't keep to them, so a GM who ignores the rules
 * for setup gives their own. Either way, any part can be left off the roll to
 * draw by hand. Pure, so it can be tested without Foundry.
 */
import { BOOK_LANDMARK_TYPES, HOLDING_COUNT, LANDMARKS_PER_TYPE, MYTH_COUNT, barrierCount } from "./realm.js";
import { realmGeometry } from "./realm-geometry.js";

/** The parts of a Realm that are rolled, in the order they're rolled. Each is also the Realm's key for it. */
export const SETUP_PARTS = Object.freeze(["terrain", "rivers", "holdings", "myths", "landmarks", "barriers"]);

/**
 * @typedef {object} RealmSetup
 * @property {boolean} ignoreRules Whether the numbers are the GM's own rather than the book's.
 * @property {boolean} [ownSize] Whether only the map's size is the GM's own, as for a Realm made from a map
 *   of theirs, whose hexes or shape set how many it has (within OWN_SIZE_LIMITS). Its Holdings, Myths and
 *   Landmarks are the book's scaled to that size (sizedCounts, p202); every other number stays the book's.
 * @property {number} cols
 * @property {number} rows
 * @property {Record<string, boolean>} roll For each of SETUP_PARTS, whether it's rolled or left to draw by hand.
 * @property {number} cluster The die a terrain cluster rolls for its size: "clusters of d12 hexes".
 * @property {number} lakes The most lake clusters: "a few large lakes".
 * @property {number} holdings
 * @property {number} myths
 * @property {{min: number, max: number, types: Record<string, number>}} landmarks Of each type, unless `types`
 *   gives a type a count of its own, as the Referee on p202 sets one Landmark per type and then an extra Hazard and Curse.
 * @property {number|null} barriers Null for one sixth of the hexes.
 */

const { cols: BOOK_COLS, rows: BOOK_ROWS } = realmGeometry();

/** @type {Readonly<RealmSetup>} A typical Realm (p14). */
export const BOOK_SETUP = Object.freeze({
	ignoreRules: false,
	cols: BOOK_COLS,
	rows: BOOK_ROWS,
	roll: Object.freeze(Object.fromEntries(SETUP_PARTS.map((part) => [part, true]))),
	cluster: 12,
	lakes: 3,
	holdings: HOLDING_COUNT,
	myths: MYTH_COUNT,
	landmarks: Object.freeze({ ...LANDMARKS_PER_TYPE, types: Object.freeze({}) }),
	barriers: null
});

/**
 * How far each number goes when the rules are ignored. These are what a Scene
 * and the Realm's pictures can hold, not rules: Myth pictures are numbered 1 to 6.
 */
export const SETUP_LIMITS = Object.freeze({
	cols: Object.freeze({ min: 3, max: 30 }),
	rows: Object.freeze({ min: 3, max: 30 }),
	cluster: Object.freeze({ min: 1, max: 99 }),
	lakes: Object.freeze({ min: 0, max: 99 }),
	holdings: Object.freeze({ min: 0, max: 99 }),
	myths: Object.freeze({ min: 0, max: MYTH_COUNT }),
	landmarks: Object.freeze({ min: 0, max: 99 }),
	barriers: Object.freeze({ min: 0, max: 999 })
});

/**
 * @param {unknown} value
 * @param {number} fallback
 * @param {{min: number, max: number}} limits
 * @returns {number} A whole number within the limits, or the fallback where there's none.
 */
export function within(value, fallback, { min, max }) {
	const number = value === "" || value === null || value === undefined ? NaN : Math.trunc(Number(value));
	return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
}

/**
 * How far a map's sides go when its size is the GM's own because the Realm is
 * made from a map of theirs (`ownSize`): further than SETUP_LIMITS, so a very
 * wide or tall map is still covered from end to end, but with no more hexes in
 * all than the largest map with the rules ignored.
 */
export const OWN_SIZE_LIMITS = Object.freeze({
	cols: Object.freeze({ min: 3, max: 60 }),
	rows: Object.freeze({ min: 3, max: 60 }),
	hexes: SETUP_LIMITS.cols.max * SETUP_LIMITS.rows.max
});

/** The limits a problem with a map's size names, as its words take them. */
export const OWN_SIZE_LIMITS_WORDS = Object.freeze({ cols: OWN_SIZE_LIMITS.cols.max, rows: OWN_SIZE_LIMITS.rows.max, hexes: OWN_SIZE_LIMITS.hexes });

/** @type {Readonly<Record<"cols"|"rows", "cols"|"rows">>} */
/** Each side of the map, and the other. */
export const OTHER_SIDE = Object.freeze({ cols: "rows", rows: "cols" });

/**
 * @param {"cols"|"rows"} side
 * @param {unknown} [other] How many the other side has, if that's known.
 * @returns {{min: number, max: number}} How far one side of a map of the GM's own size goes beside the other.
 */
export function ownSideLimits(side, other) {
	const { min, max } = OWN_SIZE_LIMITS[side];
	const beside = other === undefined ? OWN_SIZE_LIMITS[OTHER_SIDE[side]].min : within(other, BOOK_SETUP[OTHER_SIDE[side]], OWN_SIZE_LIMITS[OTHER_SIDE[side]]);
	return { min, max: Math.min(max, Math.floor(OWN_SIZE_LIMITS.hexes / beside)) };
}

/**
 * A map of the GM's own size within OWN_SIZE_LIMITS: the side named first
 * keeps all it may have, and the other is held to the hexes that leaves.
 * @param {unknown} cols
 * @param {unknown} rows
 * @param {"cols"|"rows"} [first]
 * @returns {{cols: number, rows: number}}
 */
export function withinOwnSize(cols, rows, first = "cols") {
	const given = { cols, rows };
	const second = OTHER_SIDE[first] ?? "rows";
	const lead = within(given[first], BOOK_SETUP[first], OWN_SIZE_LIMITS[first]);
	return { [first]: lead, [second]: within(given[second], BOOK_SETUP[second], ownSideLimits(second, lead)) };
}

/**
 * A setup with nothing missing. Unless the rules are ignored, every number is
 * the book's, whatever was given, but for a map whose size is the GM's own.
 * @param {Partial<RealmSetup> & {sizedTo?: {cols: number, rows: number}}|null} [given] Omit for the book's.
 *   `sizedTo` asks for a typical Realm on a map of that size: on another than the book's, the given
 *   setup with its Holdings, Myths and Landmarks scaled to it (sizedCounts, p202).
 * @returns {RealmSetup}
 */
export function normaliseRealmSetup(given = null) {
	if (given?.sizedTo) {
		const { sizedTo, ...rest } = given;
		const bookSize = sizedTo.cols === BOOK_SETUP.cols && sizedTo.rows === BOOK_SETUP.rows;
		return normaliseRealmSetup(bookSize ? rest : { ...rest, ignoreRules: true, ...sizedCounts(sizedTo) });
	}
	// A setup saved before every river was kept alike calls its rivers `river`.
	const asked = { ...given?.roll, rivers: given?.roll?.rivers ?? given?.roll?.river };
	const roll = Object.fromEntries(SETUP_PARTS.map((part) => [part, asked[part] !== false]));
	const number = (key, value) => within(value, BOOK_SETUP[key], SETUP_LIMITS[key]);
	if (!given?.ignoreRules) {
		const book = { ...BOOK_SETUP, roll, landmarks: { ...BOOK_SETUP.landmarks, types: {} } };
		if (!given?.ownSize) return book;
		// Not the rules ignored: a Realm made from the GM's own map is only given as many hexes as the map takes,
		// and as many of each thing for each hex as the book's map has (p202).
		const size = withinOwnSize(given.cols, given.rows);
		const sized = sizedCounts(size);
		return { ...book, ownSize: true, ...size, ...sized, landmarks: { ...sized.landmarks, types: {} } };
	}

	const fewest = within(given.landmarks?.min, BOOK_SETUP.landmarks.min, SETUP_LIMITS.landmarks);
	const most = within(given.landmarks?.max, BOOK_SETUP.landmarks.max, SETUP_LIMITS.landmarks);
	const barriers = given.barriers;
	return {
		ignoreRules: true,
		cols: number("cols", given.cols),
		rows: number("rows", given.rows),
		roll,
		cluster: number("cluster", given.cluster),
		lakes: number("lakes", given.lakes),
		holdings: number("holdings", given.holdings),
		myths: number("myths", given.myths),
		landmarks: { min: Math.min(fewest, most), max: Math.max(fewest, most), types: landmarkCounts(given.landmarks?.types) },
		barriers: barriers === null || barriers === undefined || barriers === "" ? null : within(barriers, 0, SETUP_LIMITS.barriers)
	};
}

/**
 * @param {unknown} types As given, by Landmark type.
 * @returns {Record<string, number>} The types given a count of their own, each within the limits; a blank leaves a type to the range.
 */
function landmarkCounts(types) {
	const given = types && typeof types === "object" ? types : {};
	return Object.fromEntries(BOOK_LANDMARK_TYPES
		.filter((type) => !["", null, undefined].includes(given[type]) && Number.isFinite(Number(given[type])))
		.map((type) => [type, within(given[type], 0, SETUP_LIMITS.landmarks)]));
}

/**
 * A typical Realm's numbers for a map of another size: the book's own on its
 * 12 by 12, and on any other as many for each hex as the book's map has, as
 * the Referee on p202 divides them by four for a map a quarter the size.
 * There's always at least one of each, and never more than six Myths.
 * @param {{cols: number, rows: number}} size
 * @returns {{holdings: number, myths: number, landmarks: {min: number, max: number}}}
 */
export function sizedCounts({ cols, rows }) {
	const share = (cols * rows) / (BOOK_SETUP.cols * BOOK_SETUP.rows);
	const scaled = (count) => Math.max(1, Math.round(count * share));
	const fewest = scaled(BOOK_SETUP.landmarks.min);
	return {
		holdings: scaled(BOOK_SETUP.holdings),
		myths: Math.min(SETUP_LIMITS.myths.max, scaled(BOOK_SETUP.myths)),
		landmarks: { min: fewest, max: Math.max(fewest, scaled(BOOK_SETUP.landmarks.max)) }
	};
}

/**
 * @param {RealmSetup} setup
 * @returns {number} How many Barriers the setup places.
 */
export const setupBarriers = (setup) => setup.barriers ?? barrierCount(setup);

/**
 * @param {Partial<RealmSetup>|null} [setup]
 * @returns {boolean} Whether the setup rolls a typical Realm (p14), every part of it.
 */
export function isBookSetup(setup) {
	const own = normaliseRealmSetup(setup);
	const numbers = (value) => [value.cols, value.rows, value.cluster, value.lakes, value.holdings, value.myths,
		value.landmarks.min, value.landmarks.max, JSON.stringify(value.landmarks.types ?? {}), setupBarriers(value)].join();
	return SETUP_PARTS.every((part) => own.roll[part]) && numbers(own) === numbers(BOOK_SETUP);
}

/**
 * Realms for a single session, after "Mythic One-Shots", a post on the blog
 * of the game's author (bastionland.com, 2025). None is in the book, so each
 * is a setup with the rules ignored. With one Myth, every Omen met is that
 * Myth's, so its last comes within a session; with two placed far apart, one
 * of them most likely runs its course while the other is glimpsed.
 *
 *   speedSmall  6 by 6, one Holding, one of each Landmark, one Myth
 *   speedLarge  9 by 9 with two Holdings, for a little more room
 *   smart       a typical Realm that holds two Myths
 *
 * The lakes are the book's few, as many for each hex as its map has.
 */
export const ONE_SHOT_SETUPS = Object.freeze({
	speedSmall: Object.freeze({ cols: 6, rows: 6, lakes: 1, holdings: 1, myths: 1, landmarks: Object.freeze({ min: 1, max: 1 }) }),
	speedLarge: Object.freeze({ cols: 9, rows: 9, lakes: 2, holdings: 2, myths: 1, landmarks: Object.freeze({ min: 1, max: 1 }) }),
	smart: Object.freeze({ myths: 2 })
});

/**
 * @param {string} key One of ONE_SHOT_SETUPS' keys.
 * @returns {RealmSetup|null} That Realm's whole setup, every part rolled, or null for any other key.
 */
export function oneShotSetup(key) {
	const own = Object.hasOwn(ONE_SHOT_SETUPS, key) ? ONE_SHOT_SETUPS[key] : null;
	if (!own) return null;
	return normaliseRealmSetup({ ...BOOK_SETUP, ...own, landmarks: { ...BOOK_SETUP.landmarks, ...own.landmarks, types: {} }, ignoreRules: true });
}

/**
 * A setup's numbers as the Custom Realm page's fields hold them, by field name.
 * @param {RealmSetup} setup
 * @returns {Record<string, number>}
 */
export const setupFieldValues = (setup) => ({
	"setup.cols": setup.cols,
	"setup.rows": setup.rows,
	"setup.cluster": setup.cluster,
	"setup.lakes": setup.lakes,
	"setup.holdings": setup.holdings,
	"setup.myths": setup.myths,
	"setup.landmarks.min": setup.landmarks.min,
	"setup.landmarks.max": setup.landmarks.max,
	"setup.barriers": setupBarriers(setup)
});
