import { confirmDialog, inputDialog } from "../apps/ui.js";
import { loadArtIndex } from "../book-art/art-index.js";
import { knightWithLists } from "../book-art/myth-tables.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { BOOK_EFFECT_PAGES, KIT_WEAPON_KEYS, LATER_KIT_PAGES, LINKED_KIT_FIELDS, LINKED_KIT_PAGES, POWER_KIT_PAGES, kitCatchUp, kitForPage, kitWeapons } from "../rules/ability-kits.js";
import { canTurnDie } from "../rules/attack.js";
import { SIGIL_MAX, abilitiesWith, etchUpdate, fadedUpdate, sigilChoices } from "../rules/ability-uses.js";
import { knightEntryByType } from "../rules/knight-tables.js";
import { wantsList } from "../rules/book-art.js";
import { bookListUpdate } from "../rules/creation.js";
import { rulebookPath } from "../rulebook/store.js";
import { countAfter, isCounted } from "../rules/restock.js";
import { escapeHTML, splitName } from "../rules/text.js";
import { downBy, slainUpdate } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { onCalendarWrites } from "./calendar.js";
import { announceFallenKnight } from "./fallen.js";
import { causedBy } from "./ledger.js";
import { rollVirtueLosses } from "./virtue-loss.js";
import { worldKnights, writableKnights } from "./knights.js";

/**
 * What some Abilities do outside an Attack, from their row on the sheet: a
 * coin flipped for a life (p120) and a rune etched for a number at sunset
 * (p100). Gear that holds what's wanted on some odds rolls them here too (p88).
 */

/**
 * Somebody is killed outright, as a coin flipped for a life decides (p120):
 * VIG 0 by more than Virtue Loss, so Slain, with that for a Knight's Ultimate fate if none is written.
 * @param {Actor} actor
 */
export async function slay(actor) {
	await actor.update(slainUpdate(actor, t("fallen.fateChance")), causedBy("damage"));
	await announceFallenKnight(actor, "slain");
}

/**
 * Flip a coin instead of attacking, as an Ability lets its Knight do: heads the
 * one targeted dies, tails the Knight does, and it's final (p120). Asked once
 * more before it's flipped. Whoever loses dies at once if this user can change
 * them; otherwise the card carries a button for whoever can.
 * @param {Actor} actor The Knight who flips.
 * @param {Item} item Their Ability.
 * @returns {Promise<{heads: boolean, loser: Actor}|null>} Null if it wasn't flipped.
 */
export async function throwToChance(actor, item) {
	const down = downBy(actor.system);
	if (down) {
		warn(`conditions.${down}.down`, { name: actor.name });
		return null;
	}
	const targets = [...game.user.targets].map((token) => token.actor).filter(Boolean);
	if (targets.length !== 1) {
		warn("coinFlip.oneTarget");
		return null;
	}
	const [target] = targets;
	if (!target.system.virtues?.vig || target === actor) {
		warn("coinFlip.noLife", { name: target.name });
		return null;
	}
	const sure = await confirmDialog({
		title: item.name,
		icon: "fa-solid fa-coins",
		message: [t("coinFlip.confirm", { name: actor.name, target: target.name }), t("coinFlip.final")],
		yes: { label: t("coinFlip.flip") }
	});
	if (!sure) return null;
	const roll = await new Roll("1d2").evaluate();
	const heads = roll.total === 1;
	const loser = heads ? target : actor;
	if (loser.isOwner) await slay(loser);
	await postCard(actor, "coin-flip", {
		title: item.name,
		face: t(heads ? "coinFlip.heads" : "coinFlip.tails"),
		outcome: t(heads ? "coinFlip.targetDies" : "coinFlip.selfDies", { name: actor.name, target: target.name }),
		// Somebody this user can't change is killed by whoever can.
		pending: loser.isOwner ? null : { uuid: loser.uuid, label: t("coinFlip.carryOut", { name: loser.name }) }
	}, { rolls: [roll] });
	return { heads, loser };
}

/**
 * Etch the rune at sunset for a number, which gives as many turns of a die
 * showing it until the next sunset, and can't be last night's (p100).
 * @param {Actor} actor
 * @param {Item} item Their Ability.
 * @returns {Promise<number|null>} The number, or null if none was etched.
 */
export async function etchRune(actor, item) {
	// Etched once each sunset: only the Referee changes tonight's, to put a slip right.
	if (Number.isInteger(item.system.sigilNumber) && !game.user.isGM) {
		warn("sigil.untilSunset", { name: actor.name, number: item.system.sigilNumber });
		return null;
	}
	const choices = sigilChoices(item.system.sigilLast);
	const data = await inputDialog({
		title: item.name,
		icon: "fa-solid fa-star",
		template: "sigil-etch",
		context: {
			hint: t("sigil.hint", { name: actor.name }),
			last: Number.isInteger(item.system.sigilLast) ? t("sigil.last", { number: item.system.sigilLast }) : null,
			choices: choices.map((number) => ({ value: number, selected: number === (item.system.sigilNumber ?? choices.at(-1)) }))
		},
		ok: { label: t("sigil.etch"), icon: "fa-solid fa-star" }
	});
	if (!data) return null;
	const number = Number(data.number);
	if (!choices.includes(number)) {
		warn("sigil.notTonight", { number });
		return null;
	}
	await item.update(etchUpdate(number), causedBy("ability"));
	ui.notifications.info(t("sigil.etched", { name: actor.name, number }));
	return number;
}

/**
 * Spend one of an Ability's uses, where it has a limit.
 * @param {Item} item
 * @param {object} [options] For the update, such as what caused it.
 */
export async function spendUse(item, options = {}) {
	if (isCounted(item.system)) await item.update({ "system.quantity.value": countAfter(item.system.quantity, -1) }, options);
}

/**
 * @param {Item} item
 * @returns {string} Its name without what's said after it.
 */
export const shortName = (item) => splitName(item.name).nameHead || item.name;

/**
 * Roll one Virtue Loss, write it, and say so on a card.
 * @param {Actor} actor
 * @param {{name: string, virtue: string, dice: string}} loss
 * @param {string} cause What the Ledger says caused it.
 * @param {{icon: string, text: string, data?: object}} card The note's icon, and its text's key, given amount, from and to.
 * @returns {Promise<object|null>} What was taken, or null.
 */
export async function loseVirtue(actor, loss, cause, { icon, text, data = {} }) {
	const { update, taken } = await rollVirtueLosses(actor, [loss]);
	if (!taken.length) return null;
	await actor.update(update, causedBy(cause));
	const [{ roll, from, to }] = taken;
	await postCard(actor, "note", { icon, text: t(text, { ...data, amount: roll.total, from, to }) }, { rolls: [roll] });
	return taken[0];
}

/**
 * Roll Damage, say so on a card, and deal it.
 * @param {Actor} actor Who takes it.
 * @param {string} dice
 * @param {string} cause What the Damage card says dealt it.
 * @param {{icon: string, text: string, data?: object}} card The note's icon, and its text's key, given the damage.
 */
export async function rollDamageOn(actor, dice, cause, { icon, text, data = {} }) {
	const roll = await new Roll(dice).evaluate();
	await postCard(actor, "note", { icon, text: t(text, { ...data, name: actor.name, damage: roll.total }) }, { rolls: [roll] });
	// Fetched here, since Damage reaches the Abilities and possessions through what it imports.
	const { takeDamage } = await import("./damage.js");
	await takeDamage(actor, { damage: roll.total, ranged: false, cause });
}

/**
 * Ask which die showing the rune's number is turned, and to which other of
 * its faces (p100).
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.hint
 * @param {{index: number, faces: number, result: number, label: string}[]} options.dice The dice it may turn.
 * @param {number} options.value The face offered.
 * @returns {Promise<{index: number, value: number}|null>} Null if the window was closed, or the face asked for can't be.
 */
export async function askRuneTurn({ title, hint, dice, value }) {
	const data = await inputDialog({
		title,
		icon: "fa-solid fa-star",
		template: "sigil-turn",
		context: { hint, dice: dice.map(({ index, label }) => ({ index, label })), max: Math.max(...dice.map(({ faces }) => faces)), value },
		ok: { label: t("attack.sigil.turn"), icon: "fa-solid fa-star" }
	});
	if (!data) return null;
	const picked = dice.find(({ index }) => index === Number(data.die)) ?? dice[0];
	const turned = Number(data.value);
	if (!canTurnDie(turned, picked.faces, picked.result)) {
		warn("attack.sigil.badValue", { faces: picked.faces, result: picked.result });
		return null;
	}
	return { index: picked.index, value: turned };
}

/**
 * Offer to turn a Save's d20 that shows the number the rune is etched for, as
 * it's rolled (p100). Closing the window keeps the face; turning it spends one
 * of the rune's turns.
 * @param {Actor} actor
 * @param {Item} item Their Ability.
 * @param {number} face What the d20 shows.
 * @returns {Promise<number|null>} The face it's turned to, or null to keep it.
 */
export async function turnSaveDie(actor, item, face) {
	const turn = await askRuneTurn({
		title: item.name,
		hint: `${t("attack.sigil.turnHint", { name: actor.name, number: face, left: item.system.quantity.value })} ${t("sigil.keepHint")}`,
		dice: [{ index: 0, faces: SIGIL_MAX, result: face, label: t("sigil.saveDie", { face }) }],
		value: face === 1 ? SIGIL_MAX : 1
	});
	if (!turn) return null;
	await spendUse(item, causedBy("ability"));
	return turn.value;
}

/**
 * Lose the Virtue a possession costs its bearer should something befall it,
 * as a banner falling to the ground in battle costs SPI (p62), once asked.
 * Virtue Loss, never Damage (p9).
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<object|null>} What was taken, or null.
 */
export async function sufferLoss(actor, item) {
	const { dice, virtue, when } = item.system.loss ?? {};
	if (!dice || !virtue || !actor.system.virtues?.[virtue]) return null;
	const name = shortName(item);
	const abbr = t(`virtues.${virtue}.abbr`);
	const sure = await confirmDialog({
		title: name,
		icon: "fa-solid fa-heart-crack",
		message: t("loss.confirm", { name: escapeHTML(actor.name), dice, virtue: abbr, when: escapeHTML(when || t("loss.befalls", { item: name })) }),
		yes: { label: t("loss.take") }
	});
	if (!sure) return null;
	return loseVirtue(actor, { name, virtue, dice }, "hardship", { icon: "fa-solid fa-heart-crack", text: "loss.taken", data: { name: actor.name, item: name, virtue: abbr } });
}

/**
 * Each sunset a rune fades and a new one is etched for another number (p100),
 * so the number and its turns go, and the Knight's owner is told to etch the
 * next. The active GM writes it. Called once the world is ready.
 */
export function watchSunsets() {
	onCalendarWrites((_after, _before, turned) => {
		if (!turned.includes("night")) return;
		const writes = [];
		for (const actor of worldKnights()) {
			const updates = abilitiesWith(actor.items.contents, "sigil")
				.map((item) => ({ item, update: fadedUpdate(item.system) }))
				.filter(({ update }) => update);
			if (!updates.length) continue;
			if (game.user === game.users.activeGM) writes.push(actor.updateEmbeddedDocuments("Item", updates.map(({ item, update }) => ({ _id: item.id, ...update }))));
			if (actor.isOwner) ui.notifications.info(t("sigil.faded", { name: actor.name, items: updates.map(({ item }) => item.name).join(", ") }));
		}
		return Promise.all(writes);
	});
}

/**
 * Roll the odds a possession gives, as a bag of tomes holding what's wanted
 * 1 time in 2 (p88), and say on a card how it fell.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<boolean|null>} Whether it held, or null for a possession without odds.
 */
export async function rollChance(actor, item) {
	const { in: hits, of } = item.system.chance ?? {};
	if (!Number.isInteger(hits) || !Number.isInteger(of) || of < 2) return null;
	const roll = await new Roll(`1d${of}`).evaluate();
	const held = roll.total <= hits;
	const name = shortName(item);
	await postCard(actor, "note", {
		icon: held ? "fa-solid fa-circle-check" : "fa-solid fa-circle-xmark",
		text: t(held ? "chance.held" : "chance.missed", { name, in: hits, of, total: roll.total })
	}, { rolls: [roll] });
	return held;
}

/** The world setup step giving Knights made before ABILITY_KITS what their Ability does. */
export const ABILITY_KITS_STEP = "abilityKits";

/** The step doing the same for the Knights whose kits came later, BOOK_EFFECT_PAGES. */
export const BOOK_EFFECT_KITS_STEP = "abilityKitsBookEffects";

/**
 * The names of the weapons Abilities give, by key, as knightItems takes them.
 * @returns {Record<string, string>}
 */
export const kitWeaponNames = () => Object.fromEntries(KIT_WEAPON_KEYS.map((key) => [key, t(`abilityKits.${key}`)]));

/**
 * A world setup step. Knights made before their Ability's settings were set
 * from their page get them, where the Ability is still at the defaults, and
 * any weapon it gives that they don't carry yet, such as a bite. A world that
 * hasn't imported the book has no pages to go by.
 * @param {object} [options]
 * @param {readonly number[]} [options.pages] Only the Knights of these pages, as for kits added since,
 *   so a setting a player turned off on an older kit isn't turned back on.
 * @param {readonly string[]} [options.fields] Only these Ability fields, as for fields added to a kit since.
 * @param {boolean} [options.weapons=true] Whether to give the kit weapons they don't carry.
 * @returns {Promise<void>}
 */
export async function fillAbilityKits({ pages = null, fields = null, weapons: giveWeapons = true } = {}) {
	const index = await loadArtIndex().catch(() => null);
	if (!index) return;
	const names = kitWeaponNames();
	for (const actor of writableKnights()) {
		const entry = knightEntryByType(index, actor.system.knightType);
		if (pages && !pages.includes(entry?.page)) continue;
		const kit = entry?.ability ? kitForPage(entry.page) : null;
		if (!kit) continue;
		const { update, missing } = kitCatchUp(actor.items.contents, kit, entry.ability.name, SYSTEM_ID, { fields, weapons: giveWeapons });
		const weapons = kitWeapons({ weapons: (kit.weapons ?? []).filter(({ key }) => missing.includes(key)) }, (key) => names[key] ?? key, SYSTEM_ID);
		try {
			if (update) await actor.updateEmbeddedDocuments("Item", [update]);
			if (weapons.length) await actor.createEmbeddedDocuments("Item", weapons);
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't set up ${actor.uuid}'s Ability`, error);
		}
	}
}

/** A world setup step: fillAbilityKits for the Knights whose kits came later. */
export const fillBookEffectKits = () => fillAbilityKits({ pages: BOOK_EFFECT_PAGES });

/** The step doing the same for the Knights whose kits were given more since, LINKED_KIT_PAGES. */
export const LINKED_KITS_STEP = "abilityKitsLinked";

/** A world setup step: fillAbilityKits for LINKED_KIT_PAGES, their new fields only and no weapons. */
export const fillLinkedKits = () => fillAbilityKits({ pages: LINKED_KIT_PAGES, fields: LINKED_KIT_FIELDS, weapons: false });

/** The step doing the same for the Knights whose kits say what their Ability does once used, POWER_KIT_PAGES. */
export const POWER_KITS_STEP = "abilityKitsPowers";

/** A world setup step: fillAbilityKits for POWER_KIT_PAGES. */
export const fillPowerKits = () => fillAbilityKits({ pages: POWER_KIT_PAGES });

/** The step doing the same for the Knights the audit of 2026-12-24 gave kits, LATER_KIT_PAGES. */
export const LATER_KITS_STEP = "abilityKitsLater";

/** A world setup step: fillAbilityKits for LATER_KIT_PAGES. */
export const fillLaterKits = () => fillAbilityKits({ pages: LATER_KIT_PAGES });

/**
 * The world setup step giving Knights made from an older import the list of choices their Ability ends on. Named
 * anew since it was first "abilityLists", which passed over every Knight once the book had been imported again.
 */
export const ABILITY_LISTS_STEP = "abilityListsFromIndex";

/**
 * A world setup step. An import from before the lists of choices some
 * Abilities end on were read left them stopping on a colon (p114, p166). The
 * Knights holding those get the list, read from the rulebook the world keeps,
 * where their description is still as that import wrote it. Without the
 * rulebook it waits for a later load; importing the book again does it too.
 * @returns {Promise<boolean|void>} False to try again next load.
 */
export async function fillAbilityLists() {
	const index = await loadArtIndex().catch(() => null);
	if (!index) return;
	let waiting = false;
	for (const actor of writableKnights()) {
		const known = knightEntryByType(index, actor.system.knightType);
		if (!known) continue;
		// The lists of a book imported again since are in the index already, and its Knights may still lack them.
		const unread = ["ability", "passion"].some((part) => wantsList(known[part]));
		if (unread && !rulebookPath()) {
			waiting = true;
			continue;
		}
		const entry = unread ? await knightWithLists(index, known) : known;
		const updates = ["ability", "passion"].map((type) => bookListUpdate(actor.items.contents, type, entry[type])).filter(Boolean);
		try {
			if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't give ${actor.uuid} their Ability's list`, error);
		}
	}
	if (waiting) return false;
}

/** Called during init. */
export function registerAbilityCards() {
	registerCardButtons({
		selector: "[data-coin-slay]",
		handler: async (button) => {
			const loser = await fromUuid(button.dataset.coinSlay);
			if (!loser?.isOwner) return warn("coinFlip.cantCarry", { name: loser?.name ?? "" });
			if (loser.system.slain) return warn("coinFlip.already", { name: loser.name });
			return slay(loser);
		}
	});
}
