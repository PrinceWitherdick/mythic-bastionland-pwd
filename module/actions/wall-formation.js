// Wall formations read off the map (p10): who stands beside whom, on one
// side, and what they bear. The Damage dialog asks it for a shieldwall and the
// Attack dialog for a spearwall. The formation is theirs to declare, so either
// only suggests, and the box in the dialog has the last word.

import { SPEARWALL_ALLIES, bearsSpear, spearwallAround, tokenBox } from "../rules/armour.js";
import { downOf } from "../rules/morale.js";
import { isAtHand } from "../rules/restock.js";
import { worldKnights } from "./knights.js";

/**
 * Whether someone on the map can stand in a wall: a character, not a ship or
 * wall, still on their feet, and not a steed, which is ridden rather than
 * lined up with.
 * @param {Actor} actor
 * @param {Set<string>} steeds UUIDs of the steeds Knights ride.
 * @param {string} [baseUuid] The world Actor a Token's actor was made from.
 * @returns {boolean}
 */
function canStandInWall(actor, steeds, baseUuid) {
	if (actor.system.virtues?.vig.value === undefined || actor.system.structure || downOf(actor)) return false;
	return !steeds.has(actor.uuid) && !steeds.has(baseUuid);
}

/**
 * Everybody on somebody's side who could stand in a wall with them, on the
 * Scene being viewed. Nobody hidden is given away.
 * @param {Token} token Theirs, on the canvas.
 * @returns {Token[]|null} Null for a Token whose side is kept secret.
 */
export function wallAllies(token) {
	const { disposition } = token.document;
	if (disposition === CONST.TOKEN_DISPOSITIONS.SECRET) return null;
	const beside = canvas.tokens.placeables.filter((placed) => placed !== token && placed.actor && !placed.document.hidden && placed.document.disposition === disposition);
	if (!beside.length) return [];
	const steeds = new Set(worldKnights((each) => each.system.steed).map((each) => each.system.steed));
	return beside.filter((placed) => canStandInWall(placed.actor, steeds, placed.document.actorId && `Actor.${placed.document.actorId}`));
}

/** @param {Actor} actor @returns {boolean} Whether they hold a spear or the like, whole and to hand. */
const holdsSpear = (actor) => bearsSpear(Array.from(actor.items ?? []).filter((item) => item.type === "weapon" && item.system.equipped && isAtHand(item.system)));

/**
 * Those of an Attack's targets who stand in a spearwall on the map: 3 or more
 * allies side by side, every one with a spear or similar (p10).
 * @param {{uuid: string, name: string}[]} targets As an Attack card records them.
 * @returns {{name: string, count: number}[]}
 */
export function spearwallsAt(targets) {
	if (!globalThis.canvas?.ready) return [];
	return targets.flatMap(({ uuid, name }) => {
		const token = canvas.tokens.placeables.find((placed) => placed.document.uuid === uuid);
		if (!token?.actor || !holdsSpear(token.actor)) return [];
		const allies = wallAllies(token);
		if (!allies || allies.length < SPEARWALL_ALLIES - 1) return [];
		const stander = (placed) => ({ name: placed.document.name, spear: holdsSpear(placed.actor), box: tokenBox(placed) });
		const { count, formed } = spearwallAround(stander(token), allies.map(stander), canvas.grid.size);
		return formed ? [{ name, count }] : [];
	});
}
