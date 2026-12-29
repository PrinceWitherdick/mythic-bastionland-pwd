/**
 * What somebody rolled on the People tables can be rolled with: Virtues, on
 * the dice the book gives the people of a Holding (Service, p13), the Guard of
 * one of those people, since the book prints no other for a stranger, and a
 * weapon, armour or both, drawn from the book's Arms & Goods (p12) no rarer
 * than the Referee says. Nothing of those lists ships with the system; they're
 * read from the compendium Import PDF fills. Pure, so it can be tested without
 * Foundry.
 */
import { RARITIES } from "./arms-and-goods.js";
import { trimmedText } from "./text.js";
import { FOLK_VIRTUE_ROLL, VIRTUES, clampVirtue, hasUnrolledVirtues } from "./virtues.js";

/** What a person can carry, in the order the window lists it. */
export const ARMS_TYPES = Object.freeze(["weapon", "armour"]);

/** Their Virtues, which the People tables give nobody. */
export const VIRTUES_TYPE = "virtues";

/** Their Guard, which the People tables give nobody either. */
export const GUARD_TYPE = "guard";

/** Everything a person can be rolled with, in the order the window lists it. */
export const WITH_TYPES = Object.freeze([VIRTUES_TYPE, GUARD_TYPE, ...ARMS_TYPES]);

/**
 * @param {string} type One of WITH_TYPES.
 * @returns {string} Where the words a person keeps it under are, for `t`.
 */
export const armsTraitKey = (type) => `people.window.arms.${type}.trait`;

/**
 * What each of WITH_TYPES is kept under among a person's traits, in the order
 * the window lists them: how they're told from what the People tables gave.
 * @param {(key: string) => string} t
 * @returns {Record<string, string>} By WITH_TYPES.
 */
export const armsLabels = (t) => Object.fromEntries(WITH_TYPES.map((type) => [type, t(armsTraitKey(type))]));

/**
 * The people of the book whose Guard stands as an example: its hirelings
 * (p13), the lowest Guard first. They're told from the beasts and Warbands
 * filed beside them by what they are: one person, whose entry gives a Guard
 * and no Virtues.
 * @param {{id?: string, _id?: string, name: string, type: string, system: object}[]} actors What the Beasts & Hirelings compendium holds.
 * @returns {{key: string, name: string, guard: number}[]}
 */
export function guardExamples(actors) {
	return actors
		.filter(({ type, system }) => type === "npc" && system?.scale !== "warband" && hasUnrolledVirtues(system) && Number.isInteger(system.guard?.max) && system.guard.max > 0)
		.map((actor) => ({ key: actor.id ?? actor._id ?? actor.name, name: actor.name, guard: actor.system.guard.max }))
		.sort((a, b) => a.guard - b.guard || a.name.localeCompare(b.name));
}

/**
 * Take one of a list: never the one showing while another is left.
 * @template T
 * @param {T[]} list
 * @param {(one: T) => boolean} isShowing
 * @param {() => number} random
 * @returns {T|undefined} Undefined where there's none to take.
 */
function another(list, isShowing, random) {
	const others = list.filter((one) => !isShowing(one));
	const from = others.length ? others : list;
	return from[Math.floor(random() * from.length)];
}

/**
 * Take one example: never the one showing while another is left.
 * @template {{key: string}} T
 * @param {T[]} examples As guardExamples gives them.
 * @param {string} [showing] The key of the example the box was last filled from.
 * @param {() => number} [random]
 * @returns {T|null} Null where there's none to take.
 */
export function rollGuard(examples, showing = "", random = Math.random) {
	return another(examples, ({ key }) => key === showing, random) ?? null;
}

/** The dice for a person's Virtues, thrown together: those of each Virtue in turn. */
export const PERSON_VIRTUES_ROLL = VIRTUES.map(() => FOLK_VIRTUE_ROLL).join(" + ");

/**
 * A person's Virtues from the dice of PERSON_VIRTUES_ROLL, as many to each Virtue in turn.
 * @param {number[]} dice What each die shows, in the order thrown.
 * @returns {Record<string, number>} By VIRTUES.
 */
export function virtuesFromDice(dice) {
	const each = Math.floor(dice.length / VIRTUES.length);
	return Object.fromEntries(VIRTUES.map((key, index) =>
		[key, clampVirtue(dice.slice(index * each, (index + 1) * each).reduce((sum, die) => sum + die, 0))]));
}

/**
 * Virtues in a few words, such as "VIG 12, CLA 9, SPI 14".
 * @param {Record<string, number>} scores By VIRTUES.
 * @param {(key: string) => string} abbr What each Virtue is written as.
 * @returns {string}
 */
export const virtuesText = (scores, abbr) => VIRTUES.map((key) => `${abbr(key)} ${scores[key]}`).join(", ");

/** How long the words for what they carry may be. */
export const MAX_ARMS_TEXT = 80;

/**
 * How rare what's rolled may be: common, unless a rarity of the book's is named.
 * @param {unknown} rarity
 * @returns {string} One of RARITIES.
 */
export const armsRarity = (rarity) => (RARITIES.includes(rarity) ? rarity : RARITIES[0]);

/**
 * The things to roll from: those no rarer than the limit. What has no rarity,
 * as a siege engine, is never rolled.
 * @template {{rarity?: string}} T
 * @param {T[]} goods
 * @param {string} limit One of RARITIES.
 * @returns {T[]}
 */
export function armsPool(goods, limit) {
	const most = RARITIES.indexOf(armsRarity(limit));
	return goods.filter(({ rarity }) => RARITIES.includes(rarity) && RARITIES.indexOf(rarity) <= most);
}

/**
 * Roll one thing: never the one showing while another is left.
 * @param {{text: string}[]} pool As armsPool gives it.
 * @param {string} [showing] The words in the box now.
 * @param {() => number} [random]
 * @returns {string} Its words, or none where there's nothing to roll.
 */
export function rollArms(pool, showing = "", random = Math.random) {
	const texts = [...new Set(pool.map(({ text }) => text).filter(Boolean))];
	return another(texts, (text) => text === trimmedText(showing), random) ?? "";
}

/**
 * What they were rolled with as traits, to stand after those the People tables
 * gave: one for each box with anything written in it.
 * @param {{label: string, text: string}[]} arms
 * @returns {{name: string, prompt: string, rolls: number[], results: object[]}[]}
 */
export function armsTraits(arms) {
	return arms
		.map(({ label, text }) => ({ name: trimmedText(label), prompt: trimmedText(text).slice(0, MAX_ARMS_TEXT).trim(), rolls: [], results: [] }))
		.filter(({ name, prompt }) => name && prompt);
}
