import { GOODS_PACKS, goodsDocuments, goodsIndex } from "../book-art/goods-folders.js";
import { t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { RARITIES, goodsOfType } from "../rules/arms-and-goods.js";
import { ARMS_TYPES, GUARD_TYPE, PERSON_VIRTUES_ROLL, armsRarity, guardExamples, virtuesFromDice, virtuesText } from "../rules/person-arms.js";
import { SYSTEM_ID } from "../system-id.js";
import { throwForGms } from "./hex-lore.js";
import { itemTags } from "./items.js";

/** Whether Roll a Person rolls each person Virtues, a Guard, a weapon, or armour, as each browser left the tick boxes. */
const CARRIES_SETTINGS = Object.freeze({ virtues: "personVirtues", guard: "personGuard", weapon: "personWeapon", armour: "personArmour" });

/** How rare what they're handed may be, as each browser left the list. */
const RARITY_SETTING = "personArmsRarity";

/** Register what Roll a Person remembers of its tick boxes and list. Called during init. */
export function registerPersonArmsSettings() {
	for (const key of Object.values(CARRIES_SETTINGS)) {
		game.settings.register(SYSTEM_ID, key, { scope: "client", config: false, type: Boolean, default: false });
	}
	game.settings.register(SYSTEM_ID, RARITY_SETTING, { scope: "client", config: false, type: String, default: RARITIES[0] });
}

/**
 * @param {string} type One of WITH_TYPES.
 * @returns {boolean} Whether its box is ticked.
 */
export const carries = (type) => read(CARRIES_SETTINGS[type], false) === true;

/**
 * Tick or clear a box, for this person and those rolled after.
 * @param {string} type One of WITH_TYPES.
 * @param {boolean} on
 * @returns {Promise<unknown>}
 */
export const setCarries = (type, on) => game.settings.set(SYSTEM_ID, CARRIES_SETTINGS[type], Boolean(on));

/** @returns {string} The rarest that's rolled, one of RARITIES. */
export const armsLimit = () => armsRarity(read(RARITY_SETTING, RARITIES[0]));

/**
 * @param {string} rarity One of RARITIES.
 * @returns {Promise<unknown>}
 */
export const setArmsLimit = (rarity) => game.settings.set(SYSTEM_ID, RARITY_SETTING, armsRarity(rarity));

/**
 * Roll a person's Virtues, each on d12+d6 as the book has the people of a
 * Holding rolled (Service, p13), where only the GMs see the dice and with no card.
 * @returns {Promise<string>} Them in a few words, such as "VIG 12, CLA 9, SPI 14".
 */
export async function rollPersonVirtues() {
	const roll = await throwForGms(PERSON_VIRTUES_ROLL);
	return virtuesText(virtuesFromDice(roll.dice.map((die) => die.total)), (key) => t(`virtues.${key}.abbr`));
}

/**
 * A thing in a few words, as its row on a sheet has it: its name, then its
 * dice, Armour and qualities, without a tag that only says its name again.
 * @param {Item} item
 * @returns {string}
 */
export function armsText(item) {
	const tags = itemTags(item, { counted: false }).filter((tag) => tag !== item.name);
	return tags.length ? `${item.name} (${tags.join(", ")})` : item.name;
}

/** What guardExamples reads of a hireling. */
const HIRELING_FIELDS = Object.freeze(["system.scale", "system.guard", "system.virtues"]);

/**
 * What the book's compendiums have for a person, from their lists alone, so
 * Roll a Person opens without reading every weapon in them.
 * @returns {Promise<{types: string[], guards: {key: string, name: string, guard: number}[]}>} Which of a Guard, a weapon
 *   and armour Import PDF has read any of, and its hirelings with their Guard.
 */
export async function bookHolds() {
	const [items, actors] = await Promise.all([goodsIndex(GOODS_PACKS.items), goodsIndex(GOODS_PACKS.actors, [...HIRELING_FIELDS])]);
	const guards = guardExamples(actors);
	return { types: [...(guards.length ? [GUARD_TYPE] : []), ...ARMS_TYPES.filter((type) => items.some((item) => item.type === type))], guards };
}

/**
 * The book's weapons or its armour in words, each with how rare it is: what
 * Import PDF read into the Arms & Goods compendium.
 * @param {string} type One of ARMS_TYPES.
 * @returns {Promise<{text: string, rarity: string}[]>} None where it holds none.
 */
export async function bookArms(type) {
	return goodsOfType(await goodsDocuments(GOODS_PACKS.items, { type }), type).map((item) => ({ text: armsText(item), rarity: item.system.rarity }));
}
