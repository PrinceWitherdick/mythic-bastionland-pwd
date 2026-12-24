/**
 * Strange Knights: Knights of three far realms, who keep another Oath and
 * know three Feats of their own in place of Smite, Focus and Deny. They aren't
 * the book's: they follow "Strange Knights", a post on the blog of the game's
 * author (bastionland.com, 2025), who calls them neither polished nor tested.
 * Each realm's Feats are paid for in a way of its own:
 *
 *   the Fens    lose a d6 from a Virtue before use, and each is barred by a condition
 *   the Isles   become Fatigued after use
 *   the Tundra  roll a d6 before use: on a 1 the Feat is lost, they're Fatigued
 *               and the Virtue falls to 0; on a 2-3 they're Fatigued after; else it's free
 *
 * One Feat of each realm is used as an Attack is made, so the Attack window
 * offers it where a Knight of the book has Smite: Rampage's d12 and Blast,
 * Strike's dice rolled twice over, Illuminate's question. The rest are used
 * from the sheet: two give Guard back, Hate keeps a d12 for the next blow at
 * whoever hurt them, and Dominate goes straight on to another Attack. What
 * else a Feat does is told for the table to play. Their Oaths are the post's
 * own words, so they're read there and not kept here. Pure, so it can be
 * tested without Foundry.
 */

/** The world setting that brings Strange Knights in, and the actor flag naming the realm a Knight is of. */
export const STRANGE_KNIGHTS_SETTING = "strangeKnights";
export const STRANGE_ORDER_FLAG = "strangeOrder";

/** The actor flag keeping the three lines of their realm's Oath, as their player wrote them in. */
export const STRANGE_OATH_FLAG = "strangeOath";
export const STRANGE_OATH_LINES = 3;

/** The d6 a Fens Feat costs its Virtue, and the d6 of Guard one of them gives back. */
export const STRANGE_LOSS = "1d6";
export const STRANGE_GUARD = "1d6";

const feat = (key, virtue, more = {}) => Object.freeze({ key, virtue, ...more });

/**
 * @typedef {object} StrangeFeat
 * @property {string} key
 * @property {string} virtue The Virtue it's paid from, or would fall to 0.
 * @property {string} [barred] The condition it can't be used under.
 * @property {"full"|"roll"} [guard] The Guard it gives back: all of it, or STRANGE_GUARD.
 * @property {"attack"|"again"|"wounded"} [when] Used as an Attack is made, to attack again at once, or on
 *   taking a Wound; anything else is used on their turn, from their sheet.
 * @property {number} [die] The die it adds: to the Attack it's used in, or to their next at whoever Wounded them.
 * @property {boolean} [blast] It makes the Attack it's used in a Blast.
 * @property {boolean} [doubles] Every die of the Attack it's used in is rolled twice over.
 * @property {"charge"} [needs] The only kind of Attack it's used in.
 */

/** Each realm's way of paying, and its three Feats. */
export const STRANGE_ORDERS = Object.freeze({
	fens: Object.freeze({
		cost: "loss",
		feats: Object.freeze([feat("dominate", "vig", { barred: "exhausted", when: "again" }), feat("illuminate", "cla", { barred: "exposed", when: "attack" }), feat("hate", "spi", { barred: "impaired", guard: "roll", when: "wounded", die: 12 })])
	}),
	isles: Object.freeze({
		cost: "fatigue",
		feats: Object.freeze([feat("rampage", "vig", { when: "attack", die: 12, blast: true }), feat("curse", "cla"), feat("breathe", "spi", { guard: "full" })])
	}),
	tundra: Object.freeze({
		cost: "gamble",
		feats: Object.freeze([feat("strike", "vig", { when: "attack", needs: "charge", doubles: true }), feat("gust", "cla"), feat("roar", "spi")])
	})
});

/** The realms, in the order the post gives them. */
export const STRANGE_ORDER_KEYS = Object.freeze(Object.keys(STRANGE_ORDERS));

/**
 * @param {string|null|undefined} order
 * @param {string} key
 * @returns {StrangeFeat|null} One of that realm's Feats.
 */
export const strangeFeat = (order, key) => STRANGE_ORDERS[order]?.feats.find((each) => each.key === key) ?? null;

/**
 * @param {string|null|undefined} order
 * @returns {StrangeFeat|null} The one Feat of that realm used as an Attack is made.
 */
export const strangeAttackFeat = (order) => STRANGE_ORDERS[order]?.feats.find((each) => each.when === "attack") ?? null;

/**
 * @param {Record<string, unknown>|null|undefined} flags An actor's flags of this system.
 * @returns {string|null} The realm they're of, where the flag names one.
 */
export const strangeOrderIn = (flags) => (STRANGE_ORDER_KEYS.includes(flags?.[STRANGE_ORDER_FLAG]) ? flags[STRANGE_ORDER_FLAG] : null);

/**
 * @param {unknown} kept The Oath flag, as kept.
 * @returns {string[]} Its STRANGE_OATH_LINES lines, blank where none is written.
 */
export function strangeOathLines(kept) {
	// A list, or what a sheet's form makes of its three boxes: an object keyed by each line's place.
	const lines = kept && typeof kept === "object" ? kept : {};
	return Array.from({ length: STRANGE_OATH_LINES }, (_line, index) => (typeof lines[index] === "string" ? lines[index] : ""));
}

/**
 * Why a Knight can't use a Feat now, if they can't. The book lets nobody
 * Fatigued use a Feat, and a Fens Feat is barred by a condition of its own.
 * @param {StrangeFeat} feat
 * @param {{fatigued?: boolean, exhausted?: boolean, exposed?: boolean, impaired?: boolean}} conditions
 * @returns {string|null} The condition barring it, or null where it can be used.
 */
export function strangeBar(feat, conditions = {}) {
	if (conditions.fatigued) return "fatigued";
	return feat.barred && conditions[feat.barred] ? feat.barred : null;
}

/** How a Tundra Feat's d6 turns out, in the order it's read: 1, 2-3, 4-6. */
export const GAMBLE_RESULTS = Object.freeze(["ruin", "fatigue", "free"]);

/**
 * @param {number} d6
 * @returns {"ruin"|"fatigue"|"free"} What a Tundra Feat costs this time.
 */
export function gambleResult(d6) {
	if (!Number.isInteger(d6) || d6 < 1 || d6 > 6) throw new RangeError(`${d6} isn't a d6 roll`);
	if (d6 === 1) return "ruin";
	return d6 <= 3 ? "fatigue" : "free";
}
