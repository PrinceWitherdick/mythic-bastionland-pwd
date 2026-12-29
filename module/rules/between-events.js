/**
 * What an entry of Between the Seasons or Between the Ages leaves behind it
 * (rules/blog-tables.js), where a sheet or the Realm can hold that: a longsword
 * taken, a steed dead, a Save the entry names, a Landmark placed. Each is a
 * button on the table's card, for whoever plays the Knight to press once the
 * entry has been talked over; one marked `referee` is the Referee's alone, as
 * where it changes the Realm. An entry that only tells a story has none, and
 * stays the table's own. Pure, so it can be tested without Foundry.
 */

/** The dice and marks the entries name. */
export const CRUEL_VIGOUR_FLOOR = 2;
export const GOOD_VIRTUE_CAP = 18;
export const TOURNEY_GUARD_CAP = 18;
export const HARROWED_GUARD_FLOOR = 1;

/** The die that gives a wild beast's Scar. */
export const BEAST_SCAR_DIE = 12;

const act = (key, more = {}) => Object.freeze({ key, ...more });
const save = (key, virtue) => act("save", { save: key, virtue });
const remedy = (key, virtue) => act("gift", { gift: key, item: Object.freeze({ type: "gear", system: Object.freeze({ remedy: virtue }) }) });
const place = (...types) => act("place", { types: Object.freeze(types), referee: true });
const only = (...acts) => Object.freeze(acts);

/** Each entry's acts, by table and d66. */
export const BETWEEN_ACTS = Object.freeze({
	betweenSeasons: Object.freeze({
		11: only(act("gift", { gift: "longsword", item: Object.freeze({ type: "weapon", system: Object.freeze({ damage: "2d8" }) }) })),
		12: only(act("randomSeer", { referee: true })),
		13: only(act("ailment")),
		16: only(act("stolen")),
		22: only(act("steedDies")),
		23: only(remedy("sustenance", "vig")),
		24: only(remedy("stimulant", "cla")),
		25: only(remedy("sacrament", "spi")),
		26: only(act("ailment")),
		31: only(act("newLandmark", { referee: true })),
		33: only(act("bard")),
		35: only(save("romance", "spi")),
		43: only(act("beastScar")),
		65: only(act("randomHolding", { referee: true }))
	}),
	betweenAges: Object.freeze({
		12: only(save("diplomacy", "spi")),
		24: only(save("battle", "vig"), place("monument", "curse")),
		31: only(act("radiantArmour")),
		32: only(save("deposed", "cla")),
		35: only(place("sanctum")),
		36: only(act("visitorsSteed")),
		43: only(act("knightType")),
		45: only(act("randomHolding", { referee: true })),
		46: only(place("dwelling")),
		55: only(act("knightType")),
		56: only(act("cruelTime")),
		61: only(act("goodTime")),
		62: only(act("tourneys")),
		64: only(act("harrowed"))
	})
});

/**
 * @param {string} table "betweenSeasons" or "betweenAges".
 * @param {number|string} d66
 * @returns {readonly object[]} What can be done of it, or none.
 */
export const betweenActs = (table, d66) => (Object.hasOwn(BETWEEN_ACTS, table) ? BETWEEN_ACTS[table][d66] ?? [] : []);

/**
 * Max GD after a run of tournaments: raised by the roll, up to the mark, and
 * never lowered to it.
 * @param {number} max
 * @param {number} rolled
 * @returns {number}
 */
export const tourneyGuard = (max, rolled) => Math.max(max, Math.min(TOURNEY_GUARD_CAP, max + rolled));

/**
 * Max GD after a harrowing battle: lowered by the roll, down to the mark, and
 * never raised to it.
 * @param {number} max
 * @param {number} rolled
 * @returns {number}
 */
export const harrowedGuard = (max, rolled) => Math.min(max, Math.max(HARROWED_GUARD_FLOOR, max - rolled));

/**
 * The VIG of somebody already Old whom time has been cruel to.
 * @param {number} vigour
 * @param {number} rolled
 * @returns {number}
 */
export const cruelVigour = (vigour, rolled) => Math.min(vigour, Math.max(CRUEL_VIGOUR_FLOOR, vigour - rolled));

/**
 * A Virtue time has been good to: its max raised by the roll up to the mark,
 * and what they have now by as much.
 * @param {{value: number, max: number}} score
 * @param {number} rolled
 * @returns {{value: number, max: number}}
 */
export function goodVirtue({ value, max }, rolled) {
	const raised = Math.max(max, Math.min(GOOD_VIRTUE_CAP, max + rolled));
	return { value: Math.min(raised, value + raised - max), max: raised };
}

/** The actor flag keeping who somebody was before the Age just turned made them older: `{from, to, age, virtues}`. */
export const AGED_FROM_FLAG = "agedFrom";

/**
 * Whether somebody grew Old as this very Age turned, and so can stay Mature instead.
 * @param {{from?: string, to?: string, age?: number, virtues?: object}|null|undefined} agedFrom Their AGED_FROM_FLAG.
 * @param {{age: string}} actor What they are now.
 * @param {{age: number}} calendar
 * @returns {boolean}
 */
export const canStayMature = (agedFrom, actor, calendar) =>
	actor.age === "old" && agedFrom?.to === "old" && agedFrom.from === "mature" && agedFrom.age === calendar.age && Boolean(agedFrom.virtues);
