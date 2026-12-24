/**
 * Mythic Rivers: rivers that are harder to ride and to cross, for a Realm
 * whose waters should count for more. They aren't the book's, where a river is
 * only a fast road: they follow "Mythic Rivers", a post on the blog of the
 * game's author (bastionland.com, 2025). Every table is a d6 read as the
 * Referee's other tables are: 1 the worst, 2-3 middling, 4-6 the best.
 *
 *   River Travel    rolled as a Company sets out to cruise a small or wild river
 *     1    a Boat Disaster      2-3  a Boat Problem      4-6  the cruise goes as the book has it
 *   River Crossing  rolled where no crossing is known
 *     1    no safe way, however it's prepared: a Rough Crossing
 *     2-3  a Rough Crossing, or a whole Phase more to make it safe
 *     4-6  a safe crossing, which may not be there next time
 *   A Rough Crossing costs everybody a d6 of VIG, steeds too, and a 6 is rolled
 *   again and added. Whoever it leaves at VIG 0 is Swept Away, and the worst of
 *   that asks the River's Mercy.
 *
 * Wording lives under `bastionland.mythicRivers`, in our own words. Pure, so
 * it can be tested without Foundry.
 */
import { d6Band } from "./referee-rolls.js";

/** Each table's three results, worst first. */
export const RIVER_TABLES = Object.freeze({
	travel: Object.freeze(["disaster", "problem", "kind"]),
	problem: Object.freeze(["choked", "dangerous", "rough"]),
	disaster: Object.freeze(["destroyed", "damaged", "stuck"]),
	crossing: Object.freeze(["none", "hard", "safe"]),
	swept: Object.freeze(["farAndMercy", "far", "near"]),
	mercy: Object.freeze(["dead", "wakes", "spared"])
});

/** The table a River Travel result goes on to, where it does. */
export const RIVER_FOLLOW_ON = Object.freeze({ disaster: "disaster", problem: "problem" });

/**
 * @param {string} table One of RIVER_TABLES' keys.
 * @param {number} d6
 * @returns {string|null} The result, or null for a table that isn't one.
 */
export function readRiver(table, d6) {
	const results = RIVER_TABLES[table];
	return results ? results[d6Band(d6)] : null;
}

/** What a Rough Crossing costs, and the face that is rolled again and added. */
export const ROUGH_CROSSING_LOSS = "1d6";
export const ROUGH_CROSSING_AGAIN = 6;

/**
 * What a Rough Crossing takes from somebody's VIG, from the dice as they fell.
 * @param {number[]} dice Each d6 in turn: every 6 but the last is followed by another.
 * @param {number} vig Their VIG before it.
 * @returns {{loss: number, to: number, swept: boolean}} `swept` once it leaves them at 0.
 */
export function roughCrossing(dice, vig) {
	const loss = dice.reduce((sum, die) => sum + die, 0);
	const to = Math.max(0, vig - loss);
	return { loss, to, swept: to === 0 };
}

/**
 * @param {string} result One of RIVER_TABLES.swept.
 * @returns {{hexes: "d6"|1, mercy: boolean}} How far downstream they wash up, and whether the River's Mercy is asked.
 */
export const sweptAway = (result) => ({ hexes: result === "near" ? 1 : "d6", mercy: result === "farAndMercy" });
