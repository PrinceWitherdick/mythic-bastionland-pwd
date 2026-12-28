// In a fight the players' side goes first, talking over its plan and acting
// in whichever order suits it (p8). Nobody rolls for it: a player's character
// comes into the Combat ahead of everybody else, and the tracker's own order
// among them is only where they start from. Whoever was caught unready still
// makes the Surprise Save (surprise.js), which passes over their first turn.

import { SYSTEM_ID } from "../system-id.js";
import { fightsWithCompany } from "./knights.js";

/** Where the players' side stands in the turn order. */
export const PLAYERS_FIRST = 2;

/** Where everybody else stands: after the players. */
export const OTHERS_AFTER = 1;

/**
 * Where a character comes into the turn order. In solo play the Referee plays
 * the Company too, so a Knight riding with it is on the players' side, and so
 * is whoever follows one, as a hound does.
 * @param {Actor|null|undefined} actor
 * @returns {number}
 */
export function sideInitiative(actor) {
	return fightsWithCompany(actor) ? PLAYERS_FIRST : OTHERS_AFTER;
}

/**
 * Put a Combatant in its side's place as it joins, so nobody is asked to roll.
 * An initiative already given, by hand or carried over, is left alone.
 * @param {Combatant} combatant
 * @param {object} data The creation data.
 */
export function placeJoiningCombatant(combatant, data) {
	if (Number.isFinite(data?.initiative)) return;
	combatant.updateSource({ initiative: sideInitiative(combatant.actor) });
}

/** The Combatant flag holding when it joined its Combat, counting up from 1. */
export const JOINED_FLAG = "joined";

/**
 * @param {Combatant} combatant
 * @returns {number} When it joined its Combat, or 0 for one from before that was kept.
 */
const joinedAt = (combatant) => Number(combatant?.flags?.[SYSTEM_ID]?.[JOINED_FLAG]) || 0;

/**
 * Keep when each Combatant joined: after everybody there, in the order they're
 * added. One that comes with its place, as a copy does, keeps it.
 * @param {Combat|null|undefined} combat
 * @param {Combatant[]} joining All those added together, none of them in the Combat yet.
 */
export function keepJoiningOrder(combat, joining) {
	let last = Math.max(0, ...[...(combat?.combatants ?? [])].map(joinedAt));
	for (const combatant of joining) {
		if (!joinedAt(combatant)) combatant.updateSource({ flags: { [SYSTEM_ID]: { [JOINED_FLAG]: ++last } } });
	}
}

/**
 * Everybody on a side shares one initiative, which Foundry settles by their
 * random ids. Whoever joined first is listed first instead, so three wolves
 * read 1, 2, 3.
 * @param {Combatant} a
 * @param {Combatant} b
 * @returns {number} 0 where initiative, or nothing kept, tells them apart.
 */
export const byJoining = (a, b) => ((a.initiative ?? null) === (b.initiative ?? null) ? joinedAt(a) - joinedAt(b) : 0);

/**
 * Called during init. A Combatant takes its side's place as it joins, and
 * "Roll Initiative" in the tracker, for one or for all, gives the same place
 * rather than rolling a die for it.
 */
export function registerTurnOrder() {
	const BaseCombatant = CONFIG.Combatant.documentClass;
	CONFIG.Combatant.documentClass = class BastionlandCombatant extends BaseCombatant {
		/** @override */
		async _preCreate(data, options, user) {
			const allowed = await super._preCreate(data, options, user);
			if (allowed !== false) placeJoiningCombatant(this, data);
			return allowed;
		}

		/**
		 * Foundry works the turn order out here from the Combatants as they stand, so their places come first.
		 * @override
		 */
		static async _preCreateOperation(documents, operation, user) {
			keepJoiningOrder(operation.parent, documents);
			return super._preCreateOperation(documents, operation, user);
		}
	};
	const BaseCombat = CONFIG.Combat.documentClass;
	CONFIG.Combat.documentClass = class BastionlandCombat extends BaseCombat {
		/**
		 * Foundry hands this to a sort on its own, so it can't read `this`.
		 * @override
		 */
		_sortCombatants(a, b) {
			return byJoining(a, b) || super._sortCombatants(a, b);
		}

		/**
		 * Set each Combatant's place, with no dice to roll and no card to post for them.
		 * @override
		 */
		async rollInitiative(ids, { updateTurn = true } = {}) {
			const updates = (typeof ids === "string" ? [ids] : ids)
				.map((id) => this.combatants.get(id))
				.filter((combatant) => combatant?.isOwner)
				.map((combatant) => ({ _id: combatant.id, initiative: sideInitiative(combatant.actor) }));
			if (!updates.length) return this;
			await this.updateEmbeddedDocuments("Combatant", updates, updateTurn ? { turnEvents: false } : { turnEvents: false, combatTurn: this.turn });
			return this;
		}
	};
}
