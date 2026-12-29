import { t, warn } from "../chat/cards.js";
import { isKnight, isNpcKnight } from "../rules/knight-types.js";
import { isPractice } from "../rules/tutorial.js";
import { SYSTEM_ID } from "../system-id.js";
import { COMPANY_KNIGHT_FLAG, inCompany, ridesByHand, servesNpcKnight } from "./knights.js";
import { showJoined } from "./knights-seen.js";
import { knightJoined } from "./new-knight.js";
import { joinCompany } from "./npc-knights.js";
import { isSolo } from "./solo.js";

/**
 * Knights the Referee puts in the Company by hand, dragged onto the Toolkit's
 * Company page: ones no player owns, such as an absent player's or one the
 * Referee runs beside the players. They ride with it as a player's own do,
 * wherever inCompany (knights.js) is asked.
 */

/**
 * Why somebody can't be added to the Company.
 * @param {Actor} actor
 * @returns {string|null} The key of what to say, under gmToolkit.company, or null where they can be.
 */
function whyNot(actor) {
	if (!isKnight(actor)) return "onlyKnights";
	if (actor.pack) return "fromDirectory";
	if (isPractice(actor)) return "practice";
	if (actor.system.slain) return "slain";
	if (servesNpcKnight(actor)) return "servesNpc";
	return inCompany(actor) ? "already" : null;
}

/**
 * Add a Knight or Squire to the Company, whoever owns them, and say so. An NPC
 * Knight becomes a Knight, since an NPC Knight is never one of the Company.
 * GMs only.
 * @param {Actor} dropped
 * @returns {Promise<Actor|null>} Null where they weren't added, with the reason said.
 */
export async function addToCompany(dropped) {
	if (!game.user.isGM || !dropped) return null;
	// A Token's own copy stands for the Actor it was placed from.
	const actor = dropped.isToken ? game.actors.get(dropped.id) ?? dropped : dropped;
	const refusal = whyNot(actor);
	if (refusal) {
		warn(`gmToolkit.company.${refusal}`, { name: actor.name });
		return null;
	}
	const npc = isNpcKnight(actor);
	if (npc && !(await joinCompany(actor))) return null;
	await actor.setFlag(SYSTEM_ID, COMPANY_KNIGHT_FLAG, true);
	await showJoined(actor);
	ui.notifications.info(t(npc ? "gmToolkit.company.addedNpc" : "gmToolkit.company.added", { name: actor.name }));
	await knightJoined(actor);
	return actor;
}

/**
 * @param {Actor} actor One of the Company.
 * @returns {boolean} Whether they ride with it only because the Referee added them, so may be taken off again:
 *   a player's stays while the player owns them, and played alone every Knight rides.
 */
export const canLeaveCompany = (actor) => ridesByHand(actor) && !isSolo();

/**
 * Take a Knight the Referee added out of the Company again. They lose nothing
 * else, and dragging them back adds them again. GMs only.
 * @param {Actor} actor
 * @returns {Promise<Actor|null>} Null for one who doesn't ride only by the Referee's word.
 */
export const removeFromCompany = async (actor) => (game.user.isGM && canLeaveCompany(actor) ? actor.unsetFlag(SYSTEM_ID, COMPANY_KNIGHT_FLAG) : null);
