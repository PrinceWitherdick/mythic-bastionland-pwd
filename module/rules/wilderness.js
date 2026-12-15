/**
 * The Wilderness Roll (Travel, p18). When the Company ends a Phase in the
 * Wilderness the Referee rolls a d6: on a 1 the next Omen of a random Myth,
 * on 2-3 the next Omen of the nearest Myth, on 4-6 the hex's Landmark, or all
 * clear. Ending a Phase in a Myth's own hex reveals its next Omen with no roll,
 * camping ignores Landmarks, and a Holding isn't Wilderness. A Referee's own
 * table can stand in for the d6 (wilderness-table.js). Pure, so it can be tested
 * without Foundry.
 */
import { landmarkMet } from "./landmarks.js";
import { OMEN_COUNT, featureAt } from "./realm.js";
import { hexDistance, hexKey } from "./realm-geometry.js";
import { BOOK_TABLE, landmarkTop, wildernessRow } from "./wilderness-table.js";

/** Why the Company is out: ending a travelling Phase, or sleeping outdoors. */
export const WILDERNESS_MODES = Object.freeze(["travel", "camp"]);

/** What a Wilderness Roll comes to. Wording lives under `bastionland.realm.wilderness.results`. */
export const WILDERNESS_RESULTS = Object.freeze(["holding", "mythHex", "randomOmen", "nearestOmen", "landmark", "allClear", "noMyths", "noOmens", "landmarkAgain", "words", "twice"]);

/**
 * What's in and around a hex that a Wilderness Roll cares about.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @returns {{hex: object, holding: object|null, myth: object|null, landmark: object|null, nearest: object[], bearing: object[]}}
 *   `bearing` is every Myth with an Omen yet to show, by number, and `nearest` those of them at the
 *   shortest distance: a Myth whose six Omens have all been seen has none left to give a roll.
 */
export function wildernessSituation(realm, g, hex) {
	const { holding, myth, landmark } = featureAt(realm, hex);
	const bearing = realm.myths.filter((candidate) => !nextOmen(candidate).complete).sort((a, b) => a.number - b.number);
	const closest = Math.min(...bearing.map((candidate) => hexDistance(g, candidate.hex, hex)));
	const nearest = bearing.filter((candidate) => hexDistance(g, candidate.hex, hex) === closest);
	return { hex, holding, myth, landmark, nearest, bearing };
}

/**
 * @param {ReturnType<typeof wildernessSituation>} situation
 * @returns {boolean} Whether the d6 is rolled at all.
 */
export const needsWildernessRoll = (situation) => !situation.holding && !situation.myth;

/**
 * What ending a Phase where the Company stands calls for (p18): nothing in a
 * Holding, which isn't Wilderness; a Myth's next Omen in its own hex, with no
 * roll; the Wilderness Roll anywhere else.
 * @param {ReturnType<typeof wildernessSituation>} situation
 * @returns {"none"|"omen"|"roll"}
 */
export function phaseEndCalls(situation) {
	if (situation.holding) return "none";
	return situation.myth ? "omen" : "roll";
}


/**
 * @param {number} d6 What the roll came to: a d6, unless the table has another die.
 * @param {object} [options]
 * @param {"travel"|"camp"} [options.mode]
 * @param {boolean} [options.hasLandmark]
 * @param {boolean} [options.hasMyths]
 * @param {import("./wilderness-table.js").WildernessTable} [options.table] The book's, unless the Referee has their own.
 * @returns {"randomOmen"|"nearestOmen"|"landmark"|"allClear"|"noMyths"|"words"|"twice"}
 */
export function wildernessResult(d6, { mode = "travel", hasLandmark = false, hasMyths = true, table = BOOK_TABLE } = {}) {
	const brings = wildernessRow(table, d6, mode)?.brings ?? "allClear";
	if (brings === "randomOmen" || brings === "nearestOmen") return hasMyths ? brings : "noMyths";
	if (brings === "landmark") return hasLandmark ? "landmark" : "allClear";
	return brings;
}

/**
 * The Omen a Myth shows next. Each Myth's Omens come in order, the first
 * encounter always Omen 1.
 * @param {{omen: number}} myth How many of its Omens have been seen.
 * @returns {{omen: number, complete: boolean}} `complete` when all its Omens have already been seen.
 */
export function nextOmen(myth) {
	const seen = Math.max(0, Number(myth.omen) || 0);
	return seen >= OMEN_COUNT ? { omen: OMEN_COUNT, complete: true } : { omen: seen + 1, complete: false };
}

/**
 * What a roll turns up in the Company's surroundings.
 * @param {number|null} d6
 * @param {"travel"|"camp"} mode
 * @param {ReturnType<typeof wildernessSituation>} situation
 * @param {string|null} [season] Now, for a Willow, which stands only in its own.
 * @param {import("./wilderness-table.js").WildernessTable} [table]
 * @returns {string} As wildernessResult gives it.
 */
export const situationResult = (d6, mode, situation, season = null, table = BOOK_TABLE) =>
	wildernessResult(d6, {
		mode,
		table,
		hasLandmark: Boolean(situation.landmark) && landmarkMet(situation.landmark, { d6, season, highest: landmarkTop(table, mode) }),
		hasMyths: situation.bearing.length > 0
	});

/**
 * Everything a Wilderness Roll turned up.
 * @param {import("./realm.js").Realm} realm The whole Realm, resolved Myths and all: only whether it has any Myths is asked of it.
 * @param {ReturnType<typeof wildernessSituation>} situation
 * @param {object} rolled
 * @param {"travel"|"camp"} [rolled.mode]
 * @param {number|null} [rolled.d6] Null where no roll was needed.
 * @param {number} [rolled.pick] Which Myth, counted from 0, a random Omen or a tie for nearest falls to.
 * @param {string|null} [rolled.season] The Season now, which a Willow stands in or doesn't.
 * @param {import("./wilderness-table.js").WildernessTable} [rolled.table] What it was rolled on.
 * @param {boolean} [rolled.landmarkSeen] Whether an earlier result of the same roll found the Landmark, which is met once.
 * @returns {{result: string, d6: number|null, myth?: object, omen?: number, complete?: boolean, tied?: object[], landmark?: object, text?: string, draw?: string}}
 *   `text` and `draw` are the Referee's own words for the result, and the Roll Table it draws from.
 */
export function wildernessOutcome(realm, situation, { mode = "travel", d6 = null, pick = 0, season = null, table = BOOK_TABLE, landmarkSeen = false } = {}) {
	if (situation.holding) return { result: "holding", d6: null };
	if (situation.myth) return { result: "mythHex", d6: null, myth: situation.myth, ...nextOmen(situation.myth) };

	const result = situationResult(d6, mode, situation, season, table);
	// Myths there are, but every one has shown all its Omens or been resolved.
	if (result === "noMyths" && realm.myths.length) return { result: "noOmens", d6 };
	if (result === "randomOmen") {
		const myth = situation.bearing[pick % situation.bearing.length];
		return { result, d6, myth, ...nextOmen(myth) };
	}
	if (result === "nearestOmen") {
		const myth = situation.nearest[pick % situation.nearest.length];
		const tied = situation.nearest.length > 1 ? situation.nearest : null;
		return { result, d6, myth, tied, ...nextOmen(myth) };
	}
	if (result === "landmark") return landmarkSeen ? { result: "landmarkAgain", d6 } : { result, d6, landmark: situation.landmark };
	if (result === "words") {
		const { text, draw } = wildernessRow(table, d6, mode);
		return { result, d6, text, draw };
	}
	return { result, d6 };
}

/** @returns {boolean} Whether one result shows an Omen. */
const showsOmen = (outcome) => Boolean(outcome) && ["randomOmen", "nearestOmen", "mythHex"].includes(outcome.result) && !outcome.complete;

/**
 * @param {{result: string, complete?: boolean, outcomes?: object[]}|null} outcome What a Wilderness Roll turned up,
 *   with each of its results in `outcomes` where it had more than one.
 * @returns {boolean} Whether it showed an Omen: a Myth's next, or the City's in its place.
 */
export const showedOmen = (outcome) => (outcome?.outcomes ? outcome.outcomes.some(showedOmen) : showsOmen(outcome));

/**
 * How many Myths a random Omen or a tie chooses between, so the roll that picks one can be made.
 * @param {ReturnType<typeof wildernessSituation>} situation
 * @param {string} result From wildernessResult.
 * @returns {number} 1 when there's no choice to make.
 */
export function mythChoices(situation, result) {
	if (result === "randomOmen") return Math.max(1, situation.bearing.length);
	if (result === "nearestOmen") return Math.max(1, situation.nearest.length);
	return 1;
}

/**
 * Where the Company is, from the hexes its Tokens stand in.
 * @param {({col: number, row: number}|null)[]} hexes
 * @returns {{hex: {col: number, row: number}|null, split: boolean}} The hex most of them share, and
 *   whether they're spread over more than one.
 */
export function companyHex(hexes) {
	const counts = new Map();
	for (const hex of hexes) {
		if (!hex) continue;
		const key = hexKey(hex);
		counts.set(key, { hex, count: (counts.get(key)?.count ?? 0) + 1 });
	}
	let best = null;
	for (const entry of counts.values()) {
		if (!best || entry.count > best.count) best = entry;
	}
	return { hex: best?.hex ?? null, split: counts.size > 1 };
}
