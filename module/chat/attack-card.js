import { oncePerKey } from "../rules/queue.js";
import { endStanceFromMove, takeStanceOnMove } from "../actions/stances.js";
import { keepsSeat } from "../rules/property.js";
import { abilitiesWith } from "../rules/ability-uses.js";
import { isBladedName } from "../rules/attack-fx.js";
import { joinAttack, showRolls } from "../actions/attack.js";
import { attackingActors, hasPoolReroller, hasSigilHolder, offersFocus, poolRerollers, sigilHolders } from "../actions/attack-holders.js";
import { playDismountFx } from "../actions/attack-fx.js";
import { duelOf } from "../actions/duel.js";
import { mountedNow } from "../rules/duel.js";
import { singleArmour, takeAttack } from "../actions/damage.js";
import { canDenyAttack, denyStanding, featRefusal, payFeat, postFeat, rollFeat } from "../actions/feats.js";
import { rollSave } from "../actions/saves.js";
import { chooseActor } from "../apps/actor-pick.js";
import { confirmDialog, inputDialog } from "../apps/ui.js";
import { selectedActors } from "../canvas/selected.js";
import { GAMBITS } from "../config.js";
import { greaterEffectUpdate, greaterEffects, severEffects, tokenDocBox, withinArmsReach } from "../rules/armour.js";
import {
	DISMOUNT_FACES,
	SAVE_VIRTUES,
	STRONG_GAMBITS,
	attackerImpaired,
	attackersOf,
	canFundGambit,
	canFundStrongGambit,
	canJoin,
	canReroll,
	changeAttack,
	damageAgainst,
	diceShowing,
	dieMaker,
	focusCanBeStrong,
	gambitAllowsSave,
	gambitCanBeStrong,
	gambitSaveVirtue,
	hasUsedFeat,
	isAttacker,
	isDieSpent,
	isSettled,
	parseDice,
	shareOf,
	unappliedTargets,
	withdrawLocked
} from "../rules/attack.js";
import { cutsFor, shownWeapons, weaponShown } from "../rules/gambit-marks.js";
import { damageReach } from "../rules/property-tab.js";
import { PICK_BLANK, pickedFrom } from "../rules/pick-list.js";
import { isAtHand } from "../rules/restock.js";
import { SYSTEM_ID } from "../system-id.js";
import { FEAT_MARK_FLAG, clearFeatMark } from "./gambit-marks.js";
import { ATTACK_FLAG, attackOf, ownsAnAttacker, targeted } from "./attack-flag.js";
import { cardTarget, dieLabel, renderAttackCard } from "./attack-view.js";
import { guardedChanges, keepsRolls, onCardClick, ownedBy, plural, rollDicePool, statefulCard, t, warn, writesCard } from "./cards.js";
import { causedBy } from "../actions/ledger.js";
import { limitGambits } from "../actions/big-companies.js";
import { sceptreFeat, tellSceptreDeny } from "../actions/sceptres.js";
import { askRuneTurn, slay, spendUse } from "../actions/abilities.js";
import { worldKnights } from "../actions/knights.js";
import { KNIGHT_TYPES } from "../rules/knight-types.js";
import { registerQuery } from "../queries.js";

/**
 * Attack cards follow the steps on p8 after the roll: others attacking the
 * same target join in, then Deny, Gambits, and the Damage applied to the
 * targets. With a GM here, the active GM records every change, so two made at
 * once are both kept; without one, only the card's author can.
 */

const CHANGE_QUERY = `${SYSTEM_ID}.changeAttack`;

/**
 * Changes a user may ask the active GM to record, each with what it takes of
 * them: the change to record, or null when it's refused. With a GM here the
 * card's author asks too (statefulCard), so each allows what the author's
 * own client lets them do.
 * A Deny must come from an actor the player owns, and so must a joiner, a
 * Focus, and the Gambits spent from the pooled dice of an Attack they roll in.
 * @type {Record<string, (change: object, attack: import("../rules/attack.js").AttackState, user: User) => object|null>}
 */
const CHANGE_GUARDS = Object.freeze({
	deny: (change, attack, user) => {
		const roller = ownedBy(change.actor, user);
		// Only who may Deny in a duel is weighed here; changeAttack weighs the die and the Feat's one use.
		return roller && !denyStanding(attack, roller, { feat: false }) ? { ...change, name: roller.name } : null;
	},
	// Damage is taken only on those the player owns, as their own client takes it, named as the GM sees them.
	// A settled card's targets whose Tokens are gone are closed out by whoever presses Apply.
	applied: (change, attack, user) => {
		if (attack.targets.length) {
			const asked = new Set(Array.isArray(change.tokens) ? change.tokens : []);
			// A Token since deleted is nobody's, and any of the table may mark it dealt with.
			const hit = attack.targets
				.filter(({ uuid }) => asked.has(uuid))
				.map(({ uuid }) => ({ uuid, token: fromUuidSync(uuid) }))
				.filter(({ token }) => (token ? token.actor?.testUserPermission?.(user, "OWNER") : true));
			const names = hit.filter(({ token }) => token).map(({ token }) => token.actor.name);
			return hit.length ? { type: "applied", names, tokens: hit.map(({ uuid }) => uuid) } : null;
		}
		// A card rolled with no targets lands on whoever its reader targets, on any Scene.
		const actors = (Array.isArray(change.actors) ? change.actors : []).map((uuid) => ownedBy(uuid, user)).filter(Boolean);
		return actors.length ? { type: "applied", names: actors.map((actor) => actor.name) } : null;
	},
	// Only a foe the card was aimed at Saves against its Gambits; a card at nobody, whoever its reader picks.
	gambitSave: (change, attack, user) => (ownsLandingFoe(attack, user, change.actor) ? { ...change, by: ownedBy(change.actor, user).name } : null),
	// Clearing a mark, or carrying out a Greater effect, is the business of whoever owns the foe.
	// A mark is only ever laid on a foe the card was aimed at, so a card at nobody has none to clear.
	dismissMark: (change, attack, user) => (attack.targets.length && ownsLandingFoe(attack, user, change.actor) ? change : null),
	greater: (change, attack, user) => {
		if (!change.other) return ownsLandingFoe(attack, user, change.actor) ? change : null;
		// Marking some other Greater effect changes nobody's sheet, so the attackers may do it too.
		const foe = attack.targets.length
			? attack.targets.some(({ uuid }) => fromUuidSync(uuid)?.actor?.testUserPermission(user, "OWNER"))
			: ownsLandingFoe(attack, user, change.actor);
		if (!foe && !ownsAnAttacker(attack, user)) return null;
		return { type: "greater", index: change.index, text: t("attack.greater.otherDone") };
	},
	join: (change, attack, user) => {
		const joiner = ownedBy(change.actor, user);
		// A join that arrives after a Deny or Gambit is refused (p8), and changeAttack says so too.
		return joiner && canJoin(attack) ? { ...change, name: joiner.name } : null;
	},
	gambit: (change, attack, user) => (ownsAnAttacker(attack, user) && offersGambit(attack, change.key) ? change : null),
	// Taking back a Gambit already Saved against, carried out or rolled for is the Referee's alone.
	withdraw: (change, attack, user) => (ownsAnAttacker(attack, user) ? { type: "withdraw", die: change.die, ...(user.isGM && change.force === true ? { force: true } : {}) } : null),
	focus: (change, attack, user) => (isAttacker(attack, change.actor) && ownedBy(change.actor, user) && offersGambit(attack, change.key) ? change : null),
	// The pool is rolled again by one of those making the Attack, and a die turned by whoever's rune it is.
	reroll: (change, attack, user) => {
		const by = ownedBy(change.actor, user);
		return by && isAttacker(attack, change.actor) ? { ...change, by: by.name } : null;
	},
	sigil: (change, attack, user) => {
		const by = ownedBy(change.actor, user);
		// Only a die showing the number their own rune is etched for.
		const holds = by && sigilHolders(attack).some(({ actor, number }) => actor.uuid === by.uuid && number === change.from);
		return holds ? { ...change, by: by.name } : null;
	}
});

/** The kinds of actor that make Attacks, and so can join one. */
const ATTACKER_TYPES = Object.freeze([...KNIGHT_TYPES, "npc", "structure"]);

/**
 * @param {(Actor|null|undefined)[]} actors
 * @returns {Actor[]} Those this user owns that can make an Attack, each once.
 */
export function ownedAttackers(actors) {
	return ownedOnce(actors, (actor) => ATTACKER_TYPES.includes(actor.type));
}

/**
 * @param {(Actor|null|undefined)[]} actors
 * @param {(actor: Actor) => boolean} test
 * @returns {Actor[]} Those this user owns that pass the test, each once, in the order given.
 */
function ownedOnce(actors, test) {
	const seen = new Set();
	return actors.filter((actor) => {
		if (!actor?.isOwner || seen.has(actor.uuid) || !test(actor)) return false;
		seen.add(actor.uuid);
		return true;
	});
}

const guarded = guardedChanges(CHANGE_GUARDS);

const attackCard = statefulCard({
	flag: ATTACK_FLAG,
	query: CHANGE_QUERY,
	notices: "attack",
	change: changeAttack,
	render: renderAttackCard,
	queryable: guarded.queryable,
	alsoUpdate: keepsRolls(["join", "reroll"])
});

// Read where the card keeps it (attack-flag.js), and offered from here too.
export { attackOf };

/**
 * Record a change on the card, asking the GM when this user can't.
 * @param {ChatMessage} message
 * @param {object} change See `changeAttack`.
 * @returns {Promise<boolean>}
 */
export const saveChange = attackCard.save;

/**
 * This Attack as each card keeps it: this card and any other rolled with it for a Blast.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {import("../rules/attack.js").AttackState[]}
 */
function attackCards(attack) {
	return game.messages.map(attackOf).filter((other) => other?.attackId === attack.attackId);
}

/**
 * Whether an actor already used a Feat on an Attack, on any of its cards.
 * @param {import("../rules/attack.js").AttackState[]} cards See `attackCards`.
 * @param {string} key
 * @param {string} actor Actor UUID.
 */
function featUsedOnAttack(cards, key, actor) {
	return cards.some((other) => hasUsedFeat(other, key, actor));
}

/**
 * Tell a Blast's other cards whether the Strong Gambit its attacker Exerted for
 * has been had on one of them, since it was paid for once. Taken back, it's to
 * be had on any of them again. Done by whoever writes the cards, as one changes.
 * @param {ChatMessage} message The card that changed.
 * @returns {Promise<void>}
 */
async function shareExert(message) {
	const { attackId, attacker, exerted } = attackOf(message) ?? {};
	// Every card of a Blast says whether its attacker Exerted, so without it none is looked for.
	if (!exerted || !attackId || !writesCard(message)) return;
	const cards = game.messages.filter((other) => attackOf(other)?.attackId === attackId);
	const hadOn = (card) => attackOf(card).gambits.some((gambit) => gambit.exerted === attacker);
	for (const card of cards) {
		const attack = attackOf(card);
		const had = cards.some((other) => other !== card && hadOn(other));
		if (attack.exerted && !isSettled(attack) && Boolean(attack.exertHad) !== had) await saveChange(card, { type: "exertHad", had });
	}
}

/**
 * Who the Attack was made at, which a card rolled with no targets doesn't know:
 * not whoever is targeted now.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {Actor[]}
 */
function aimedFoes(attack) {
	return attack.targets.length ? targetActors(attack) : [];
}

/**
 * The actors the Damage lands on: the Tokens targeted when the Attack was
 * rolled or, if there were none, the Tokens this user targets now.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {Actor[]}
 */
function targetActors(attack) {
	const tokens = attack.targets.length
		? attack.targets.map(({ uuid }) => fromUuidSync(uuid)).filter(Boolean)
		: [...game.user.targets].map((token) => token.document);
	return tokens.map((token) => token.actor).filter(Boolean);
}

/**
 * Who the Damage would land on now, each with the targeted Token's UUID: the
 * targets it hasn't landed on yet or, on a card rolled with none, the Tokens
 * this user targets now.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {{actor: Actor, token: string|null}[]}
 */
function waitingTargets(attack) {
	if (!attack.targets.length) return targetActors(attack).map((actor) => ({ actor, token: null }));
	return unappliedTargets(attack).map(({ uuid }) => ({ actor: fromUuidSync(uuid)?.actor, token: uuid })).filter(({ actor }) => actor);
}

/**
 * Whether the user owns the foe a change names, and the card lands on them:
 * one it was aimed at or, since a card rolled with no targets lands on whoever
 * its reader targets (targetActors), whichever foe of theirs they name.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {User} user
 * @param {string|undefined} actorUuid The foe the change names.
 * @returns {boolean}
 */
function ownsLandingFoe(attack, user, actorUuid) {
	const foe = actorUuid ? ownedBy(actorUuid, user) : null;
	if (!foe) return false;
	return !attack.targets.length || targeted(attack, foe);
}

/**
 * The active GM records a change for a player, as CHANGE_GUARDS lets them,
 * the card's author included: the guards already allow what the author's own
 * client does, and some, such as a forced withdraw, are the GM's alone.
 * @type {(data: {messageId?: string, change?: object}, context: {user?: User}) => Promise<boolean>}
 */
const onChangeQuery = attackCard.answer(guarded.judge);

/**
 * The Attack cards this user can see, read for the weapons foes have shown.
 * @returns {import("../rules/attack.js").AttackState[]}
 */
function seenAttacks() {
	return [...(game.messages ?? [])].filter((message) => message.visible !== false).map(attackOf).filter(Boolean);
}

/**
 * The weapons an Impair Gambit could name (p10): whatever the foes it's aimed
 * at fight with, hardest-hitting first, as p186 Impairs the crocodile's jaw.
 * A player is offered only those a foe has been seen attacking with on a card
 * they can see. Each foe is named where the card is aimed at several.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {{value: string, label: string, weapon: import("../rules/attack.js").ImpairedWeapon}[]}
 */
function impairOptions(attack) {
	const foes = targetActors(attack);
	// A player names only what the foe has shown, so the list gives nothing away; the GM sees all.
	const seen = game.user.isGM ? null : seenAttacks();
	const shownBy = seen && new Map(foes.map((foe) => [foe.uuid, shownWeapons(seen, foe.uuid)]));
	const shown = (foe, item) => !shownBy || weaponShown(shownBy.get(foe.uuid), item);
	return foes
		.flatMap((foe) => [...(foe.items ?? [])]
			.filter((item) => item.system?.equipped && parseDice(item.system.damage).length && isAtHand(item.system))
			.filter((item) => shown(foe, item))
			.map((item) => ({ foe, item })))
		.sort((a, b) => damageReach(b.item.system.damage) - damageReach(a.item.system.damage))
		.map(({ foe, item }, index) => ({
			value: String(index),
			label: foes.length > 1
				? t("attack.impairOption", { name: foe.name, weapon: item.name, damage: item.system.damage })
				: t("attack.impairOptionOne", { weapon: item.name, damage: item.system.damage }),
			weapon: { id: item.id, name: item.name, actor: foe.uuid }
		}));
}

/**
 * Show the Gambit window's choice of weapon only while Impair is picked, and
 * the foe's Save only while the Gambit gives them one: not for Bolster or Move,
 * nor a Strong Gambit taken as No Save.
 * @param {foundry.applications.api.DialogV2} dialog
 */
function watchGambitChoice(dialog) {
	const form = dialog.element.querySelector("form");
	if (!form) return;
	const weapon = form.querySelector("[data-impair-weapon]");
	const save = form.querySelector("[data-gambit-save]");
	const strongBox = form.querySelector("[data-gambit-strong]");
	const update = () => {
		const key = form.querySelector("[name='gambit']:checked")?.value;
		// Bolster and Move gain nothing from a Strong Gambit (p10), so its choice goes back to none.
		const strongable = gambitCanBeStrong(key);
		if (strongBox) {
			strongBox.hidden = !strongable;
			if (!strongable) {
				const none = strongBox.querySelector("[name='strong'][value='']");
				if (none) none.checked = true;
			}
		}
		const strong = form.querySelector("[name='strong']:checked")?.value ?? "";
		if (weapon) weapon.hidden = key !== "impair";
		if (save) save.hidden = !gambitAllowsSave({ key, strong });
	};
	form.addEventListener("change", update);
	update();
}

/**
 * Whether a Gambit can be performed on this Attack: a Dismount needs a mounted foe
 * among its targets (p10), and one who can be thrown (p44). With nobody targeted,
 * or none of them found, the Referee judges. The other duelist in a joust rides,
 * as both do, before they've rolled and been marked so, unless thrown already.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {string} key One of GAMBITS.
 * @returns {boolean}
 */
function offersGambit(attack, key) {
	if (key !== "dismount") return true;
	const foes = aimedFoes(attack);
	const duel = attack.duel ? duelOf(game.messages?.get(attack.duel)) : null;
	return !foes.length || foes.some((actor) => mountedNow(actor, duel) && !keepsSeat(actor.items?.contents ?? []));
}

/**
 * Deny comes before Gambits (p8), so before the first Gambit the attacker is
 * told who could still Deny, and asked whether to go ahead. A Deny that comes
 * anyway lets the Gambits be taken back (withdrawLocked).
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {Promise<boolean>}
 */
async function confirmBeforeDeny(attack) {
	if (attack.gambits.length) return true;
	const foes = aimedFoes(attack);
	const deniers = foes.filter((actor) => canDenyAttack(attack, actor)).map((actor) => actor.name);
	if (!deniers.length) return true;
	return confirmDialog({
		title: t("gambits.label"),
		icon: "fa-solid fa-chess-knight",
		message: [t("attack.denyFirst", { names: deniers.join(", ") }), t("attack.declareAnyway")]
	});
}

/**
 * Ask which Gambit to perform.
 * @param {object} options
 * @param {import("../rules/attack.js").AttackState} options.attack
 * @param {string} options.source   What pays for it, such as "d8 showing 5".
 * @param {boolean} options.strong  Offer the Strong Gambit choices.
 * @returns {Promise<{key: string, strong: string|null, saveIn: string, weapon?: object}|null>}
 */
async function chooseGambit({ attack, source, strong }) {
	if (!(await confirmBeforeDeny(attack))) return null;
	const virtue = (key) => t(`virtues.${key}.abbr`);
	const weapons = impairOptions(attack);
	// What a big Company's limits keep off this Attack, where the world has any (actions/big-companies.js).
	const { offered, note } = limitGambits(attack, GAMBITS.filter((key) => offersGambit(attack, key)), { foes: aimedFoes(attack), others: seenAttacks });
	const data = await inputDialog({
		title: t("gambits.label"),
		icon: "fa-solid fa-chess-knight",
		template: "gambit",
		context: {
			source,
			limits: note,
			gambits: offered.map((key) => ({ key, label: t(`gambits.${key}`) })),
			strong: strong ? STRONG_GAMBITS.map((key) => ({ key, label: t(`attack.strong.${key}`) })) : null,
			saves: SAVE_VIRTUES.map((key, index) => ({ key, label: t("attack.saveIn", { virtue: virtue(key) }), selected: index === 0 })),
			weapons: weapons.map(({ value, label }) => ({ value, label }))
		},
		ok: { label: t("attack.declare") },
		render: (_event, dialog) => watchGambitChoice(dialog)
	});
	if (!data || !GAMBITS.includes(data.gambit)) return null;
	const chosen = { key: data.gambit, strong: STRONG_GAMBITS.includes(data.strong) ? data.strong : null, saveIn: SAVE_VIRTUES.includes(data.saveIn) ? data.saveIn : SAVE_VIRTUES[0] };
	// Blank Impairs their whole next Attack, as every Impair did before one could name a weapon.
	const weapon = data.gambit === "impair" ? weapons.find(({ value }) => value === data.weapon)?.weapon : null;
	return weapon ? { ...chosen, weapon } : chosen;
}

/**
 * A Dismount adds a d6 to the dice (p10), so roll it as the Gambit is declared.
 * @param {string} key
 * @returns {Promise<number|null>}
 */
async function rollDismount(key) {
	if (key !== "dismount") return null;
	const roll = await new Roll(`1d${DISMOUNT_FACES}`).evaluate();
	return roll.total;
}

/**
 * The horse goes over, heard at the table (module/actions/attack-fx.js), once
 * the card has taken the Dismount.
 * @param {string} key
 */
function showDismount(key) {
	if (key === "dismount") playDismountFx();
}

/**
 * Take back the Gambit a die was spent on. Once it's Saved against, carried out, or a
 * Dismount whose d6 is rolled, only the Referee may, and is asked first, since what
 * was rolled is thrown away and what was done to a sheet stays done.
 * @param {ChatMessage} message
 * @param {import("../rules/attack.js").Gambit} gambit One spent from a die.
 * @returns {Promise<boolean>}
 */
async function withdrawGambit(message, gambit) {
	const { die } = gambit;
	const locked = withdrawLocked(gambit);
	if (locked) {
		if (!game.user.isGM) {
			warn(`attack.takeBackLocked.${locked}`);
			return false;
		}
		const confirmed = await confirmDialog({
			title: t("attack.takeBackAnyway.title"),
			icon: "fa-solid fa-rotate-left",
			message: [t(`attack.takeBackLocked.${locked}`), t("attack.takeBackAnyway.ask")]
		});
		if (!confirmed) return false;
	}
	const taken = await saveChange(message, { type: "withdraw", die, ...(locked ? { force: true } : {}) });
	// A Move taken back ends the stance it took up (p40).
	if (taken && gambit.key === "move") {
		const attack = attackOf(message);
		await endStanceFromMove(fromUuidSync((attack && dieMaker(attack, attack.dice?.[die])) ?? ""), { message: message.id, die });
	}
	return taken;
}

/**
 * @param {{faces: number, result: number, label?: string}} die
 * @returns {string} How a die reads among those to pick from.
 */
function dieChoice(die) {
	return t("attack.dieChoice", { faces: die.faces, result: die.result, label: dieLabel(die) });
}

/** Click a die of 4+ to spend it on a Gambit, or a spent one to take the Gambit back. */
async function onGambit(message, button) {
	const attack = attackOf(message);
	const die = Number(button.dataset.die);
	const spent = attack.gambits.find((gambit) => gambit.die === die);
	if (spent) return withdrawGambit(message, spent);
	if (!canFundGambit(attack, die)) return;

	const { faces, result } = attack.dice[die];
	const choice = await chooseGambit({
		attack,
		source: t("attack.dieSource", { faces, result }),
		strong: canFundStrongGambit(attack, die)
	});
	if (!choice) return;
	if (!(await saveChange(message, { type: "gambit", die, ...choice, bonus: await rollDismount(choice.key) }))) return;
	showDismount(choice.key);
	// A Gambit spent on Moving may put its maker in a stance (p40).
	if (choice.key === "move") await takeStanceOnMove(fromUuidSync(dieMaker(attack, attack.dice[die])), { message: message.id, die });
}

/**
 * An attacker performs a Gambit without a die, then makes a CLA Save or is
 * Fatigued (p10). The Save is kept on the card beside the Gambit. In a
 * joint Attack, any of those making it whom this user owns may Focus, each
 * once, unless their own share was Impaired (p8).
 */
async function onFocus(message) {
	const attack = attackOf(message);
	const owned = attackingActors(attack, { owned: true });
	if (!owned.length) return;
	const unimpaired = owned.filter((actor) => !attackerImpaired(attack, actor.uuid));
	if (!unimpaired.length) return warn("attack.impaired");
	const cards = attackCards(attack);
	const fresh = unimpaired.filter((actor) => !featUsedOnAttack(cards, "focus", actor.uuid));
	if (!fresh.length) {
		return warn("attack.featUsed", { name: unimpaired[0].name, feat: t("feats.focus.name") });
	}
	// The Fatigued, the Slain and the dying perform no Feat (p8, p10), so they're not asked for a Gambit first.
	const able = fresh.filter((actor) => !featRefusal(actor, "focus"));
	if (!able.length) return warn(...featRefusal(fresh[0], "focus"));
	const attacker = await chooseActor(able, { title: t("feats.focus.name"), message: t("attack.whoFocuses"), icon: "fa-solid fa-eye" });
	if (!attacker) return;

	// A Sceptre they wield may make the Gambit a Strong one, or have the Focus buy two (actions/sceptres.js).
	const sceptre = sceptreFeat(attacker, "focus");
	const strongFocus = sceptre.includes("strong");
	const ask = (standing, source) => chooseGambit({ attack: standing, source, strong: strongFocus || focusCanBeStrong(standing, attacker.uuid) });
	const buy = async (choice, save, more = {}) => saveChange(message, {
		type: "focus",
		...choice,
		actor: attacker.uuid,
		bonus: await rollDismount(choice.key),
		save: { by: attacker.name, total: save.roll.total, target: save.value, passed: save.passed },
		strongFocus,
		...more
	});
	const carryOut = async (choice) => {
		showDismount(choice.key);
		if (choice.key === "move") await takeStanceOnMove(attacker);
	};

	const choice = await ask(attack, t("attack.focusSource", { name: attacker.name }));
	if (!choice) return;
	// The CLA Save is rolled now, for the card to keep, but Fatigue follows only once the card takes the Focus.
	const save = await rollFeat(attacker, "focus");
	if (!save) return;
	if (!(await buy(choice, save))) return;
	await payFeat(attacker, save);
	await postFeat(attacker, "focus", save);
	await carryOut(choice);
	// The second Gambit of the same Focus: no Save of its own, and nothing more to pay.
	if (!sceptre.includes("two")) return;
	const now = attackOf(message);
	const second = now ? await ask(now, t("sceptres.secondGambit", { name: attacker.name })) : null;
	if (second && (await buy(second, save, { again: true }))) await carryOut(second);
}

/**
 * Who can make the VIG Save against a Gambit: the foes the Attack targeted,
 * or, when it targeted nobody, the actors of this user's selected Tokens.
 * Only somebody with Virtues can Save, so a ship or a wall cannot.
 * @param {import("../rules/attack.js").AttackState} attack
 * @returns {Actor[]}
 */
function saveCandidates(attack) {
	const targets = targetActors(attack);
	return answerers(targets.length ? targets : selectedActors(), attack);
}

/**
 * Whoever in a pool could answer an Attack: an actor this user owns, with
 * Virtues to roll with, who isn't one of those attacking. Each is offered once,
 * however many ways they were gathered.
 * @param {(Actor|null|undefined)[]} pool
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {(actor: Actor) => boolean} [also] A further test, such as knowing a Feat.
 * @returns {Actor[]}
 */
function answerers(pool, attack, also = () => true) {
	return ownedOnce(pool, (actor) => Boolean(actor.system?.virtues) && !isAttacker(attack, actor.uuid) && also(actor));
}

/**
 * @param {Actor[]} actors
 * @param {import("../rules/attack.js").Gambit} gambit
 * @returns {Promise<Actor|null>}
 */
function chooseSaver(actors, gambit) {
	const virtue = t(`virtues.${gambitSaveVirtue(gambit)}.abbr`);
	return chooseActor(actors, {
		title: t("attack.gambitSave", { virtue }),
		message: t("attack.whoSaves", { gambit: t(`gambits.names.${gambit.key}`), virtue })
	});
}

/**
 * The foe makes the VIG Save that ignores a Gambit (p10). The Save is rolled
 * and posted as any other, then recorded on the card, so a Dismount whose
 * Save passed stops adding its d6 to the Damage.
 */
async function onGambitSave(message, button) {
	const attack = attackOf(message);
	const index = Number(button.dataset.gambit);
	const gambit = attack.gambits[index];
	if (!gambit || gambit.save || !gambitAllowsSave(gambit)) return;

	const candidates = saveCandidates(attack);
	if (!candidates.length) return warn("attack.noSaver");
	const saver = await chooseSaver(candidates, gambit);
	if (!saver) return;

	const save = await rollSave(saver, gambitSaveVirtue(gambit));
	await saveChange(message, {
		type: "gambitSave",
		index,
		actor: saver.uuid,
		by: saver.name,
		total: save.roll.total,
		target: save.value,
		passed: save.passed
	});
}

/**
 * Whoever this user might Deny with: the actors of their selected Tokens, the
 * Attack's targets they own, then their own character. Only somebody who knows
 * the Feat and has Virtues to Save with belongs in the pool, so a GM's own
 * character, the GM Toolkit, never does.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {Actor[]} [foes] Its targets' actors, as targetActors has them.
 * @returns {{pool: Actor[], able: Actor[], refusal: string|null}} `able` are those the Attack still
 *   allows to Deny, where they stand (denyStanding); `refusal`, when nobody is, why, as a path below `bastionland.`
 */
function denyOptions(attack, foes = targetActors(attack)) {
	const pool = answerers([
		...selectedActors(),
		...foes,
		game.user.character
	], attack, (actor) => Boolean(actor.system.knowsFeat?.("deny")));
	// The targets' Tokens are read once, and only when somebody is let Deny wherever they stand.
	let targets = null;
	const inReach = (actor) => inDenyReach((targets ??= attack.targets.map((target) => fromUuidSync(target.uuid)).filter(Boolean)), actor);
	const standings = pool.map((actor) => denyStanding(attack, actor, { inReach }));
	const able = pool.filter((_actor, index) => !standings[index]);
	if (able.length) return { pool, able, refusal: null };
	if (!pool.length) return { pool, able, refusal: "attack.noDenier" };
	// Of those who know the Feat, whoever came nearest says why: out of reach, before not let at all.
	return { pool, able, refusal: standings.find((reason) => reason === "attack.denyOutOfReach") ?? standings[0] };
}

/**
 * Whether somebody stands where they could Deny (p10): a target of the Attack,
 * or an ally close enough to touch one, on that target's Scene, whichever Scene
 * this user is viewing. With nobody targeted, or no Token of theirs anywhere,
 * they're let be; a Token only on another Scene is out of reach.
 * @param {TokenDocument[]} targets The Attack's targets' Token documents.
 * @param {Actor} actor
 * @returns {boolean}
 */
function inDenyReach(targets, actor) {
	if (!targets.length) return true;
	if (targets.some((token) => token.actor === actor || token.actor?.uuid === actor.uuid)) return true;
	// Their Tokens on every Scene, as the core keeps them, without making an actor for every Token in the world.
	const theirs = actor.getDependentTokens?.({ linked: true }) ?? [];
	// Nowhere on any Scene, the map can't say, so the table judges.
	if (!theirs.length) return true;
	return targets.some((target) => {
		const scene = target.parent;
		const size = scene?.grid?.size ?? canvas?.grid?.size ?? 100;
		const box = { box: tokenDocBox(target, size), side: target.disposition };
		return theirs.some((token) => token.parent === scene && withinArmsReach({ box: tokenDocBox(token, size), side: token.disposition }, box, size));
	});
}

/**
 * Say before the click whether this user can Deny at all, since a Fatigued
 * Knight, or one who has already Denied this Attack, would be turned away (p10).
 * @param {HTMLElement} button
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {Actor[]} [foes] Its targets' actors, as targetActors has them.
 */
function refreshDeny(button, attack, foes) {
	const { pool, able, refusal } = denyOptions(attack, foes);
	// A player with nobody who knows the Feat isn't shown it; a Referee is, to be told to select whoever Denies.
	button.hidden = !pool.length && !game.user.isGM;
	button.disabled = !able.length;
	if (able.length) delete button.dataset.tooltip;
	else button.dataset.tooltip = t(refusal);
}

/**
 * The blow a die was, as a Sceptre's Deny weighs it: in a joint Attack, that of
 * whoever rolled it, who may not be the one who opened it. Their weapon is
 * looked for on them alone, since Tokens made from one Actor carry the same ids.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {number} index
 * @returns {{melee: boolean, attackerName: string|undefined, weapon: Item|null}}
 */
function blowOfDie(attack, index) {
	const die = attack.dice[index];
	const maker = dieMaker(attack, die);
	const item = die.item ? fromUuidSync(maker)?.items?.get(die.item) : null;
	return {
		melee: shareOf(attack, die).melee,
		attackerName: maker === attack.attacker ? attack.attackerName : attack.joined?.find((entry) => entry.actor === maker)?.name,
		weapon: item?.type === "weapon" ? item : null
	};
}

/** The target, or an ally close enough to touch, discards one die, paying with a SPI Save. */
async function onDeny(message) {
	const attack = attackOf(message);
	const { able: deniers, refusal } = denyOptions(attack);
	if (!deniers.length) return warn(refusal);

	const dice = attack.dice
		.map((die, index) => ({ index, label: dieChoice(die) }))
		.filter(({ index }) => !isDieSpent(attack, index));
	if (!dice.length) return;
	// A Dismount's d6 can count instead of any die, and can't be Denied, so offer the highest die left,
	// of those that can harm the card's target in a joint Attack (p11).
	const highest = damageAgainst(attack, cardTarget(attack)).die
		?? dice.reduce((best, entry) => (attack.dice[entry.index].result > attack.dice[best.index].result ? entry : best)).index;

	const data = await inputDialog({
		title: t("feats.deny.name"),
		icon: "fa-solid fa-shield-halved",
		template: "deny",
		context: {
			deniers: deniers.map((actor) => ({ uuid: actor.uuid, name: actor.name })),
			dice,
			highest
		},
		ok: { label: t("feats.deny.name") }
	});
	if (!data) return;

	const denier = deniers.find((actor) => actor.uuid === data.denier) ?? deniers[0];
	const die = Number(data.die);
	// Check the die before the SPI Save is rolled, so a bad choice costs nothing.
	if (!dice.some(({ index }) => index === die)) return;
	if (featUsedOnAttack(attackCards(attack), "deny", denier.uuid)) {
		return warn("attack.featUsed", { name: denier.name, feat: t("feats.deny.name") });
	}
	// Fatigue follows the SPI Save only once the card takes the Deny.
	const save = await rollFeat(denier, "deny");
	if (!save || !(await saveChange(message, { type: "deny", die, actor: denier.uuid, name: denier.name }))) return;
	await payFeat(denier, save, "deny");
	await postFeat(denier, "deny", save);
	// A Sceptre they wield may make more of it (actions/sceptres.js).
	await tellSceptreDeny(denier, blowOfDie(attack, die));
}

/**
 * What is still to be had on an Attack before its Damage lands: dice of 4+ unspent,
 * said to those who could spend them, a Deny somebody could still make, and Gambits whose Save hasn't been rolled,
 * which can't be once the Damage is applied (p10). The die dealing the Damage may
 * be spent too, but isn't one left over, so it isn't counted.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {Actor[]} actors Who the Damage would land on.
 * @returns {string[]} One line each.
 */
function stillToBeHad(attack, actors) {
	const lines = [];
	const dealing = damageAgainst(attack, cardTarget(attack)).die;
	// Dice are the attacker's to spend: whoever only takes the blow has nothing to do about them, so isn't asked.
	const unspent = ownsAnAttacker(attack) ? attack.dice.filter((_die, index) => index !== dealing && canFundGambit(attack, index)).length : 0;
	if (unspent) lines.push(plural("attack.unspentGambits", unspent));
	const deniers = actors.filter((actor) => canDenyAttack(attack, actor)).map((actor) => actor.name);
	if (deniers.length) lines.push(t("attack.deniableDice", { names: deniers.join(", ") }));
	const unsaved = attack.gambits.filter((gambit) => gambitAllowsSave(gambit) && !gambit.save).length;
	if (unsaved) lines.push(plural("attack.unsavedGambits", unsaved));
	return lines;
}

/**
 * Gambits are declared, Deny used and Saves rolled before the Damage lands, and
 * applying it settles the card for good, so whatever is still to be had is said
 * first. A duel's two Attacks are asked about together, each named.
 * @param {{attack: import("../rules/attack.js").AttackState, actors: Actor[]}[]} blows
 * @returns {Promise<boolean>}
 */
export async function confirmApply(blows) {
	const lines = blows.flatMap(({ attack, actors }) => {
		const each = stillToBeHad(attack, actors);
		return blows.length > 1 ? each.map((line) => t("attack.stillWhose", { name: attack.attackerName ?? "", line })) : each;
	});
	if (!lines.length) return true;
	return confirmDialog({
		title: t("attack.apply"),
		icon: "fa-solid fa-heart-crack",
		message: [...lines, t("attack.applyAnyway")]
	});
}

/** Cards whose Damage this client is applying now. */
const applying = oncePerKey();

/**
 * Take the Damage on each waiting target this user owns, rolling a Scar with the
 * die that caused it. The targets other users own stay waiting for them, and
 * those whose Tokens were deleted are closed out.
 */
async function onApply(message, _button, event) {
	// A second click while the first is still applying would land the blow twice.
	await applying(message.id, () => applyFrom(message, event));
}

/**
 * Apply an Attack card's Damage to those it waits on that this user owns.
 * @param {ChatMessage} message
 * @param {Event} [event]
 */
async function applyFrom(message, event) {
	const attack = attackOf(message);
	// A card at nobody lands once, on whoever its first reader targets.
	if (!attack.targets.length && attack.appliedTo.length) return warn("attack.alreadyApplied");
	// Nobody could mark the card, so it would stay to be applied again.
	if (!message.isOwner && !game.users.activeGM) return warn("attack.needsGM");
	// Tokens deleted before the Damage reached them are dealt with, so the card can settle.
	const gone = unappliedTargets(attack).filter(({ uuid }) => !fromUuidSync(uuid)).map(({ uuid }) => uuid);
	const waiting = waitingTargets(attack);
	if (!waiting.length) {
		if (gone.length) await saveChange(message, { type: "applied", names: [], tokens: gone });
		return warn(attack.targets.length ? "attack.targetsGone" : "attack.noTarget");
	}
	const owned = waiting.filter(({ actor }) => actor.isOwner);
	if (!owned.length) return warn("attack.cantApply");
	if (!(await confirmApply([{ attack, actors: waiting.map(({ actor }) => actor) }]))) return;

	const names = [];
	const tokens = [];
	const actors = [];
	let skipped = 0;
	for (const { actor, token } of owned) {
		// Somebody else may have applied it while the window stood open, or while the last target took theirs.
		const now = attackOf(message);
		if (!stillWaiting(now, token)) {
			skipped += 1;
			continue;
		}
		// Taken as the card has it unless something wants judging; Shift opens the Damage window regardless.
		if (!(await takeAttack(actor, now, { except: [message.id], quick: !event?.shiftKey }))) continue;
		names.push(actor.name);
		actors.push(actor.uuid);
		if (token) tokens.push(token);
	}
	if (names.length) await saveChange(message, { type: "applied", names, tokens: [...tokens, ...gone], actors });
	else if (skipped === owned.length) warn("attack.alreadyApplied");
}

/**
 * Whether the card, as it stands now, still waits on a target: the Token
 * named, or for a card at nobody, whoever its reader targets.
 * @param {import("../rules/attack.js").AttackState|null} attack
 * @param {string|null} token The target's Token UUID, null on a card at nobody.
 * @returns {boolean}
 */
function stillWaiting(attack, token) {
	if (!attack) return false;
	if (!token) return !attack.appliedTo.length;
	return unappliedTargets(attack).some(({ uuid }) => uuid === token);
}

/**
 * Clear the mark a landed Gambit holds over somebody, from their own sheet.
 * The card keeps it, so the Gambit still reads as having landed.
 * @param {Actor} actor    Whoever is marked.
 * @param {string} messageId
 * @param {number} index   Which of the card's Gambits.
 * @returns {Promise<boolean>}
 */
export async function dismissGambitMark(actor, messageId, index) {
	const message = game.messages.get(messageId);
	if (message?.flags?.[SYSTEM_ID]?.[FEAT_MARK_FLAG]) return clearFeatMark(actor, message);
	if (!attackOf(message)) return false;
	return saveChange(message, { type: "dismissMark", index, actor: actor.uuid });
}

/**
 * What a Strong Gambit's Greater effect could do to the foes it was aimed at
 * (p10), on those this user can change: disarm, take off a helm, or break
 * something wooden.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {import("../rules/attack.js").Gambit} gambit The Strong Gambit taken for it.
 * @returns {({actor: Actor} & import("../rules/armour.js").GreaterEffect)[]}
 */
function greaterOptions(attack, gambit) {
	const cuts = cutsFor(attack, gambit, { severs: paysWithSevering, bladed: isBladedName });
	return targetActors(attack)
		.filter((actor) => actor.isOwner)
		.flatMap((actor) => {
			const items = actor.items.map(({ id, name, type, system }) => ({ id, name, type, system }));
			const severed = severEffects({ ...cuts, guard: actor.system.guard?.value ?? null });
			return [
				...greaterEffects(items, singleArmour(actor)).map((effect) => ({ actor, ...effect })),
				...severed.map((effect) => ({ actor, effect, name: "", id: null }))
			];
		});
}

/**
 * @param {string} uuid Whoever paid for a Gambit.
 * @returns {boolean} Whether they have an Ability that lets a Greater effect sever (p114).
 */
function paysWithSevering(uuid) {
	const actor = fromUuidSync(uuid);
	return Boolean(actor?.items && abilitiesWith(actor.items.contents, "severs").length);
}

/** What each Greater effect reads as once done, under `attack.greater.` */
const GREATER_DONE = Object.freeze({ disarm: "disarmed", unhelm: "unhelmed", break: "broke" });

/**
 * Carry a Greater effect out on the foe's sheet, as greaterEffectUpdate says
 * it's written, and say what it did for the card.
 * @param {{actor: Actor} & import("../rules/armour.js").GreaterEffect} option
 * @returns {{text: string, carryOut: () => Promise<unknown>}} What happens, for the card, and doing it.
 */
function greaterOutcome({ actor, effect, name, id }) {
	if (effect === "limb") return { text: t("attack.greater.limbDone", { name: actor.name }), carryOut: async () => {} };
	if (effect === "head") {
		return {
			text: t("attack.greater.headDone", { name: actor.name }),
			carryOut: async () => {
				// Their GD as it stands when it's done, which may have changed since the card was marked.
				if (!greaterEffectUpdate(effect, { guard: actor.system.guard?.value ?? null }).slay) return warn("attack.greater.headGuarded", { name: actor.name });
				return slay(actor);
			}
		};
	}
	const write = greaterEffectUpdate(effect, { id, armour: actor.system.armour, armourNote: actor.system.armourNote });
	const said = [t(`attack.greater.${GREATER_DONE[effect]}`, { name: actor.name, item: name })];
	if (write.item) {
		if (effect !== "break") said.push(t(effect === "disarm" ? "attack.greater.pickUp" : "attack.greater.putOn"));
		return { text: said.join(" "), carryOut: () => actor.items.get(write.item)?.update(write.update, causedBy("gambit")) };
	}
	said.push(t("attack.greater.armour", { from: write.from, to: write.to }), t("attack.greater.npcBack"));
	return { text: said.join(" "), carryOut: () => actor.update(write.actor) };
}

/**
 * Carry out a Strong Gambit's Greater effect (p10) on a foe this user owns,
 * and keep what it did on the card, so it's done once.
 */
async function onGreater(message, button) {
	const attack = attackOf(message);
	const index = Number(button.dataset.gambit);
	const gambit = attack.gambits[index];
	if (!gambit || gambit.strong !== "greater" || gambit.greater) return;

	const options = greaterOptions(attack, gambit);
	// Anything else it does, as an Ability may say (p114), is said at the table, and marked done by the attacker or the foe.
	const mayMark = game.user.isGM || ownsAnAttacker(attack) || targetActors(attack).some((actor) => actor.isOwner);
	if (!options.length && !mayMark) return warn("attack.greater.nothing");
	const listed = options.map((option, at) => ({ id: String(at), name: `${option.actor.name}: ${t(`attack.greater.${option.effect}`, { item: option.name })}`, option }));
	const data = await inputDialog({
		title: t("attack.greater.title"),
		icon: "fa-solid fa-hand-fist",
		template: "greater",
		context: { effects: listed.map(({ id, name }) => ({ id, name })) },
		ok: { label: t("attack.greater.ok"), icon: "fa-solid fa-hand-fist" }
	});
	if (!data) return;
	const picked = pickedFrom(listed, data.effect);
	if (picked === PICK_BLANK) {
		// What it does is said at the table; the card only marks the effect as done.
		// On a card rolled with no targets, the GM is told which foe of theirs it lands on.
		const foe = attack.targets.length ? null : targetActors(attack).find((actor) => actor.isOwner);
		await saveChange(message, { type: "greater", index, text: t("attack.greater.otherDone"), other: true, ...(foe ? { actor: foe.uuid } : {}) });
		return;
	}
	if (!picked) return;
	// Recorded first, so a card that can't be marked done leaves the foe as they were.
	const { text, carryOut } = greaterOutcome(picked.option);
	if (await saveChange(message, { type: "greater", index, text, actor: picked.option.actor.uuid })) await carryOut();
}

/**
 * Who this user could add to an Attack card (p8): the actors of their selected
 * Tokens and, for a player, their own character and every Knight they own. A
 * GM owns everybody, so only their selected Tokens are offered. Nobody already
 * rolling in it, or struck by it, joins it.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {Actor[]} [foes] Its targets' actors, as targetActors has them.
 * @returns {Actor[]}
 */
function joinCandidates(attack, foes = targetActors(attack)) {
	return joinersFor(attackersOf(attack), foes);
}

/**
 * Who this user could add to an Attack, as joinCandidates says: an Attack card,
 * or a Pack card still gathering its dice (p56).
 * @param {string[]} attackers UUIDs of those already in it.
 * @param {Actor[]} struck Those it's aimed at.
 * @returns {Actor[]}
 */
export function joinersFor(attackers, struck) {
	const aimed = new Set(struck.map((actor) => actor.uuid));
	const pool = [
		...selectedActors(),
		...(game.user.isGM ? [] : [game.user.character, ...worldKnights()])
	];
	return ownedAttackers(pool).filter((actor) => !attackers.includes(actor.uuid) && !aimed.has(actor.uuid));
}

/**
 * Show Join this Attack to a player only while they have somebody to join it
 * with. A GM may join anybody, once their Token is selected, so it stays for them.
 * @param {HTMLElement} button
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {Actor[]} [foes] Its targets' actors, as targetActors has them.
 */
function refreshJoin(button, attack, foes) {
	button.hidden = !canJoin(attack) || (!game.user.isGM && !joinCandidates(attack, foes).length);
}

/**
 * Show Focus only where somebody making the Attack knows it: one of this user's
 * own, or for somebody only watching, anybody.
 * @param {HTMLElement} button
 * @param {import("../rules/attack.js").AttackState} attack
 */
function refreshFocus(button, attack) {
	button.hidden = !offersFocus(attack);
}

/**
 * Another combatant rolls into this Attack, since everybody attacking the same
 * target rolls at the same time (p8): their own Attack dialog, aimed at the
 * card's targets, and their dice pooled on the card. Once a Deny, Gambit or
 * Focus is declared the roll is over, so it's too late to join.
 */
async function onJoin(message) {
	const attack = attackOf(message);
	if (!canJoin(attack)) return warn("attack.joinClosed");
	const candidates = joinCandidates(attack);
	if (!candidates.length) return warn("attack.noJoiner");
	const joiner = await chooseActor(candidates, { title: t("attack.join"), message: t("attack.whoJoins"), icon: "fa-solid fa-user-plus" });
	if (!joiner) return;
	const joined = await joinAttack(joiner, attack);
	if (!joined) return;
	// Somebody may have declared a Deny or Gambit while the dialog stood open.
	if (!canJoin(attackOf(message))) return warn("attack.joinClosed");
	// Their Smite is paid for, and anything thrown used up, only once the card takes them.
	if (await saveChange(message, joined.change)) await joined.settle(message);
}

/**
 * Spend one of an Ability's uses, where it has a limit and this user may.
 * @param {Item} item
 */
async function spendAttackUse(item) {
	if (item.isOwner) await spendUse(item, causedBy("attack"));
}

/**
 * One of those making a joint Attack rolls its whole pool again, as an Ability
 * carried into a group Attack lets them do once (p62). Only before anything is
 * spent or declared on the dice, since all of that would be on dice now gone.
 */
async function onReroll(message) {
	const attack = attackOf(message);
	if (!canReroll(attack)) return warn("attack.reroll.closed");
	const able = poolRerollers(attack, { owned: true });
	if (!able.length) return warn("attack.reroll.none");
	const actor = await chooseActor(able.map((entry) => entry.actor), { title: t("attack.reroll.button"), message: t("attack.reroll.who"), icon: "fa-solid fa-rotate" });
	const { item } = able.find((entry) => entry.actor === actor) ?? {};
	if (!item) return;
	const roll = await rollDicePool(attack.dice);
	const change = { type: "reroll", results: roll.dice.map((die) => die.total), by: actor.name, actor: actor.uuid, rolls: [roll.toJSON()] };
	if (!(await saveChange(message, change))) return;
	showRolls([roll], message);
	await spendAttackUse(item);
}

/**
 * Turn a die showing the number a Knight's rune is etched for to another of
 * its faces, spending one of the rune's turns (p100). Any die on the card,
 * whoever rolled it, until the Damage lands.
 */
async function onSigil(message) {
	const attack = attackOf(message);
	const holders = sigilHolders(attack, { owned: true });
	if (!holders.length) return warn("attack.sigil.none");
	const actor = await chooseActor([...new Set(holders.map((holder) => holder.actor))], { title: t("attack.sigil.button"), message: t("attack.sigil.who"), icon: "fa-solid fa-star" });
	const holder = holders.find((each) => each.actor === actor);
	if (!holder) return;
	const dice = diceShowing(attack, holder.number).map((index) => {
		const die = attack.dice[index];
		return { index, faces: die.faces, result: die.result, label: dieChoice(die) };
	});
	const turn = await askRuneTurn({
		title: t("attack.sigil.button"),
		hint: t("attack.sigil.turnHint", { name: actor.name, number: holder.number, left: holder.item.system.quantity.value }),
		dice,
		value: Math.max(...dice.map(({ faces }) => faces))
	});
	if (!turn) return;
	const change = { type: "sigil", die: turn.index, from: attack.dice[turn.index].result, value: turn.value, by: actor.name, actor: actor.uuid };
	if (await saveChange(message, change)) await spendAttackUse(holder.item);
}

const HANDLERS = Object.freeze({ gambit: onGambit, "gambit-save": onGambitSave, focus: onFocus, deny: onDeny, apply: onApply, greater: onGreater, join: onJoin, reroll: onReroll, sigil: onSigil });

/**
 * Wire up an Attack card's buttons as it renders in the chat log or a popout.
 * Gambits and Focus belong to whoever rolled the Attack, or rolled into it, and
 * Focus shows only where one of them knows it. Anyone may try to Deny, Join shows for those with somebody to join it with,
 * and Apply Damage shows for those who own a target.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateAttackCard(message, html) {
	const attack = attackOf(message);
	const card = html.querySelector(".bastionland-card--attack");
	if (!attack || !card) return;

	let denyButton = null;
	let joinButton = null;
	let focusButton = null;
	const ownsAttacker = ownsAnAttacker(attack);
	const attacking = message.isOwner || ownsAttacker;
	// Read once, for whichever of the Apply and the Greater button comes first.
	let ownsTarget = null;
	for (const button of card.querySelectorAll("[data-attack-action]")) {
		const { attackAction } = button.dataset;
		// A Gambit past taking back is the Referee's alone, who is asked before it goes.
		const refereesOnly = attackAction === "gambit" && "refereeTakeBack" in button.dataset;
		if (refereesOnly ? !game.user.isGM : ["gambit", "focus"].includes(attackAction) && !attacking) button.disabled = true;
		if (attackAction === "deny") denyButton = button;
		if (attackAction === "join") joinButton = button;
		if (attackAction === "focus") focusButton = button;
		if (attackAction === "apply" || attackAction === "greater") {
			// Those making the Attack may write in some other Greater effect too, as onGreater offers them.
			ownsTarget ??= targetActors(attack).some((actor) => actor.isOwner);
			const theirs = ownsTarget || (attackAction === "greater" && ownsAttacker);
			button.hidden = attack.targets.length > 0 && !theirs;
		}
		// Shown to whoever owns the Knight whose Ability or rune it is.
		if (attackAction === "reroll") button.hidden = !hasPoolReroller(attack, { owned: true });
		if (attackAction === "sigil") button.hidden = !hasSigilHolder(attack, { owned: true });
	}
	if (denyButton || joinButton || focusButton) {
		const refresh = () => {
			// Who the card is aimed at, read afresh each time, as a card at nobody lands on whoever is targeted now.
			const foes = targetActors(attack);
			if (denyButton) refreshDeny(denyButton, attack, foes);
			if (joinButton) refreshJoin(joinButton, attack, foes);
			if (focusButton) refreshFocus(focusButton, attack);
		};
		refresh();
		// Which Tokens are selected, who is Fatigued, and what they wield all change after the
		// card is drawn, so the buttons are weighed again as the pointer reaches the card.
		card.addEventListener("pointerenter", refresh);
	}

	onCardClick(card, "[data-attack-action]", (button, event) => HANDLERS[button.dataset.attackAction]?.(message, button, event));
}

/** Called during init. */
export function registerAttackCards() {
	registerQuery(CHANGE_QUERY, onChangeQuery);
	Hooks.on("renderChatMessageHTML", activateAttackCard);
	Hooks.on("updateChatMessage", (message, changes) => (changes.flags?.[SYSTEM_ID]?.[ATTACK_FLAG] ? shareExert(message) : null));
}
