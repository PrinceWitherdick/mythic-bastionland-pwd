import { isActiveGM } from "../active-gm.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { gmAsker } from "../gm-asker.js";
import { postCard, t } from "../chat/cards.js";
import { SYSTEM_ID } from "../system-id.js";
import { afflictionsAt, tollsByKind, withAffliction } from "../rules/afflictions.js";
import { updateActors } from "./actor-updates.js";
import { causedBy } from "./ledger.js";
import { rollVirtueLosses } from "./virtue-loss.js";
import { registerQuery } from "../queries.js";

/**
 * Afflictions (rules/afflictions.js): what some of the Cast leave in those they
 * touch, as the Plague's d6 VIG lost daily (p29). A victim carries each until
 * it's cured, losing the Virtue each morning or each round. Most are Virtue
 * Loss, which can't Mortally Wound or Slay (p9); some are Damage, as acid
 * burns each round until it's washed off (p173), which can.
 */

/** @returns {string} An affliction's dice as the book writes them: "d6", not "1d6". */
const lossDice = (affliction) => affliction.loss.replace(/^1d/, "d");

/**
 * @param {object} affliction
 * @returns {string} Such as "The Plague: d6 VIG daily", or "Acid: d8 Damage each round, ignoring Armour".
 */
export function afflictionLabel(affliction) {
	const dice = lossDice(affliction);
	const when = t(`afflictions.when.${affliction.when}`);
	if (affliction.damage) return t(affliction.ignoresArmour ? "afflictions.damageLabelIgnores" : "afflictions.damageLabel", { name: affliction.name, loss: dice, when });
	return t("afflictions.label", { name: affliction.name, loss: dice, virtue: t(`virtues.${affliction.virtue}.abbr`), when });
}

/**
 * Give somebody afflictions, leaving out those they already carry.
 * @param {Actor} actor
 * @param {object[]} afflictions Without ids.
 * @returns {{update: object, took: string[]}} Their afflictions to write, or nothing where this user may
 *   not or they took none, and a line for each they took, for the card that says so.
 */
export function afflictionsUpdate(actor, afflictions) {
	const took = [];
	if (!actor.isOwner || !actor.system.afflictions) return { update: {}, took };
	let list = actor.system.afflictions;
	for (const affliction of afflictions) {
		const more = withAffliction(list, affliction, foundry.utils.randomID());
		if (!more) continue;
		list = more;
		took.push(t("afflictions.took", { name: actor.name, affliction: afflictionLabel(affliction) }));
	}
	return { update: took.length ? { "system.afflictions": list } : {}, took };
}

/**
 * @param {object[]} inflicts What a source causes, as its sheet keeps them.
 * @returns {object[]} The same, without their ids, as afflictionsUpdate takes them.
 */
const withoutIds = (inflicts) => inflicts.map(({ id: _id, ...affliction }) => affliction);

/**
 * Give each victim the afflictions they don't carry yet: everything each takes
 * in one write, and every victim at once.
 * @param {Actor[]} victims
 * @param {object[]} inflicts Without ids.
 * @returns {Promise<string[]>} A line for each affliction taken.
 */
async function afflictEach(victims, inflicts) {
	const given = victims.map((victim) => [victim, afflictionsUpdate(victim, inflicts)]);
	await updateActors(given.filter(([, { took }]) => took.length).map(([victim, { update }]) => [victim, update]), causedBy("hardship"));
	return given.flatMap(([, { took }]) => took);
}

/** The query a player's Afflict sends, so the Referee afflicts the targets the player can't write. */
const AFFLICT_QUERY = `${SYSTEM_ID}.afflict`;

/**
 * Have the active GM afflict the targets a player can't write, each named by
 * a Token of theirs the player targeted. Without a Referee to ask, or
 * refused, the player is told who was left untouched.
 * @param {Actor} source
 * @param {Actor[]} victims
 * @param {Token[]} targeted The Tokens the player targeted.
 * @returns {Promise<string[]>} A line for each affliction taken.
 */
async function afflictByReferee(source, victims, targeted) {
	if (!victims.length) return [];
	const tokenUuids = victims.map((victim) => targeted.find((token) => token.actor === victim)?.document?.uuid).filter(Boolean);
	const asked = { sourceUuid: source.uuid, afflictionIds: source.system.inflicts.map(({ id }) => id), tokenUuids };
	const notice = { absent: "afflictions.othersNeedReferee", data: { names: victims.map((victim) => victim.name).join(", ") } };
	const answer = await askActiveGMOrWarn(AFFLICT_QUERY, asked, `Couldn't afflict ${source.name}'s targets`, notice);
	return Array.isArray(answer) ? answer.map(String) : [];
}

/**
 * A player's Afflict, finished by the GM who was asked: only for a source the
 * asker owns, only with afflictions it really causes, and only on Tokens the
 * player could have targeted: on the Scene they're looking at, not hidden,
 * with the source there too.
 * @param {{sourceUuid?: string, afflictionIds?: string[], tokenUuids?: string[]}} data
 * @param {object} context
 * @returns {Promise<string[]|false>} A line for each affliction taken.
 */
export async function onAfflictQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker) return false;
	const source = fromUuidSync(String(data?.sourceUuid ?? ""));
	if (source?.documentName !== "Actor" || !source.testUserPermission(asker, "OWNER")) return false;
	const ids = new Set((Array.isArray(data?.afflictionIds) ? data.afflictionIds : []).map(String));
	const inflicts = withoutIds((source.system.inflicts ?? []).filter(({ id }) => ids.has(id)));
	if (!inflicts.length) return false;
	const scene = game.scenes?.get(asker.viewedScene);
	if (!scene || !(source.token?.parent === scene || scene.tokens.some((token) => token.actorId === source.id))) return false;
	const tokens = (Array.isArray(data?.tokenUuids) ? data.tokenUuids : []).map((uuid) => fromUuidSync(String(uuid)));
	const victims = tokens.filter((token) => token?.documentName === "Token" && token.parent === scene && !token.hidden).map((token) => token.actor);
	const reached = [...new Set(victims)].filter((victim) => victim?.documentName === "Actor");
	return reached.length ? afflictEach(reached, inflicts) : false;
}

/**
 * One of the Cast passes on what it causes to everybody this user has
 * targeted, such as infection to those it touched, unless they already carry
 * it. Whether they caught it at all, a VIG Save for the Plague, is the
 * Referee's to settle first. A player's targets they can't write are
 * afflicted by the active GM.
 * @param {Actor} source The NPC that causes it.
 * @returns {Promise<string[]|null>} Who took it, or null with nobody targeted.
 */
export async function afflictTargets(source) {
	const inflicts = withoutIds(source?.system.inflicts ?? []);
	if (!inflicts.length) return null;
	// Once each, though two of the Tokens targeted are one linked actor.
	const targeted = [...game.user.targets].filter((token) => token.actor);
	const victims = [...new Set(targeted.map((token) => token.actor))];
	if (!victims.length) {
		ui.notifications.warn(t("afflictions.noTargets"));
		return null;
	}
	const [mine, theirs] = await Promise.all([
		afflictEach(victims.filter((victim) => victim.isOwner), inflicts),
		afflictByReferee(source, victims.filter((victim) => !victim.isOwner), targeted)
	]);
	const took = [...mine, ...theirs];
	if (took.length) await postCard(source, "note", { icon: "fa-solid fa-virus", text: took.join(" ") });
	return took;
}

/**
 * Take afflictions' toll now: each Virtue Loss's dice off its Virtue, in one
 * update, and each that deals Damage as a blow of its own, on a Damage card.
 * @param {Actor} actor
 * @param {object[]} afflictions
 * @param {{burns?: boolean}} [options] `burns: false` leaves the Damage for later.
 * @returns {Promise<{rolls: Roll[], lines: string[], burned: number}>} The Virtue Loss taken, empty where none
 *   took anything, and how many dealt Damage.
 */
async function toll(actor, afflictions, { burns = true } = {}) {
	const { losses, damage } = tollsByKind(afflictions);
	const { update, taken } = await rollVirtueLosses(actor, losses.map(({ name, virtue, loss }) => ({ name, virtue, dice: loss })));
	if (taken.length) await actor.update(update, causedBy("hardship"));
	let burned = 0;
	if (burns) for (const affliction of damage) if (await burn(actor, affliction)) burned++;
	return {
		rolls: taken.map(({ roll }) => roll),
		lines: taken.map(({ name, virtue, roll, from, to }) => t("afflictions.lost", { affliction: name, amount: roll.total, virtue: t(`virtues.${virtue}.abbr`), from, to })),
		burned
	};
}

/**
 * An affliction that deals Damage, as acid burns each round until washed off
 * (p173): its dice rolled and taken as a blow, against their Armour unless it
 * ignores it, without a dialog.
 * @param {Actor} actor
 * @param {object} affliction
 * @returns {Promise<boolean>} Whether it was taken.
 */
async function burn(actor, affliction) {
	// Nothing burns on in the dead.
	if (!actor.system.guard || actor.system.slain) return false;
	// Fetched when it's needed: damage.js leaves afflictions with whoever a blow reaches, so it imports this.
	const { takeDamage } = await import("./damage.js");
	const roll = await new Roll(affliction.loss).evaluate();
	const cause = t("afflictions.burns", { affliction: affliction.name, amount: roll.total, dice: lossDice(affliction) });
	return Boolean(await takeDamage(actor, { damage: roll.total, ignoreArmour: Boolean(affliction.ignoresArmour), auto: true, cause }));
}

/**
 * Post what afflictions took from somebody, as a note of their own.
 * @param {Actor} actor
 * @param {{rolls: Roll[], lines: string[]}} taken
 */
const postToll = (actor, { rolls, lines }) => postCard(actor, "note", { icon: "fa-solid fa-virus", text: `${actor.name}: ${lines.join(" ")}` }, { rolls });

/**
 * Take one affliction's toll from the sheet, when the Referee says it's due.
 * @param {Actor} actor
 * @param {string} id
 */
export async function sufferAffliction(actor, id) {
	const affliction = actor.system.afflictions?.find((each) => each.id === id);
	if (!affliction || !actor.isOwner) return null;
	const taken = await toll(actor, [affliction]);
	if (!taken.lines.length && !taken.burned) return null;
	if (taken.lines.length) await postToll(actor, taken);
	return taken;
}

/**
 * Cure an affliction, which takes no more.
 * @param {Actor} actor
 * @param {string} id
 */
export async function cureAffliction(actor, id) {
	const list = actor.system.afflictions ?? [];
	const cured = list.find((each) => each.id === id);
	if (!cured || !actor.isOwner) return null;
	await actor.update({ "system.afflictions": list.filter((each) => each.id !== id) });
	await postCard(actor, "note", { icon: "fa-solid fa-hand-holding-medical", text: t("afflictions.cured", { name: actor.name, affliction: cured.name }) });
	return cured;
}

/**
 * Each morning, everybody carrying a daily affliction loses what it takes.
 * GMs only; called as the Day moves into Morning, whose own card says it.
 * What burns on as Damage is left for burnMorningAfflictions, once the card is posted.
 * @returns {Promise<{section: object|null, rolls: Roll[], sufferers: Actor[]}|null>} The Morning card's
 *   section (null if nobody lost anything) and who carries a daily affliction, or null for a player.
 */
export async function sufferMorningAfflictions() {
	if (!game.user.isGM) return null;
	const sufferers = dailySufferers();
	const tolls = await Promise.all(sufferers.map((actor) => toll(actor, afflictionsAt(actor.system, "day"), { burns: false })));
	const entries = sufferers.flatMap((actor, index) => (tolls[index].lines.length ? [{ name: actor.name, lines: tolls[index].lines }] : []));
	const rolls = tolls.flatMap(({ rolls }) => rolls);
	const section = entries.length ? { title: t("afflictions.morning"), entries, hint: t("time.hardship.notDamage") } : null;
	return { section, rolls, sufferers };
}

/**
 * Each morning, a daily affliction that deals Damage is taken as a blow, each
 * on a Damage card of its own. GMs only; called once the Morning's card is
 * posted, so the harm follows the day it falls in.
 * @param {Actor[]} [sufferers] Who carries a daily affliction, as sufferMorningAfflictions found them.
 * @returns {Promise<number>} How many dealt Damage.
 */
export async function burnMorningAfflictions(sufferers = dailySufferers()) {
	if (!game.user.isGM) return 0;
	let burned = 0;
	for (const actor of sufferers) {
		for (const affliction of tollsByKind(afflictionsAt(actor.system, "day")).damage) if (await burn(actor, affliction)) burned++;
	}
	return burned;
}

/**
 * @returns {Actor[]} Everybody living who carries a daily affliction. An unlinked Token keeps its afflictions
 *   on itself, apart from the world's actors.
 */
function dailySufferers() {
	const unlinked = game.scenes.contents.flatMap((scene) => scene.tokens.filter((token) => !token.actorLink && token.actor).map((token) => token.actor));
	return [...game.actors, ...unlinked].filter((actor) => !actor.system?.slain && afflictionsAt(actor.system, "day").length);
}

/**
 * A combatant carrying an affliction that bites each round loses what it takes
 * as their turn starts. The active GM makes the change.
 * @param {Combat} combat
 */
async function onTurnChange(combat) {
	if (!isActiveGM()) return;
	const actor = combat.combatant?.actor;
	const due = afflictionsAt(actor?.system, "round");
	if (!due.length) return;
	const taken = await toll(actor, due);
	if (taken.lines.length) await postToll(actor, taken);
}

/** Take the toll as turns change, and answer the afflicting a player asks the Referee to finish. Called during init. */
export function registerAfflictionHooks() {
	Hooks.on("combatTurnChange", (combat) => onTurnChange(combat));
	registerQuery(AFFLICT_QUERY, onAfflictQuery);
}
