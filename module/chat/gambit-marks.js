import { featMarkHolds, featMarkSpan, readFeatMark } from "../rules/feat-marks.js";
import { attackMarks, markLapsed } from "../rules/gambit-marks.js";
import { SYSTEM_ID } from "../system-id.js";
import { attackOf, targeted } from "./attack-flag.js";
import { t } from "./cards.js";

/**
 * Reading the marks that landed Gambits hold over somebody, off the Attack
 * cards that bought them (Gambits, p10). Nothing is written to the marked
 * actor, so a Gambit taken back or Saved against takes its mark with it.
 */

/** The message flag a Strange Knight's Curse or Roar is kept in, on the card that told of it. */
export const FEAT_MARK_FLAG = "featMark";

/** How far back in the chat log a mark could still be holding. */
export const SCANNED_MESSAGES = 200;

/**
 * Where the running Combat stands, and whose turn it is, so an Attack card
 * stamped with it finds its turn again after the order changes.
 * @returns {{combat: string, round: number, turn: number, combatant: string|null}|null} Null when none is running.
 */
export function combatPlace() {
	const combat = game.combat;
	if (!combat?.started) return null;
	return { combat: combat.id, round: combat.round ?? 0, turn: combat.turn ?? 0, combatant: combat.combatant?.id ?? null };
}

/**
 * Where everyone in the running Combat stands, read once rather than scanned
 * per Attack card.
 * @param {Combat|null} combat
 * @returns {Map<string, number>} Actor UUID to their place in the turn order.
 */
function turnOrder(combat) {
	const places = new Map();
	(combat?.turns ?? []).forEach((combatant, index) => {
		const uuid = combatant.actor?.uuid;
		if (uuid && !places.has(uuid)) places.set(uuid, index);
	});
	return places;
}

/**
 * Each actor's marks as last read, by their UUID, with where the Combat stood
 * then. A sheet drawn again for a change to its actor reads them from here;
 * any change to the chat log, the turn order or the Tokens forgets them all.
 * @type {Map<string, {place: string, marks: object[]}>}
 */
const kept = new Map();

/**
 * Where the Combat stands, and how long the chat log is, so a card posted or
 * deleted is read whichever hook asks first.
 * @param {{combat: string, round: number, turn: number}|null} now
 */
const placeKey = (now) => `${now ? `${now.combat}:${now.round}:${now.turn}` : ""}#${game.messages.size}`;

/**
 * @param {object[]} marks
 * @returns {string} What a sheet shows of them, to tell whether a turn moving on changed it.
 */
const shownMarks = (marks) => marks.map((mark) => `${mark.messageId}/${mark.index}/${mark.hint}`).join("|");

/**
 * The marks still holding over an actor, newest last.
 * @param {Actor} actor
 * @returns {(import("../rules/gambit-marks.js").Mark & {messageId: string, label: string, hint: string})[]}
 */
export function marksOn(actor) {
	if (!actor?.uuid || !game.messages) return [];
	const now = combatPlace();
	const place = placeKey(now);
	const read = kept.get(actor.uuid);
	if (read?.place === place) return [...read.marks];
	const marks = readMarks(actor, now);
	kept.set(actor.uuid, { place, marks });
	return [...marks];
}

/**
 * @param {Actor} actor
 * @param {{combat: string, round: number, turn: number}|null} now
 * @returns {object[]} The marks holding over them, read off the chat log.
 */
function readMarks(actor, now) {
	const combat = now ? game.combat : null;
	const places = turnOrder(combat);
	const ownTurn = places.get(actor.uuid) ?? null;
	const turnOfCombatant = (id) => {
		const index = (combat?.turns ?? []).findIndex((combatant) => combatant.id === id);
		return index < 0 ? null : index;
	};
	const marks = [];
	const log = game.messages.contents;
	for (let i = Math.max(0, log.length - SCANNED_MESSAGES); i < log.length; i++) {
		const message = log[i];
		const feat = now ? readFeatMark(message.flags?.[SYSTEM_ID]?.[FEAT_MARK_FLAG]) : null;
		if (feat) {
			if (feltBy(feat, actor, combat) && featMarkHolds(feat, featMarkSpan(feat, { byTurn: places.get(feat.by) ?? null, targetTurn: ownTurn, turnOfCombatant }), now)) {
				marks.push({ key: feat.key, index: -1, by: feat.byName, messageId: message.id, label: t(`strangeKnights.feats.${feat.key}.name`), hint: t(`strangeKnights.marks.${feat.key}`, { name: feat.byName }), fixed: !mayClear(message) });
			}
			continue;
		}
		const attack = attackOf(message);
		if (!attack?.gambits?.length || !targeted(attack, actor)) continue;
		// A Trap lapses as its payer's next turn begins, who in a joint Attack may not be the attacker.
		const turnOf = (uuid) => places.get(uuid) ?? null;
		for (const mark of attackMarks(attack, { ownTurn, turnOf, turnOfCombatant })) {
			if (markLapsed(mark, now)) continue;
			// An Impair on one foe's weapon, from a card aimed at several, holds nobody else.
			if (mark.weapon?.actor && mark.weapon.actor !== actor.uuid) continue;
			const name = mark.by || t("gambits.marks.someone");
			marks.push({
				...mark,
				messageId: message.id,
				label: t(`gambits.names.${mark.key}`),
				hint: mark.weapon
					? t("gambits.marks.impairWeapon", { name, weapon: mark.weapon.name })
					: t(`gambits.marks.${mark.key}`, { name })
			});
		}
	}
	return marks;
}

/** @param {ChatMessage} message @returns {boolean} Whether this user may write the card a Feat's mark is kept on. */
const mayClear = (message) => Boolean(game.user?.isGM || message.isAuthor);

/**
 * Take a Curse or a Roar off somebody before its time, from their own sheet,
 * where this user may write the card it's kept on.
 * @param {Actor} actor
 * @param {ChatMessage} message
 * @returns {Promise<boolean>}
 */
export async function clearFeatMark(actor, message) {
	const mark = readFeatMark(message.flags?.[SYSTEM_ID]?.[FEAT_MARK_FLAG]);
	if (!mark || !mayClear(message)) return false;
	await message.setFlag(SYSTEM_ID, FEAT_MARK_FLAG, { ...mark, cleared: [...new Set([...(mark.cleared ?? []), actor.uuid])] });
	return true;
}

/**
 * Whether a Feat that lasts reaches somebody: the one it Cursed, or each of a
 * Roaring Knight's allies in the fight, who stand on their side of it. A Roar
 * is for allies, so not for the Knight who gives it.
 * @param {import("../rules/feat-marks.js").FeatMark} mark
 * @param {Actor} actor
 * @param {Combat|null} combat
 * @returns {boolean}
 */
function feltBy(mark, actor, combat) {
	if (mark.cleared?.includes(actor.uuid)) return false;
	if (mark.key === "curse") return mark.target === actor.uuid;
	if (mark.by === actor.uuid) return false;
	const sideOf = (uuid) => (combat?.turns ?? []).find((combatant) => combatant.actor?.uuid === uuid)?.token?.disposition;
	const side = sideOf(mark.by);
	return typeof side === "number" && side !== globalThis.CONST?.TOKEN_DISPOSITIONS?.SECRET && sideOf(actor.uuid) === side;
}

/**
 * Redraw the sheets of whoever an Attack marked, since the pills are read off
 * the chat log rather than kept on the actor.
 * @param {ChatMessage} message
 */
function refreshMarked(message) {
	// A Feat that lasts may reach everybody on one side of the fight.
	if (readFeatMark(message.flags?.[SYSTEM_ID]?.[FEAT_MARK_FLAG])) return redrawMoved(game.combat, kept, true);
	const attack = attackOf(message);
	if (!attack?.gambits?.length) return;
	for (const { uuid } of attack.targets ?? []) {
		const actor = fromUuidSync(uuid)?.actor;
		if (actor?.sheet?.rendered) actor.sheet.render(false);
	}
}

/**
 * Redraw each combatant's sheet whose marks the turn order moving changed.
 * @param {Combat|null} combat
 * @param {Map<string, {marks: object[]}>} before Each actor's marks as read before it moved.
 * @param {boolean} [every] Redraw every one of them anyway.
 */
function redrawMoved(combat, before, every = false) {
	const seen = new Set();
	for (const combatant of combat?.turns ?? []) {
		const actor = combatant.actor;
		if (!actor?.sheet?.rendered || seen.has(actor.uuid)) continue;
		seen.add(actor.uuid);
		const was = before.get(actor.uuid)?.marks;
		if (every || !was || shownMarks(was) !== shownMarks(marksOn(actor))) actor.sheet.render(false);
	}
}

/** Called during init. */
export function registerGambitMarks() {
	// Whatever the marks are read from: the cards, the turn order, and the Tokens the cards were aimed at.
	const forget = () => kept.clear();
	for (const hook of ["createChatMessage", "updateChatMessage", "deleteChatMessage", "createCombatant", "deleteCombatant", "createToken", "deleteToken"]) {
		Hooks.on(hook, forget);
	}
	Hooks.on("createChatMessage", refreshMarked);
	Hooks.on("updateChatMessage", refreshMarked);
	// A mark lapses by the turn order, so a combatant's sheet redraws as the turn moves on, where
	// that changed its marks. A new round may begin the fight, which shows on every sheet.
	// Only the turn moving matters: a Combat is updated for initiative and flags too.
	Hooks.on("updateCombat", (combat, changes) => {
		if (!("turn" in changes) && !("round" in changes)) return;
		redrawMoved(combat, kept, "round" in changes);
	});
	// So does an initiative rolled or set, which puts the turns in another order. Foundry lays
	// them out again after this hook, so they're read once it has.
	Hooks.on("updateCombatant", (combatant, changes) => {
		const before = new Map(kept);
		kept.clear();
		if (!("initiative" in changes)) return;
		setTimeout(() => {
			kept.clear();
			redrawMoved(combatant.parent, before);
		}, 0);
	});
}
