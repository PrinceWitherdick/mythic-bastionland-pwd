/**
 * Holding Threads: something that unfolds at a Holding while the Company
 * stays there, written by the Referee as up to six Omens that come to pass in
 * order, as a Myth's do. They aren't the book's: they follow "Holding
 * Threads", a post on the blog of the game's author (bastionland.com, 2025),
 * for sessions spent at court, where no Wilderness Roll is made and the Myths
 * stand still.
 *
 *   Thread Roll, as a Morning ends in a Holding
 *     1    news comes of the next Omen of the Seat of Power's Thread
 *     2–3  the next Omen of this Holding's Thread comes to pass
 *     4–6  court is quiet
 *
 *   Progress Roll, coming back to a Holding whose Thread the Company has seen
 *   begin, after more than a few days away
 *     1    its next two Omens came to pass meanwhile
 *     2–3  its next Omen did
 *     4–6  none did
 *
 * A Thread is kept for its Holding on the Realm's Scene, by the Holding's id.
 * Pure, so it can be tested without Foundry.
 */
import { hexKey } from "./realm-geometry.js";
import { OMEN_COUNT } from "./realm.js";
import { d6Band } from "./referee-rolls.js";
import { compareCalendars, isCalendar, normalizeCalendar } from "./time.js";

export const HOLDING_THREADS_VERSION = 1;

/** A Thread has as many Omens as a Myth at most, and may have fewer. */
export const THREAD_OMENS = OMEN_COUNT;

/** How long a Thread's name and each of its Omens may run. */
export const MAX_THREAD_NAME = 80;
export const MAX_THREAD_OMEN = 600;

/** Being away this many days or fewer isn't long enough for a Thread to move on by itself: "a few days". */
export const FEW_DAYS = 3;

/**
 * @typedef {object} HoldingThread
 * @property {string} name
 * @property {string[]} omens In the order they come to pass, none blank, THREAD_OMENS at most.
 * @property {number} met How many of them have come to pass.
 * @property {import("./time.js").Calendar|null} seen When the Company was last known to be at the Holding.
 * @property {string} [hex] Where the Holding stood when the Thread was last written, as "col,row": a Holding
 *   taken off the map and placed there again has a new id, and finds its Thread by this.
 */

/** A hex as a Thread keeps it. */
const HEX_KEY = /^-?\d+,-?\d+$/;

/**
 * @param {{col: number, row: number}|null|undefined} hex
 * @returns {string|null} The hex as a Thread keeps it.
 */
export const threadHexKey = (hex) => (Number.isInteger(hex?.col) && Number.isInteger(hex?.row) ? hexKey(hex) : null);

/**
 * @typedef {object} HoldingThreads
 * @property {number} version
 * @property {Record<string, HoldingThread>} holdings Keyed by the Holding's id.
 */

/** @returns {HoldingThreads} */
export const emptyHoldingThreads = () => ({ version: HOLDING_THREADS_VERSION, holdings: {} });

const trimmed = (value, most) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, most).trim();

/**
 * A Thread as it's kept: its Omens without the blanks, and no more of them met
 * than it has. One with neither a name nor an Omen is no Thread.
 * @param {unknown} raw
 * @returns {HoldingThread|null}
 */
export function normaliseThread(raw) {
	if (!raw || typeof raw !== "object") return null;
	const name = trimmed(raw.name, MAX_THREAD_NAME);
	const omens = (Array.isArray(raw.omens) ? raw.omens : []).map((omen) => trimmed(omen, MAX_THREAD_OMEN)).filter(Boolean).slice(0, THREAD_OMENS);
	if (!name && !omens.length) return null;
	const met = Math.min(omens.length, Math.max(0, Math.trunc(Number(raw.met)) || 0));
	return { name, omens, met, seen: isCalendar(raw.seen) ? normalizeCalendar(raw.seen) : null, ...(typeof raw.hex === "string" && HEX_KEY.test(raw.hex) ? { hex: raw.hex } : {}) };
}

/**
 * @param {unknown} raw As the Scene's flag holds it.
 * @returns {HoldingThreads}
 */
export function normaliseHoldingThreads(raw) {
	const holdings = {};
	const kept = raw && typeof raw === "object" && raw.holdings && typeof raw.holdings === "object" ? raw.holdings : {};
	for (const [id, thread] of Object.entries(kept)) {
		const read = id ? normaliseThread(thread) : null;
		if (read) holdings[id] = read;
	}
	return { version: HOLDING_THREADS_VERSION, holdings };
}

/**
 * The ids Threads are kept under whose Holding is gone from the map, by the hex each stood in.
 * @param {HoldingThreads} threads As kept.
 * @param {{id: string|null}[]} holdings The Realm's Holdings now.
 * @returns {Map<string, string[]>} Hex key to the ids left behind there, oldest first.
 */
export function strandedThreads(threads, holdings) {
	const standing = new Set(holdings.map((holding) => holding.id).filter(Boolean));
	const stranded = new Map();
	for (const [id, thread] of Object.entries(threads?.holdings ?? {})) {
		if (standing.has(id) || !thread.hex) continue;
		stranded.set(thread.hex, [...(stranded.get(thread.hex) ?? []), id]);
	}
	return stranded;
}

/**
 * The Threads as the Realm's Holdings stand now: a Holding with none, placed
 * where one whose Holding is gone was written, takes that Thread up as its own.
 * @param {HoldingThreads} threads As kept.
 * @param {{id: string|null, hex: {col: number, row: number}}[]} holdings The Realm's Holdings now.
 * @returns {HoldingThreads} The same Threads where nothing is taken up.
 */
export function rehomedThreads(threads, holdings) {
	const stranded = strandedThreads(threads, holdings);
	if (!stranded.size) return threads;
	const taken = {};
	for (const holding of holdings) {
		const left = holding.id && !threads.holdings[holding.id] ? stranded.get(threadHexKey(holding.hex)) : null;
		if (left?.length) taken[holding.id] = threads.holdings[left.at(-1)];
	}
	return Object.keys(taken).length ? { version: HOLDING_THREADS_VERSION, holdings: { ...threads.holdings, ...taken } } : threads;
}

/**
 * @param {HoldingThreads} threads
 * @param {string|null|undefined} id A Holding's id.
 * @returns {HoldingThread|null}
 */
export const threadOf = (threads, id) => (id ? threads?.holdings?.[id] ?? null : null);

/**
 * The Threads with one Holding's written, changed or taken away.
 * @param {HoldingThreads} threads
 * @param {string} id The Holding's id.
 * @param {unknown} thread As normaliseThread takes it; nothing that reads as a Thread takes the Holding's away.
 * @returns {HoldingThreads} The same Threads where nothing changes.
 */
export function withThread(threads, id, thread) {
	if (!id) return threads;
	const before = threadOf(threads, id);
	const after = normaliseThread(thread);
	if (JSON.stringify(before) === JSON.stringify(after)) return threads;
	const { [id]: _gone, ...others } = threads.holdings;
	return { version: HOLDING_THREADS_VERSION, holdings: after ? { ...others, [id]: after } : others };
}

/**
 * @param {HoldingThread|null} thread
 * @returns {number} How many of its Omens are yet to come.
 */
export const omensLeft = (thread) => (thread ? thread.omens.length - thread.met : 0);

/**
 * The Omens that come next, at most as many as are asked for.
 * @param {HoldingThread|null} thread
 * @param {number} [count]
 * @returns {{number: number, text: string}[]} Each with its place in the Thread, from 1.
 */
export function comingOmens(thread, count = 1) {
	if (!thread) return [];
	return thread.omens.slice(thread.met, thread.met + Math.max(0, count)).map((text, index) => ({ number: thread.met + index + 1, text }));
}

/**
 * @param {HoldingThread} thread
 * @param {number} step How many Omens come to pass, or, below zero, are taken back.
 * @returns {HoldingThread} With that many more met, as far as it has them.
 */
export const steppedThread = (thread, step) => ({ ...thread, met: Math.min(thread.omens.length, Math.max(0, thread.met + Math.trunc(step))) });

/** What a Thread Roll gives, in the order a d6 reads them: 1, 2-3, 4-6. */
export const THREAD_ROLL_RESULTS = Object.freeze(["seat", "omen", "quiet"]);

/**
 * How a Thread Roll turns out: news from the Seat of Power, that news at the
 * Seat itself, this Holding's own Omen, each of those where the Thread has no
 * Omen left to give or was never written, and a quiet court.
 */
export const THREAD_ROLL_OUTCOMES = Object.freeze(["seat", "seatHere", "seatNone", "omen", "omenNone", "quiet"]);

/** How a Progress Roll turns out: two Omens, one, a roll for more than the Thread had left to give, and none. */
export const PROGRESS_ROLL_OUTCOMES = Object.freeze(["two", "one", "spent", "none"]);

/**
 * Read a Thread Roll made in a Holding.
 * @param {number} d6
 * @param {object} at
 * @param {HoldingThread|null} at.here This Holding's Thread.
 * @param {HoldingThread|null} at.seat The Seat of Power's Thread.
 * @param {boolean} [at.atSeat] Whether this Holding is the Seat of Power, whose news is its own.
 * @returns {{result: "seat"|"omen"|"quiet", moves: "here"|"seat"|null, omens: {number: number, text: string}[], outcome: string}}
 *   `moves` names the Thread whose next Omen comes to pass, or null where that Thread has none left or isn't
 *   written. `outcome` is one of THREAD_ROLL_OUTCOMES, which the card's words are kept under.
 */
export function readThreadRoll(d6, { here = null, seat = null, atSeat = false } = {}) {
	const result = THREAD_ROLL_RESULTS[d6Band(d6)];
	if (result === "quiet") return { result, moves: null, omens: [], outcome: "quiet" };
	// At the Seat of Power, news of its Thread is what happens here.
	const news = result === "seat";
	const thread = news && !atSeat ? "seat" : "here";
	const omens = comingOmens(thread === "seat" ? seat : here);
	if (!omens.length) return { result, moves: null, omens, outcome: news ? "seatNone" : "omenNone" };
	return { result, moves: thread, omens, outcome: news ? (atSeat ? "seatHere" : "seat") : "omen" };
}

/** How many Omens a Progress Roll says came to pass, in the order a d6 reads them: 1, 2-3, 4-6. */
export const PROGRESS_ROLL_OMENS = Object.freeze([2, 1, 0]);

/**
 * Read a Progress Roll for a Holding come back to.
 * @param {number} d6
 * @param {HoldingThread|null} thread
 * @returns {{count: number, omens: {number: number, text: string}[], outcome: string}} `count` as rolled; `omens`
 *   those the Thread still had to give; `outcome` one of PROGRESS_ROLL_OUTCOMES.
 */
export function readProgressRoll(d6, thread) {
	const count = PROGRESS_ROLL_OMENS[d6Band(d6)];
	const omens = comingOmens(thread, count);
	const outcome = omens.length ? ["one", "two"][omens.length - 1] : count ? "spent" : "none";
	return { count, omens, outcome };
}

/**
 * Whether the Company has been away from a Holding more than a few days: any
 * other Season, or more than FEW_DAYS days of this one. A Season has no length
 * the book gives, so days are only counted within one.
 * @param {import("./time.js").Calendar|null} seen When it was last known to be there.
 * @param {import("./time.js").Calendar} now
 * @returns {boolean} False where it was never known to be there.
 */
export function awayLong(seen, now) {
	if (!isCalendar(seen) || !isCalendar(now)) return false;
	// One written down before the year was counted reads as the first.
	const [then, today] = [normalizeCalendar(seen), normalizeCalendar(now)];
	if (compareCalendars(then, today) >= 0) return false;
	if (then.age !== today.age || then.year !== today.year || then.season !== today.season) return true;
	return today.day - then.day > FEW_DAYS;
}

/**
 * Whether a Progress Roll is called for on coming back to a Holding: its
 * Thread has begun before the Company's eyes, has Omens left, and the Company
 * was away long.
 * @param {HoldingThread|null} thread
 * @param {import("./time.js").Calendar} now
 * @returns {boolean}
 */
export const progressDue = (thread, now) => Boolean(thread) && thread.met > 0 && omensLeft(thread) > 0 && awayLong(thread.seen, now);
