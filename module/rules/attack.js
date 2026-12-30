/**
 * Attack dice (Attacks p8, Gambits p10). Pure so the dice arithmetic can be
 * tested without Foundry.
 */

import { GAMBITS, WEAKNESS_DICE } from "../config.js";
import { MARK_GAMBITS, dieMaker } from "./gambit-marks.js";
import { harmsStructure } from "./structures.js";

/** Die sizes offered for shields, bonuses and Scars. */
export const DIE_SIZES = Object.freeze([4, 6, 8, 10, 12]);

/** Dice showing this or higher may be discarded to perform a Gambit. */
export const GAMBIT_MINIMUM = 4;

/** A melee die showing this or higher performs a Strong Gambit. */
export const STRONG_GAMBIT_MINIMUM = 8;

/** Being dismounted causes d6 Damage, added to the dice when it happens in combat (p10). */
export const DISMOUNT_FACES = 6;

/**
 * Whether an Attack card's Dismount Gambit landed: declared, not taken back,
 * and not ignored with a passed Save.
 * @param {{gambits: {key: string, dismissed?: boolean, save?: {passed: boolean}|null}[]}} attack
 * @returns {boolean}
 */
export const dismountLanded = (attack) => attack.gambits.some((gambit) => gambit.key === "dismount" && !gambit.dismissed && !gambit.save?.passed);

/** Gambits the target gets no VIG Save to ignore. */
export const UNSAVED_GAMBITS = Object.freeze(["bolster", "move"]);

/**
 * The Virtues a foe may Save in against a Gambit: VIG as the book has it
 * (p10), or another where the Referee rules so, as a Clarity Save to dodge a
 * stab at the eye (p187).
 */
export const SAVE_VIRTUES = Object.freeze(["vig", "cla", "spi"]);

/** A Strong Gambit adds one of these: No Save for the target, or a Greater effect. */
export const STRONG_GAMBITS = Object.freeze(["noSave", "greater"]);

/**
 * A specialist weapon's extra die, gained in one situation. The book's rule
 * gives +d8 or +d10 (Specialist Weapons, p12), but some Knights' own weapons
 * carry +d6, such as an axe "+d6 when mounted", or a hidden blade's +2d10.
 */
export const SPECIALIST_DICE = Object.freeze(["d6", "d8", "d10", "2d10"]);

/**
 * @param {{specialist?: {die: string}}} weapon An item's system data.
 * @returns {string|null} Its specialist die, such as "d10", or null for an ordinary weapon.
 */
export const specialistDie = (weapon) => (SPECIALIST_DICE.includes(weapon?.specialist?.die) ? weapon.specialist.die : null);

/** Guards against a typo such as "99d6" flooding the chat card. */
const MAX_DICE_PER_TERM = 10;

const DICE_TERM = /^(\d*)d(\d+)$/i;

/** Dice may be joined however they come to hand: "d6+d12", "d6, d12", "d6 d12". */
const DICE_SEPARATOR = /[+,;]|\s+/;

/**
 * Turn damage notation typed on an item into one entry per die, so "2d6"
 * becomes [6, 6] and "d8" becomes [8]. Unreadable terms are skipped rather
 * than thrown, because the notation is free text.
 * @param {string} notation e.g. "d8", "2d10", "d6+d4", "d6, d12"
 * @returns {number[]} Die sizes.
 */
export function parseDice(notation) {
	const faces = [];
	for (const term of String(notation ?? "").split(DICE_SEPARATOR)) {
		const match = term.trim().match(DICE_TERM);
		if (!match) continue;
		const count = Math.min(match[1] === "" ? 1 : Number(match[1]), MAX_DICE_PER_TERM);
		const size = Number(match[2]);
		if (!count || !size) continue;
		for (let i = 0; i < count; i++) faces.push(size);
	}
	return faces;
}

/**
 * @param {{damage?: string, alternate?: {damage?: string}}} system A weapon's, shield's or other item's system data.
 * @returns {boolean} Whether it has Attack dice, fought either way.
 */
export const hasAttackDice = ({ damage, alternate }) => Boolean(parseDice(damage).length || parseDice(alternate?.damage).length);

/**
 * The terms of typed dice that parseDice skips, such as "8", "+2" or "barrel".
 * @param {string} notation e.g. "d8", "d6, d12", "d8+2"
 * @returns {string[]} Each term no die is read from, in the order typed.
 */
export function unreadDiceTerms(notation) {
	return String(notation ?? "").split(DICE_SEPARATOR).map((term) => term.trim()).filter((term) => term && !parseDice(term).length);
}

/**
 * Read what was typed for an improvised weapon (p194): its dice, and the words
 * around them as its name, so "barrel d8" and "d8 barrel" are a Barrel's d8.
 * A term with no letter that isn't a die, such as the "8" of "d 8" or a "+2",
 * is a slip rather than a name, and so is a die half typed or of no size, such
 * as the "d" of "d 8", a "2d" or a "d0".
 * @param {string} text What was typed.
 * @returns {{dice: number[], name: string, unread: string[]}} The die sizes, the
 *   name with its first letter raised ("" for none), and each term that's neither.
 */
export function readImprovised(text) {
	const dice = [];
	const words = [];
	const unread = [];
	for (const term of String(text ?? "").split(DICE_SEPARATOR).map((each) => each.trim()).filter(Boolean)) {
		const faces = parseDice(term);
		if (faces.length) dice.push(...faces);
		// A die half typed, as the "d" of "d 8" or a "2d", is no name.
		else if (/\p{L}/u.test(term) && !/^\d*d\d*$/i.test(term)) words.push(term);
		else unread.push(term);
	}
	const name = words.join(" ");
	return { dice, name: name && name[0].toLocaleUpperCase() + name.slice(1), unread };
}

/**
 * Dice joined into one die as big as their faces together, as an Ability may
 * let its Knight do before an Attack with allies: a d4 and a d8 make a d12
 * (p56). Nothing joins past a d12.
 * @param {{faces: number, label: string}[]} dice What would be rolled.
 * @param {number[]} groups The group each die joins, by index; 0 or anything
 *   missing leaves it alone. A group of one is that die alone.
 * @returns {{dice: {faces: number, label: string, joined?: number[], members?: object[]}[], over: number[]}} The dice to
 *   roll, the joined ones after those left alone, each carrying the faces it was made of and the
 *   dice themselves. `over` lists the groups that came to more than a d12, or to no die there is,
 *   which join nothing.
 */
export function combineDice(dice, groups = []) {
	const byGroup = new Map();
	const alone = [];
	dice.forEach((die, index) => {
		const group = Number(groups[index]) || 0;
		if (group <= 0) alone.push(die);
		else byGroup.set(group, [...(byGroup.get(group) ?? []), die]);
	});
	const joined = [];
	const over = [];
	for (const [group, members] of [...byGroup].sort((a, b) => a[0] - b[0])) {
		if (members.length === 1) {
			alone.push(members[0]);
			continue;
		}
		const faces = members.reduce((sum, die) => sum + die.faces, 0);
		if (!DIE_SIZES.includes(faces)) {
			over.push(group);
			alone.push(...members);
			continue;
		}
		joined.push({ faces, label: members.map((die) => `d${die.faces}`).join("+"), joined: members.map((die) => die.faces), members });
	}
	return { dice: [...alone, ...joined], over };
}

/**
 * Why a chosen weapon sits out an Attack: Slow after moving (p12), purely ranged when engaged in
 * melee (p10), or a shield a foe's Trap Gambit holds (p10).
 */
export const SET_ASIDE_REASONS = Object.freeze(["slow", "ranged", "trapped"]);

/** A Knight has two hands, and every weapon or shield fills at least one (p12). */
export const HANDS = 2;

/**
 * How many hands a wielding check allows: two where they count, none of a limit where they don't.
 * @param {boolean|number} hands True for two, false for no limit, or how many are left.
 * @returns {number|null} Null for no limit.
 */
export function handCount(hands) {
	if (hands === true) return HANDS;
	if (hands === false || hands === null || hands === undefined) return null;
	return Math.max(0, Math.min(HANDS, Math.trunc(Number(hands)) || 0));
}

/** Qualities a weapon's other way to fight can have, as its main one can. */
export const ALTERNATE_QUALITIES = Object.freeze(["hefty", "long", "slow", "ranged", "blast"]);

/** Every tick box of a weapon's other way to fight: its qualities, and wielded as a pair, which fills both hands. */
export const ALTERNATE_FLAGS = Object.freeze([...ALTERNATE_QUALITIES, "pair"]);

/**
 * Why an Attack can't be made as chosen: Exhausted after moving (p9), charging
 * a spearwall (p10), more than two hands can hold (p12), more than an arm
 * lost to a Mutilation leaves to hold (p9), every weapon chosen sitting out, Smite with nothing to strike in melee (p10), several targeted
 * when only a Blast strikes more than one (p8), or Smite's d12 at a swarm that
 * Impairs the blow (p61).
 */
export const ATTACK_REFUSALS = Object.freeze(["exhausted", "spearwall", "twoWays", "hefty", "long", "hands", "armLost", "allSetAside", "smiteRanged", "severalTargets", "smiteSwarm"]);

/**
 * @typedef {object} WieldedItem A weapon or shield chosen for an Attack.
 * @property {boolean} [hefty]
 * @property {boolean} [long]
 * @property {boolean} [slow]         Slow weapons are also Long.
 * @property {boolean} [ranged]
 * @property {boolean} [heftyMounted] Counts as Hefty rather than Long when mounted, as a lance does (p12).
 * @property {boolean} [noHand]       Fills no hand, as a bite or a shockwave doesn't.
 * @property {boolean} [pair]         Wielded as a pair, so it fills both hands.
 * @property {boolean} [shield]       A shield, which a foe's Trap Gambit can hold.
 * @property {string} [of]            The weapon it is one way of fighting with, for a weapon fought two ways,
 *                                    or the attacks printed with "or" between them that it is one of.
 */

/**
 * How an item is held right now. A lance is couched under one arm on horseback,
 * and a greatlance that is Slow on foot is Hefty, and no longer Slow, mounted.
 * @param {WieldedItem} item
 * @param {boolean} mounted
 * @returns {{hefty: boolean, long: boolean, slow: boolean}} `long` includes Slow.
 */
export function heldAs(item, mounted = false) {
	if (mounted && item.heftyMounted) return { hefty: true, long: false, slow: false };
	return { hefty: Boolean(item.hefty), long: Boolean(item.long || item.slow), slow: Boolean(item.slow) };
}

/**
 * Whether an Attack is a Blast, however it comes: an Ability's grant, Smite
 * spent on one, a Warband's at individuals, or a Blast weapon (p8, p10, p11).
 * @param {object} sources
 * @param {boolean} [sources.granted]            An Ability declared for it grants a Blast.
 * @param {string|null} [sources.smite]          How Smite is spent, "blast" for a Blast.
 * @param {boolean} [sources.againstIndividuals] A Warband's Attack at individuals.
 * @param {{blast?: boolean}[]} [sources.weapons] The weapons it's made with.
 * @returns {boolean}
 */
export const isBlastAttack = ({ granted = false, smite = null, againstIndividuals = false, weapons = [] } = {}) =>
	Boolean(granted) || smite === "blast" || Boolean(againstIndividuals) || weapons.some((weapon) => weapon.blast);

/**
 * Check the weapons and shields chosen for an Attack against the situation
 * (Wielding Weapons p12, Ranged Combat p10, Shieldwalls & Spearwalls p10, Exhausted p9).
 * @param {WieldedItem[]} items
 * @param {object} [situation]
 * @param {boolean} [situation.moved]     Moved this turn.
 * @param {boolean} [situation.engaged]   Began the turn engaged in melee.
 * @param {boolean} [situation.confined]  Fighting in a confined environment.
 * @param {boolean} [situation.exhausted] At VIG 0.
 * @param {boolean} [situation.mounted]   On a steed, so a lance counts as Hefty.
 * @param {boolean} [situation.spearwall] Charged a spearwall this turn.
 * @param {boolean|number} [situation.hands] Hold the items to what two hands can wield, as for a Knight,
 *                                        or to fewer where an arm is lost (p9). Stat blocks list a
 *                                        creature's attacks without saying how it holds them.
 * @param {boolean} [situation.trapped]   A foe's Trap Gambit holds their shield (p10).
 * @param {boolean} [situation.smite]     Smite is declared, which only a melee Attack can use.
 * @param {boolean} [situation.several]   More than one Token is targeted, which only a Blast strikes (p8).
 * @param {boolean} [situation.blast]     The Attack is a Blast however else it came to be: Smite, an
 *                                        Ability, or a Warband's at individuals. A Blast weapon chosen is one too.
 * @param {boolean} [situation.smiteSwarm] Smite's d12 is declared at swarms alone, which Impair a blow that's no Blast (p61).
 * @returns {{refusal: string|null, usable: number[], setAside: {index: number, reason: string}[], impaired: boolean}}
 *   `usable` and `setAside` are indexes into `items`. `impaired` is a Long weapon used in a confined space.
 */
export function checkWielding(items, { moved = false, engaged = false, confined = false, exhausted = false, mounted = false, spearwall = false, hands = false, trapped = false, smite = false, several = false, blast = false, smiteSwarm = false } = {}) {
	const usable = [];
	const setAside = [];
	const limit = handCount(hands);
	items.forEach((item, index) => {
		if (trapped && item.shield) setAside.push({ index, reason: "trapped" });
		else if (heldAs(item, mounted).slow && moved) setAside.push({ index, reason: "slow" });
		else if (item.ranged && engaged) setAside.push({ index, reason: "ranged" });
		else usable.push(index);
	});

	const isLong = (item) => heldAs(item, mounted).long;
	// A bite or a shockwave fills no hand, so only the rest are weighed against two. A pair fills both.
	const held = items.filter((item) => !item.noHand);
	const handsFilled = held.reduce((count, item) => count + (item.pair ? HANDS : 1), 0);
	let refusal = null;
	if (exhausted && moved) refusal = "exhausted";
	// Charging a spearwall leaves no Attack that turn.
	else if (spearwall) refusal = "spearwall";
	// A weapon fought two ways, such as a spear that can be thrown, is fought one way at a time.
	else if (items.some((item, index) => item.of && items.findIndex((other) => other.of === item.of) !== index)) refusal = "twoWays";
	else if (limit !== null && held.filter((item) => heldAs(item, mounted).hefty).length > 1) refusal = "hefty";
	else if (limit !== null && handsFilled > 1 && held.some(isLong)) refusal = "long";
	// An arm lost to a Mutilation leaves fewer hands, and a Long weapon needs both (p9, p12).
	else if (limit !== null && limit < HANDS && (handsFilled > limit || held.some(isLong))) refusal = "armLost";
	// Anything else still takes a hand each, and there are only two.
	else if (limit !== null && handsFilled > HANDS) refusal = "hands";
	// Weapons chosen and all of them sitting out leave nothing to Attack with,
	// which is not the same as fighting unarmed.
	else if (items.length && !usable.length) refusal = "allSetAside";
	// Smite is used before rolling a melee Attack.
	else if (smite && usable.length && usable.every((index) => items[index].ranged)) refusal = "smiteRanged";
	else {
		const isBlast = blast || usable.some((index) => items[index].blast);
		// Only a Blast strikes everybody in its area (p8); any other Attack is at one target.
		if (several && !isBlast) refusal = "severalTargets";
		// Smite's d12 at a swarm would be lost to its Impair, which only a Blast escapes (p61).
		else if (smiteSwarm && !isBlast) refusal = "smiteSwarm";
	}

	return { refusal, usable, setAside, impaired: confined && usable.some((index) => isLong(items[index])) };
}

/** A shield's name, as "kite shield", "redshield" or "bronze buckler". */
const SHIELD_NAME = /shield|buckler/i;

/**
 * Whether an item is a shield, which a foe's Trap Gambit can hold (p10): worn
 * as one, or a stat block's weapon named for one.
 * @param {{name?: string, type?: string, system?: object}} item
 * @returns {boolean}
 */
export function isShieldItem({ name = "", type = "", system = {} } = {}) {
	if (type === "armour") return system?.kind === "shield";
	return type === "weapon" && SHIELD_NAME.test(name);
}

/**
 * Whether a foe's Trap Gambit holds somebody's shield now (p10).
 * @param {{key: string}[]} marks The Gambit marks on them.
 * @returns {boolean}
 */
export const shieldTrapped = (marks) => (marks ?? []).some((mark) => mark.key === "trap");

/**
 * Whether an NPC's gear says it holds its weapons in hands (p12): a Hefty,
 * Long or Slow weapon or a shield is held, as the armed Cast's are. Claws,
 * teeth and screams carry no such quality, and are all used at once.
 * @param {{name: string, type: string, system: object}[]} items
 * @returns {boolean}
 */
export function gearHeldInHands(items) {
	return items.some(({ name, type, system }) => {
		if (type === "armour") return system.kind === "shield";
		if (type !== "weapon") return false;
		return Boolean(system.hefty || system.long || system.slow || system.heftyMounted) || SHIELD_NAME.test(name);
	});
}

/**
 * Whether an NPC is held to what two hands can wield, as a Knight is (p12):
 * as its sheet says, or else as its gear does.
 * @param {""|"hands"|"free"} wields
 * @param {{name: string, type: string, system: object}[]} items
 * @returns {boolean}
 */
export function wieldsInHands(wields, items) {
	if (wields === "hands") return true;
	if (wields === "free") return false;
	return gearHeldInHands(items);
}

/**
 * @typedef {object} EitherWeapon A weapon as the "Instead of" choice on a weapon's sheet weighs it.
 * @property {string|null} id Null for one not added yet.
 * @property {string} [name]
 * @property {string} either Shared by attacks printed with "or" between them, or blank.
 */

/** @param {EitherWeapon} weapon @returns {string} What the attacks used instead of it would share. */
const eitherKey = (weapon) => weapon.either || weapon.id;

/**
 * What a weapon's sheet offers it to be used instead of: each other attack,
 * or each set of attacks already one or the other, as "Pound or sweep".
 * @param {EitherWeapon} self
 * @param {EitherWeapon[]} others Its actor's other weapons.
 * @returns {{options: {key: string, label: string}[], selected: string}} `selected` is blank
 *   when it joins the others, as it does unless one of them shares its mark.
 */
export function insteadOfOptions(self, others) {
	const groups = new Map();
	for (const weapon of others) {
		const key = eitherKey(weapon);
		groups.set(key, [...(groups.get(key) ?? []), weapon.name]);
	}
	const options = [...groups].map(([key, names]) => ({ key, label: names.join(" or ") }));
	return { options, selected: self.either && groups.has(self.either) ? self.either : "" };
}

/**
 * What picking which attack a weapon is used instead of changes: its own mark,
 * and the one picked, which starts a set of its own if it wasn't in one. A set
 * left with a single attack in it is no set any more.
 * @param {EitherWeapon} self
 * @param {EitherWeapon[]} others Its actor's other weapons.
 * @param {string} pick A key from insteadOfOptions, or blank to join the others.
 * @returns {{either: string, others: {_id: string, "system.either": string}[]}} Its new mark, and item updates.
 */
export function insteadOfChanges(self, others, pick) {
	const updates = others
		.filter((weapon) => pick && !weapon.either && weapon.id === pick)
		.map((weapon) => ({ _id: weapon.id, "system.either": pick }));
	if (self.either && self.either !== pick) {
		const left = others.filter((weapon) => weapon.either === self.either);
		if (left.length === 1) updates.push({ _id: left[0].id, "system.either": "" });
	}
	return { either: pick, others: updates };
}

/**
 * Whether a steed's trample joins a charge at these targets (p10): only
 * enemies on foot are trampled, so not a rider, a ship or a wall. With no
 * target known, the charging player's word is taken.
 * @param {{mounted?: boolean, structure?: boolean}[]} targets
 * @returns {boolean}
 */
export function trampleJoins(targets) {
	return !targets.length || targets.some(({ mounted = false, structure = false }) => !mounted && !structure);
}

/**
 * Whether somebody struck at is an individual: one person or beast, not a
 * Warband, a swarm or a ship or wall (p11, p61).
 * @param {{warband?: boolean, swarm?: boolean, structure?: boolean}} target
 * @returns {boolean}
 */
export const isIndividual = ({ warband = false, swarm = false, structure = false }) => !warband && !swarm && !structure;

/**
 * Whether a Warband's Attack at these targets is one at individuals, which
 * gets +d12 and causes Blast Damage (p11, p189).
 * @param {{warband?: boolean, swarm?: boolean, structure?: boolean}[]} targets
 * @returns {boolean|null} Null with nobody targeted, when only the Referee can say.
 */
export function atIndividuals(targets) {
	return targets.length ? targets.every(isIndividual) : null;
}

/**
 * Whether a card is Impaired for striking at a swarm, which one person's Attack
 * only harms Impaired unless it's a Blast (p61). A Warband's Attack
 * is no individual's, so it isn't.
 * @param {{blast?: boolean, largeScale?: boolean}} attack
 * @param {{swarm?: boolean}[]} targets The card's targets.
 * @returns {boolean}
 */
export function swarmImpairs({ blast = false, largeScale = false }, targets) {
	return !blast && !largeScale && targets.some(({ swarm = false }) => swarm);
}

/**
 * What can Impair an Attack, first to last in the order its cause is named
 * where more than one holds: a Long weapon in a confined space; a swarm struck
 * without a Blast (p61); Impaired before the Attack, marked so or by a foe's
 * Impair on their whole next Attack (p9, p186); a foe's Impair on the weapon
 * it's made with (p186); and nothing to strike with (p10).
 */
export const IMPAIRMENT_CAUSES = Object.freeze(["confined", "swarm", "condition", "weapon", "unarmed"]);

/**
 * Whether an Attack is Impaired, so it rolls a single d4 and can't benefit
 * from Feats (p8, p9), and the one cause the card names for it, the first of
 * IMPAIRMENT_CAUSES that holds. A held weapon is named only where nothing
 * before it in that order Impairs the Attack already. A cause left out is
 * taken not to hold.
 * @param {object} [why]
 * @param {boolean} [why.confined]  A Long weapon used in a confined space.
 * @param {boolean} [why.swarm]     Struck at a swarm without a Blast (p61).
 * @param {boolean} [why.condition] Impaired before the Attack is made.
 * @param {string|null} [why.weapon] The name of the weapon a foe's Impair holds, where it's wielded.
 * @param {boolean} [why.unarmed]   Nothing strikes (p10).
 * @returns {{impaired: boolean, cause: string|null}} `cause` is one of IMPAIRMENT_CAUSES, or null when not Impaired.
 */
export function impairment({ confined = false, swarm = false, condition = false, weapon = null, unarmed = false } = {}) {
	const holds = { confined, swarm, condition, weapon, unarmed };
	const cause = IMPAIRMENT_CAUSES.find((key) => Boolean(holds[key])) ?? null;
	return { impaired: cause !== null, cause };
}

/**
 * A foe's weakness once the Knights have learned it, which gives every Attack
 * that uses it a bonus die (p188). One nobody knows of yet gives nothing, and
 * isn't shown to whoever attacks.
 * @param {object} [system] An actor's system data.
 * @returns {{text: string, die: string}|null}
 */
export function knownWeakness(system) {
	const weakness = system?.weakness;
	if (!weakness?.known || !WEAKNESS_DICE.includes(weakness.die)) return null;
	return { text: String(weakness.text ?? "").trim(), die: weakness.die };
}

/**
 * The die an Attack gains from the weaknesses it uses. A card at several foes
 * gets one bonus, not one for each, so the biggest die stands for them all.
 * @param {{die: string}[]} weaknesses
 * @returns {number|null} The die's faces, or null for none.
 */
export function weaknessFaces(weaknesses) {
	const faces = weaknesses.flatMap(({ die }) => parseDice(die));
	return faces.length ? Math.max(...faces) : null;
}

/**
 * The most a weapon or shield could roll, used to choose between items that
 * can't be held together.
 * @param {{damage?: string}} item An item's system data.
 * @returns {number}
 */
const damagePotential = (item) => parseDice(item?.damage).reduce((sum, faces) => sum + faces, 0);

/**
 * Which of the items offered to tick when the Attack dialog opens: as many as
 * the hands allow, the hardest-hitting first. A Knight holding a Long weapon
 * needs both hands for it (p12), so only that weapon opens ticked, of two
 * Hefty items only the better one does, and never more than two items in all.
 * What fills no hand, such as a bite, is a blow of its own and opens unticked.
 * @param {WieldedItem[]} items Each also carrying its `damage` notation.
 * @param {object} [situation]
 * @param {boolean} [situation.mounted] On a steed, so a lance counts as Hefty.
 * @param {boolean|number} [situation.hands] Hold the items to what two hands can wield, as for a Knight, or fewer.
 * @returns {number[]} Indexes into `items`, in the order they were offered.
 */
export function defaultWielded(items, { mounted = false, hands = false, trapped = false } = {}) {
	// Between two items that hit equally hard the one listed first is taken.
	const order = items.map((_item, index) => index)
		.sort((a, b) => damagePotential(items[b]) - damagePotential(items[a]) || a - b);
	const kept = [];
	for (const index of order) {
		if (handCount(hands) !== null && items[index].noHand) continue;
		// A shield a foe's Trap holds isn't taken up (p10).
		if (trapped && items[index].shield) continue;
		const tried = [...kept, index].sort((a, b) => a - b);
		if (checkWielding(tried.map((i) => items[i]), { mounted, hands }).refusal) continue;
		kept.push(index);
	}
	return kept.sort((a, b) => a - b);
}

/**
 * Which of the items offered to tick when an Attack was asked for with one
 * weapon by name: that weapon, and a shield where the hands allow one beside
 * it. Any other weapon stays unticked, since this was the one asked for.
 * @param {WieldedItem[]} items
 * @param {number} asked Index of the weapon asked for.
 * @param {object} [situation] As defaultWielded takes it.
 * @returns {number[]} Indexes into `items`, in the order they were offered.
 */
export function wieldedAsAsked(items, asked, { mounted = false, hands = false, trapped = false } = {}) {
	const shield = trapped ? -1 : items.findIndex((item, index) => index !== asked && item.shield);
	if (shield < 0) return [asked];
	const both = [asked, shield].sort((a, b) => a - b);
	return checkWielding(both.map((index) => items[index]), { mounted, hands }).refusal ? [asked] : both;
}

/**
 * @typedef {object} AttackDie
 * @property {number} faces
 * @property {number} result
 * @property {string} label
 * @property {string|null} deniedBy Name of whoever discarded it with Deny.
 * @property {string} [item]    Id of the weapon it was rolled for, on the dice of the roller's own weapons.
 * @property {boolean} [weakness] Added for a known weakness, which a joint Attack gets once (p188).
 * @property {string} [actor]   UUID of whoever rolled it, once others have joined the Attack.
 * @property {string} [by]      Their name, which labels it on the card.
 * @property {boolean} [melee]  Whether it came from a melee Attack, which only can make a Strong Gambit.
 * @property {boolean} [ignoresArmour] Whether the Attack it came from ignores Armour.
 * @property {boolean} [nonLethal] Whether that Attack never Slays.
 * @property {boolean} [blast]     Whether it was a Blast, which harms a Warband (p11).
 * @property {boolean} [largeScale] Whether it was a Warband's, a siege weapon's or a large creature's, which harms a Warband (p11).
 * @property {object|null} [structureHarm] What in it harms a structure, from structureHarm.
 * @property {boolean} [drain]  Whether its maker takes back the VIG a Wound from it costs the target.
 * @property {boolean} [spirit] Whether its Damage comes off SPI rather than VIG.
 * @property {{by: string, from: number}} [adjusted] Turned to another face after the roll, by whose rune, from what.
 *
 * @typedef {object} Gambit
 * @property {string} key         One of GAMBITS.
 * @property {number|null} die    Index of the die spent on it, or null when Focus paid instead.
 * @property {string|null} strong One of STRONG_GAMBITS.
 * @property {number|null} bonus  The d6 a Dismount adds to the dice.
 * @property {GambitSave|null} save The target's VIG Save against it, or null while it stands unanswered.
 * @property {boolean} dismissed Whether the mark it left on the foe has been cleared by hand.
 * @property {FocusSave|null} [focus] The attacker's CLA Save for a Gambit Focus paid for.
 * @property {string} [greater] What its Greater effect did, once carried out.
 * @property {ImpairedWeapon} [weapon] The one weapon an Impair holds, as p186's crocodile has its jaw
 *   Impaired. Without one it holds the foe's whole next Attack.
 * @property {string|null} [payer] UUID of whoever Focused for it. A die's Gambit is paid by whoever rolled the die.
 * @property {boolean} [beforeDeny] Declared before a Deny, which comes first (p8), so it may be taken back.
 *
 * @typedef {object} ImpairedWeapon
 * @property {string} id    The item's id on the foe's sheet.
 * @property {string} name  Its name, which also finds it on a Token's copy of the foe.
 * @property {string|null} actor UUID of the foe who holds it, for a card aimed at several.
 *
 * @typedef {object} JoinedAttacker Somebody who rolled into another's Attack (p8).
 * @property {string} actor  Their UUID.
 * @property {string} name
 * @property {boolean} impaired Whether their share was Impaired, and so can't benefit from Feats.
 * @property {boolean} confined A Long weapon in a confined space is why.
 * @property {boolean} swarm    Striking at a swarm without a Blast is why.
 * @property {string|null} impairedWeapon A foe's Impair on this weapon of theirs is why.
 * @property {object|null} smite The Smite they declared, as the card shows it.
 * @property {boolean} smiteMark Whether they Smote for a lasting mark.
 * @property {boolean} [twoHanded] Their share was made with a Long weapon, so they hold no shield (p12).
 * @property {import("./lasting-dice.js").Temper|null} [tempers] What a Wound from their share gives its weapon (p98).
 * @property {string[]} [snares] Ids of the weapons in their share that snare whoever they Wound (p102).
 * @property {{name: string, reason: string}[]} setAside
 * @property {{uuid: string, name: string}|null} [leader] Whoever leads a joining Warband from the front.
 *
 * @typedef {object} FocusSave
 * @property {string} by       Name of whoever Focused.
 * @property {number} total    What the d20 showed.
 * @property {number} target   The CLA it had to meet.
 * @property {boolean} passed  A failed Save leaves them Fatigued (p10).
 *
 * @typedef {object} GambitSave
 * @property {string} by       Name of whoever Saved.
 * @property {number} total    What the d20 showed.
 * @property {number} target   The VIG it had to meet.
 * @property {boolean} passed  A passed Save ignores the Gambit.
 *
 * @typedef {object} AttackState What an Attack card remembers between clicks.
 * @property {AttackDie[]} dice
 * @property {{combat: string, round: number, turn: number}|null} place Where in a
 *   running Combat's turn order the Attack was rolled, so a Gambit's mark knows
 *   when it lapses. Null when no Combat was running.
 * @property {boolean} melee
 * @property {boolean} [twoHanded] Made with a Long weapon, which takes both hands, so the attacker holds no shield (p12).
 * @property {import("./lasting-dice.js").Temper|null} [tempers] What a Wound from the attacker's share gives its weapon (p98).
 * @property {string[]} [snares] Ids of the attacker's weapons that snare whoever they Wound (p102).
 * @property {boolean} impaired
 * @property {string} attacker Actor UUID of whoever rolled it.
 * @property {{uuid: string, name: string}[]} targets The Tokens it was rolled against.
 * @property {Gambit[]} gambits
 * @property {{key: string, actor: string}[]} feats Feats used after the roll, by actor UUID.
 * @property {string[]} appliedTo Who the Damage was applied to. Once set, the Attack is settled.
 * @property {string[]} [appliedTokens] UUIDs of the targeted Tokens the Damage has landed on. The
 *   others' owners may still apply it to theirs. Cards from before it was kept have none.
 * @property {JoinedAttacker[]} [joined] Those who joined the Attack, rolling with the attacker (p8).
 * @property {boolean} [declared] Whether a Deny, Gambit or Focus has been declared, which closes it to joiners.
 * @property {boolean} [alone]    Made alone, as an Ability may say, so nobody joins it.
 * @property {{by: string}|null} [rerolled] Who rolled the whole pool again, which is done once (p62).
 * @property {string[]} [shattered] What the Attack broke as it landed, as a lance a charge shatters (p92).
 * @property {string[]} [onWound] What a Wound from it does besides, from ON_WOUND (p166).
 */

/** What a Wound can do besides its Damage, said on the card and once it lands: normal sleep or a memory shown (p166). */
export const ON_WOUND = Object.freeze(["sleep", "memory"]);

/**
 * Whoever rolled into an Attack card: the attacker, and each who joined them (p8).
 * @param {AttackState} attack
 * @returns {string[]} Actor UUIDs.
 */
export const attackersOf = (attack) => [attack.attacker, ...(attack.joined ?? []).map((entry) => entry.actor)].filter(Boolean);

export { dieMaker };

/**
 * @param {AttackState} attack
 * @param {string} uuid
 * @returns {boolean} Whether this actor is one of those making the Attack.
 */
export const isAttacker = (attack, uuid) => attackersOf(attack).includes(uuid);

/**
 * Whether an attacker's share of the Attack was Impaired, so they can't
 * benefit from Feats (p8). Anybody who didn't join is read as the attacker.
 * @param {AttackState} attack
 * @param {string} uuid
 * @returns {boolean}
 */
export function attackerImpaired(attack, uuid) {
	const joined = (attack.joined ?? []).find((entry) => entry.actor === uuid);
	return Boolean(joined ? joined.impaired : attack.impaired);
}

/**
 * Highest first, so the card reads left to right the way Damage is taken.
 * Between equal results the larger die comes first, since it would be the
 * one that causes a Scar.
 * @param {AttackDie[]} dice
 * @returns {AttackDie[]}
 */
export function sortDice(dice) {
	return [...dice].sort((a, b) => b.result - a.result || b.faces - a.faces);
}

/**
 * Foes get a VIG Save against every Gambit but Bolster and Move, unless a
 * Strong Gambit spends its 8+ die to deny them one (p10).
 * @param {Gambit} gambit
 * @returns {boolean}
 */
export const gambitAllowsSave = (gambit) => !UNSAVED_GAMBITS.includes(gambit.key) && gambit.strong !== "noSave";

/**
 * @param {Gambit} gambit
 * @returns {string} The Virtue the foe Saves in against it, one of SAVE_VIRTUES.
 */
export const gambitSaveVirtue = (gambit) => (SAVE_VIRTUES.includes(gambit?.saveIn) ? gambit.saveIn : SAVE_VIRTUES[0]);

/**
 * @param {Gambit} gambit
 * @returns {boolean} Whether the target Saved and so ignores it. A Gambit
 *   nobody has Saved against yet counts until they do.
 */
export const gambitIgnored = (gambit) => Boolean(gambit.save?.passed);

/**
 * Whether a Gambit may be made Strong: Bolster and Move give no Save to deny,
 * and a Greater effect doesn't increase Bolster's Damage (p10), so neither has
 * anything a Strong Gambit could add.
 * @param {string} key One of GAMBITS.
 * @returns {boolean}
 */
export const gambitCanBeStrong = (key) => !UNSAVED_GAMBITS.includes(key);

/**
 * Why a Gambit can no longer simply be taken back: the foe has Saved against it,
 * its Greater effect was carried out, or it's a Dismount, whose d6 was rolled as
 * it was declared. Only the Referee may take it back then. A Deny comes before
 * Gambits (p8), so one that came after it reopens it, unless what it did to a
 * sheet is done.
 * @param {Gambit} gambit
 * @returns {"save"|"greater"|"dismount"|null} Null while nothing about it is rolled or done.
 */
export function withdrawLocked(gambit) {
	if (gambit?.greater) return "greater";
	if (gambit?.beforeDeny) return null;
	if (gambit?.save) return "save";
	if (gambit?.key === "dismount") return "dismount";
	return null;
}

/**
 * @param {AttackState} attack
 * @param {number} index
 * @returns {boolean} Whether Deny or a Gambit has discarded the die.
 */
export function isDieSpent(attack, index) {
	return Boolean(attack.dice[index]?.deniedBy) || attack.gambits.some((gambit) => gambit.die === index);
}

/**
 * @param {AttackState} attack
 * @param {number} index
 * @returns {boolean}
 */
export function canFundGambit(attack, index) {
	const die = attack.dice[index];
	return Boolean(die) && !isDieSpent(attack, index) && die.result >= GAMBIT_MINIMUM;
}

/**
 * @param {AttackState} attack
 * @param {number} index
 * @returns {boolean}
 */
export function canFundStrongGambit(attack, index) {
	if (!canFundGambit(attack, index)) return false;
	// In a joint Attack each die is melee or not as its own attacker's was. An Ability may make
	// every Gambit from its maker's dice Strong, whatever they show.
	return strongByDie(attack, index) || exertOpen(attack, dieMaker(attack, attack.dice[index]));
}

/**
 * Whether a die buys a Strong Gambit by what it shows, an 8 or more in melee
 * (p10), rather than by an Ability or by Exerting.
 * @param {AttackState} attack
 * @param {number} index
 * @returns {boolean}
 */
export const showsStrongGambit = (attack, index) => canFundGambit(attack, index) && meleeEight(attack, index);

/** Whether a die came up 8 or more in a melee blow. */
const meleeEight = (attack, index) => shareOf(attack, attack.dice[index]).melee && attack.dice[index].result >= STRONG_GAMBIT_MINIMUM;

/**
 * Whether a die buys a Strong Gambit of itself: an 8 or more in melee (p10), or
 * any die of somebody whose Ability makes all their Gambits Strong.
 * @param {AttackState} attack
 * @param {number} index
 * @returns {boolean}
 */
function strongByDie(attack, index) {
	return shareOf(attack, attack.dice[index]).strongGambits || meleeEight(attack, index);
}

/**
 * Whether somebody who paid to Exert still has their one Gambit that counts as
 * Strong whatever paid for it (the blog's Knightly Grind). One taken back leaves it to be had again.
 * A Blast rolls a card for each target, and theirs is one Gambit among them all.
 * @param {AttackState} attack
 * @param {string|null|undefined} actor Their actor UUID.
 * @returns {boolean}
 */
export function exertOpen(attack, actor) {
	if (!attack.dice.some((die) => dieMaker(attack, die) === actor && shareOf(attack, die).exerted)) return false;
	if (attack.exertHad && actor === attack.attacker) return false;
	return !attack.gambits.some((gambit) => gambit.exerted === actor);
}

/**
 * Whether a Gambit bought with this attacker's Focus may be Strong: an Ability
 * declared for their share of the Attack makes it so.
 * @param {AttackState} attack
 * @param {string} actor The uuid of whoever Focuses.
 * @returns {boolean}
 */
export function focusCanBeStrong(attack, actor) {
	return focusStrong(attack, actor) || exertOpen(attack, actor);
}

/**
 * @param {AttackState} attack
 * @param {string} actor
 * @returns {boolean} Whether an Ability declared for their share makes every Gambit of theirs Strong.
 */
function focusStrong(attack, actor) {
	return attack.dice.some((die) => dieMaker(attack, die) === actor && shareOf(attack, die).strongGambits);
}

/**
 * The Damage an Attack causes before Armour: the highest die left after Deny
 * and Gambits, including any d6 a Dismount added, plus 1 for each Bolster (p8).
 * @param {AttackState} attack
 * @param {((share: ReturnType<typeof shareOf>) => boolean)|null} [counts] Which shares' dice
 *   may count, for a target only some of a joint Attack can harm.
 * @returns {{highest: number, bolster: number, damage: number, die: number|null, faces: number|null}}
 *   `die` is the index of the rolled die that counts, null when none is left or
 *   a Dismount's d6 is higher. `faces` is the size of the die that counts,
 *   which is the die to roll if it causes a Scar.
 */
export function attackDamage(attack, counts = null) {
	let die = null;
	attack.dice.forEach((candidate, index) => {
		if (isDieSpent(attack, index)) return;
		// In a joint Attack, dice from a share that can't harm the target don't count against it.
		if (counts && !counts(shareOf(attack, candidate))) return;
		if (die === null || candidate.result > attack.dice[die].result) die = index;
	});
	let highest = die === null ? 0 : attack.dice[die].result;
	let faces = die === null ? null : attack.dice[die].faces;
	for (const gambit of attack.gambits) {
		const { bonus } = gambit;
		if (!gambitIgnored(gambit) && bonus > highest) {
			highest = bonus;
			faces = DISMOUNT_FACES;
			die = null;
		}
	}
	const bolster = attack.gambits.filter((gambit) => gambit.key === "bolster" && !gambitIgnored(gambit)).length;
	return { highest, bolster, damage: highest + bolster, die, faces };
}

/**
 * The yes-or-no traits each share of an Attack's dice carries. drain: its maker
 * takes back the VIG a Wound costs; spirit: it harms SPI rather than VIG, as Abilities may say;
 * ignoresImmunity: nothing keeps its target from harm, as a patient strike gets past (p54);
 * backlash and rally: what its maker risks or rouses as it lands (p54, p74), which a joiner brings too.
 */
const SHARE_TRAITS = Object.freeze(["melee", "ignoresArmour", "nonLethal", "strongGambits", "exerted", "blast", "largeScale", "drain", "spirit", "ignoresImmunity", "backlash", "rally"]);

/**
 * What a die's share of the Attack was made with: the joiner's own, once
 * others have joined it, and the card's for a die rolled by one attacker alone.
 * @param {AttackState} attack
 * @param {AttackDie|null} die Null for the card as a whole.
 * @returns {{melee: boolean, ignoresArmour: boolean, nonLethal: boolean, blast: boolean, largeScale: boolean,
 *   drain: boolean, spirit: boolean, structureHarm: object|null}}
 */
export function shareOf(attack, die) {
	return {
		...Object.fromEntries(SHARE_TRAITS.map((key) => [key, Boolean(die?.[key] ?? attack[key])])),
		// A share stamped with none harms no structure, whatever the whole card could.
		structureHarm: (die && "structureHarm" in die ? die.structureHarm : attack.structureHarm) ?? null
	};
}

/** Why a share's dice can't harm a target: a Warband, a structure, or a stone wall (p11). */
export const HARM_BARS = Object.freeze(["warband", "structure", "stone"]);

/**
 * @param {object} system A target's system data.
 * @returns {{warband: boolean, structure: boolean, stone: boolean}} What only some Attacks can harm, as harmBarred and damageAgainst read it.
 */
export const harmTargetOf = (system) => ({
	warband: system?.scale === "warband",
	structure: Boolean(system?.structure),
	stone: Boolean(system?.stone)
});

/**
 * What a joint Attack card's target is, for reckoning the Damage against it
 * (p11): a Warband, a structure, a stone wall. A card at several reads them as
 * one only where they all are. A lone attacker's card, and one whose target
 * can't be found, is reckoned as it always was.
 * @param {{joined?: object[], targets: {uuid: string}[]}} attack
 * @param {(uuid: string) => {system: object}|null|undefined} actorOf A target's actor, from its Token's UUID.
 * @returns {{warband?: boolean, structure?: boolean, stone?: boolean}}
 */
export function jointHarmTarget(attack, actorOf) {
	if (!attack.joined?.length || !attack.targets.length) return {};
	const actors = attack.targets.map((target) => actorOf(target.uuid));
	if (!actors.every(Boolean)) return {};
	const each = actors.map((actor) => harmTargetOf(actor.system));
	return Object.fromEntries(HARM_BARS.map((bar) => [bar, each.every((target) => target[bar])]));
}

/**
 * Why one share of an Attack can't harm a target (p11): a Warband is harmed
 * only by Blast or large-scale Attacks, a structure only by fire, siege
 * weapons or large creatures, and a stone wall only by siege weapons.
 * @param {ReturnType<typeof shareOf>} share
 * @param {{warband?: boolean, structure?: boolean, stone?: boolean}} [target]
 * @returns {string|null} One of HARM_BARS, or null when it can harm them.
 */
export function harmBarred(share, { warband = false, structure = false, stone = false } = {}) {
	// A blow past immunities of any sort reaches a Warband and a structure too (p54).
	if (share.ignoresImmunity) return null;
	if (warband && !(share.blast || share.largeScale)) return "warband";
	if (structure && !harmsStructure(share.structureHarm, stone)) return stone ? "stone" : "structure";
	return null;
}

/**
 * The Damage an Attack deals to one target, and what the Damage dialog weighs
 * with it. A Warband is harmed only by Blast or large-scale Attacks, and a
 * structure only by fire, siege weapons or large creatures, or stone by siege
 * weapons alone (p11), so in a joint Attack only the dice of shares that can
 * harm the target count against it. Whether cover counts (a ranged Attack,
 * p10), Armour is ignored or the blow can't Slay follows the die that counts.
 * When no share can harm them, the whole Attack is weighed and the dialog finds them unharmed.
 * @param {AttackState} given
 * @param {{warband?: boolean, structure?: boolean, stone?: boolean, seated?: boolean}} [target] `seated`: they
 *   can never be dismounted, so a Dismount's d6 isn't added against them (p44).
 * @returns {ReturnType<typeof attackDamage> & {ranged: boolean, ignoresArmour: boolean,
 *   nonLethal: boolean, drain: boolean, spirit: boolean, harm: {warband: boolean, structure: boolean, immunity?: boolean},
 *   unharmed: boolean, dealer: string}}
 */
export function damageAgainst(given, { warband = false, structure = false, stone = false, seated = false } = {}) {
	// Somebody who can't be dismounted takes no d6 from a Dismount (p44, p10).
	const attack = seated ? withoutDismountDice(given) : given;
	const harmsWarband = (share) => share.blast || share.largeScale || share.ignoresImmunity;
	const harmsIt = (share) => harmsStructure(share.structureHarm, stone) || share.ignoresImmunity;
	const canHarm = (share) => !harmBarred(share, { warband, structure, stone });
	const shares = attack.dice.map((die) => shareOf(attack, die));
	const anyHarms = shares.some(canHarm);
	const counted = attackDamage(attack, anyHarms ? canHarm : null);
	const share = shareOf(attack, counted.die === null ? null : attack.dice[counted.die]);
	return {
		...counted,
		ranged: !share.melee,
		ignoresArmour: share.ignoresArmour,
		nonLethal: share.nonLethal,
		drain: share.drain,
		spirit: share.spirit,
		harm: {
			warband: shares.some(harmsWarband),
			structure: shares.some(harmsIt),
			// What keeps some of the Cast from harm is no bar to the blow that counted (p54).
			...(share.ignoresImmunity ? { immunity: true } : {})
		},
		// Nobody's share can harm them at all.
		unharmed: !anyHarms,
		dealer: (counted.die !== null && attack.dice[counted.die].actor) || attack.attacker
	};
}

/**
 * Whether a Wound from this blow snares its target (p102): the weapon whose
 * die counted must be one that does. Where a bonus die such as Smite's
 * counted, it's whichever of the dealer's weapons rolled highest, and where
 * no die is a weapon's own, as an Impaired Attack's d4 isn't, any of theirs.
 * @param {AttackState} attack
 * @param {{dealer: string, die: number|null}} blow As damageAgainst weighs it.
 * @returns {boolean}
 */
export function snaredBy(attack, { dealer, die }) {
	const snares = (dealer === attack.attacker ? attack : attack.joined?.find((entry) => entry.actor === dealer))?.snares ?? [];
	// A Dismount's d6 counted, so the fall did the harm.
	const counted = die === null || die === undefined ? null : attack.dice[die];
	if (!snares.length || !counted) return false;
	if (counted.item) return snares.includes(counted.item);
	const [highest] = attack.dice.filter((each) => each.item && dieMaker(attack, each) === dealer).sort((a, b) => (b.result ?? 0) - (a.result ?? 0));
	return !highest || snares.includes(highest.item);
}

/**
 * What a Wound from this blow does besides its harm: what was declared for it (p166), and a snare (p102).
 * @param {AttackState} attack
 * @param {{dealer: string, die: number|null}} blow As damageAgainst weighs it.
 * @returns {string[]} Keys of ON_WOUND, and `snared`.
 */
export const woundEffects = (attack, blow) => [...(attack.onWound ?? []), ...(snaredBy(attack, blow) ? ["snared"] : [])];

/**
 * An Attack weighed as though its Dismounts added no d6, for somebody who
 * can't be thrown (p44). The Gambits still spend their dice.
 * @param {AttackState} attack
 * @returns {AttackState}
 */
export const withoutDismountDice = (attack) => ({
	...attack,
	gambits: attack.gambits.map((gambit) => (gambit.key === "dismount" ? { ...gambit, bonus: null } : gambit))
});

/**
 * Whether others may still join an Attack card (p8): everybody attacking the
 * same target rolls at the same time, before any Deny or Gambit, so once one
 * is declared the roll is closed. Never a duel's blow, nor a settled Attack.
 * @param {AttackState|null} attack
 * @returns {boolean}
 */
export function canJoin(attack) {
	if (!attack || isSettled(attack) || attack.duel || attack.declared || attack.alone) return false;
	// Cards from before `declared` was kept still show what was declared on them.
	return !attack.gambits.length && !attack.feats.length && !attack.dice.some((die) => die.deniedBy);
}

/**
 * Whether the whole pool of a joint Attack may still be rolled again, as an
 * Ability carried into a group Attack lets its Knight do once (p62): others
 * have joined, the dice haven't been rolled again already, and nothing has
 * been spent or declared on them yet, since all of it would be on dice gone.
 * @param {AttackState|null} attack
 * @returns {boolean}
 */
export function canReroll(attack) {
	if (!attack || isSettled(attack) || attack.rerolled || !attack.joined?.length) return false;
	return !attack.gambits.length && !attack.feats.length && !attack.dice.some((die) => die.deniedBy || die.adjusted);
}

/**
 * The dice on a card a rune for this number could turn (p100): those showing
 * it, not yet spent, and only while the Damage hasn't landed.
 * @param {AttackState|null} attack
 * @param {number|null} number
 * @returns {number[]} Indexes into the card's dice.
 */
export function diceShowing(attack, number) {
	if (!attack || isSettled(attack) || !Number.isInteger(number)) return [];
	return attack.dice.flatMap((die, index) => (die.result === number && !isDieSpent(attack, index) ? [index] : []));
}

/**
 * @param {number} value The face a die is to be turned to.
 * @param {number} faces How many faces it has.
 * @param {number} from What it shows now.
 * @returns {boolean} Whether it can be turned there: another of its own faces (p100).
 */
export const canTurnDie = (value, faces, from) => Number.isInteger(value) && value >= 1 && value <= faces && value !== from;

/**
 * New dice for a card, sorted highest first again, with each Gambit still on
 * the die that paid for it.
 * @param {AttackState} attack
 * @param {AttackDie[]} dice In the card's order, some of them changed.
 * @returns {AttackState}
 */
function withDiceSorted(attack, dice) {
	const order = dice.map((_die, index) => index)
		.sort((a, b) => dice[b].result - dice[a].result || dice[b].faces - dice[a].faces || a - b);
	const moved = new Map(order.map((from, to) => [from, to]));
	return {
		...attack,
		dice: order.map((index) => dice[index]),
		gambits: attack.gambits.map((gambit) => (gambit.die === null ? gambit : { ...gambit, die: moved.get(gambit.die) }))
	};
}

/**
 * @param {object} entry A weapon whose Damage keeps on, as a change brings it.
 * @returns {boolean} Whether it reads as one: a name, its dice, and each round or each day.
 */
const lingerEntry = (entry) => typeof entry?.name === "string" && typeof entry.damage === "string" && ["round", "day"].includes(entry.when);

/**
 * Who Smote for a lasting mark on this Attack (p187): the attacker, or the
 * first who joined them to do so.
 * @param {AttackState} attack
 * @returns {string|null} Their name, or null when nobody did.
 */
export function lastingMarkBy(attack) {
	if (attack.smiteMark) return attack.attackerName ?? "";
	return (attack.joined ?? []).find((entry) => entry.smiteMark)?.name ?? null;
}

/**
 * @param {{key: string, bonus?: number}} change
 * @returns {number|null} The d6 a Dismount Gambit adds, or null for any other Gambit.
 */
const dismountBonus = ({ key, bonus }) =>
	(key === "dismount" && Number.isInteger(bonus) && bonus >= 1 && bonus <= DISMOUNT_FACES ? bonus : null);

/**
 * The one weapon an Impair Gambit names (p10, p186), kept on the Gambit.
 * @param {{key: string, weapon?: object}} change
 * @returns {{weapon?: ImpairedWeapon}} Nothing for any other Gambit, or an Impair on the foe's whole next Attack.
 */
function impairedWeaponOf({ key, weapon }) {
	const name = typeof weapon?.name === "string" ? weapon.name.trim() : "";
	if (key !== "impair" || typeof weapon?.id !== "string" || !weapon.id || !name) return {};
	return { weapon: { id: weapon.id, name, actor: typeof weapon.actor === "string" && weapon.actor ? weapon.actor : null } };
}

/**
 * @param {object} die A die as a change brings it.
 * @returns {boolean} Whether it's a die that was really rolled.
 */
const rolledDie = (die) => Number.isInteger(die?.faces) && die.faces > 0 && Number.isInteger(die.result)
	&& die.result >= 1 && die.result <= die.faces && typeof die.label === "string";

/**
 * @param {object|null|undefined} a From structureHarm.
 * @param {object|null|undefined} b
 * @returns {object|null} What harms a structure in either.
 */
function eitherHarm(a, b) {
	if (!a || !b) return a ?? b ?? null;
	return { siege: Boolean(a.siege || b.siege), fire: Boolean(a.fire || b.fire), large: Boolean(a.large || b.large) };
}

/**
 * An Attack card's state as it's first rolled, before anybody joins it or
 * makes a Gambit, Feat or Deny on it. Its targets and dice are added after.
 * @param {{attackId: string, attacker: string, attackerName: string,
 *   place?: {combat: string, round: number, turn: number}|null, made?: object, duel?: string|null}} options
 *   `place` is where in a running Combat it was rolled, so a Gambit's mark knows when it lapses;
 *   `made` how the attacker attacks, as madeWith gives it.
 * @returns {Omit<AttackState, "targets"|"dice">}
 */
export const newAttackState = ({ attackId, attacker, attackerName, place = null, made = {}, duel = null }) => ({
	attackId,
	attacker,
	attackerName,
	place,
	...made,
	duel,
	gambits: [],
	feats: [],
	appliedTo: [],
	appliedTokens: []
});

/**
 * Pool another combatant's dice into an Attack card, since everybody
 * attacking the same target rolls at the same time (p8). Each die remembers
 * who rolled it and how, the dice are sorted highest first again, and the
 * Gambits and Denials made so far follow their dice.
 * @param {AttackState} attack
 * @param {object} change See changeAttack's `join`.
 * @returns {AttackState|null}
 */
function joinAttack(attack, change) {
	return Array.isArray(change.dice) && change.dice.some(rolledDie) ? poolShare(attack, change) : null;
}

/**
 * Pool one attacker's share into an Attack, as joinAttack does, but with no
 * dice of their own as well: a Pack card's dice joined into another's die
 * leave a share with none, though they still made the Attack (p56). Only the
 * Pack card's roll pools a share this way; a card's `join` needs dice.
 * @param {AttackState} attack
 * @param {object} change See changeAttack's `join`.
 * @returns {AttackState|null}
 */
export function poolShare(attack, change) {
	const dice = Array.isArray(change.dice) ? change.dice.filter(rolledDie) : [];
	// All roll before any Deny or Gambit, a duel is fought one on one, and each combatant rolls into an Attack once.
	if (!canJoin(attack) || typeof change.actor !== "string" || !change.actor || isAttacker(attack, change.actor)) return null;
	const name = String(change.name ?? "");
	const stamp = (die, who) => ({ ...who, ...die });
	// Each die carries its own share's traits, so what depends on the Damage follows the die that counts.
	const first = { actor: attack.attacker, by: attack.attackerName ?? "", ...shareOf(attack, null) };
	const joiner = {
		actor: change.actor,
		by: name,
		...Object.fromEntries(SHARE_TRAITS.map((key) => [key, Boolean(change[key])])),
		structureHarm: change.structureHarm && typeof change.structureHarm === "object" ? change.structureHarm : null
	};
	// A die keeps the weapon it was rolled for, so a foe can Impair what the joiner showed (p186).
	const fresh = dice.map(({ faces, result, label, weakness, item, trample }) => ({
		faces,
		result,
		label,
		deniedBy: null,
		...(typeof item === "string" && item ? { item } : {}),
		...(weakness ? { weakness: true } : {}),
		...(trample ? { trample: true } : {})
	}));
	const pooled = [...attack.dice.map((die) => stamp(die, first)), ...fresh.map((die) => stamp(die, joiner))];
	const setAside = (Array.isArray(change.setAside) ? change.setAside : [])
		.filter((entry) => typeof entry?.name === "string" && typeof entry.reason === "string")
		.map(({ name: item, reason }) => ({ name: item, reason }));
	const notes = (Array.isArray(change.notes) ? change.notes : [])
		.filter((entry) => typeof entry?.name === "string" && typeof entry.note === "string")
		.map(({ name: item, note }) => ({ name: item, note }));
	return {
		...withDiceSorted(attack, pooled),
		// What the card says of the whole: ranged if any of it is, a Blast if any of it is. The
		// Damage itself is weighed by the die that counts (damageAgainst).
		melee: Boolean(attack.melee && joiner.melee),
		blast: Boolean(attack.blast || joiner.blast),
		largeScale: Boolean(attack.largeScale || joiner.largeScale),
		structureHarm: eitherHarm(attack.structureHarm, joiner.structureHarm),
		nonLethal: Boolean(attack.nonLethal && joiner.nonLethal),
		notes: [...(attack.notes ?? []), ...notes],
		lingers: [...(attack.lingers ?? []), ...(Array.isArray(change.lingers) ? change.lingers.filter(lingerEntry) : [])],
		shattered: [...(attack.shattered ?? []), ...(Array.isArray(change.shattered) ? change.shattered.filter((name) => typeof name === "string") : [])],
		onWound: [...new Set([...(attack.onWound ?? []), ...(Array.isArray(change.onWound) ? change.onWound.filter((key) => ON_WOUND.includes(key)) : [])])],
		joined: [...(attack.joined ?? []), {
			actor: change.actor,
			name,
			impaired: Boolean(change.impaired),
			confined: Boolean(change.confined),
			swarm: Boolean(change.swarm),
			impairedWeapon: typeof change.impairedWeapon === "string" && change.impairedWeapon ? change.impairedWeapon : null,
			smite: change.smite && typeof change.smite === "object" ? change.smite : null,
			smiteMark: Boolean(change.smiteMark),
			// Rolled with a Long weapon, so they hold no shield (p12).
			twoHanded: Boolean(change.twoHanded),
			// A Wound from their share tempers the weapon it was dealt with (p98).
			tempers: temperEntry(change.tempers),
			// Only a Wound from one of these weapons of theirs snares (p102).
			snares: (Array.isArray(change.snares) ? change.snares : []).filter((id) => typeof id === "string" && id),
			setAside,
			// Whoever leads a joining Warband from the front (p11).
			leader: typeof change.leader?.uuid === "string" && typeof change.leader.name === "string" ? { uuid: change.leader.uuid, name: change.leader.name } : null
		}]
	};
}

/**
 * A temper as a joiner sends it, or null where it isn't one (p98).
 * @param {unknown} temper
 * @returns {import("./lasting-dice.js").Temper|null}
 */
function temperEntry(temper) {
	if (!temper || typeof temper !== "object" || !Number.isInteger(temper.faces) || !Array.isArray(temper.weapons)) return null;
	const weapons = temper.weapons.filter((weapon) => typeof weapon?.id === "string" && weapon.id).map(({ id, name }) => ({ id, name: String(name ?? "") }));
	return weapons.length ? { label: String(temper.label ?? ""), faces: temper.faces, weapons } : null;
}

/**
 * @param {object} [save] The CLA Save Focus cost, as `{by, total, target, passed}`.
 * @returns {FocusSave|null}
 */
function focusSave(save) {
	if (!Number.isInteger(save?.total) || !Number.isInteger(save?.target)) return null;
	return { by: String(save.by ?? ""), total: save.total, target: save.target, passed: Boolean(save.passed) };
}

/**
 * No combatant uses the same Feat twice in one Attack (p10).
 * @param {AttackState} attack
 * @param {string} key
 * @param {string} actor Actor UUID.
 * @returns {boolean}
 */
export function hasUsedFeat(attack, key, actor) {
	return attack.feats.some((feat) => feat.key === key && feat.actor === actor);
}

/**
 * @param {AttackState} attack
 * @returns {boolean} Whether a die is left for Deny to discard.
 */
export function hasDeniableDie(attack) {
	return attack.dice.some((_die, index) => !isDieSpent(attack, index));
}

/**
 * Whether somebody could still Deny one of this Attack's dice (p10): a die is
 * left to discard, the Damage hasn't landed, they aren't one of those
 * attacking, they aren't Fatigued, Slain or dying, and they haven't already
 * Denied this Attack.
 * @param {AttackState} attack
 * @param {{uuid: string, fatigued?: boolean, down?: boolean}} combatant `down` while Slain or Mortally Wounded.
 * @returns {boolean}
 */
export function canDeny(attack, { uuid, fatigued = false, down = false }) {
	if (!attack || isSettled(attack) || fatigued || down) return false;
	if (isAttacker(attack, uuid) || hasUsedFeat(attack, "deny", uuid)) return false;
	return hasDeniableDie(attack);
}

/**
 * Apply one change to an Attack card, returning the new state, or null for a
 * change the Attack doesn't allow, such as spending a die that's already gone
 * or changing anything once the Damage is applied.
 *
 * - `{type: "gambit", die, key, strong, bonus, weapon}` spends a die of 4+ on a Gambit.
 *   A Dismount carries the d6 it adds as `bonus`, and an Impair the one weapon
 *   it holds as `weapon: {id, name, actor}`, or none for the foe's whole next Attack.
 * - `{type: "withdraw", die, force}` takes back the Gambit a die was spent on, while
 *   withdrawLocked finds nothing about it rolled or done; `force`, the Referee's alone, takes it back regardless.
 * - `{type: "focus", key, actor, bonus, save, weapon}` performs a Gambit without a die,
 *   keeping the CLA Save it cost as `save: {by, total, target, passed}`.
 * - `{type: "join", actor, name, dice, melee, impaired, leader, ...}` pools another
 *   combatant's dice into the Attack (p8), with what the card says of their share.
 *   Only before any Deny, Gambit or Focus is declared (canJoin).
 * - `{type: "gambitSave", index, by, total, target, passed}` records the target's VIG Save against one Gambit.
 * - `{type: "deny", die, actor, name}` discards any die.
 * - `{type: "applied", names, tokens}` settles the Attack, keeping the UUIDs of the targeted
 *   Tokens it landed on. A card at several targets owned by different users takes it again
 *   for the Tokens still waiting (unappliedTargets), and closes out with no names those whose
 *   Tokens were deleted.
 * - `{type: "dismissMark", index}` clears the mark a Gambit left on the foe, which
 *   outlives the Damage, so a settled card still takes it.
 * - `{type: "greater", index, text}` records what a Strong Gambit's Greater
 *   effect did, such as "Eve loses hold of the Longsword". It is carried out
 *   on the foe's sheet, often after the Damage, so a settled card takes it too.
 * - `{type: "reroll", results, by}` rolls the whole pool of a joint Attack again,
 *   once, with a result for each die in the card's order (canReroll, p62).
 * - `{type: "sigil", die, from, value, by}` turns a die showing `from` to another of
 *   its faces, as a rune etched for that number lets its Knight do (p100).
 *
 * @param {AttackState} attack
 * @param {object} change
 * @returns {AttackState|null}
 */
export function changeAttack(attack, change) {
	// A Gambit Saved against in a Virtue other than VIG remembers which (p187).
	const saveInOf = ({ saveIn }) => (SAVE_VIRTUES.includes(saveIn) && saveIn !== SAVE_VIRTUES[0] ? { saveIn } : {});
	if (!attack) return null;

	// A mark holds into the turns after the Damage, so it can still be cleared.
	if (change?.type === "dismissMark") {
		const marked = attack.gambits[change.index];
		if (!marked || marked.dismissed || !MARK_GAMBITS.includes(marked.key)) return null;
		return { ...attack, gambits: attack.gambits.map((entry, index) => (index === change.index ? { ...entry, dismissed: true } : entry)) };
	}
	// One Greater effect per Strong Gambit, and none once the foe has Saved against it (p10).
	if (change?.type === "greater") {
		const gambit = attack.gambits[change.index];
		const text = typeof change.text === "string" ? change.text.trim() : "";
		if (!gambit || gambit.strong !== "greater" || gambit.greater || gambitIgnored(gambit) || !text) return null;
		return { ...attack, gambits: attack.gambits.map((entry, index) => (index === change.index ? { ...entry, greater: text } : entry)) };
	}
	// The first Damage settles the card; the targets still waiting take theirs after.
	if (change?.type === "applied") return applyDamage(attack, change);
	if (isSettled(attack)) return null;
	// The one Strong Gambit its attacker Exerted for was had on another of a Blast's cards, or taken back there.
	if (change?.type === "exertHad") {
		return Boolean(attack.exertHad) === Boolean(change.had) ? null : { ...attack, exertHad: Boolean(change.had) };
	}

	switch (change?.type) {
		case "gambit": {
			if (!GAMBITS.includes(change.key) || !canFundGambit(attack, change.die)) return null;
			const strong = STRONG_GAMBITS.includes(change.strong) && gambitCanBeStrong(change.key) && canFundStrongGambit(attack, change.die) ? change.strong : null;
			// Strong by nothing but having Exerted, it's the one that was paid for.
			const exerted = strong && !strongByDie(attack, change.die) ? { exerted: dieMaker(attack, attack.dice[change.die]) } : {};
			// Declaring one closes the roll to anybody else joining (p8), even if it's taken back.
			return { ...attack, declared: true, gambits: [...attack.gambits, { key: change.key, die: change.die, strong, bonus: dismountBonus(change), save: null, dismissed: false, ...exerted, ...saveInOf(change), ...impairedWeaponOf(change) }] };
		}
		case "withdraw": {
			const index = attack.gambits.findIndex((gambit) => gambit.die !== null && gambit.die === change.die);
			// Once it's Saved against, carried out or its d6 rolled, only the Referee's `force` takes it back.
			if (index < 0 || (withdrawLocked(attack.gambits[index]) && change.force !== true)) return null;
			return { ...attack, gambits: attack.gambits.toSpliced(index, 1) };
		}
		case "focus": {
			// One Focus buys one Gambit, but for a weapon that has it buy a second (rules/sceptres.js): `again`, once.
			const focused = attack.feats.filter((feat) => feat.key === "focus" && feat.actor === change.actor).length;
			// Impaired Attacks can't benefit from Feats (p8), so in a joint Attack it's the one Focusing whose share counts.
			if (attackerImpaired(attack, change.actor) || !GAMBITS.includes(change.key) || focused > (change.again === true ? 1 : 0)) return null;
			const strong = STRONG_GAMBITS.includes(change.strong) && gambitCanBeStrong(change.key) && (focusCanBeStrong(attack, change.actor) || change.strongFocus === true) ? change.strong : null;
			const exerted = strong && change.strongFocus !== true && !focusStrong(attack, change.actor) ? { exerted: change.actor } : {};
			return {
				...attack,
				declared: true,
				// `payer` is whoever Focused, whose mark it is (p10).
				gambits: [...attack.gambits, { key: change.key, die: null, strong, bonus: dismountBonus(change), save: null, dismissed: false, ...exerted, focus: focusSave(change.save), payer: change.actor ?? null, ...saveInOf(change), ...impairedWeaponOf(change) }],
				feats: [...attack.feats, { key: "focus", actor: change.actor }]
			};
		}
		case "join":
			return joinAttack(attack, change);
		case "gambitSave": {
			const gambit = attack.gambits[change.index];
			// Each Gambit is Saved against once, and only when it offers a Save at all.
			if (!gambit || gambit.save || !gambitAllowsSave(gambit)) return null;
			if (!Number.isInteger(change.total) || !Number.isInteger(change.target)) return null;
			const save = { by: String(change.by ?? ""), total: change.total, target: change.target, passed: Boolean(change.passed) };
			// A Save rolled after a Deny comes after it, so it locks the Gambit as ever (withdrawLocked).
			const saved = ({ beforeDeny: _reopened, ...entry }) => ({ ...entry, save });
			return { ...attack, gambits: attack.gambits.map((entry, index) => (index === change.index ? saved(entry) : entry)) };
		}
		case "deny": {
			if (!attack.dice[change.die] || isDieSpent(attack, change.die) || hasUsedFeat(attack, "deny", change.actor)) return null;
			return {
				...attack,
				declared: true,
				// Gambits are chosen after any Deny (p8), so those already spent on a die may be chosen again.
				gambits: attack.gambits.map((gambit) => (gambit.die === null ? gambit : { ...gambit, beforeDeny: true })),
				dice: attack.dice.map((die, index) => (index === change.die ? { ...die, deniedBy: change.name } : die)),
				feats: [...attack.feats, { key: "deny", actor: change.actor }]
			};
		}
		case "reroll": {
			const results = Array.isArray(change.results) ? change.results : [];
			if (!canReroll(attack) || results.length !== attack.dice.length) return null;
			if (!results.every((result, index) => Number.isInteger(result) && result >= 1 && result <= attack.dice[index].faces)) return null;
			// Nobody joins once the pool has been rolled again, since all roll together (p8).
			const sorted = withDiceSorted(attack, attack.dice.map((die, index) => ({ ...die, result: results[index] })));
			return { ...sorted, declared: true, rerolled: { by: String(change.by ?? "") } };
		}
		case "sigil": {
			const die = attack.dice[change.die];
			const { value } = change;
			if (!die || isDieSpent(attack, change.die) || die.result !== change.from) return null;
			if (!canTurnDie(value, die.faces, die.result)) return null;
			const turned = attack.dice.map((each, index) => (index === change.die ? { ...each, result: value, adjusted: { by: String(change.by ?? ""), from: each.result } } : each));
			return { ...withDiceSorted(attack, turned), declared: true };
		}
		default:
			return null;
	}
}

/**
 * Record the Damage landing on some of an Attack's targets. The first settles
 * the card; after that only targeted Tokens still waiting can take it, so a
 * card at several targets owned by different users is applied by each. A
 * settled card takes Tokens with no names, as those deleted are closed out.
 * @param {AttackState} attack
 * @param {{names?: string[], tokens?: string[]}} change
 * @returns {AttackState|null}
 */
function applyDamage(attack, change) {
	const names = (Array.isArray(change.names) ? change.names : []).filter((name) => typeof name === "string" && name);
	const waiting = new Set(unappliedTargets(attack).map(({ uuid }) => uuid));
	const tokens = [...new Set(Array.isArray(change.tokens) ? change.tokens : [])].filter((uuid) => waiting.has(uuid));
	// Landing on somebody, or on Tokens since deleted. A card at nobody lands once; a card at
	// Tokens lands on each of them once.
	if (!names.length && !tokens.length) return null;
	if (attack.appliedTo.length && !tokens.length) return null;
	return { ...attack, appliedTo: [...attack.appliedTo, ...names], appliedTokens: [...(attack.appliedTokens ?? []), ...tokens] };
}

/**
 * Whether an Attack is done with: its Damage has landed, or every Token it was
 * aimed at has been dealt with, by its Damage or by being deleted.
 * @param {AttackState|null} attack
 * @returns {boolean}
 */
export function isSettled(attack) {
	if (!attack) return false;
	if (attack.appliedTo.length) return true;
	const done = new Set(attack.appliedTokens ?? []);
	return (attack.targets?.length ?? 0) > 0 && attack.targets.every(({ uuid }) => done.has(uuid));
}

/**
 * The targeted Tokens the Damage hasn't landed on yet. A card rolled with no
 * targets, or from before the Tokens were kept, is done once it lands.
 * @param {AttackState} attack
 * @returns {{uuid: string, name: string}[]}
 */
export function unappliedTargets(attack) {
	if (!attack || (attack.appliedTo.length && !attack.appliedTokens)) return [];
	const applied = new Set(attack.appliedTokens ?? []);
	return (attack.targets ?? []).filter(({ uuid }) => !applied.has(uuid));
}
