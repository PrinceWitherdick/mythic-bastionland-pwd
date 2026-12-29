/**
 * Who may look at a Knight. The Company rides together, so each of its Knights
 * is made for every player to look at, with their steed, their Squire and
 * whoever else rides with them, the Domain they rule and the Warbands it has
 * mustered: a sheet that opens and can't be changed.
 * Foundry's own default shows a character to nobody but whoever plays them and
 * the Referee.
 *
 * It's kept as the actor's default ownership and nowhere else, so the Referee
 * changes it for any one of them under Configure Ownership, and it stays as
 * they leave it. An NPC Knight is the Referee's to play, and theirs alone to see.
 */

import { t } from "../chat/cards.js";
import { isCompanyKnight } from "../rules/knight-types.js";
import { OWNERSHIP } from "../rules/hex-journal.js";
import { isPractice } from "../rules/tutorial.js";
import { belongsWith } from "./belonging.js";
import { inCompany, worldKnights } from "./knights.js";

/** One-time world setup step showing the table the Knights made before this, and what is theirs. */
export const KNIGHTS_SEEN_STEP = "companySeenByAll";

/** @returns {{default: number}} The ownership that lets every player look, for an actor or a Scene as it's made. */
export const seenByTable = () => ({ default: OWNERSHIP.OBSERVER });

/**
 * New Knights of the Company's kind, Squires among them, are made for every
 * player to look at, whoever makes them: Foundry lets an actor's maker say what
 * everybody has. Create data that says what everybody has is left as it is: a
 * duplicate is seen as the one it copies, and a Squire as the Knight they're
 * made for (madeOwnership), so an NPC Knight's stays the Referee's. Called during init.
 */
export function registerKnightsSeen() {
	Hooks.on("preCreateActor", (actor, data, options) => {
		if (options?.pack || !isCompanyKnight(actor) || isPractice(actor)) return;
		if (foundry.utils.getProperty(data ?? {}, "ownership.default") !== undefined) return;
		actor.updateSource({ "ownership.default": OWNERSHIP.OBSERVER });
	});
}

/**
 * What belongs with a Knight or Squire (belongsWith), looked at as they are:
 * the steed they ride and their followers, and for a Knight their Squire, with
 * the Squire's pony and followers, the Domain they rule, and the Warbands it
 * has mustered. Only actors of the world: a steed still in a compendium is
 * nobody's to look at.
 * @param {Actor} knight
 * @returns {Set<Actor>}
 */
function belongingWith(knight) {
	const actors = game.actors?.contents ?? Array.from(game.actors ?? []);
	const found = new Set();
	const gather = (from) => {
		for (const actor of actors) {
			if (actor === knight || found.has(actor) || !belongsWith(actor, from)) continue;
			found.add(actor);
			gather(actor);
		}
	};
	gather(knight);
	return found;
}

/**
 * What everybody has of somebody, or of a Domain or Warband, once their
 * Knight changes kind. Made an NPC Knight, the look the table was given goes,
 * unless a player owns them, such as a Squire who is that player's to play
 * whoever they serve. Brought into the Company, they're looked at as the rest
 * of it is. Anything else the Referee set by hand is left, and so is the look
 * a Domain gives its Circle's players by name.
 * @param {Actor} actor
 * @param {boolean} npc Whether their Knight is an NPC Knight now.
 * @returns {number|null} The level, or null where it stays.
 */
function defaultFor(actor, npc) {
	const { NONE, OBSERVER } = OWNERSHIP;
	const now = actor.ownership?.default ?? NONE;
	if (npc) return now === OBSERVER && !actor.hasPlayerOwner ? NONE : null;
	return now < OBSERVER ? OBSERVER : null;
}

/**
 * @param {Actor} knight
 * @param {boolean} npc Whether they're becoming an NPC Knight.
 * @returns {Record<string, number>} Part of the update that changes their kind: who may look at them after it.
 */
export function kindSight(knight, npc) {
	const level = defaultFor(knight, npc);
	return level === null ? {} : { "ownership.default": level };
}

/**
 * What belongs with a Knight is looked at as they are, once their kind has changed.
 * @param {Actor} knight
 * @param {boolean} npc Whether they're an NPC Knight now.
 * @returns {Promise<void>}
 */
export async function retinueSight(knight, npc) {
	const updates = [...belongingWith(knight)].flatMap((actor) => {
		const level = defaultFor(actor, npc);
		return level === null ? [] : [{ _id: actor.id, "ownership.default": level }];
	});
	if (updates.length) await Actor.implementation.updateDocuments(updates);
}

/**
 * A Knight or Squire who has just joined the Company is looked at by every
 * player as those made in it are, with what belongs with them. One made before
 * this, whom no player had, was left as they were by showExistingKnights.
 * Asked only as they join, so one the Referee hides later stays hidden.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
export async function showJoined(actor) {
	const sight = kindSight(actor, false);
	if (Object.keys(sight).length) await actor.update(sight);
	await retinueSight(actor, false);
}

/**
 * A world setup step: the Knights riding with the Company already, whoever
 * rides with them, and the Domains and Warbands that are theirs, are shown to
 * every player as new ones are. Knights no player has yet are left, since the
 * Referee's own were often kept as such before NPC Knights. The Referee is
 * told, since what the players see changed.
 * @returns {Promise<void>}
 */
export async function showExistingKnights() {
	const { NONE, OBSERVER } = OWNERSHIP;
	const knights = worldKnights(inCompany);
	const shown = new Set(knights);
	for (const knight of knights) for (const actor of belongingWith(knight)) shown.add(actor);
	const updates = [...shown]
		.filter((actor) => (actor.ownership?.default ?? NONE) < OBSERVER)
		.map((actor) => ({ _id: actor.id, "ownership.default": OBSERVER }));
	if (!updates.length) return;
	await Actor.implementation.updateDocuments(updates);
	ui.notifications.info(t("knightsSeen.shown"), { permanent: true });
}
