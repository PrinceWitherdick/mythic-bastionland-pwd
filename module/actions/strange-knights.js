/**
 * Strange Knights at the table (rules/strange-knights.js): the world setting
 * that brings them in, the realm a Knight is of, kept on their actor, and the
 * use of that realm's Feats, each paid for as its realm pays. One Feat of each
 * realm is used in the Attack window, where a Knight of the book has Smite;
 * the others from the sheet's Feats, or its menu. Off by default: they follow
 * a post on the blog of Chris McDowall, who made Mythic Bastionland, and who
 * calls them neither polished nor tested.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { renderOpenWindows } from "../apps/ui.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { postCard, t } from "../chat/cards.js";
import { FEAT_MARK_FLAG, combatPlace } from "../chat/gambit-marks.js";
import { pickPoint } from "../canvas/point-pick.js";
import { deletionUpdate, setOrDeleteEntry } from "../compat.js";
import { FEAT_MARKS } from "../rules/feat-marks.js";
import { isKnight } from "../rules/knight-types.js";
import {
	STRANGE_GUARD, STRANGE_KNIGHTS_SETTING, STRANGE_LOSS, STRANGE_OATH_FLAG, STRANGE_ORDERS, STRANGE_ORDER_FLAG, STRANGE_ORDER_KEYS,
	gambleResult, strangeAttackFeat, strangeBar, strangeOathLines, strangeOrderIn
} from "../rules/strange-knights.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";
import { SYSTEM_ID } from "../system-id.js";
import { keepLastingDice, placesInCombat } from "./lasting-dice.js";
import { causedBy } from "./ledger.js";
import { rollVirtueLosses } from "./virtue-loss.js";

export { STRANGE_KNIGHTS_SETTING, STRANGE_ORDER_FLAG };

/** @returns {boolean} Whether Strange Knights are in use. */
export const strangeKnightsOn = () => blogRuleOn(STRANGE_KNIGHTS_SETTING);

const STRANGE_ICON = "fa-solid fa-compass";

const abbr = (virtue) => t(`virtues.${virtue}.abbr`);
const featName = (feat) => t(`strangeKnights.feats.${feat.key}.name`);
const conditionsOf = (actor) => ({ fatigued: Boolean(actor.system.fatigued), ...actor.system.conditions });

/**
 * @param {Actor|null|undefined} actor
 * @returns {string|null} The realm they're of, where they're a Strange Knight.
 */
export const strangeOrderOf = (actor) => strangeOrderIn({ [STRANGE_ORDER_FLAG]: actor?.getFlag?.(SYSTEM_ID, STRANGE_ORDER_FLAG) });

/**
 * @param {Actor|null|undefined} actor
 * @returns {string|null} The realm whose Feats are theirs now: none while Strange Knights aren't in use.
 */
export const strangeNow = (actor) => (strangeKnightsOn() ? strangeOrderOf(actor) : null);

/**
 * Register the setting, and put Strange Knights in the menu of a Knight's
 * sheet while it's on. Called during init.
 */
export function registerStrangeKnights() {
	registerBlogRule(STRANGE_KNIGHTS_SETTING, "strangeKnights.setting", () => renderOpenWindows("bastionland-sheet"));
	addActorMenuEntry((actor) => (strangeKnightsOn() && isKnight(actor) && !actor.system?.isSquire
		? { action: "bastionlandStrangeKnight", icon: STRANGE_ICON, label: "bastionland.strangeKnights.menu", onClick: () => chooseStrangeOrder(actor) }
		: null));
}

/**
 * Ask which realm a Knight is of, and keep it. Choosing none makes them a
 * Knight of the book again.
 * @param {Actor} actor
 * @returns {Promise<string|null|undefined>} The realm chosen, null for none, or undefined if the window was closed.
 */
export async function chooseStrangeOrder(actor) {
	if (!strangeKnightsOn() || !actor?.isOwner) return undefined;
	const picked = await chooseOne([
		...STRANGE_ORDER_KEYS.map((key) => ({ key, name: t(`strangeKnights.orders.${key}.name`), detail: t(`strangeKnights.orders.${key}.detail`) })),
		{ key: null, name: t("strangeKnights.none.name"), detail: t("strangeKnights.none.detail") }
	], {
		title: t("strangeKnights.choose.title", { name: actor.name }),
		message: t("strangeKnights.choose.which"),
		intro: t("strangeKnights.choose.intro"),
		icon: STRANGE_ICON,
		ok: t("strangeKnights.choose.ok"),
		full: true,
		unchosen: true
	});
	if (!picked) return undefined;
	// Another realm's Oath isn't theirs, so the lines written for the one they leave go with it.
	const leaves = picked.key !== strangeOrderOf(actor) && actor.getFlag(SYSTEM_ID, STRANGE_OATH_FLAG);
	await actor.update({
		...Object.fromEntries([setOrDeleteEntry(`flags.${SYSTEM_ID}.${STRANGE_ORDER_FLAG}`, picked.key)]),
		...(leaves ? deletionUpdate(`flags.${SYSTEM_ID}.${STRANGE_OATH_FLAG}`) : {})
	});
	return picked.key;
}

/**
 * How a Feat's cost reads on a line: what it costs, and what bars it.
 * @param {string} cost Its realm's way of paying.
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @param {boolean} [brief] The few words a sheet has room for.
 * @returns {string}
 */
function costLine(cost, feat, brief = false) {
	const paid = t(`strangeKnights.${brief ? "sheetCosts" : "costs"}.${cost}`, { virtue: abbr(feat.virtue) });
	return feat.barred ? `${paid} ${t("strangeKnights.barredWhen", { condition: t(`conditions.${feat.barred}.label`) })}` : paid;
}

/**
 * A Strange Knight's Feats as their sheet lists them, in place of the book's three.
 * @param {Actor} actor
 * @returns {{name: string, summary: string, cost: string}[]|null} Null for a Knight of the book.
 */
export function strangeFeatRows(actor) {
	const order = strangeNow(actor);
	if (!order) return null;
	const { cost, feats } = STRANGE_ORDERS[order];
	return feats.map((feat) => ({ name: featName(feat), summary: t(`strangeKnights.feats.${feat.key}.detail`), cost: costLine(cost, feat, true) }));
}

/**
 * The Oath a Strange Knight's sheet shows in place of the book's: named for
 * their realm, its three lines theirs to write in, since the post's own words
 * aren't kept here.
 * @param {Actor} actor
 * @returns {{label: string, hint: string, lines: {name: string, value: string, label: string}[]}|null} Null for a Knight of the book.
 */
export function strangeOath(actor) {
	const order = strangeNow(actor);
	if (!order) return null;
	return {
		label: t(`strangeKnights.orders.${order}.oath`),
		hint: t("strangeKnights.oath.hint"),
		lines: strangeOathLines(actor.getFlag(SYSTEM_ID, STRANGE_OATH_FLAG)).map((value, index) => ({
			name: `flags.${SYSTEM_ID}.${STRANGE_OATH_FLAG}.${index}`,
			value,
			label: t("strangeKnights.oath.line", { number: index + 1 })
		}))
	};
}

/**
 * What the sheet's Use a Feat opens: their realm's Feats that aren't used in
 * an Attack, each paid for as it's chosen. A Knight of no realm yet is asked
 * theirs first.
 * @param {Actor} actor A Knight this user owns.
 * @returns {Promise<unknown>}
 */
export async function strangeKnight(actor) {
	if (!strangeKnightsOn() || !actor?.isOwner) return null;
	const order = strangeOrderOf(actor);
	if (!order) return chooseStrangeOrder(actor);
	const { cost, feats } = STRANGE_ORDERS[order];
	const inAttack = strangeAttackFeat(order);
	const picked = await chooseOne(feats.filter((feat) => feat !== inAttack).map((feat) => ({
		feat,
		name: featName(feat),
		detail: `${t(`strangeKnights.feats.${feat.key}.detail`)} ${costLine(cost, feat)}`
	})), {
		title: t("strangeKnights.use.title", { name: actor.name, order: t(`strangeKnights.orders.${order}.name`) }),
		message: t("strangeKnights.use.which"),
		intro: t("strangeKnights.use.intro", { feat: featName(inAttack) }),
		icon: STRANGE_ICON,
		ok: t("strangeKnights.use.ok"),
		full: true,
		unchosen: true
	});
	return picked ? useStrangeFeat(actor, order, picked.feat) : null;
}

/**
 * @param {Actor} actor
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @returns {boolean} Whether they may use it as they stand, warned why where they can't.
 */
function mayUse(actor, feat) {
	const bar = strangeBar(feat, conditionsOf(actor));
	if (bar) ui.notifications.warn(t("strangeKnights.barred", { name: actor.name, feat: featName(feat), condition: t(`conditions.${bar}.label`) }));
	return !bar;
}

/**
 * @typedef {object} StrangeCost What using a Feat costs this time, rolled and not yet paid.
 * @property {boolean} used Whether the Feat takes effect: a Tundra Feat's 1 loses it.
 * @property {"ruin"|"fatigue"|"free"|null} gamble How a Tundra Feat's d6 fell.
 * @property {Roll[]} rolls
 * @property {object} update What it does to their sheet.
 * @property {string[]} said Each cost in words, for the card.
 */

/**
 * Roll what a Feat costs, as its realm pays, writing nothing yet.
 * @param {Actor} actor
 * @param {string} order One of STRANGE_ORDER_KEYS.
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @returns {Promise<StrangeCost>}
 */
async function rollStrangeCost(actor, order, feat) {
	const cost = { used: true, gamble: null, rolls: [], update: {}, said: [] };
	const way = STRANGE_ORDERS[order].cost;
	if (way === "loss") {
		const lost = await rollVirtueLosses(actor, [{ virtue: feat.virtue, dice: STRANGE_LOSS }]);
		Object.assign(cost.update, lost.update);
		for (const { roll, from, to } of lost.taken) {
			cost.rolls.push(roll);
			cost.said.push(t("strangeKnights.paid.loss", { amount: roll.total, virtue: abbr(feat.virtue), from, to }));
		}
	} else if (way === "fatigue") {
		cost.update["system.fatigued"] = true;
		cost.said.push(t("strangeKnights.paid.fatigue"));
	} else {
		const roll = await new Roll("1d6").evaluate();
		cost.rolls.push(roll);
		cost.gamble = gambleResult(roll.total);
		if (cost.gamble !== "free") cost.update["system.fatigued"] = true;
		if (cost.gamble === "ruin") {
			cost.used = false;
			if (typeof actor.system.virtues?.[feat.virtue]?.value === "number") cost.update[`system.virtues.${feat.virtue}.value`] = 0;
		}
		cost.said.push(t(`strangeKnights.paid.gamble.${cost.gamble}`, { d6: roll.total, virtue: abbr(feat.virtue) }));
	}
	return cost;
}

/**
 * Pay a cost already rolled, and tell the table on a card what the Feat does.
 * @param {Actor} actor
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @param {StrangeCost} cost
 * @param {string[]} [more] What else is said of it, after its cost.
 * @param {import("../rules/feat-marks.js").FeatMark|null} [mark] What it holds over the turns to come, kept on the card.
 */
async function payStrangeCost(actor, feat, cost, more = [], mark = null) {
	if (Object.keys(cost.update).length) await actor.update(cost.update, causedBy("feat"));
	const does = cost.used ? t(`strangeKnights.feats.${feat.key}.detail`) : "";
	await postCard(actor, "note", { icon: STRANGE_ICON, text: [t("strangeKnights.used", { name: actor.name, feat: featName(feat) }), ...cost.said, ...more, does].filter(Boolean).join(" ") }, { rolls: cost.rolls, ...(mark ? { flags: { [SYSTEM_ID]: { [FEAT_MARK_FLAG]: mark } } } : {}) });
}

/**
 * What a Curse or a Roar holds over the turns to come, for the card it's told
 * on: only while their fight is running, since nobody has a next turn outside it.
 * @param {Actor} actor
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @param {Actor|null} target Who is Cursed.
 * @returns {import("../rules/feat-marks.js").FeatMark|null}
 */
function lastingMark(actor, feat, target) {
	const place = FEAT_MARKS.includes(feat.key) ? combatPlace() : null;
	if (!place || (feat.key === "curse" && !target)) return null;
	if (!(game.combat.turns ?? []).some((combatant) => combatant.actor?.uuid === actor.uuid)) return null;
	return { key: feat.key, by: actor.uuid, byName: actor.name, place, target: target?.uuid ?? null };
}

/**
 * Move a Knight's Token at once to a spot their player clicks, as Gust does:
 * anywhere they can see, whatever stands between. A spot out of sight is
 * refused and another may be clicked; giving up leaves them to move it by hand.
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether it moved.
 */
async function gustTo(actor) {
	const token = canvas?.ready ? actor.getActiveTokens?.(false, false)[0] : null;
	if (!token) return false;
	const seen = (point) => {
		const visible = !canvas.scene?.tokenVision || canvas.visibility.testVisibility(point, { tolerance: 1 });
		if (!visible) ui.notifications.warn(t("strangeKnights.gust.unseen"));
		return visible;
	};
	const point = await pickPoint(t("strangeKnights.gust.where", { name: actor.name }), seen);
	if (!point) return false;
	const { document } = token;
	const spot = document.getSnappedPosition({ x: point.x - token.w / 2, y: point.y - token.h / 2, elevation: document.elevation });
	await document.move({ x: spot.x, y: spot.y, action: "blink" }, { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
	return true;
}

/**
 * Whoever a Feat is turned on: the one Token they target, or else somebody
 * chosen from the others in their fight, as Hate at whoever Wounded them, or a Curse.
 * @param {Actor} actor
 * @param {"hate"|"curse"} feat
 * @returns {Promise<Actor|null|undefined>} Null outside a Combat with nobody targeted, or undefined if the window was closed.
 */
async function whoItsFor(actor, feat) {
	const targeted = [...(game.user?.targets ?? [])].map((token) => token.actor).filter((each) => each && each !== actor);
	if (targeted.length === 1) return targeted[0];
	const others = placesInCombat(actor).slice(0, 1)
		.flatMap(({ combat }) => [...combat.combatants])
		.map((combatant) => combatant.actor)
		.filter((each) => each && each.uuid !== actor.uuid);
	if (!others.length) return null;
	return (await chooseOne(others, {
		title: t(`strangeKnights.${feat}.title`, { name: actor.name }),
		message: t(`strangeKnights.${feat}.which`),
		icon: STRANGE_ICON,
		ok: t(`strangeKnights.${feat}.ok`)
	})) ?? undefined;
}

/**
 * Use one of a Strange Knight's Feats from their sheet: its cost is paid as
 * its realm pays, any Guard it gives back is given, and a card tells the table
 * what it does. A Curse or a Roar holds over the turns to come, read back off
 * that card (chat/gambit-marks.js), and Gust moves their Token to a spot they click. Hate keeps its die for their next Attack at whoever Wounded
 * them, asked before anything is paid, and Dominate goes on to that Attack at
 * once. A Feat barred by how they stand is refused with a word why.
 * @param {Actor} actor
 * @param {string} order One of STRANGE_ORDER_KEYS.
 * @param {import("../rules/strange-knights.js").StrangeFeat} feat
 * @returns {Promise<{used: boolean, cost?: string}|null>} Whether the Feat took effect, and how its d6 fell for a
 *   Tundra Feat. Null where it wasn't used, and so cost nothing.
 */
export async function useStrangeFeat(actor, order, feat) {
	if (!mayUse(actor, feat)) return null;
	const grudge = feat.when === "wounded" && Boolean(feat.die);
	const foe = grudge || feat.key === "curse" ? await whoItsFor(actor, grudge ? "hate" : "curse") : null;
	// The window asking who was closed, so they think better of it.
	if (foe === undefined) return null;
	const cost = await rollStrangeCost(actor, order, feat);
	const more = [];
	// The Guard a Feat gives back, never past what they have at most.
	const guard = actor.system.guard;
	if (cost.used && feat.guard && guard) {
		const back = feat.guard === "full" ? null : await new Roll(STRANGE_GUARD).evaluate();
		if (back) cost.rolls.push(back);
		const to = Math.min(guard.max, feat.guard === "full" ? guard.max : guard.value + back.total);
		cost.update["system.guard.value"] = to;
		more.push(t("strangeKnights.guard", { from: guard.value, to }));
	}
	// A die for their next Attack at whoever Wounded them. Only somebody in a Combat can keep one, so anybody
	// else is told to add it themselves.
	if (cost.used && grudge) {
		const kept = foe ? await keepLastingDice(actor, [{ faces: feat.die, label: t("strangeKnights.hate.die"), against: foe.uuid, againstName: foe.name, once: true }]) : false;
		more.push(kept ? t("strangeKnights.hate.kept", { faces: feat.die, name: foe.name }) : t("strangeKnights.hate.byHand", { faces: feat.die }));
	}
	const mark = cost.used ? lastingMark(actor, feat, foe) : null;
	if (cost.used && feat.key === "curse" && foe) more.push(t("strangeKnights.curse.laid", { name: foe.name }));
	// Outside a running fight there are no turns to count it by, so the table does.
	if (cost.used && FEAT_MARKS.includes(feat.key) && !mark) more.push(t("strangeKnights.marks.byHand"));
	await payStrangeCost(actor, feat, cost, more, mark);
	if (cost.used && feat.key === "gust") await gustTo(actor);
	if (cost.used && feat.when === "again") {
		// Brought in as it's wanted: the Attack window reads this module for the Feat it offers.
		const { attack } = await import("./attack.js");
		await attack(actor);
	}
	return { used: cost.used, ...(cost.gamble ? { cost: cost.gamble } : {}) };
}

/**
 * The Feat the Attack window offers a Strange Knight, where a Knight of the
 * book is offered Smite.
 * @param {Actor} actor
 * @param {object} [standing]
 * @param {boolean} [standing.impaired] Impaired as the window opens, so no Feat can help the blow.
 * @returns {{label: string, hint: string, disabled: boolean}|null} Null for anybody else.
 */
export function strangeAttackOffer(actor, { impaired = false } = {}) {
	const order = strangeNow(actor);
	const feat = strangeAttackFeat(order);
	if (!feat) return null;
	const bar = strangeBar(feat, conditionsOf(actor));
	return {
		label: t("strangeKnights.attack.use", { feat: featName(feat), does: t(`strangeKnights.attack.${feat.key}`) }),
		hint: bar
			? t("strangeKnights.barred", { name: actor.name, feat: featName(feat), condition: t(`conditions.${bar}.label`) })
			: costLine(STRANGE_ORDERS[order].cost, feat),
		disabled: Boolean(bar) || impaired
	};
}

/**
 * @param {Actor} actor
 * @param {{strange?: unknown}} choice The Attack window's form data.
 * @returns {boolean} Whether the Feat ticked there would make the blow a Blast.
 */
export const strangeBlast = (actor, choice) => Boolean(choice?.strange) && Boolean(strangeAttackFeat(strangeNow(actor))?.blast);

/**
 * @typedef {object} StrangePlan A Strange Knight's Feat declared for an Attack, its cost rolled.
 * @property {string} name
 * @property {number|null} die The die it adds to the blow. A Feat lost on its d6 adds nothing.
 * @property {boolean} blast
 * @property {boolean} doubles
 * @property {() => Promise<void>} pay Pays the cost and tells the table, once the Attack is made.
 */

/**
 * Declare a Strange Knight's Feat for the Attack being made: refused with a
 * word why where they can't use it, or the blow isn't the kind it needs;
 * otherwise its cost is rolled, to be paid as the Attack is made.
 * @param {Actor} actor
 * @param {object} [blow]
 * @param {boolean} [blow.charging] The Attack is a charge.
 * @returns {Promise<StrangePlan|null>} Null where no Feat is used.
 */
export async function planStrangeFeat(actor, { charging = false } = {}) {
	const order = strangeNow(actor);
	const feat = strangeAttackFeat(order);
	if (!feat || !mayUse(actor, feat)) return null;
	if (feat.needs === "charge" && !charging) {
		ui.notifications.warn(t("strangeKnights.attack.needsCharge", { feat: featName(feat) }));
		return null;
	}
	const cost = await rollStrangeCost(actor, order, feat);
	return {
		name: featName(feat),
		die: cost.used ? feat.die ?? null : null,
		blast: cost.used && Boolean(feat.blast),
		doubles: cost.used && Boolean(feat.doubles),
		pay: () => payStrangeCost(actor, feat, cost)
	};
}
