/**
 * Glory and Rank (Beginnings & Glory, p6). A Knight's Rank follows from their
 * Glory, so Rank is always derived and never stored.
 */

/** Ranks in ascending order with the Glory needed to hold each. */
export const RANKS = Object.freeze([
	Object.freeze({ key: "errant", glory: 0 }),
	Object.freeze({ key: "gallant", glory: 3 }),
	Object.freeze({ key: "tenant", glory: 6 }),
	Object.freeze({ key: "dominant", glory: 9 }),
	Object.freeze({ key: "radiant", glory: 12 })
]);

/**
 * @param {number} glory
 * @param {readonly {key: string, glory: number}[]} [ranks] In ascending order: a Knight's, unless another ladder is given.
 * @returns {string} The key of the highest Rank this much Glory reaches.
 */
export function rankForGlory(glory, ranks = RANKS) {
	const value = Number(glory) || 0;
	let reached = ranks[0];
	for (const rank of ranks) {
		if (value >= rank.glory) reached = rank;
	}
	return reached.key;
}

/**
 * Glory By Other Means (p6), besides a new Age: a Myth resolved, for every
 * Knight who played a part; a tournament won before significant spectators;
 * and a battle big enough for the chronicles, for every Knight on the winning
 * side. Duels and jousts stake Glory between two Knights. A Bridge's Knight
 * beaten wins 1 Glory too, as Chris McDowall's blog has it.
 */
export const GLORY_AWARDS = Object.freeze(["myth", "tournament", "battle", "bridge"]);

/**
 * The awards given from where they were won rather than a Glory button of
 * their own: a Myth's from its row in the GM Toolkit as it is marked resolved,
 * and a Bridge's from its tick in the Lay of the Land.
 */
const AWARDED_IN_PLACE = Object.freeze(["myth", "bridge"]);

/** The awards given from a Glory button of their own. */
export const GLORY_BUTTONS = Object.freeze(GLORY_AWARDS.filter((key) => !AWARDED_IN_PLACE.includes(key)));

/**
 * Add or take away Glory, which never falls below 0.
 * @param {number} glory
 * @param {number} amount Such as 1 for a Myth resolved, or -1 for a duel lost.
 * @returns {{from: number, to: number, rank: string|null}} `rank` is the key of a Rank newly reached or fallen to, else null.
 */
export function changeGlory(glory, amount) {
	const from = Math.max(0, Math.trunc(Number(glory)) || 0);
	const to = Math.max(0, from + (Math.trunc(Number(amount)) || 0));
	const rank = rankForGlory(to);
	return { from, to, rank: rank === rankForGlory(from) ? null : rank };
}

/**
 * How far a Knight is from their next Rank.
 * @param {number} glory
 * @param {readonly {key: string, glory: number}[]} [ranks] As rankForGlory takes them.
 * @returns {{key: string, needed: number}|null} Null at the highest: once Knight-Radiant.
 */
export function nextRank(glory, ranks = RANKS) {
	const value = Number(glory) || 0;
	const next = ranks.find((rank) => rank.glory > value);
	return next ? { key: next.key, needed: next.glory - value } : null;
}

/**
 * The Rank each post of a Domain is worthy of (Rank, p6): a Council or Court
 * seat for a Knight-Gallant, rule of a Holding for a Knight-Tenant, and of a
 * Seat of Power for a Knight-Dominant.
 */
const POST_RANKS = Object.freeze({ court: "gallant", council: "gallant", holding: "tenant", seat: "dominant" });

/**
 * @param {string} post One of POST_RANKS' keys: court, council, holding or seat.
 * @returns {number} The Glory that makes a Knight worthy of it (p6), 0 for anything else.
 */
export const gloryWorthyOf = (post) => RANKS.find((rank) => rank.key === POST_RANKS[post])?.glory ?? 0;

/**
 * Rank alone doesn't grant a post, and a Knight may hold one their Rank isn't
 * worthy of yet, facing opposition until they prove themselves (Worthiness, p6).
 * @param {number} glory
 * @param {string} post One of POST_RANKS' keys.
 * @returns {string|null} The key of the Rank the post asks for, where this Glory falls short of it.
 */
export function unworthyOf(glory, post) {
	const needed = RANKS.find((rank) => rank.key === POST_RANKS[post]);
	return needed && (Number(glory) || 0) < needed.glory ? needed.key : null;
}
