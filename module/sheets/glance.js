/**
 * Somebody at a glance, as one sheet shows another's: a Knight's page shows
 * their Squire and the steeds they ride this way, and the Referee Toolkit's
 * Company page shows every Knight of the Company. Their scores, their Armour,
 * what's on them and what they hold, put into words for the
 * `bastionland.glance-scores` partial and the rows round it.
 */
import { itemTags } from "../actions/items.js";
import { t } from "../chat/cards.js";
import { hasAttackDice } from "../rules/attack.js";
import { titleKnightType } from "../rules/creation.js";
import { comparePropertyPlace } from "../rules/property-tab.js";
import { isAtHand } from "../rules/restock.js";
import { glance, isPonyName } from "../rules/squires.js";
import { BREED_FLAG, steedBreedShown } from "../rules/steeds.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * @param {Actor} actor A Knight.
 * @returns {string} Their name as the book styles a chosen Knight, "Eve the Silk Knight", or nothing for a
 *   Squire or a Knight not yet chosen.
 */
export function styledKnightName(actor) {
	const type = titleKnightType(actor.system);
	return type ? t("sheet.knightTitle", { name: actor.name, type }) : "";
}

/**
 * @param {Actor} steed
 * @returns {string} What it tramples with, each with its die, as "Trample d6".
 */
export function trampleOf(steed) {
	return steed.items
		.filter((item) => item.type === "weapon" && item.system.trample)
		.map((item) => `${item.name} ${item.system.damage}`)
		.join(", ");
}

/**
 * @param {Actor} steed
 * @returns {string} The book steed it was, where its name doesn't say.
 */
export const steedBreed = (steed) => steedBreedShown(steed.name, steed.getFlag(SYSTEM_ID, BREED_FLAG));

/**
 * @param {Actor} steed The steed a Squire rides.
 * @returns {string} The book steed it was, where its name doesn't say. One named by hand that was no book
 *   steed is their steed; one still called their pony has said so already.
 */
export const ponyKind = (steed) => steedBreed(steed) || (isPonyName(steed.name, t("squire.pony")) ? "" : t("steed.label"));

/**
 * @param {Actor} actor A Knight, a Squire, or a steed one of them rides.
 * @param {object} [options]
 * @param {boolean} [options.acts=false] Whether whoever reads it plays them, so may roll their Saves and take
 *   their Damage from where it's shown.
 * @returns {{uuid: string, acts: boolean, harmLabel: string, scores: object[], armour: number, conditions: object[]}} Their
 *   scores and the conditions on them, worded, and their Armour.
 */
export function glanceView(actor, { acts = false } = {}) {
	const { scores, armour, conditions } = glance(actor.system);
	return {
		uuid: actor.uuid,
		acts,
		harmLabel: t("squire.takeDamage", { name: actor.name }),
		scores: scores.map((score) => {
			// Guard has lettering of its own on the front page, and no Save. A Virtue is named as it is there, VIG then "our".
			if (score.key === "guard") return score;
			const virtue = `virtues.${score.key}`;
			const save = acts ? { hint: t(`${virtue}.hint`), label: t("squire.rollSave", { virtue: t(`${virtue}.label`), name: actor.name }) } : null;
			return { ...score, save, abbr: t(`${virtue}.abbr`), tail: t(`${virtue}.tail`) };
		}),
		armour,
		conditions: conditions.map((key) => ({ key, label: t(`conditions.${key}.label`), hint: t(`conditions.${key}.hint`) }))
	};
}

/**
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.acts=false] As glanceView takes it: whether a weapon at hand may be attacked with from here.
 * @returns {{id: string, name: string, tags: string, unusable: boolean, attack: string}[]} What they hold, biggest
 *   die first, as their own Property lists it.
 */
export function armsHeld(actor, { acts = false } = {}) {
	return actor.items.filter((item) => item.type === "weapon" && item.system.equipped).sort(comparePropertyPlace).map((item) => ({
		id: item.id,
		name: item.name,
		tags: itemTags(item).join(", "),
		unusable: !isAtHand(item.system),
		// Clicked to attack with it, by whoever plays them.
		attack: acts && isAtHand(item.system) && hasAttackDice(item.system) ? t("squire.attackWith", { weapon: item.name }) : ""
	}));
}
