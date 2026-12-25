/**
 * The Passions whose moment the system can see for itself, so the table is
 * offered the SPI they restore as it comes: a Company come into a Myth's Hex
 * (p92), and an ally Mortally Wounded (p66). Every other Passion is for the
 * table to judge, and is indulged from its row. Pure, so it can be tested
 * without Foundry.
 */

import { lowVirtues } from "./virtues.js";

/** What a Passion can be offered on. Blank for one only the table can judge. */
export const PASSION_TRIGGERS = Object.freeze(["", "mythHex", "allyMortalWound"]);

/** What the book's Passions are offered on, by the page their Knight is printed on. */
const PASSION_PAGES = Object.freeze({ 66: "allyMortalWound", 92: "mythHex" });

/**
 * @param {number|null|undefined} page The page a Knight is printed on.
 * @returns {string} One of PASSION_TRIGGERS.
 */
export const passionTriggerOf = (page) => PASSION_PAGES[page] ?? "";

/**
 * An actor's Passion offered on something, if they've one.
 * @param {{type: string, system?: {trigger?: string}}[]|null|undefined} items
 * @param {string} trigger One of PASSION_TRIGGERS.
 * @returns {object|null}
 */
export const passionOn = (items, trigger) => (items ?? []).find((item) => item.type === "passion" && trigger && item.system?.trigger === trigger) ?? null;

/**
 * An actor's Passion worth offering now: one offered on this, held by somebody
 * living with SPI to get back.
 * @param {{system?: object, items?: {contents?: object[]}}} actor
 * @param {string} trigger One of PASSION_TRIGGERS.
 * @returns {object|null}
 */
export function passionDue(actor, trigger) {
	if (actor?.system?.slain || !lowVirtues(actor?.system).includes("spi")) return null;
	return passionOn(actor.items?.contents, trigger);
}

/**
 * The update for a Knight's Passion made before it was known what it's offered on.
 * @param {{id: string, type: string, name: string, system: object}[]} items The Knight's items.
 * @param {number|null|undefined} page The page they're printed on.
 * @param {string|undefined} name The Passion the book gives them.
 * @returns {{_id: string, "system.trigger": string}|null}
 */
export function passionCatchUp(items, page, name) {
	const trigger = passionTriggerOf(page);
	const item = trigger ? items.find((each) => each.type === "passion" && each.name === name && !each.system?.trigger) : null;
	return item ? { _id: item.id, "system.trigger": trigger } : null;
}
