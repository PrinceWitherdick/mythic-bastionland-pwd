/**
 * Which Myths a Realm holds, apart from where they lie. Creating a Realm (p14)
 * places six Myths and rolls each of them on the Myths table (p27), but the
 * Myths are what a Realm is played for, so a Referee settles them for
 * themselves: one rolled again, all of them rolled again, or one chosen by
 * hand. A Realm never holds the same Myth twice. Pure, so it can be tested
 * without Foundry.
 */
import { spreads } from "./book-art.js";
import { MYTH_COUNT } from "./realm.js";

/** @type {readonly {d6: number, d12: number, roll: string}[]|null} Reckoned once: the table is the same in every copy of the book. */
let allRolls = null;

/** @returns {readonly {d6: number, d12: number, roll: string}[]} Every roll on the Myths table, in book order. */
export function mythRolls() {
	allRolls ??= Object.freeze(spreads().map(({ d6, d12, roll }) => Object.freeze({ d6, d12, roll })));
	return allRolls;
}

/**
 * @param {{d6: number, d12: number}} roll
 * @returns {string} What tells one roll from another, such as "3-7".
 */
export const mythRollKey = ({ d6, d12 }) => `${d6}-${d12}`;

/**
 * @param {{d6: number, d12: number}[]} myths The Myths a Realm holds.
 * @param {{d6: number, d12: number}} roll
 * @returns {object|null} The Myth of the Realm on that roll, if it has one.
 */
export const mythWithRoll = (myths, roll) => myths.find((myth) => mythRollKey(myth) === mythRollKey(roll)) ?? null;

/**
 * How many numbers a Realm's Myths go by: as many as it was set up with, six
 * by the book (p14), or more where a Myth has since been put under a higher one.
 * @param {{myths: {number: number}[], setup?: {myths?: number}}} realm
 * @returns {number}
 */
export function mythSlots(realm) {
	const setUp = realm.setup?.myths;
	return Math.max(Number.isInteger(setUp) ? setUp : MYTH_COUNT, ...realm.myths.map((myth) => myth.number));
}

/**
 * @param {{d6: number, d12: number}[]} [myths] The Myths a Realm holds.
 * @returns {{d6: number, d12: number, roll: string}[]} The rolls it hasn't got.
 */
export function freeMythRolls(myths = []) {
	const taken = new Set(myths.map(mythRollKey));
	return mythRolls().filter((roll) => !taken.has(mythRollKey(roll)));
}

/**
 * A Myth the Realm hasn't got, for one of its own to become.
 * @param {{pick: <T>(list: T[]) => T|undefined}} random
 * @param {{d6: number, d12: number}[]} [myths] The Myths a Realm holds, the one being rolled again among them.
 * @returns {{d6: number, d12: number, roll: string}|null} Null only where the Realm holds every Myth in the book.
 */
export function rollFreeMyth(random, myths = []) {
	const free = freeMythRolls(myths);
	return free.length ? random.pick(free) ?? null : null;
}

/**
 * The Myths a Ruin doesn't echo (p14): those the Realm is playing out now, and
 * those its other Ruins echo, since each hints at a Myth of its own.
 * @param {{landmarks?: {type: string, echo?: {d6: number, d12: number}}[]}} realm
 * @param {{myths?: {d6: number, d12: number}[]}} live The Realm without the Myths the Company has resolved, which may come back.
 * @param {object|null} ruin The Ruin itself, as it stands in the Realm.
 * @returns {{d6: number, d12: number}[]}
 */
export const mythsNotEchoed = (realm, live, ruin) => [
	...(live.myths ?? []),
	...(realm.landmarks ?? []).filter((landmark) => landmark.type === "ruin" && landmark.echo && landmark !== ruin).map((landmark) => landmark.echo)
];

/**
 * A Seer for a Sanctum, rolled on the Knights table (p26), whose spreads run
 * d6 then d12 as the Myths table's do. The Realm's other Sanctums keep their
 * Seers, as a rolled Realm's do.
 * @param {{pick: <T>(list: T[]) => T|undefined}} random
 * @param {{seer?: {d6: number, d12: number}|null}[]} [landmarks] The Realm's other Landmarks.
 * @returns {{d6: number, d12: number}|null} Null only where every Seer has a Sanctum already.
 */
export function rollFreeSeer(random, landmarks = []) {
	const roll = rollFreeMyth(random, landmarks.flatMap((landmark) => landmark.seer ?? []));
	return roll ? { d6: roll.d6, d12: roll.d12 } : null;
}

/**
 * Roll every one of a Realm's Myths again, no two alike. A Myth that was there
 * before can come up again: the dice don't remember, and the book doesn't say
 * they should.
 * @param {{shuffle: <T>(list: T[]) => T[]}} random
 * @param {{number: number, d6: number, d12: number}[]} [myths] The Myths a Realm holds.
 * @returns {object[]} The same Myths, each under its own number and in its own hex, on a new roll.
 */
export function rollMythsAgain(random, myths = []) {
	const rolls = random.shuffle([...mythRolls()]);
	// One the Referee wrote is rolled again too, and becomes one of the book's.
	return myths.slice(0, rolls.length).map(({ own: _own, ...myth }, index) => ({ ...myth, d6: rolls[index].d6, d12: rolls[index].d12 }));
}

/**
 * @param {number} number A Myth's number.
 * @param {number} from
 * @param {number} to
 * @returns {number} What it becomes when the Myths under `from` and `to` trade numbers.
 */
export const swappedNumber = (number, from, to) => (number === from ? to : number === to ? from : number);

/**
 * @typedef {{from: number, to: number}} MythTrade Two numbers whose Myths trade them.
 */

/**
 * @param {number} number A Myth's number.
 * @param {MythTrade[]} trades Made in turn.
 * @returns {number} What it is once they all are.
 */
export const numberAfter = (number, trades) => trades.reduce((at, { from, to }) => swappedNumber(at, from, to), number);

/**
 * Put a Realm's Myths in another order at random, as the trades that bring it
 * about. They share out the numbers they have between them, so one left with
 * no Myth stays empty. The order always changes: a shuffle that came out as it
 * began would look like a button that does nothing.
 * @param {{shuffle: <T>(list: T[]) => T[]}} random
 * @param {{number: number}[]} [myths] The Myths a Realm holds.
 * @returns {MythTrade[]} None where there aren't two Myths to trade.
 */
export function shuffleTrades(random, myths = []) {
	const had = myths.map((myth) => myth.number);
	if (had.length < 2) return [];
	let order = random.shuffle([...had]);
	if (order.every((number, index) => number === had[index])) order = [...had.slice(1), had[0]];
	const trades = [];
	for (const [index, to] of order.entries()) {
		const from = numberAfter(had[index], trades);
		if (from !== to) trades.push({ from, to });
	}
	return trades;
}

/**
 * Give a Myth of the Realm another of its numbers. A Myth already under that
 * number takes the one given up, and a number with no Myth is simply taken.
 * Each stays in its own hex, with its Omens as they were: only the numbers
 * move. The book gives the numbers no meaning of their own (p14), so they are
 * the Referee's to put in any order.
 * @param {{myths: {number: number}[], setup?: {myths?: number}}} realm
 * @param {number} from The number of the Myth being moved.
 * @param {number} to The number it is to have.
 * @returns {object} A copy, or the Realm given when there's nothing to move.
 */
export function swapMythNumbers(realm, from, to) {
	const slots = mythSlots(realm);
	const fits = (number) => Number.isInteger(number) && number >= 1 && number <= slots;
	if (from === to || !fits(from) || !fits(to) || !realm.myths.some((myth) => myth.number === from)) return realm;
	return withMythsRenumbered(realm, from, to);
}

/**
 * A Realm, or one kept for Undo, with the numbers `from` and `to` traded,
 * whichever of its Myths have them.
 * @param {{myths: {number: number}[]}} realm
 * @param {number} from
 * @param {number} to
 * @returns {object} A copy.
 */
export const withMythsRenumbered = (realm, from, to) => ({
	...realm,
	myths: realm.myths.map((myth) => ({ ...myth, number: swappedNumber(myth.number, from, to) })).sort((a, b) => a.number - b.number)
});

/**
 * What Undo or Redo is about to write, with no two Myths under one number. A
 * Myth it brings back whose number has gone to another since, as when another
 * Referee moved one there, takes the first number no Myth has.
 * @param {{myths: {id?: string, number: number}[], setup?: {myths?: number}}} target What is to be written.
 * @param {{myths: {id?: string}[]}} current As things stand now.
 * @returns {object} The target itself where every Myth can keep its number.
 */
export function withFreeNumbers(target, current) {
	const standing = new Set(current.myths.map((myth) => myth.id ?? null));
	const stands = (myth) => myth.id != null && standing.has(myth.id);
	const held = new Set(target.myths.filter(stands).map((myth) => myth.number));
	if (!target.myths.some((myth) => !stands(myth) && held.has(myth.number))) return target;
	const used = new Set(target.myths.map((myth) => myth.number));
	const slots = mythSlots(target);
	const myths = target.myths.map((myth) => {
		if (stands(myth) || !held.has(myth.number)) return myth;
		const number = Array.from({ length: slots }, (_, index) => index + 1).find((free) => !used.has(free));
		if (!number) return myth;
		used.add(number);
		return { ...myth, number };
	});
	return { ...target, myths };
}
