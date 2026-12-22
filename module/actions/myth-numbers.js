/**
 * Putting a Realm's Myths in another order. The numbers 1-6 are only what the
 * Myths go by: the book gives them no meaning (p14), so a Referee may give any
 * Myth any of them. Two Myths trade numbers, or one takes a number no Myth
 * has; each stays in its hex with its Omens. What's kept under a number goes
 * with the Myth that had it: the Referee's notes and the Scenes linked to its
 * Omens, the Cast of a Myth with no roll, and the records of it resolved and
 * of its Omens met on the Timeline, so unresolving it or taking an Omen back
 * still finds them. What's already written in chat and on the Timeline keeps
 * the number it was written with.
 */
import { serialWrites } from "../rules/queue.js";
import { swapMythNumbers, withMythsRenumbered } from "../rules/realm-myths.js";
import { mythIdSwap } from "../rules/season-log.js";
import { mythRowRekey } from "../rules/timeline.js";
import { swapCastNumbers } from "./myth-cast.js";
import { swapMythNoteNumbers } from "./myth-notes.js";
import { editRealm, isRealmScene } from "./realm.js";
import { swapMythIdsInLog } from "./season-log.js";
import { secretsKeptOn } from "./solo.js";
import { rekeyEverywhere } from "./timeline-store.js";

/** Moves, taken one at a time. */
const queueMove = serialWrites();

/**
 * Give one of a Realm's Myths another of its numbers, the Myth under that
 * number, if any, taking the one given up. Not on the map's Undo: it carries
 * notes and records with it that Undo wouldn't. Moving it back takes it back.
 * What Undo has kept is renumbered with it, so a Myth taken out before the
 * move comes back under the number its notes now have. One move at a time,
 * notes and records and all, so a second doesn't start from half of the first.
 * GMs only, and not while a Referee playing alone has the Realm's secrets kept.
 * @param {Scene} scene The Realm.
 * @param {number|((realm: object) => number|undefined)} from The Myth's number, or how to find it in the
 *   Realm as it is once any move before this one is done.
 * @param {number|((from: number) => number)} to The number it is to have, or how to tell it from the one it has.
 * @returns {Promise<{from: number, to: number}|null>} The numbers traded, or null when nothing moved.
 */
export function moveMythNumber(scene, from, to) {
	return queueMove(async () => {
		if (!game.user.isGM || !isRealmScene(scene) || secretsKeptOn(scene)) return null;
		let move = null;
		const moved = await editRealm(scene, (now) => {
			const had = typeof from === "function" ? from(now) : from;
			move = { from: had, to: typeof to === "function" ? to(had) : to };
			return swapMythNumbers(now, move.from, move.to);
		}, {}, { rewrite: (kept) => withMythsRenumbered(kept, move.from, move.to) });
		if (!moved) return null;
		const swap = mythIdSwap(scene.id, move.from, move.to);
		await Promise.all([
			swapMythNoteNumbers(scene, move.from, move.to),
			swapCastNumbers(scene, move.from, move.to),
			swapMythIdsInLog(swap),
			rekeyEverywhere(mythRowRekey(swap))
		]);
		return move;
	});
}
