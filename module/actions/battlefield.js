/**
 * A Battlefield: one button in the Combat tracker asks who fights, then makes
 * a page of parchment with no grid, stands the Company down its left and
 * whoever they face down its right, and fills the tracker, the Company first
 * as ever (turn-order.js). A fight here needs no map, so none is drawn: the
 * page is the manuscript the Myths are stepping out of.
 *
 * The page is made for the one fight. Ending its Combat offers to put it
 * away, which takes everybody back to the Scene they came from.
 */

import { confirmDelete, inputDialog, viewport, wireSearchBox } from "../apps/ui.js";
import { GOODS_PACKS } from "../book-art/goods-folders.js";
import { NPC_PACK } from "../book-art/npc-pack.js";
import { folderPath } from "../book-art/packs.js";
import { t, warn } from "../chat/cards.js";
import { BATTLEFIELD_FLAG, BATTLEFIELD_FOLDER_FLAG, COUNT_MAX, PAGE, battleLines, battlefieldOf, battlefieldSceneData, companyRows, foeSections, numbered, openingScale, readPicks } from "../rules/battlefield.js";
import { CAST_FLAG, castId } from "../rules/myth-cast.js";
import { squiresUnderKnights } from "../rules/squires.js";
import { escapeHTML } from "../rules/text.js";
import { isPractice } from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { SYSTEM_ID } from "../system-id.js";
import { livingSteedOf } from "./belonging.js";
import { flaggedFolder } from "./folders.js";
import { inCompany, sidesWithCompany } from "./knights.js";
import { addTrackerButton, joinCombat, tokenAt } from "./muster.js";
import { castFolder } from "./myth-cast.js";

/** The button's action in the tracker. */
const BATTLEFIELD_ACTION = "bastionlandBattlefield";

/** The kinds of actor that may be fought: not a Domain, nor the Referee Toolkit. */
const FOE_TYPES = Object.freeze(["npc", "npcKnight", "knight", "structure"]);

/** The compendiums of the book's own that hold somebody to fight. */
const FOE_PACKS = Object.freeze([NPC_PACK.name, GOODS_PACKS.actors.name]);

/** Where an actor keeps which Cast it belongs to. */
const CAST_PATH = `flags.${SYSTEM_ID}.${CAST_FLAG}`;

/** @param {Actor} actor @returns {string} The folder an actor of the world is filed in, or "". */
const folderName = (actor) => actor.folder?.name ?? "";

/** @returns {Actor[]} Whoever lives and rides with the Company. */
const livingCompany = () => game.actors.filter((actor) => inCompany(actor) && !actor.system?.slain);

/** @param {Actor[]} company @returns {Set<Actor|null>} Them and the steeds they ride. */
const withSteeds = (company) => new Set(company.flatMap((actor) => [actor, livingSteedOf(actor)]));

/**
 * Whoever of the world is one of a compendium's own already, so nobody is
 * listed or made twice: a Cast by the entry they were made from, wherever that
 * was, and anybody else by where they were brought in from. A compendium
 * filled again by an older Import PDF had new ids, so those are told by their
 * name there too. The Slain are nobody to fight, so they don't count; nor does
 * anybody on the Company's side, their steeds or the practice ground's, so
 * another of a Knight's steed's kind can still be faced.
 * @returns {(entry: {uuid: string, name: string, cast: object|null}) => Actor|null}
 */
function broughtIn() {
	const known = new Map();
	const theirs = withSteeds(livingCompany());
	const named = (uuid, name) => `${uuid.slice(0, uuid.lastIndexOf("."))}|${name}`;
	for (const actor of game.actors) {
		if (actor.system?.slain || theirs.has(actor) || isPractice(actor) || sidesWithCompany(actor)) continue;
		const source = actor._stats?.compendiumSource;
		const keys = [castId(actor.getFlag(SYSTEM_ID, CAST_FLAG)), source, source && named(source, actor.name)];
		for (const key of keys) if (key && !known.has(key)) known.set(key, actor);
	}
	return ({ uuid, name, cast }) => known.get(castId(cast)) ?? known.get(uuid) ?? (cast ? null : known.get(named(uuid, name))) ?? null;
}

/**
 * Whoever in the book's compendiums isn't in the world yet, a list to a compendium.
 * @param {string|null} castKey The Cast the window was opened for, whose own are listed apart.
 * @returns {Promise<{ofCast: object[], lists: {legend: string, rows: object[]}[]}>}
 */
async function packLists(castKey) {
	const inWorld = broughtIn();
	const ofCast = [];
	const lists = [];
	for (const name of FOE_PACKS) {
		const pack = game.packs.get(`world.${name}`);
		if (!pack) continue;
		try {
			const index = await pack.getIndex({ fields: ["folder", CAST_PATH] });
			const rows = [];
			for (const entry of index) {
				const uuid = entry.uuid ?? pack.getUuid(entry._id);
				const cast = foundry.utils.getProperty(entry, CAST_PATH) ?? null;
				if (!FOE_TYPES.includes(entry.type) || inWorld({ uuid, name: entry.name, cast })) continue;
				const path = folderPath(pack, entry.folder);
				const row = { name: entry.name, detail: path.join(" \u203a "), pack: pack.collection, id: entry._id, folder: path.at(-1) ?? null };
				if (castKey && cast?.myth === castKey) ofCast.push(row);
				else rows.push(row);
			}
			lists.push({ legend: pack.title ?? pack.metadata?.label ?? name, rows });
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't read ${name} for a Battlefield`, error);
		}
	}
	return { ofCast, lists };
}

/**
 * Bring one of a compendium into the world, to fight: a copy, which keeps its
 * Cast and is filed with it. Whoever is in the world already is given as they
 * are, should somebody have brought them in while the window was open.
 * @param {{pack: string, id: string, folder: string|null}} row
 * @returns {Promise<Actor|null>}
 */
async function fromPack({ pack: collection, id, folder }) {
	const pack = game.packs.get(collection);
	const source = await pack?.getDocument(id);
	if (!source) return null;
	const cast = source.getFlag(SYSTEM_ID, CAST_FLAG) ?? null;
	const had = broughtIn()({ uuid: pack.getUuid(id), name: source.name, cast });
	if (had) return had;
	// Made from its data, not through importFromCompendium, which also turns the sidebar to the Actors tab.
	const data = game.actors.fromCompendium(source, { clearFolder: true });
	const filed = cast?.myth ? await castFolder(cast.myth, folder) : null;
	return Actor.implementation.create({ ...data, ...(filed ? { folder: filed.id } : {}) });
}

/**
 * The window's search: it hides whoever it doesn't find, but never one already
 * ticked, so nobody chosen is out of sight when the window is sent.
 * @param {HTMLElement|null|undefined} element The dialog.
 */
export function wireFoeSearch(element) {
	wireSearchBox(
		element?.querySelector(".bastionland-battlefield__search"),
		element?.querySelector(".bastionland-battlefield__lists"),
		".bastionland-battlefield__none",
		(row) => Boolean(row.querySelector("input[type='checkbox']")?.checked)
	);
}

/**
 * Ask who fights, then make a Battlefield for them: a page of parchment with
 * the Company down its left and whoever they face down its right, and a Combat
 * with all of them in it, not yet begun. GMs only.
 * @param {object} [options]
 * @param {string} [options.name] What to call it, unless the window says otherwise.
 * @param {{key: string, name: string, actors: Actor[]}|null} [options.cast] A Myth's Cast to fight: those of it
 *   in the world come ticked, and the rest of it is listed first.
 * @returns {Promise<Scene|null>} The Battlefield, or null if none was made.
 */
export async function newBattlefield({ name = "", cast = null } = {}) {
	if (!game.user.isGM) return null;
	const company = livingCompany();
	const theirs = withSteeds(company);
	const ofCast = new Set(cast?.actors ?? []);
	// Nobody of the Company's, of the practice ground's or Slain, nor a Knight's sheet still an empty page.
	const world = game.actors.filter((actor) => FOE_TYPES.includes(actor.type) && !theirs.has(actor) && !isPractice(actor)
		&& !actor.system?.slain && !actor.getFlag?.(SYSTEM_ID, UNCHOSEN_FLAG));
	const worldRow = (actor, checked = false) => ({ name: actor.name, detail: folderName(actor), actor, checked });
	const packs = await packLists(cast?.key ?? null);
	const sections = foeSections([
		...(cast ? [{
			legend: t("battlefield.castOf", { name: cast.name }),
			rows: [...world.filter((actor) => ofCast.has(actor)).map((actor) => worldRow(actor, true)), ...packs.ofCast]
		}] : []),
		{ legend: t("battlefield.world"), rows: world.filter((actor) => !ofCast.has(actor)).map((actor) => worldRow(actor)) },
		...packs.lists
	]);
	const rows = sections.flatMap((section) => section.rows);
	const groups = squiresUnderKnights(company.map((actor) => ({ actor })));
	const fallback = name || t("battlefield.name");

	const data = await inputDialog({
		title: t("battlefield.title"),
		icon: "fa-solid fa-scroll",
		template: "battlefield",
		context: {
			name: fallback,
			company: companyRows(groups.map(({ rider, squires }) => ({ rider: rider.actor, squires: squires.map(({ actor }) => actor) }))),
			sections,
			countMax: COUNT_MAX
		},
		ok: { label: t("battlefield.make"), icon: "fa-solid fa-scroll" },
		position: { width: 460 },
		render: (_event, dialog) => wireFoeSearch(dialog.element)
	});
	if (!data) return null;

	const picks = readPicks(data, company.map((actor) => actor.id), rows, fallback);
	if (!picks.company.length && !picks.foes.length) {
		warn("battlefield.nobody");
		return null;
	}
	return setOut(picks, company.filter((actor) => picks.company.includes(actor.id)));
}

/**
 * @param {Scene|null|undefined} leaving The Scene everybody leaves for a Battlefield.
 * @returns {string|null} The Scene to go back to after: that one, or, from another Battlefield, wherever it would go back to.
 */
function whence(leaving) {
	const kept = battlefieldOf(leaving);
	return kept ? kept.from ?? null : leaving?.id ?? null;
}

/**
 * Make the Battlefield the window asked for.
 * @param {ReturnType<typeof readPicks>} picks
 * @param {Actor[]} company Whoever of the Company fights.
 * @returns {Promise<Scene|null>}
 */
async function setOut(picks, company) {
	// Whoever was ticked, as an actor of the world: one of a compendium is brought in first.
	const faced = [];
	for (const pick of picks.foes) {
		const actor = pick.actor ?? await fromPack(pick);
		if (actor) faced.push({ actor, count: pick.count });
	}

	// Found by its flag, so a Referee may rename it.
	const folder = await flaggedFolder("Scene", BATTLEFIELD_FOLDER_FLAG, true, { name: t("battlefield.folder") });
	const scene = await CONFIG.Scene.documentClass.create(battlefieldSceneData({
		name: picks.name,
		folder: folder?.id ?? null,
		from: whence(game.scenes.active),
		unready: picks.unready,
		scale: openingScale(viewport())
	}));
	if (!scene) return null;

	// Each to stand there, with what their Token is to be told apart by.
	const standing = [];
	const stand = (actor, more = {}) => {
		const each = { key: `t${standing.length}`, actor, ...more };
		standing.push(each);
		return each;
	};
	// Several of one are numbered, each with a name of its own.
	const standAll = ({ actor, count }, more = {}) => numbered(actor.prototypeToken?.name || actor.name, count)
		.map((name) => stand(actor, { ...more, ...(count > 1 ? { name } : {}) }));
	const idle = new Set();
	const mount = (actor) => {
		const steed = picks.steeds ? livingSteedOf(actor) : null;
		if (!steed || idle.has(steed.id)) return null;
		idle.add(steed.id);
		return stand(steed);
	};
	// Anybody ticked among the foes who is on the Company's side, as a follower is, stands with the Company.
	const allies = faced.filter(({ actor }) => sidesWithCompany(actor));
	const riders = [
		...squiresUnderKnights(company.map((actor) => ({ actor }))).map(({ rider, squires }) => ({
			...stand(rider.actor),
			steed: mount(rider.actor),
			squires: squires.map(({ actor }) => ({ ...stand(actor), steed: mount(actor) }))
		})),
		...allies.flatMap((each) => standAll(each)).map((each) => ({ ...each, steed: null, squires: [] }))
	];
	const foes = faced.filter((each) => !allies.includes(each)).flatMap((each) => standAll(each, { hidden: picks.hidden }));

	// Made in the Scene, as a Token dragged onto it is.
	const prototypes = new Map();
	for (const actor of new Set(standing.map((each) => each.actor))) prototypes.set(actor, await actor.getTokenDocument({}, { parent: scene }));
	const sized = ({ key, actor }) => {
		const token = prototypes.get(actor);
		return { key, width: token.width ?? 1, height: token.height ?? 1 };
	};
	const spots = battleLines(riders, foes.map(sized));
	const tokens = standing.map(({ key, actor, name, hidden }) => ({
		...tokenAt(prototypes.get(actor), spots.get(key), PAGE.grid),
		// One of several has a name of its own, and so harm of its own.
		...(name ? { name, actorLink: false } : {}),
		...(hidden ? { hidden: true } : {})
	}));
	const made = tokens.length ? await scene.createEmbeddedDocuments("Token", tokens) : [];

	// A fight elsewhere stays the one in hand until everybody is taken here.
	const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id, active: picks.go });
	// Steeds stand by their riders, out of the turn order.
	await joinCombat(combat, made.filter((token) => !idle.has(token.actorId)), scene);

	if (picks.go) await scene.activate();
	else ui.notifications.info(t("battlefield.waiting", { name: scene.name }));
	return scene;
}

/**
 * Ask whether to put a Battlefield away, and do: everybody goes back to the
 * Scene they came from, and the page is deleted with whoever stands on it.
 * Whoever was brought into the world to fight there stays in it. GMs only.
 * @param {Scene} scene
 * @returns {Promise<boolean>} Whether it was put away.
 */
export async function putAwayBattlefield(scene) {
	const kept = battlefieldOf(scene);
	if (!game.user.isGM || !kept) return false;
	const from = kept.from ? game.scenes.get(kept.from) ?? null : null;
	const sure = await confirmDelete({
		title: t("battlefield.putAway.title"),
		message: [
			t("battlefield.putAway.ask", { name: escapeHTML(scene.name) }),
			from && scene.active ? t("battlefield.putAway.back", { name: escapeHTML(from.name) }) : null
		].filter(Boolean)
	});
	if (!sure) return false;
	if (from && scene.active) await from.activate();
	else if (from && scene.isView) await from.view();
	await scene.delete();
	return true;
}

/**
 * As a Battlefield is activated, it remembers the Scene everybody is leaving,
 * to go back to, or the one the Battlefield they are leaving would go back to.
 * Written into the same update.
 * @param {Scene} scene
 * @param {object} changes
 */
export function rememberWhence(scene, changes) {
	if (changes.active !== true || !battlefieldOf(scene)) return;
	const leaving = game.scenes.active;
	const from = leaving?.id === scene.id ? null : whence(leaving);
	if (from) foundry.utils.setProperty(changes, `flags.${SYSTEM_ID}.${BATTLEFIELD_FLAG}.from`, from);
}

/**
 * Take the stroke and the shadow off the words of a Battlefield's Drawings:
 * ink on a page has neither.
 * @param {Drawing} drawing As drawn on the canvas.
 */
export function plainInk(drawing) {
	const style = drawing?.text?.style;
	if (!style || !drawing.document?.getFlag?.(SYSTEM_ID, BATTLEFIELD_FLAG)) return;
	if (style.dropShadow) style.dropShadow = false;
	if (style.strokeThickness) style.strokeThickness = 0;
}

/** Called during init. */
export function registerBattlefield() {
	Hooks.on("renderCombatTracker", (_app, html) => addTrackerButton(html, {
		action: BATTLEFIELD_ACTION,
		icon: "fa-solid fa-scroll",
		label: t("battlefield.button"),
		onClick: () => newBattlefield()
	}));
	Hooks.on("refreshDrawing", plainInk);
	Hooks.on("preUpdateScene", rememberWhence);
	// Taken there later, the fight that was set out ahead becomes the one in hand.
	Hooks.on("updateScene", (scene, changes, _options, userId) => {
		if (userId !== game.user.id || changes.active !== true || !battlefieldOf(scene)) return;
		const waiting = game.combats.find((combat) => combat.scene?.id === scene.id && !combat.active);
		waiting?.activate().catch((error) => console.error(`${SYSTEM_ID} | Couldn't make the Battlefield's fight the one in hand`, error));
	});
	// The fight over, the Referee who ended it is asked whether the page goes too.
	Hooks.on("deleteCombat", (combat, _options, userId) => {
		if (userId !== game.user.id || !game.user.isGM || !battlefieldOf(combat.scene)) return;
		putAwayBattlefield(combat.scene).catch((error) => console.error(`${SYSTEM_ID} | Couldn't put the Battlefield away`, error));
	});
}
