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
import { confirmDialog } from "../apps/ui.js";
import { blogRuleOn, registerBlogRule, ruleFlag } from "../blog-setting.js";
import { playsActor, postCard, registerCardButtons, statLabels, t, warn } from "../chat/cards.js";
import { DEFAULT_START, startFor } from "../rules/creation.js";
import { KNIGHT_TYPE } from "../rules/knight-types.js";
import { GOLD_RANKS, RAIDER_CREW, RAIDER_FLAG, RAIDER_LISTS, RAIDER_LIST_KEYS, RAIDER_MODE_SETTING, RAIDER_SHIP, SEA_WOLF, choseAlike, goldStanding, grandCompanyDraw, nextGoldStanding, raiderChanged, raiderMade } from "../rules/raiders.js";
import { actorFromStatBlock, formatStatLine } from "../rules/stat-blocks.js";
import { escapeHTML, paragraphs } from "../rules/text.js";
import { VIRTUES, hasUnrolledVirtues, track } from "../rules/virtues.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";
import { SYSTEM_ID } from "../system-id.js";
import { fillKnightByHand, isUnchosen, rollStartScores } from "./new-knight.js";
import { addRefereeRoll } from "./referee-extras.js";
import { ponySystem } from "../rules/squires.js";
import { linkedActor, madeLinked, madeOwnership, shareMade } from "./belonging.js";
import { challengeToDuel } from "./duel.js";

/** @returns {boolean} Whether Raider Mode is in use. */
export const raiderModeOn = () => blogRuleOn(RAIDER_MODE_SETTING);

const RAIDER_ICON = "fa-solid fa-sailboat";

/** The item flag marking what making a Raider gave them, so unmaking one can take their knacks away again. */
const RAIDER_ITEM_FLAG = "raiderGave";

/** The item flag naming the choice, or the thing of the kit, a Raider's item came of. */
const RAIDER_KEY_FLAG = "raiderKey";

/** The user flag keeping the lot a player drew in a Grand Company: one of GRAND_COMPANY_KINDS. */
export const GRAND_LOT_FLAG = "grandLot";

/** What marks the buttons two Raiders who chose alike are given: to fight, and for the loser to change a choice. */
const FIGHT_SELECTOR = "[data-raider-fight]";
const LOSER_SELECTOR = "[data-raider-loser]";

const DUEL_ICON = "fa-solid fa-khanda";

/** The actor flag marking the Longship, its Sea Wolf and its crew, so a second isn't launched over the first. */
const RAIDER_SHIP_FLAG = "raiderShip";

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether they were made a Raider, whether or not Raider Mode is in use now.
 */
const madeRaider = (actor) => Boolean(actor?.getFlag?.(SYSTEM_ID, RAIDER_FLAG));

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether they're a Raider now: nobody is while Raider Mode isn't in use, so they play as a Knight.
 */
export const isRaider = (actor) => Boolean(ruleFlag(RAIDER_MODE_SETTING, actor, RAIDER_FLAG));

/**
 * Register the setting, the Time page's button for the Referee's tools, and
 * Make Them a Raider in the menu of a Knight's sheet, each there while it's on.
 * The way back from it stays while it's off. Called during init.
 */
export function registerRaiders() {
	registerBlogRule(RAIDER_MODE_SETTING, "raiders.setting", { windows: ["bastionland-gm-toolkit", "bastionland-sheet"] });
	addRefereeRoll({ key: "raiderTools", name: "raiders.tools.button", detail: "raiders.tools.hint", icon: RAIDER_ICON, listed: false, at: { timePage: 2 }, shown: raiderModeOn, run: raiderTools });
	registerCardButtons({ selector: FIGHT_SELECTOR, handler: (button) => fightAlike(fromUuidSync(button.dataset.actActor)) });
	registerCardButtons({
		selector: LOSER_SELECTOR,
		once: true,
		// One of them loses, so one of them changes.
		oneChoice: true,
		mayPress: playsActor,
		handler: (button) => changeRaiderChoice(fromUuidSync(button.dataset.actActor))
	});
	addActorMenuEntry((actor) => {
		// A Knight a player may play: not one the Referee plays, or a Squire.
		if (actor.type !== KNIGHT_TYPE || actor.system?.isSquire) return null;
		// Somebody a Raider already is offered the way back, even with the mode off, as their knacks are still on their sheet.
		if (madeRaider(actor)) return { action: "bastionlandUnmakeRaider", icon: RAIDER_ICON, label: "bastionland.raiders.unmake.button", onClick: () => unmakeRaider(actor) };
		return raiderModeOn() ? { action: "bastionlandMakeRaider", icon: RAIDER_ICON, label: "bastionland.raiders.new.button", onClick: () => makeRaider(actor) } : null;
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
		ranks: GOLD_RANKS.map(({ key, glory }) => ({ key, glory, label: t(`raiders.gold.ranks.${key}`), worthy: t(`raiders.gold.worth.${key}`), active: key === standing })),
		next: next ? t("raiders.gold.toNext", { needed: next.needed, rank: t(`raiders.gold.ranks.${next.key}`) }) : t("raiders.gold.highest")
	};
}

/** @returns {{key: string, name: string, detail: string}} One of a Raider's choices in words, for a list to pick from. */
const choiceWords = (key) => ({ key, name: t(`raiders.choices.${key}.name`), detail: t(`raiders.choices.${key}.detail`) });

/**
 * Ask a Raider's three choices, one list after another.
 * @returns {Promise<Record<string, string>|null>} One key from each list, or null if a window was closed.
 */
async function askRaiderChoices() {
	const chosen = {};
	for (const [at, list] of RAIDER_LIST_KEYS.entries()) {
		const picked = await chooseOne(RAIDER_LISTS[list].map(({ key }) => choiceWords(key)), {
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
const itemData = ({ key, type, system = {} }) => ({ type, name: t(`raiders.items.${key}`), system: foundry.utils.deepClone(system), flags: { [SYSTEM_ID]: { [RAIDER_ITEM_FLAG]: "kit", [RAIDER_KEY_FLAG]: key } } });

/**
 * The things a Raider is to be given that they don't carry already: one made a
 * Knight again keeps theirs, so made a Raider once more they need no second set.
 * @param {Actor} actor
 * @param {object[]} items As raiderMade gives them.
 * @returns {object[]}
 */
function notCarried(actor, items) {
	const kit = Array.from(actor.items ?? []).filter((item) => item.getFlag?.(SYSTEM_ID, RAIDER_ITEM_FLAG) === "kit");
	const carried = new Set(kit.map((item) => item.getFlag(SYSTEM_ID, RAIDER_KEY_FLAG)));
	return items.filter(({ key }) => !carried.has(key));
}

/**
 * A Raider's knacks as Abilities to read on their sheet: each choice in its
 * own words, and how Gold is won and what it makes of them.
 * @param {string[]} knacks The keys of their three choices.
 * @returns {object[]} Item data.
 */
function knackItems(knacks) {
	const ranks = GOLD_RANKS.map(({ key, glory }) => t("raiders.gold.rank", { gold: glory, rank: t(`raiders.gold.ranks.${key}`) })).join(" ");
	return [...knacks.map(knackItem), knack(t("raiders.gold.name"), `${t("raiders.gold.text")} ${ranks}`, "gold")];
}

/** @returns {object} An Ability a Raider reads on their sheet, marked as one of theirs. */
const knack = (name, text, key) => ({ type: "ability", name, system: { description: paragraphs(text) }, flags: { [SYSTEM_ID]: { [RAIDER_ITEM_FLAG]: "knack", [RAIDER_KEY_FLAG]: key } } });

/** @returns {object} One of their choices as such an Ability. */
const knackItem = (key) => {
	const { name, detail } = choiceWords(key);
	return knack(name, detail, key);
};

/**
 * @param {Actor} actor A Raider.
 * @param {Record<string, string>} chosen Their choices.
 * @returns {Actor[]} The other living Raiders who made the very same three.
 */
const alikeTo = (actor, chosen) => game.actors.filter((other) => other !== actor && !other.system?.slain && choseAlike(other.getFlag(SYSTEM_ID, RAIDER_FLAG), chosen));

/**
 * The buttons two Raiders who chose alike are given: they fight at once, and
 * whoever loses changes one choice.
 * @param {Actor[]} alike
 * @returns {object[]}
 */
const alikeActs = (alike) => [
	...alike.map((actor) => ({ data: "raider-fight", act: "", actor: actor.uuid, icon: DUEL_ICON, label: t("raiders.alike.fight", { name: actor.name }) })),
	...alike.map((actor) => ({ data: "raider-loser", act: "", actor: actor.uuid, icon: RAIDER_ICON, label: t("raiders.alike.loser", { name: actor.name }) }))
];

/** Begin the fight between two who chose alike, from the side of one this user plays. */
function fightAlike(actor) {
	if (actor?.isOwner) return challengeToDuel(actor);
	warn("cardButtons.notYours");
	return null;
}

/**
 * The loser of a fight between two Raiders alike changes one choice: the knack
 * and the things the old one gave go, and the new one's come. Should that
 * leave them like somebody else, that's another fight.
 * @param {Actor|null} actor
 * @returns {Promise<Actor|null>} Null if a window was closed, or they're no Raider.
 */
export async function changeRaiderChoice(actor) {
	const raider = actor?.isOwner ? ruleFlag(RAIDER_MODE_SETTING, actor, RAIDER_FLAG) : null;
	if (!raider) return null;
	const about = { title: t("raiders.alike.title", { name: actor.name }), icon: RAIDER_ICON, full: true, unchosen: true };
	const list = await chooseOne(RAIDER_LIST_KEYS.map((each) => ({ ...choiceWords(raider[each]), key: each })), { ...about, message: t("raiders.alike.which"), ok: t("raiders.new.next") });
	if (!list) return null;
	const pick = await chooseOne(RAIDER_LISTS[list.key].filter(({ key }) => key !== raider[list.key]).map(({ key }) => choiceWords(key)), { ...about, message: t(`raiders.lists.${list.key}`), ok: t("raiders.alike.change") });
	const change = pick ? raiderChanged(raider, list.key, pick.key) : null;
	if (!change) return null;
	const gone = Array.from(actor.items ?? []).filter((item) => item.getFlag?.(SYSTEM_ID, RAIDER_ITEM_FLAG) && change.drop.includes(item.getFlag(SYSTEM_ID, RAIDER_KEY_FLAG))).map((item) => item.id);
	if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
	await actor.update({ [`flags.${SYSTEM_ID}.${RAIDER_FLAG}`]: { ...change.chosen, feats: change.feats } });
	await actor.createEmbeddedDocuments("Item", [...notCarried(actor, change.items).map(itemData), knackItem(pick.key)]);
	const alike = alikeTo(actor, change.chosen);
	const said = t("raiders.alike.changed", { name: actor.name, from: choiceWords(raider[list.key]).name, to: pick.name });
	await postCard(actor, "note", raiderNote(actor, said, alike));
	return actor;
}

/**
 * @param {Actor} actor A Raider whose choices were just made or changed.
 * @param {string} said What the card tells of it.
 * @param {Actor[]} alike Those who chose just as they did, told of too, with the buttons for their fight.
 * @returns {object} For postCard.
 */
const raiderNote = (actor, said, alike) => ({
	icon: RAIDER_ICON,
	...(alike.length
		? { text: `${said} ${t("raiders.new.same", { names: alike.map((other) => other.name).join(", ") })}`, acts: alikeActs([actor, ...alike]) }
		: { text: said })
});

/**
 * A Raider of a Grand Company serves on no ship, and has a pony instead: one
 * is made for whoever's player drew that lot, unless they ride already.
 * @param {Actor} actor A Raider just made.
 * @returns {Promise<Actor|null>}
 */
async function grandPony(actor) {
	const drew = Array.from(game.users ?? []).some((user) => !user.isGM && user.getFlag?.(SYSTEM_ID, GRAND_LOT_FLAG) === "raider" && actor.testUserPermission(user, "OWNER"));
	if (!drew || linkedActor(actor.system.steed) || !game.user.can("ACTOR_CREATE")) return null;
	const pony = await Actor.implementation.create({ name: t("squire.pony", { name: actor.name }), type: "npc", system: ponySystem(), folder: actor.folder?.id ?? null, ...madeOwnership(actor), ...madeLinked() });
	if (!pony) return null;
	await actor.update({ "system.steed": pony.uuid });
	await shareMade([pony], actor);
	return pony;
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
	const update = { "system.knightType": "", [`flags.${SYSTEM_ID}.${RAIDER_FLAG}`]: { ...chosen, feats: made.feats } };
	// "Roll your character as normal": as the world's Young Knights are, so on 2d6 where they're Rookies (actions/big-companies.js).
	const rolled = hasUnrolledVirtues(actor.system) ? await rollStartScores(startFor(DEFAULT_START)) : null;
	for (const [key, score] of Object.entries(rolled?.scores ?? {})) {
		const path = key === "guard" ? "system.guard" : `system.virtues.${key}`;
		Object.assign(update, { [`${path}.value`]: score, [`${path}.max`]: score });
	}
	const alike = alikeTo(actor, chosen);
	await actor.update(update);
	await actor.createEmbeddedDocuments("Item", [...notCarried(actor, made.items).map(itemData), ...knackItems(made.knacks)]);
	// A Knight made blank shows their whole sheet now, as one filled in by hand does.
	if (isUnchosen(actor)) await fillKnightByHand(actor);
	const knacks = made.knacks.map((key) => choiceWords(key).name).join(", ");
	const pony = await grandPony(actor);
	const rides = pony ? ` ${t("raiders.grand.pony", { name: actor.name })}` : "";
	const said = rolled ? t("raiders.new.made", { name: actor.name, knacks, scores: formatStatLine(rolled.scores, statLabels()) }) : t("raiders.new.madeUnrolled", { name: actor.name, knacks });
	await postCard(actor, "note", raiderNote(actor, `${said}${rides}`, alike), { rolls: rolled?.rolls ?? [] });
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
	if (!actor?.isOwner || !madeRaider(actor)) return null;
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
	const { scores, rolls } = await rollStartScores(SEA_WOLF);
	const virtuesOf = (from) => Object.fromEntries(VIRTUES.map((virtue) => [virtue, track(from[virtue])]));
	// Armed as the book's own stat blocks are read, from a line set out as it prints them.
	const names = Object.fromEntries(["shield", "axe", "javelins", "blade"].map((key) => [key, t(`raiders.items.${key}`)]));
	const arms = `A1 (${names.shield}), ${names.axe} (d8 hefty), ${names.shield} (d4), 3 ${names.javelins} (d6), ${names.blade} (d6)`;
	const armed = (name) => actorFromStatBlock({ name, stats: null, lines: [arms] }, { attackName: t("raiders.items.blade") });
	const mark = { flags: { [SYSTEM_ID]: { [RAIDER_SHIP_FLAG]: true } } };
	const wolf = armed(t("raiders.ship.wolf"));
	const crew = armed(t("raiders.ship.crew"));
	const made = await Actor.implementation.createDocuments([
		{
			...mark,
			type: "structure",
			name: t("raiders.ship.name"),
			// The Raiders serve aboard, so their players can open it.
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			system: { kind: "ship", guard: track(RAIDER_SHIP.guard), armour: RAIDER_SHIP.armour, carries: t("raiders.ship.carries") }
		},
		{ ...mark, type: "npc", name: wolf.name, items: wolf.items, system: { ...wolf.system, virtues: virtuesOf(scores), guard: track(scores.guard), notes: paragraphs(t("raiders.ship.wolfNote", { gold: SEA_WOLF.gold })) } },
		{
			...mark,
			type: "npc",
			name: crew.name,
			items: crew.items,
			system: { ...crew.system, scale: "warband", virtues: virtuesOf(RAIDER_CREW), guard: track(RAIDER_CREW.guard) }
		}
	]);
	await postCard(null, "note", { icon: RAIDER_ICON, text: t("raiders.ship.made", { scores: formatStatLine(scores, statLabels()) }) }, { rolls });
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
	// Each player's lot is kept, so a Raider of theirs is given the pony that stands in for a ship.
	await Promise.all(players.map((user, index) => user.setFlag(SYSTEM_ID, GRAND_LOT_FLAG, kinds[index])));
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
