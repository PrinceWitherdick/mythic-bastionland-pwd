/**
 * The d6 Sceptres: six great weapons, each of which betters one Feat for
 * whoever wields it and bars another. They aren't the book's: they follow
 * "The d6 Sceptres", a post on the blog of the game's author (bastionland.com,
 * 2024). In the order a d6 gives them:
 *
 *   1  d10 Long   Smite gives both its d12 and its Blast          cannot Focus
 *   2  d10 Long   Smite strikes as if the target wore no Armour    cannot Deny
 *   3  d8 Hefty   a Gambit bought with Focus is a Strong Gambit    cannot Smite
 *   4  d10 Long   Focus buys two Gambits                           cannot Deny
 *   5  d10 Long   a Deny in melee destroys the attacker's weapon   cannot Smite
 *   6  d8 Hefty   a Deny gives a Move at once, for nothing         cannot Focus
 *
 * A Sceptre is a weapon carrying a flag that names it. It counts while it's
 * wielded: equipped, and not broken. Pure, so it can be tested without Foundry.
 */

const sceptre = (key, system, more) => Object.freeze({ key, system: Object.freeze(system), ...more });

/** The six, in the order a d6 gives them. Names and wording live under `bastionland.sceptres`. */
export const SCEPTRES = Object.freeze([
	sceptre("bludgeon", { damage: "d10", long: true }, { bars: "focus", smite: "both" }),
	sceptre("deathsHead", { damage: "d10", long: true }, { bars: "deny", smite: "noArmour" }),
	sceptre("masterMace", { damage: "d8", hefty: true }, { bars: "smite", focus: "strong" }),
	sceptre("duellistsRod", { damage: "d10", long: true }, { bars: "deny", focus: "two" }),
	sceptre("smithiesMaul", { damage: "d10", long: true }, { bars: "smite", deny: "destroys" }),
	sceptre("gustWand", { damage: "d8", hefty: true }, { bars: "focus", deny: "move" })
]);

/** The item flag naming which Sceptre a weapon is: one of SCEPTRES' keys. */
export const SCEPTRE_FLAG = "sceptre";

/**
 * @param {number} d6
 * @returns {object} The Sceptre a d6 gives.
 */
export function sceptreFor(d6) {
	if (!Number.isInteger(d6) || d6 < 1 || d6 > SCEPTRES.length) throw new RangeError(`${d6} isn't a d6 roll`);
	return SCEPTRES[d6 - 1];
}

/**
 * The Sceptres somebody wields: each weapon of theirs flagged as one, while
 * it's equipped and whole.
 * @param {Iterable<{type: string, system?: object, flags?: object}>|null|undefined} items
 * @param {string} scope The system's id, which the flag is kept under.
 * @returns {object[]} From SCEPTRES.
 */
export function sceptresWielded(items, scope) {
	return [...(items ?? [])]
		.filter((item) => item.type === "weapon" && item.system?.equipped && !item.system.broken)
		.map((item) => SCEPTRES.find((each) => each.key === item.flags?.[scope]?.[SCEPTRE_FLAG]))
		.filter(Boolean);
}

/**
 * @param {object[]} wielded From sceptresWielded.
 * @param {string} feat "smite", "focus" or "deny".
 * @returns {boolean} Whether a Sceptre they wield bars the Feat.
 */
export const sceptreBars = (wielded, feat) => wielded.some((each) => each.bars === feat);

/**
 * @param {object[]} wielded From sceptresWielded.
 * @param {"smite"|"focus"|"deny"} feat
 * @returns {string[]} What their Sceptres do for the Feat: "both", "noArmour", "strong", "two", "destroys", "move".
 */
export const sceptreGives = (wielded, feat) => wielded.map((each) => each[feat]).filter(Boolean);
