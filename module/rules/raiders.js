/**
 * Raider Mode: playing a Raider come from over the sea in place of a Knight. It
 * isn't the book's: it follows "Mythic Bastionland - RAIDER MODE", a post on
 * the blog of the game's author (bastionland.com, 2023), written before the
 * book was done and called untested by him; his later post on big Companies
 * still sends Raiders to it. A Raider takes no Knight's page and knows no Feat
 * by right: they choose one thing from each of three lists, their Birth, their
 * Childhood and their Now, and what they chose gives a Feat, a thing carried,
 * or a knack of their own. They count Gold where a Knight counts Glory, at the
 * same marks. Pure, so it can be tested without Foundry.
 */

const pick = (key, gives = {}) => Object.freeze({ key, ...gives });
const weapon = (key, system) => Object.freeze({ key, type: "weapon", system: Object.freeze(system) });
const armour = (key, kind) => Object.freeze({ key, type: "armour", system: Object.freeze({ kind, armour: 1 }) });

/**
 * The three lists, in the order they're chosen from, and what each choice
 * gives: a Feat known, things carried, or only a knack its words tell of.
 */
export const RAIDER_LISTS = Object.freeze({
	birth: Object.freeze([pick("ice", { items: Object.freeze([armour("furs", "plates")]) }), pick("stone", { feat: "focus" }), pick("sea")]),
	childhood: Object.freeze([pick("toil", { feat: "deny" }), pick("travel"), pick("thorns", { items: Object.freeze([weapon("thorns", { damage: "3d6" })]) })]),
	now: Object.freeze([pick("slaughter", { feat: "smite" }), pick("sail"), pick("stories", { items: Object.freeze([Object.freeze({ key: "horn", type: "gear" }), armour("mask", "helm")]) })])
});

/** The lists' names, in order. */
export const RAIDER_LIST_KEYS = Object.freeze(Object.keys(RAIDER_LISTS));

/** What every Raider carries: the blade they hide, and their share of what the ship holds for its crew. */
export const RAIDER_KIT = Object.freeze([
	weapon("blade", { damage: "d6" }),
	weapon("axe", { damage: "d8", hefty: true }),
	Object.freeze({ key: "shield", type: "armour", system: Object.freeze({ kind: "shield", armour: 1, damage: "d4", wooden: true }) }),
	weapon("javelins", { damage: "d6", hefty: true, quantity: Object.freeze({ value: 3, max: 3 }) })
]);

/** A Raider's standing by their Gold, at the marks a Knight's Rank takes Glory. */
export const GOLD_RANKS = Object.freeze([
	Object.freeze({ key: "worm", gold: 0 }),
	Object.freeze({ key: "crow", gold: 3 }),
	Object.freeze({ key: "wolf", gold: 6 }),
	Object.freeze({ key: "bear", gold: 9 }),
	Object.freeze({ key: "hawk", gold: 12 })
]);

/**
 * @param {Record<string, string>} chosen One key from each of RAIDER_LISTS, by list.
 * @returns {{birth: object, childhood: object, now: object}|null} The choices themselves, or null unless all three are theirs to make.
 */
export function raiderChoices(chosen) {
	const made = RAIDER_LIST_KEYS.map((list) => RAIDER_LISTS[list].find((each) => each.key === chosen?.[list]) ?? null);
	return made.every(Boolean) ? Object.fromEntries(RAIDER_LIST_KEYS.map((list, index) => [list, made[index]])) : null;
}

/**
 * What a Raider's three choices come to.
 * @param {Record<string, string>} chosen As raiderChoices takes it.
 * @returns {{feats: string[], items: object[], knacks: string[]}|null} The Feats known, what they carry with the
 *   kit every Raider has, and the keys of every choice, each of which has words of its own. Null unless all three are made.
 */
export function raiderMade(chosen) {
	const choices = raiderChoices(chosen);
	if (!choices) return null;
	const made = RAIDER_LIST_KEYS.map((list) => choices[list]);
	return {
		feats: made.flatMap((each) => each.feat ?? []),
		items: [...RAIDER_KIT, ...made.flatMap((each) => each.items ?? [])],
		knacks: made.map((each) => each.key)
	};
}

/**
 * @param {unknown} raider A Raider's flag, as kept on their actor.
 * @param {string} feat
 * @returns {boolean} Whether a Raider knows a Feat: only one a choice of theirs gave.
 */
export const raiderKnowsFeat = (raider, feat) => Array.isArray(raider?.feats) && raider.feats.includes(feat);

/**
 * @param {unknown} raider A Raider's flag.
 * @returns {boolean} Whether they Gallop as a steed does, with no steed under them: a childhood of travel gave them that.
 */
export const raiderGallops = (raider) => raider?.childhood === "travel";

/**
 * @param {number} gold
 * @returns {string} The key of the highest of GOLD_RANKS this much Gold reaches.
 */
export function goldStanding(gold) {
	const value = Number(gold) || 0;
	return GOLD_RANKS.reduce((reached, rank) => (value >= rank.gold ? rank : reached), GOLD_RANKS[0]).key;
}

/**
 * @param {number} gold
 * @returns {{key: string, needed: number}|null} The standing above theirs and the Gold still needed for it, or null at the highest.
 */
export function nextGoldStanding(gold) {
	const value = Number(gold) || 0;
	const next = GOLD_RANKS.find((rank) => rank.gold > value);
	return next ? { key: next.key, needed: next.gold - value } : null;
}

/**
 * The ship the Raiders serve on, the Sea Wolf who leads it, and the rest of
 * its crew as one Warband, by the post's numbers. The ship is a structure, so
 * it has only Guard and Armour; the Sea Wolf's Virtues and Guard are rolled.
 */
export const RAIDER_SHIP = Object.freeze({ guard: 7, armour: 1 });
export const SEA_WOLF = Object.freeze({ virtues: "1d12 + 6", guard: "2d6", gold: GOLD_RANKS.find((rank) => rank.key === "wolf").gold });
export const RAIDER_CREW = Object.freeze({ vig: 13, cla: 10, spi: 10, guard: 4 });

/** What a Grand Company's lots are drawn from: three of each, as the later post on big Companies has it. */
export const GRAND_COMPANY_KINDS = Object.freeze(["knight", "squire", "raider"]);
export const GRAND_COMPANY_LOTS = 3;

/**
 * Draw a Grand Company's lots: one of each kind first, so each is somebody's,
 * then others at random from what's left of three of each, shuffled and dealt
 * one to a player. Past nine players the lots are made again.
 * @param {number} players How many draw.
 * @param {() => number} [random] As Math.random.
 * @returns {string[]} One of GRAND_COMPANY_KINDS for each player, in the order they draw.
 */
export function grandCompanyDraw(players, random = Math.random) {
	const count = Math.max(0, Math.floor(Number(players) || 0));
	const shuffled = (list) => {
		const out = [...list];
		for (let at = out.length - 1; at > 0; at--) {
			const other = Math.floor(random() * (at + 1));
			[out[at], out[other]] = [out[other], out[at]];
		}
		return out;
	};
	const rest = () => shuffled(GRAND_COMPANY_KINDS.flatMap((kind) => Array(GRAND_COMPANY_LOTS - 1).fill(kind)));
	let pool = [...shuffled(GRAND_COMPANY_KINDS), ...rest()];
	while (pool.length < count) pool = [...pool, ...shuffled(GRAND_COMPANY_KINDS.flatMap((kind) => Array(GRAND_COMPANY_LOTS).fill(kind)))];
	return shuffled(pool.slice(0, count));
}
