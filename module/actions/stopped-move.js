// A foe's Stop Gambit keeps somebody from moving on their next turn (p10).
// The mark is read off the Attack card (chat/gambit-marks.js), and nothing
// holds the Token still: the Referee may have moved it for a reason, or a Move
// Gambit let it go. So a move made anyway is only said, to whoever made it and
// to the Referee.

import { isActiveGM } from "../active-gm.js";
import { t, warn } from "../chat/cards.js";
import { marksOn } from "../chat/gambit-marks.js";
import { wentSomewhere } from "./company.js";

/** The last move told of, so one drag told in several legs is said once. */
let told = null;

/**
 * Whether it's this Token's own turn in the running Combat, the only turn a
 * Stop holds. Moved on somebody else's, by a Repel say, it hasn't moved itself.
 * @param {TokenDocument} token
 * @returns {boolean}
 */
function ownTurn(token) {
	const current = game.combat?.started ? game.combat.combatant : null;
	return Boolean(current && (current.token?.uuid === token.uuid || (current.actor && current.actor.uuid === token.actor?.uuid)));
}

/**
 * Say so when a Stopped Token moves on its own turn.
 * @param {TokenDocument} token
 * @param {object} movement From the `moveToken` hook.
 * @param {object} [operation] The update that moved it.
 * @param {User} [user] Who moved it.
 */
export function noticeStoppedMove(token, movement, operation, user) {
	if (user !== game.user && !isActiveGM()) return;
	if (!token?.actor || !wentSomewhere(movement, operation) || movement?.chain?.length || !ownTurn(token)) return;
	if (movement?.id && movement.id === told) return;
	const stop = marksOn(token.actor).findLast((mark) => mark.key === "stop");
	if (!stop) return;
	told = movement?.id ?? null;
	warn("gambits.marks.stopMoved", { who: token.name, name: stop.by || t("gambits.marks.someone") });
}

/** Called during init. */
export function registerStoppedMoves() {
	Hooks.on("moveToken", noticeStoppedMove);
}
