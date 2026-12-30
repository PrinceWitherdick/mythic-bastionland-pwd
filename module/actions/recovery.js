import { isActiveGM } from "../active-gm.js";
import { askActiveGM } from "../ask-gm.js";
import { gmAsker } from "../gm-asker.js";
import { isCardButtonSpent, postCard, registerCardButtons, spendCardButton, t, warn } from "../chat/cards.js";
import { SYSTEM_ID } from "../system-id.js";
import { updateActors } from "./actor-updates.js";
import { servingSquire } from "./belonging.js";
import { companionsOf, worldCompanions } from "./fallen.js";
import { inCompany, worldKnights } from "./knights.js";
import { causedBy } from "./ledger.js";
import { acceptAfterTelling } from "./saves.js";
import { splitName } from "../rules/text.js";
import { VIRTUES, isDying, needsRest } from "../rules/virtues.js";
import { advancePhase, chooseCompany } from "./time.js";
import { askReferee } from "./ask-referee.js";
import { countAfter, isAtHand, isCounted } from "../rules/restock.js";
import { restedActorUpdate, swornToQuest } from "../rules/stances.js";
import { lapseStances } from "./stance-lapse.js";
import { registerQuery } from "../queries.js";
import { chooseOne } from "../apps/actor-pick.js";
import { played } from "../played.js";

/**
 * Restore one Virtue of each of them to its most, all in one write.
 * @param {Actor[]} actors
 * @param {string} virtue
 * @param {string} cause What the Ledger says did it, as causedBy takes it.
 * @returns {Promise<{name: string, lines: string[]}[]>} A report card's entry for each.
 */
export async function restoreVirtueOfEach(actors, virtue, cause) {
	const entries = actors.map((actor) => restoredEntry(actor, virtue));
	await updateActors(actors.map((actor) => [actor, { [`system.virtues.${virtue}.value`]: actor.system.virtues[virtue].max }]), causedBy(cause));
	return entries;
}

/**
 * @param {Actor} actor
 * @param {string} virtue
 * @returns {{name: string, lines: string[]}} A report card's entry for somebody whose Virtue is restored to its most.
 */
const restoredEntry = (actor, virtue) => ({
	name: actor.name,
	lines: [t("recovery.restored", { virtue: t(`virtues.${virtue}.label`), value: actor.system.virtues[virtue].max })]
});

/**
 * A Remedy is used up (p9): one of several carried is taken off the count,
 * and the last goes, unless it's restocked, when it waits at none for that.
 * @param {Item} item
 */
async function spendRemedy(item) {
	const { system } = item;
	const left = isCounted(system) ? countAfter(system.quantity, -1) : 0;
	if (left > 0 || (isCounted(system) && system.restock)) await item.update({ "system.quantity.value": left }, causedBy("recovery"));
	else await item.delete();
}

/**
 * A moment's calm and rest: GD returns to full, Fatigue is removed, and they
 * are no longer Exposed (Recovery, p9).
 * @param {Actor} actor
 */
export async function rest(actor) {
	const held = swornToQuest(actor);
	const value = held ? actor.system.guard.value : actor.system.guard.max;
	await actor.update(restedActorUpdate(actor), causedBy("recovery"));
	// The moment of peace ends a stance held only for the fight (p40, p78).
	await lapseStances(actor);
	await postCard(actor, "note", {
		icon: "fa-solid fa-mug-hot",
		text: t(held ? "recovery.restedSworn" : "recovery.rested", { value })
	});
	played("rest", { actor });
}

/**
 * Whoever rides with a Knight or Squire and needs a moment's rest too: their
 * steed and followers, and a Knight's Squire with theirs. Only those this user
 * plays, since nobody else's can be changed.
 * @param {Actor} actor
 * @returns {Actor[]}
 */
function restingWith(actor) {
	const companions = worldCompanions({ players: false });
	const squire = servingSquire(actor);
	const party = [...companionsOf(actor, { companions }), ...(squire ? [squire, ...companionsOf(squire, { companions })] : [])];
	return [...new Set(party)].filter((other) => other.uuid !== actor.uuid && other.isOwner && restsAfterCombat(other));
}

/**
 * Rest from a Knight's or Squire's sheet. Where anybody riding with them needs
 * it too, it asks who rests, all of them ticked, and rests them together with
 * one card; otherwise they rest at once, without asking.
 * @param {Actor} actor
 * @returns {Promise<Actor[]|null>} Those rested, or null when the window was closed or nobody was ticked.
 */
export async function restTogether(actor) {
	const others = actor.system.slain ? [] : restingWith(actor);
	if (!others.length) {
		await rest(actor);
		return [actor];
	}
	const chosen = await chooseCompany({
		title: t("recovery.restTitle", { name: actor.name }),
		icon: "fa-solid fa-mug-hot",
		intro: t("recovery.togetherIntro", { name: actor.name }),
		ok: t("sheet.rest"),
		present: [actor, ...others],
		onlyGiven: true
	});
	const actors = (chosen ?? []).map((member) => member.actor);
	if (!actors.length) return null;
	if (actors.length === 1) await rest(actors[0]);
	else await restAll(actors, (names) => t("recovery.restedTogether", { names }));
	return actors;
}

/**
 * Rest several at once, in one write, and say so on one card.
 * @param {Actor[]} actors
 * @param {(names: string) => string} words The card's words, which name them all.
 */
async function restAll(actors, words) {
	const names = actors.map((actor) => actor.name).join(", ");
	await updateActors(actors.map((actor) => [actor, restedActorUpdate(actor)]), causedBy("recovery"));
	// The moment of peace ends a stance held only for the fight (p40, p78).
	await Promise.all(actors.map((actor) => lapseStances(actor)));
	const held = actors.filter(swornToQuest).map((actor) => actor.name);
	const text = words(names) + (held.length ? ` ${t("recovery.swornHeld", { names: held.join(", ") })}` : "");
	await postCard(null, "note", { icon: "fa-solid fa-mug-hot", text });
	for (const actor of actors) played("rest", { actor });
}

/**
 * Rest once the GM has read what it does and accepted: the NPC sheet's Rest,
 * which has no Recovery list beside it to say so.
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether they rested.
 */
export async function restIfAccepted(actor) {
	const { value, max } = actor.system.guard;
	if (!(await acceptAfterTelling(actor, "recovery.rest", "fa-solid fa-mug-hot", { value, max }))) return false;
	await rest(actor);
	return true;
}

/** What marks the button on the card offered once a Combat ends, and the flag naming who it would rest. */
const REST_OFFER_SELECTOR = "[data-rest-after-combat]";
const REST_OFFER_FLAG = "restAfterCombat";

/**
 * Whether a moment's calm does anything for this actor, as a Combat's end or their Knight's rest gives them. A ship or wall doesn't: its GD comes back
 * by repair, and so does a creature that counts as a structure, once destroyed (p11). The Slain rest no
 * more, but somebody Exhausted at VIG 0 still catches their breath. One sworn to a quest keeps their GD
 * as it is (p94), so GD alone doesn't call for a rest.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
const restsAfterCombat = (actor) => Boolean(actor?.system?.guard) && actor.type !== "structure" && !actor.system.slain && !actor.system.destroyed
	&& needsRest(actor.system, { sworn: swornToQuest(actor) });

/**
 * The danger has passed (Recovery, p9): once a Combat ends, the active GM's
 * client offers the Referee a card naming everybody in it still standing who
 * needs the rest, with a button that restores their Guard, removes Fatigue
 * and ends a marked Exposed. Nothing is restored until it's pressed, so a
 * tracker emptied in the middle of a fight costs nobody anything, and the
 * Referee isn't stopped by a second window after Foundry's own.
 * @param {Combat} combat
 * @returns {Promise<Actor[]|null>} Those the card offers to rest, or null when nobody needs it.
 */
export async function restAfterCombat(combat) {
	if (!isActiveGM() || !combat?.started) return null;
	const actors = [];
	for (const combatant of combat.combatants) {
		const { actor } = combatant;
		if (!actors.includes(actor) && restsAfterCombat(actor)) actors.push(actor);
	}
	if (!actors.length) return null;
	const names = actors.map((actor) => actor.name).join(", ");
	await postCard(null, "note", {
		icon: "fa-solid fa-mug-hot",
		text: t("recovery.afterCombat", { names }),
		action: { data: "rest-after-combat", icon: "fa-solid fa-mug-hot", label: t("sheet.accept") }
	}, { mode: "gm", flags: { [SYSTEM_ID]: { [REST_OFFER_FLAG]: actors.map((actor) => actor.uuid) } } });
	return actors;
}

/**
 * Rest those a Combat's end offered to, once the Referee accepts: whoever of
 * them still needs it, since some may have rested, fallen or gone since. GMs only.
 * @param {string[]} uuids The Actors the card named.
 * @returns {Promise<Actor[]|null>} Those rested, or null when nobody was.
 */
export async function acceptRestAfterCombat(uuids) {
	if (!game.user.isGM) return null;
	const actors = [...new Set((uuids ?? []).map((uuid) => fromUuidSync(uuid)).filter(Boolean))]
		.filter(restsAfterCombat);
	if (!actors.length) {
		warn("recovery.afterCombatNobody");
		return null;
	}
	await restAll(actors, (names) => t("recovery.restedAfterCombat", { names }));
	return actors;
}

/** How far back in the chat a Combat's offer of rest is still looked for. */
const REST_OFFERS_WITHIN = 50;

/** What a rest changes about somebody, or puts it past helping them. */
const REST_FIELDS = Object.freeze(["guard", "fatigued", "exposed", "slain"]);

/**
 * Take the button off a Combat's offer of rest once nobody it names still
 * needs it, as when each has rested from their own sheet. The active GM's
 * client does it, for everybody.
 * @returns {Promise<void>}
 */
export async function settleRestOffers() {
	if (!isActiveGM()) return;
	for (const message of [...(game.messages ?? [])].slice(-REST_OFFERS_WITHIN)) {
		const offered = message.flags?.[SYSTEM_ID]?.[REST_OFFER_FLAG];
		if (!offered || isCardButtonSpent(message, REST_OFFER_SELECTOR)) continue;
		if (!offered.some((uuid) => restsAfterCombat(fromUuidSync(uuid)))) await spendCardButton(message, REST_OFFER_SELECTOR);
	}
}

/** Wire the card a Combat's end offers the Referee. Called during init. */
export function registerRestAfterCombat() {
	registerCardButtons({
		selector: REST_OFFER_SELECTOR,
		gmOnly: true,
		once: true,
		handler: async (_button, message) => {
			await acceptRestAfterCombat(message?.flags?.[SYSTEM_ID]?.[REST_OFFER_FLAG]);
			// With nobody left to rest, the offer is done with too.
			return true;
		}
	});
	// A Token's own copy of somebody changes by its delta.
	for (const hook of ["updateActor", "updateActorDelta"]) {
		Hooks.on(hook, (_actor, changes) => {
			if (REST_FIELDS.some((field) => foundry.utils.hasProperty(changes, `system.${field}`))) settleRestOffers().catch((error) => console.error(`${SYSTEM_ID} | Couldn't settle a Combat's offer of rest`, error));
		});
	}
}

/**
 * Once a fight is over, remind the Referee of everybody it left Mortally
 * Wounded, whose hour without help is running and whom a quick patching
 * saves (p8). A routed Warband isn't dying, so it isn't named. Posted only to
 * the Referee, by the active one, and only when somebody is dying.
 * @param {Combat} combat The Combat just deleted.
 * @returns {Promise<Actor[]>} Those named.
 */
export async function warnDyingAfterCombat(combat) {
	if (!isActiveGM() || !combat?.started) return [];
	const dying = [];
	for (const { actor } of combat.combatants ?? []) {
		if (actor?.system && isDying(actor.system) && !dying.includes(actor)) dying.push(actor);
	}
	if (!dying.length) return [];
	await postCard(null, "note", { icon: "fa-solid fa-hourglass-half", text: t("recovery.dyingAfterCombat", { names: dying.map((actor) => actor.name).join(", ") }) }, { mode: "gm" });
	return dying;
}

/**
 * Restore a Virtue to its maximum, as a Remedy, Action or new Season does.
 * @param {Actor} actor
 * @param {string} virtue "vig", "cla" or "spi".
 * @param {{icon: string, text: (value: number) => string}} [card] What the card says, where it isn't the plain restoring.
 */
async function restoreVirtue(actor, virtue, card = {
	icon: "fa-solid fa-heart-pulse",
	text: (value) => t("recovery.restored", { virtue: t(`virtues.${virtue}.label`), value })
}) {
	const value = actor.system.virtues[virtue].max;
	await actor.update({ [`system.virtues.${virtue}.value`]: value }, causedBy("recovery"));
	await postCard(actor, "note", { icon: card.icon, text: card.text(value) });
}

/**
 * The sheet's restore heart beside a Virtue. Restored outright, as by an
 * Action or a new Season, unless they carry a Remedy for it: then they're asked
 * whether it's the Remedy, which is used up and reaches everybody present (p9),
 * or something else that restores it.
 * @param {Actor} actor
 * @param {string} virtue "vig", "cla" or "spi".
 * @returns {Promise<unknown>}
 */
export async function restoreFromSheet(actor, virtue) {
	const remedy = actor.items?.contents?.find((item) => item.system?.remedy === virtue && isAtHand(item.system));
	if (!remedy) return restoreVirtue(actor, virtue);
	const abbr = t(`virtues.${virtue}.abbr`);
	const picked = await chooseOne([
		{ name: t("recovery.heart.remedy", { item: remedy.name }), detail: t("recovery.heart.remedyDetail", { virtue: abbr }), remedy },
		{ name: t("recovery.heart.without"), detail: t("recovery.heart.withoutDetail") }
	], {
		title: t("recovery.restore", { virtue: t(`virtues.${virtue}.label`) }),
		message: t("recovery.heart.question", { name: actor.name, virtue: abbr }),
		icon: "fa-solid fa-heart-pulse",
		ok: t("recovery.restore", { virtue: abbr }),
		full: true
	});
	if (!picked) return null;
	return picked.remedy ? useRemedy(actor, picked.remedy) : restoreVirtue(actor, virtue);
}

/**
 * Indulge a Passion: the Knight's own way of restoring SPI (p7).
 * @param {Actor} actor
 * @param {Item|undefined} item The Passion.
 * @returns {Promise<boolean>} Whether SPI was restored.
 */
export async function indulgePassion(actor, item) {
	const spi = actor.system.virtues?.spi;
	if (!spi || !item) return false;
	if (spi.value >= spi.max) {
		ui.notifications.info(t("passion.full", { name: actor.name }));
		return false;
	}
	await restoreVirtue(actor, "spi", {
		icon: "fa-solid fa-wine-glass",
		text: (value) => t("passion.indulged", { name: actor.name, passion: item.name, value })
	});
	return true;
}

/** The query a player's Remedy sends, so the Referee restores those present whom the player doesn't own. */
const REMEDY_QUERY = `${SYSTEM_ID}.remedy`;

/**
 * Have the active GM restore, with a player's Remedy, those present the player
 * can't change, and spend it. Whoever isn't restored is named to the player.
 * @param {Item} item The Remedy.
 * @param {string} virtue
 * @param {Actor[]} actors
 * @returns {Promise<{restored: Actor[], spent: boolean}>} Those restored, and whether the GM spent the Remedy.
 */
async function restoreByReferee(item, virtue, actors) {
	if (!actors.length) return { restored: [], spent: false };
	const asked = { itemUuid: item.uuid, virtue, actorUuids: actors.map((actor) => actor.uuid) };
	const answer = await askActiveGM(REMEDY_QUERY, asked, `Couldn't share ${item.name} with the Company`);
	const done = new Set(Array.isArray(answer) ? answer : []);
	const restored = actors.filter((actor) => done.has(actor.uuid));
	const left = actors.filter((actor) => !done.has(actor.uuid));
	if (left.length) ui.notifications.warn(t("remedy.othersNeedReferee", { names: left.map((actor) => actor.name).join(", ") }));
	return { restored, spent: Array.isArray(answer) };
}

/** @returns {Set<Actor>} Everybody a Remedy may reach: the Knights riding with the Company, and their steeds and followers. */
function companyAndCompanions() {
	const knights = worldKnights(inCompany);
	const companions = worldCompanions({ players: false });
	return new Set([...knights, ...knights.flatMap((knight) => companionsOf(knight, { companions }))]);
}

/**
 * A player's Remedy, shared by the GM who was asked: only for a Remedy of
 * that Virtue the asker owns or carries and has left, and only with the
 * Company and its steeds and followers. The GM spends it as they share it, so
 * one Remedy can't be shared twice.
 * @param {{itemUuid?: string, virtue?: string, actorUuids?: string[]}} data
 * @param {object} context
 * @returns {Promise<string[]|false>} The uuids of those restored.
 */
export async function onRemedyQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker) return false;
	const item = fromUuidSync(String(data?.itemUuid ?? ""));
	const virtue = data?.virtue;
	if (item?.documentName !== "Item" || !VIRTUES.includes(virtue) || item.system?.remedy !== virtue || !isAtHand(item.system)) return false;
	if (!item.testUserPermission(asker, "OWNER") && !item.parent?.testUserPermission(asker, "OWNER")) return false;
	const reach = companyAndCompanions();
	const asked = Array.isArray(data?.actorUuids) ? data.actorUuids : [];
	const actors = [...new Set(asked.map((uuid) => fromUuidSync(String(uuid))))]
		.filter((actor) => reach.has(actor) && actor.system?.virtues?.[virtue] && !actor.system.slain);
	await restoreVirtueOfEach(actors, virtue, "recovery");
	await spendRemedy(item);
	return actors.map((actor) => actor.uuid);
}

/** Answer players' Remedies, which the Referee shares with those they don't own. Called during init. */
export function registerRemedyQuery() {
	registerQuery(REMEDY_QUERY, onRemedyQuery);
}

/**
 * Use a Remedy (p9): everybody present has its Virtue restored, and the Remedy
 * is used up. The Knights' steeds and followers are present too. A player's
 * Remedy reaches the whole Company: those they own they restore themselves,
 * and the active GM restores the rest.
 * @param {Actor} actor Whoever carries it.
 * @param {Item|undefined} item
 * @returns {Promise<object[]|null>}
 */
export async function useRemedy(actor, item) {
	const virtue = item?.system.remedy;
	if (!VIRTUES.includes(virtue)) return null;

	const abbr = t(`virtues.${virtue}.abbr`);
	// Without what the book says after it, as the possession's row shows it.
	const name = splitName(item.name).nameHead || item.name;
	const company = await chooseCompany({
		title: name,
		icon: "fa-solid fa-flask",
		intro: t("remedy.intro", { virtue: abbr }),
		ok: t("remedy.use", { virtue: abbr }),
		present: [actor],
		companions: true,
		wholeCompany: true
	});
	if (!company?.length) return null;

	const members = company.map(({ actor: member }) => member);
	const mine = game.user.isGM ? members : members.filter((member) => member.isOwner);
	// The Referee checks the Remedy and spends it as they restore whoever's theirs to restore.
	const [, theirs] = await Promise.all([
		restoreVirtueOfEach(mine, virtue, "recovery"),
		restoreByReferee(item, virtue, members.filter((member) => !mine.includes(member)))
	]);
	const restored = new Set([...mine, ...theirs.restored]);
	const entries = members.filter((member) => restored.has(member)).map((member) => restoredEntry(member, virtue));
	if (!theirs.spent) await spendRemedy(item);
	await postCard(actor, "report", { title: name, tagline: t("remedy.tagline"), entries, hint: t("remedy.hint") });
	// Using it takes a whole Phase (p9), restored before anything the Phase brings: the Referee
	// moves the calendar on, or a player asks them to.
	if (game.user.isGM) await advancePhase();
	else await askReferee("roll", "phase", t("remedy.passPhase"));
	return entries;
}
