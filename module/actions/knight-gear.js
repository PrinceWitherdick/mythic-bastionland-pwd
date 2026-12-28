/**
 * What a Knight is given for being the Knight they are: their Property as
 * weapons, armour and gear, their Ability and Passion, and the steed and other
 * companions that Property makes into NPCs of their own. Given in three places:
 * as an NPC Knight is made (npc-knights.js), as the chooser fills a Knight in,
 * and ahead of that, as the Referee says which Knight a blank Knight is, so
 * their steed is already in their folder when the player comes to roll the rest.
 */

import { loadArtIndex } from "../book-art/art-index.js";
import { knightWithLists } from "../book-art/myth-tables.js";
import { t } from "../chat/cards.js";
import { deletionUpdate } from "../compat.js";
import { PROPERTY_TYPES } from "../config.js";
import { STANDARD_KIT, knightItems, knightTypeKey, presetEntry } from "../rules/creation.js";
import { keyedSerialWrites } from "../rules/queue.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { SYSTEM_ID } from "../system-id.js";
import { kitWeaponNames } from "./abilities.js";
import { knightEntries } from "./knight-index.js";
import { presetKnight, presetTypeOf } from "./new-knight.js";
import { clearCompanions, knightOwner, makeCompanions } from "./property.js";

/** Items a chosen Knight's Property, Ability and Passion replace. Scars stay. */
const REPLACED_TYPES = Object.freeze([...PROPERTY_TYPES, "ability", "passion"]);

/**
 * On a Knight still to be chosen: the Knight whose Property the Referee
 * already gave them, as knightTypeKey keeps a name. The chooser leaves that
 * Property as it is.
 */
export const GEAR_OF_FLAG = "gearOf";

/** @returns {Record<string, string>} What each piece of the kit every Knight starts with is called, by its key. */
export const standardKitNames = () => Object.fromEntries(STANDARD_KIT.map(({ key }) => [key, t(`chooser.kit.${key}`)]));

/**
 * @param {object|null} index The art index.
 * @param {object|null} knight A Knight from it, or one the Referee wrote.
 * @returns {Promise<object[]>} The items they start with, as item data.
 */
export async function bookKnightItems(index, knight) {
	return knightItems(await knightWithLists(index, knight), standardKitNames(), kitWeaponNames());
}

/**
 * @typedef {object} GearSwap What swapCompanions leaves to be done.
 * @property {object} update    For the Knight: the steed they now ride, or none where theirs went.
 * @property {string[]} replaced Ids of the items the new ones replace.
 * @property {object[]} items   The new items, without the lines made into NPCs.
 */

/**
 * Clear away the NPCs made from a Knight's old gear and make those the new
 * gear carries, in their folder and owned as they are. The Knight's own
 * update and items are left to the caller, so the steed is set in one update
 * with whatever else changes: put `update` in it, then call swapItems.
 * @param {Actor} actor A Knight already made.
 * @param {object[]} items Their new items, from bookKnightItems; none to leave them with nothing.
 * @returns {Promise<GearSwap>}
 */
export async function swapCompanions(actor, items) {
	// Every piece of gear is replaced, so the companions are all among the new items,
	// and those made from the old gear go with it.
	const replaced = actor.items.filter((item) => REPLACED_TYPES.includes(item.type)).map((item) => item.id);
	const cleared = await clearCompanions(actor);
	const { steed, gone } = await makeCompanions(items, knightOwner(actor));
	const update = {};
	if (steed) update["system.steed"] = steed;
	else if (cleared.includes(actor.system.steed)) update["system.steed"] = "";
	return { update, replaced, items: items.filter((item) => !gone.has(item)) };
}

/**
 * @param {Actor} actor
 * @param {GearSwap} swap From swapCompanions.
 * @returns {Promise<void>}
 */
export async function swapItems(actor, { replaced, items }) {
	if (replaced.length) await actor.deleteEmbeddedDocuments("Item", replaced);
	if (items.length) await actor.createEmbeddedDocuments("Item", items);
}

/**
 * Whether a Knight still to be chosen already has this Knight's Property, as
 * the Referee who set them gave it.
 * @param {Actor} actor
 * @param {{name?: string|null}|null} knight The Knight being chosen for them.
 * @returns {boolean}
 */
export function hasGearOf(actor, knight) {
	const key = knightTypeKey(knight?.name ?? "");
	return Boolean(key) && Boolean(actor.getFlag(SYSTEM_ID, UNCHOSEN_FLAG)) && actor.getFlag(SYSTEM_ID, GEAR_OF_FLAG) === key;
}

/**
 * @param {Actor} actor
 * @returns {object} The update that forgets whose Property a blank Knight was given: nothing where none was.
 */
export const gearOfForgotten = (actor) => (actor.getFlag(SYSTEM_ID, GEAR_OF_FLAG) ? deletionUpdate(`flags.${SYSTEM_ID}.${GEAR_OF_FLAG}`) : {});

/**
 * Give a blank Knight the Property of the Knight the Referee set them to be,
 * in place of any given for the one they were set to be before, or take it
 * back where the choice is the player's again. Nothing is done where they
 * already have it.
 * @param {Actor} actor A Knight still to be chosen.
 * @returns {Promise<void>}
 */
async function givePresetGear(actor) {
	const set = presetTypeOf(actor);
	const key = knightTypeKey(set);
	const had = actor.getFlag(SYSTEM_ID, GEAR_OF_FLAG) ?? "";
	if (key === had) return;
	const index = set ? await loadArtIndex() : null;
	const { book, own } = set ? knightEntries(index) : { book: [], own: [] };
	// A Knight no longer listed, as after the rulebook is taken out of the world, has no Property to give.
	const knight = presetEntry(set, [...book, ...own])?.knight ?? null;
	if (!knight && !had) return;
	const items = knight ? await bookKnightItems(index, knight) : [];
	// Whose Property they have is forgotten before any of it goes and said again only once all of the new is theirs:
	// cut short between, the chooser gives them everything, and setting the same Knight again tries again.
	if (had) await actor.update(gearOfForgotten(actor));
	const swap = await swapCompanions(actor, items);
	if (Object.keys(swap.update).length) await actor.update(swap.update);
	await swapItems(actor, swap);
	if (knight) await actor.update({ [`flags.${SYSTEM_ID}.${GEAR_OF_FLAG}`]: key });
}

/** One Knight is set at a time, so picking two Knights in quick succession never leaves both their steeds. */
const setting = keyedSerialWrites();

/**
 * Say which Knight a blank Knight is (presetKnight), and give them that
 * Knight's Property there and then: their steed is made in their folder, and
 * goes to whoever they're given to. Whoever plays them still rolls their
 * Virtues and Guard and names them in the chooser, which keeps what was given.
 * @param {Actor} actor A Knight still to be chosen.
 * @param {string} knightType Such as "Lantern" or "The Lantern Knight", or "" to leave the choice to the player.
 * @returns {Promise<boolean>} Whether they're now set as asked.
 */
export function setTheirKnight(actor, knightType) {
	return setting(actor.id)(async () => {
		if (!(await presetKnight(actor, knightType))) return false;
		try {
			await givePresetGear(actor);
		} catch (error) {
			// They're set all the same: the chooser gives whatever is still missing.
			console.error(`${SYSTEM_ID} | Couldn't give ${actor.name} their Property ahead of being chosen`, error);
		}
		return true;
	});
}
