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
import { RANKS, nextRank, rankForGlory } from "./glory.js";
import { shuffled } from "./random.js";

/** The world setting that brings Raider Mode in. */
export const RAIDER_MODE_SETTING = "raiderMode";

/** The actor flag a Raider carries: their three choices, and the Feats those gave, as `{birth, childhood, now, feats}`. */
export const RAIDER_FLAG = "raider";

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

/**
 * What every Raider carries: the blade they hide, and their share of what the
 * ship holds for its crew. Each is as the posts print it, which mark the axe
 * hefty and the javelins not, as a Knight's page prints theirs; and like a
 * Knight's, the javelins are thrown.
 */
export const RAIDER_KIT = Object.freeze([
	weapon("blade", { damage: "d6" }),
	weapon("axe", { damage: "d8", hefty: true }),
	Object.freeze({ key: "shield", type: "armour", system: Object.freeze({ kind: "shield", armour: 1, damage: "d4", wooden: true }) }),
	weapon("javelins", { damage: "d6", ranged: true, quantity: Object.freeze({ value: 3, max: 3 }) })
]);

/** A Raider's standing by their Gold, at the marks a Knight's Rank takes Glory: `glory` is the Gold, kept in the same box. */
export const GOLD_RANKS = Object.freeze(["worm", "crow", "wolf", "bear", "hawk"].map((key, index) => Object.freeze({ key, glory: RANKS[index].glory })));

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
 * Change one of a Raider's choices, as the loser of a fight between two who
 * chose alike must.
 * @param {Record<string, string>} chosen Their three as they stand.
 * @param {string} list One of RAIDER_LIST_KEYS.
 * @param {string} key Another choice of that list.
 * @returns {{chosen: Record<string, string>, feats: string[], drop: string[], items: object[], knack: string}|null} The
 *   keys of the knack and things the old choice gave, and what the new one gives. Null unless it's a change they can make.
 */
export function raiderChanged(chosen, list, key) {
	const before = raiderChoices(chosen);
	if (!before || before[list]?.key === key) return null;
	const next = { ...Object.fromEntries(RAIDER_LIST_KEYS.map((each) => [each, before[each].key])), [list]: key };
	const made = raiderMade(next);
	if (!made) return null;
	return {
		chosen: next,
		feats: made.feats,
		drop: [before[list].key, ...(before[list].items ?? []).map((item) => item.key)],
		items: [...(raiderChoices(next)[list].items ?? [])],
		knack: key
	};
}

/**
 * @param {Record<string, string>|null|undefined} one
 * @param {Record<string, string>|null|undefined} other
 * @returns {boolean} Whether two Raiders made the same three choices, and so must fight.
 */
export const choseAlike = (one, other) => Boolean(one && other) && RAIDER_LIST_KEYS.every((list) => one[list] && one[list] === other[list]);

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
export const goldStanding = (gold) => rankForGlory(gold, GOLD_RANKS);

/**
 * @param {number} gold
 * @returns {{key: string, needed: number}|null} The standing above theirs and the Gold still needed for it, or null at the highest.
 */
export const nextGoldStanding = (gold) => nextRank(gold, GOLD_RANKS);

/**
 * The ship the Raiders serve on, the Sea Wolf who leads it, and the rest of
 * its crew as one Warband, by the post's numbers. The ship is a structure, so
 * it has only Guard and Armour; the Sea Wolf's Virtues and Guard are rolled.
 */
export const RAIDER_SHIP = Object.freeze({ guard: 7, armour: 1 });
export const SEA_WOLF = Object.freeze({ virtues: "1d12 + 6", guard: "2d6", gold: GOLD_RANKS.find((rank) => rank.key === "wolf").glory });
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
	const lots = (each) => shuffled(GRAND_COMPANY_KINDS.flatMap((kind) => Array(each).fill(kind)), random);
	const pool = [...lots(1), ...lots(GRAND_COMPANY_LOTS - 1)];
	while (pool.length < count) pool.push(...lots(GRAND_COMPANY_LOTS));
	return shuffled(pool.slice(0, count), random);
}
