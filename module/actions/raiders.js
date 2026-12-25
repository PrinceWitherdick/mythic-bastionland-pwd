/**
 * Raider Mode at the table (rules/raiders.js): the world setting that brings
 * it in, and Make Them a Raider in a Knight's sheet menu, which asks the three
 * choices and makes that Knight a Raider: of no Knight's page, their Virtues
 * and Guard rolled where they weren't yet, knowing only the Feats their
 * choices gave. Nothing of the system's adds to the Actors directory, so a
 * Raider begins as any Knight does, with Create Actor, and the same menu
 * makes them a Knight again. Their sheet counts Gold where a Knight's counts
 * Glory. The Referee's Toolkit launches the Longship they serve on, with the
 * Sea Wolf who leads it and its crew, and draws a Grand Company's lots. Off by default: it
 * follows a post on the blog of Chris McDowall, who made Mythic Bastionland,
 * and who calls it untested.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { confirmDialog, renderOpenWindows } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { DEFAULT_START, startFor } from "../rules/creation.js";
import { KNIGHT_TYPE } from "../rules/knight-types.js";
import { GOLD_RANKS, RAIDER_CREW, RAIDER_LISTS, RAIDER_LIST_KEYS, RAIDER_SHIP, SEA_WOLF, goldStanding, grandCompanyDraw, nextGoldStanding, raiderMade } from "../rules/raiders.js";
import { actorFromStatBlock } from "../rules/stat-blocks.js";
import { escapeHTML } from "../rules/text.js";
import { VIRTUES, hasUnrolledVirtues } from "../rules/virtues.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";
import { SYSTEM_ID } from "../system-id.js";
import { fillKnightByHand, isUnchosen } from "./new-knight.js";
import { addRefereeRoll } from "./referee-extras.js";

/** The world setting that brings Raider Mode in. */
export const RAIDER_MODE_SETTING = "raiderMode";

/** The actor flag a Raider carries: their three choices, and the Feats those gave, as `{birth, childhood, now, feats}`. */
export const RAIDER_FLAG = "raider";

/** @returns {boolean} Whether Raider Mode is in use. */
export const raiderModeOn = () => blogRuleOn(RAIDER_MODE_SETTING);

const RAIDER_ICON = "fa-solid fa-sailboat";

/** The item flag marking what making a Raider gave them, so unmaking one can take their knacks away again. */
const RAIDER_ITEM_FLAG = "raiderGave";

/** The actor flag marking the Longship, its Sea Wolf and its crew, so a second isn't launched over the first. */
const RAIDER_SHIP_FLAG = "raiderShip";

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether they were made a Raider.
 */
export const isRaider = (actor) => Boolean(actor?.getFlag?.(SYSTEM_ID, RAIDER_FLAG));

/**
 * Register the setting, the Time page's button for the Referee's tools, and
 * Make Them a Raider in the menu of a Knight's sheet, each there while it's on.
 * Called during init.
 */
export function registerRaiders() {
	registerBlogRule(RAIDER_MODE_SETTING, "raiders.setting", () => renderOpenWindows("bastionland-sheet"));
	addRefereeRoll({ key: "raiderTools", name: "raiders.tools.button", detail: "raiders.tools.hint", icon: RAIDER_ICON, listed: false, shown: raiderModeOn, run: raiderTools });
	addActorMenuEntry((actor) => {
		// A Knight a player may play: not one the Referee plays, or a Squire.
		if (!raiderModeOn() || actor.type !== KNIGHT_TYPE || actor.system?.isSquire) return null;
		// Somebody a Raider already is offered the way back.
		return isRaider(actor)
			? { action: "bastionlandUnmakeRaider", icon: RAIDER_ICON, label: "bastionland.raiders.unmake.button", onClick: () => unmakeRaider(actor) }
			: { action: "bastionlandMakeRaider", icon: RAIDER_ICON, label: "bastionland.raiders.new.button", onClick: () => makeRaider(actor) };
	});
}

/**
 * What a Raider's sheet shows where a Knight's shows Glory and Rank: their
 * Gold, kept in the same box, and their standing among Raiders by it.
 * @param {Actor} actor
 * @returns {{label: string, hint: string, heading: string, headingHint: string, ranks: object[], next: string}|null} Null for anybody else.
 */
export function raiderStanding(actor) {
	if (!isRaider(actor)) return null;
	const gold = actor.system.glory;
	const standing = goldStanding(gold);
	const next = nextGoldStanding(gold);
	return {
		label: t("raiders.gold.label"),
		hint: t("raiders.gold.hint"),
		heading: t("raiders.gold.standing"),
		headingHint: t("raiders.gold.standingHint"),
		ranks: GOLD_RANKS.map(({ key, gold: mark }) => ({ key, glory: mark, label: t(`raiders.gold.ranks.${key}`), worthy: t(`raiders.gold.worth.${key}`), active: key === standing })),
		next: next ? t("raiders.gold.toNext", { needed: next.needed, rank: t(`raiders.gold.ranks.${next.key}`) }) : t("raiders.gold.highest")
	};
}

/**
 * Ask a Raider's three choices, one list after another.
 * @returns {Promise<Record<string, string>|null>} One key from each list, or null if a window was closed.
 */
async function askRaiderChoices() {
	const chosen = {};
	for (const [at, list] of RAIDER_LIST_KEYS.entries()) {
		const picked = await chooseOne(RAIDER_LISTS[list].map(({ key }) => ({ key, name: t(`raiders.choices.${key}.name`), detail: t(`raiders.choices.${key}.detail`) })), {
			title: t("raiders.new.title"),
			message: t(`raiders.lists.${list}`),
			intro: t("raiders.new.intro", { step: at + 1, steps: RAIDER_LIST_KEYS.length }),
			icon: RAIDER_ICON,
			ok: t(at + 1 < RAIDER_LIST_KEYS.length ? "raiders.new.next" : "raiders.new.make"),
			full: true,
			unchosen: true
		});
		if (!picked) return null;
		chosen[list] = picked.key;
	}
	return chosen;
}

/**
 * @param {{key: string, type: string, system?: object}} item From the rules.
 * @returns {object} Item data, named in the world's words.
 */
const itemData = ({ key, type, system = {} }) => ({ type, name: t(`raiders.items.${key}`), system: foundry.utils.deepClone(system), flags: { [SYSTEM_ID]: { [RAIDER_ITEM_FLAG]: "kit" } } });

/**
 * A Raider's knacks as Abilities to read on their sheet: each choice in its
 * own words, and how Gold is won and what it makes of them.
 * @param {string[]} knacks The keys of their three choices.
 * @returns {object[]} Item data.
 */
function knackItems(knacks) {
	const ranks = GOLD_RANKS.map(({ key, gold }) => t("raiders.gold.rank", { gold, rank: t(`raiders.gold.ranks.${key}`) })).join(" ");
	const said = (name, text) => ({ type: "ability", name, system: { description: `<p>${escapeHTML(text)}</p>` }, flags: { [SYSTEM_ID]: { [RAIDER_ITEM_FLAG]: "knack" } } });
	return [
		...knacks.map((key) => said(t(`raiders.choices.${key}.name`), t(`raiders.choices.${key}.detail`))),
		said(t("raiders.gold.name"), `${t("raiders.gold.text")} ${ranks}`)
	];
}

/**
 * Make a Knight a Raider: ask their three choices, roll their Virtues and
 * Guard as a Knight newly come to the Realm rolls theirs, unless they're
 * rolled already, and give them what the choices gave. They keep no Knight's
 * page, and a card shows the dice. A Raider whose choices all match another's
 * is told so, since the two must fight until one changes.
 * @param {Actor} actor A Knight this user owns.
 * @returns {Promise<Actor|null>} Null if a window was closed.
 */
export async function makeRaider(actor) {
	if (!raiderModeOn() || !actor?.isOwner || isRaider(actor)) return null;
	const chosen = await askRaiderChoices();
	const made = chosen ? raiderMade(chosen) : null;
	if (!made) return null;
	const start = startFor(DEFAULT_START);
	const rolls = [];
	const update = { "system.knightType": "", [`flags.${SYSTEM_ID}.${RAIDER_FLAG}`]: { ...chosen, feats: made.feats } };
	const scores = [];
	if (hasUnrolledVirtues(actor.system)) {
		const rolled = async (formula, path, label) => {
			const roll = await new Roll(formula).evaluate();
			rolls.push(roll);
			Object.assign(update, { [`${path}.value`]: roll.total, [`${path}.max`]: roll.total });
			scores.push(`${label} ${roll.total}`);
		};
		for (const virtue of VIRTUES) await rolled(start.virtues, `system.virtues.${virtue}`, t(`virtues.${virtue}.abbr`));
		await rolled(start.guard, "system.guard", t("guard.abbr"));
	}
	const same = game.actors.filter((other) => {
		const theirs = other !== actor && !other.system?.slain ? other.getFlag(SYSTEM_ID, RAIDER_FLAG) : null;
		return theirs && RAIDER_LIST_KEYS.every((list) => theirs[list] === chosen[list]);
	});
	await actor.update(update);
	await actor.createEmbeddedDocuments("Item", [...made.items.map(itemData), ...knackItems(made.knacks)]);
	// A Knight made blank shows their whole sheet now, as one filled in by hand does.
	if (isUnchosen(actor)) await fillKnightByHand(actor);
	const knacks = made.knacks.map((key) => t(`raiders.choices.${key}.name`)).join(", ");
	const clash = same.length ? ` ${t("raiders.new.same", { names: same.map((other) => other.name).join(", ") })}` : "";
	const said = scores.length ? t("raiders.new.made", { name: actor.name, knacks, scores: scores.join(", ") }) : t("raiders.new.madeUnrolled", { name: actor.name, knacks });
	await postCard(actor, "note", { icon: RAIDER_ICON, text: `${said}${clash}` }, { rolls });
	return actor;
}

/**
 * Make a Raider a Knight again, at their player's word: they keep what they
 * carry, their Virtues and their Gold as Glory, and lose the knacks their
 * choices gave, so every Feat is theirs again and a Knight's page can be chosen.
 * @param {Actor} actor A Raider this user owns.
 * @returns {Promise<Actor|null>} Null if they weren't one, or the window was closed.
 */
export async function unmakeRaider(actor) {
	if (!actor?.isOwner || !isRaider(actor)) return null;
	if (!(await confirmDialog({ title: t("raiders.unmake.title", { name: actor.name }), icon: RAIDER_ICON, message: t("raiders.unmake.message", { name: escapeHTML(actor.name) }) }))) return null;
	const knacks = Array.from(actor.items ?? []).filter((item) => item.type === "ability" && item.getFlag?.(SYSTEM_ID, RAIDER_ITEM_FLAG) === "knack").map((item) => item.id);
	if (knacks.length) await actor.deleteEmbeddedDocuments("Item", knacks);
	await actor.unsetFlag(SYSTEM_ID, RAIDER_FLAG);
	await postCard(actor, "note", { icon: RAIDER_ICON, text: t("raiders.unmake.done", { name: actor.name }) });
	return actor;
}

/** @returns {Actor[]} The Longship, its Sea Wolf and its crew, where one was launched and still sails. */
const shipAndCrew = () => game.actors.filter((actor) => actor.getFlag?.(SYSTEM_ID, RAIDER_SHIP_FLAG));

/**
 * Launch the Longship the Raiders serve on: the ship itself, a structure the
 * players can open; the Sea Wolf who leads it, their Virtues and Guard rolled;
 * and the rest of the crew as one Warband. All are armed from what the ship
 * holds. One ship sails at a time. GMs only.
 * @returns {Promise<Actor[]|null>} The three made, or those already sailing; null for a player, or while Raider Mode isn't in use.
 */
export async function launchLongship() {
	if (!game.user.isGM || !raiderModeOn()) return null;
	const sailing = shipAndCrew();
	if (sailing.length) {
		ui.notifications.info(t("raiders.ship.already", { names: sailing.map((actor) => actor.name).join(", ") }));
		sailing.find((actor) => actor.type === "structure")?.sheet?.render(true);
		return sailing;
	}
	const rolls = [];
	const rolled = async (formula) => {
		const roll = await new Roll(formula).evaluate();
		rolls.push(roll);
		return { value: roll.total, max: roll.total };
	};
	const virtues = {};
	for (const virtue of VIRTUES) virtues[virtue] = await rolled(SEA_WOLF.virtues);
	const guard = await rolled(SEA_WOLF.guard);
	// Armed as the book's own stat blocks are read, from a line set out as it prints them.
	const names = Object.fromEntries(["shield", "axe", "javelins", "blade"].map((key) => [key, t(`raiders.items.${key}`)]));
	const arms = `A1 (${names.shield}), ${names.axe} (d8 hefty), ${names.shield} (d4), 3 ${names.javelins} (d6), ${names.blade} (d6)`;
	const armed = (name) => actorFromStatBlock({ name, stats: null, lines: [arms] }, { attackName: t("raiders.items.blade") });
	const mark = { flags: { [SYSTEM_ID]: { [RAIDER_SHIP_FLAG]: true } } };
	const wolf = armed(t("raiders.ship.wolf"));
	const crew = armed(t("raiders.ship.crew"));
	const fixed = (value) => ({ value, max: value });
	const made = await Actor.implementation.createDocuments([
		{
			...mark,
			type: "structure",
			name: t("raiders.ship.name"),
			// The Raiders serve aboard, so their players can open it.
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			system: { kind: "ship", guard: fixed(RAIDER_SHIP.guard), armour: RAIDER_SHIP.armour, carries: t("raiders.ship.carries") }
		},
		{ ...mark, type: "npc", name: wolf.name, items: wolf.items, system: { ...wolf.system, virtues, guard, notes: `<p>${escapeHTML(t("raiders.ship.wolfNote", { gold: SEA_WOLF.gold }))}</p>` } },
		{
			...mark,
			type: "npc",
			name: crew.name,
			items: crew.items,
			system: { ...crew.system, scale: "warband", virtues: Object.fromEntries(VIRTUES.map((virtue) => [virtue, fixed(RAIDER_CREW[virtue])])), guard: fixed(RAIDER_CREW.guard) }
		}
	]);
	const scores = [...VIRTUES.map((virtue) => `${t(`virtues.${virtue}.abbr`)} ${virtues[virtue].value}`), `${t("guard.abbr")} ${guard.value}`].join(", ");
	await postCard(null, "note", { icon: RAIDER_ICON, text: t("raiders.ship.made", { scores }) }, { rolls });
	return made;
}

/**
 * Draw a Grand Company's lots, one for each player: a Knight, a Squire or a
 * Raider, with each kind somebody's where there are players enough. A card
 * tells the table who drew what, and how each is made. GMs only.
 * @returns {Promise<{name: string, kind: string}[]|null>} Who drew what; null for a player, with no players, or while Raider Mode isn't in use.
 */
export async function drawGrandCompany() {
	if (!game.user.isGM || !raiderModeOn()) return null;
	const players = game.users.filter((user) => !user.isGM);
	if (!players.length) {
		ui.notifications.warn(t("raiders.grand.nobody"));
		return null;
	}
	const kinds = grandCompanyDraw(players.length);
	const drawn = players.map((user, index) => ({ name: user.name, kind: kinds[index] }));
	await postCard(null, "report", {
		title: t("raiders.grand.name"),
		tagline: t("raiders.grand.tagline"),
		entries: drawn.map(({ name, kind }) => ({ name, pursuit: t(`raiders.grand.kinds.${kind}.name`), lines: [t(`raiders.grand.kinds.${kind}.made`)] })),
		hint: t("raiders.grand.hint")
	});
	return drawn;
}

/**
 * What the Referee's Toolkit offers for Raider Mode: the Longship launched, or
 * a Grand Company's lots drawn. GMs only.
 * @returns {Promise<unknown>} Null if the window was closed.
 */
export async function raiderTools() {
	if (!game.user.isGM || !raiderModeOn()) return null;
	const tools = [{ key: "ship", run: launchLongship }, { key: "grand", run: drawGrandCompany }];
	const picked = await chooseOne(tools.map((tool) => ({ ...tool, name: t(`raiders.${tool.key}.name`), detail: t(`raiders.${tool.key}.detail`) })), {
		title: t("raiders.tools.title"),
		message: t("raiders.tools.which"),
		icon: RAIDER_ICON,
		ok: t("raiders.tools.ok"),
		full: true,
		unchosen: true
	});
	return picked ? picked.run() : null;
}
