/**
 * A Battlefield: a button beside the Combat tracker's Create Combat asks who fights, then makes
 * a page of parchment with no grid, stands the Company down its left and
 * whoever they face down its right, and fills the tracker, the Company first
 * as ever (turn-order.js). A fight here needs no map, so none is drawn: the
 * page is the manuscript the Myths are stepping out of.
 *
 * The page is made for the one fight. Ending its Combat offers to put it
 * away, which takes everybody back to the Scene they came from.
 */

import { confirmDelete, inputDialog, viewport, wireSearchBox } from "../apps/ui.js";
import { findByRoll, loadArtIndex, mythLookup } from "../book-art/art-index.js";
import { GOODS_PACKS } from "../book-art/goods-folders.js";
import { NPC_PACK } from "../book-art/npc-pack.js";
import { folderPath } from "../book-art/packs.js";
import { t, warn } from "../chat/cards.js";
import { BATTLEFIELD_FLAG, BATTLEFIELD_FOLDER_FLAG, COUNT_MAX, PAGE, battleLines, battlefieldOf, battlefieldSceneData, byFolder, byMyth, companyRows, foeRows, foeSections, numbered, openingScale, readPicks } from "../rules/battlefield.js";
import { CAST_FLAG, CITY_CAST, castId } from "../rules/myth-cast.js";
import { squiresUnderKnights } from "../rules/squires.js";
import { escapeHTML, searchable } from "../rules/text.js";
import { isPractice } from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { SYSTEM_ID } from "../system-id.js";
import { COMPANION_FLAG, livingSteedOf } from "./belonging.js";
import { KNIGHT_FOLDER_FLAG, NPC_FOLDER_FLAG, flaggedFolder } from "./folders.js";
import { fightsWithCompany, livingCompany } from "./knights.js";
import { addCreateButton, joinCombat, tokenAt } from "./muster.js";
import { castFolder, castKey } from "./myth-cast.js";
import { getRealm, realmShown } from "./realm.js";
import { realmKnown } from "./solo.js";

/** The button's action in the tracker. */
const BATTLEFIELD_ACTION = "bastionlandBattlefield";

/** The kinds of actor that may be fought: not a Domain, nor the Referee Toolkit. */
const FOE_TYPES = Object.freeze(["npc", "npcKnight", "knight", "structure"]);

/** The compendiums of the book's own that hold somebody to fight. */
const FOE_PACKS = Object.freeze([NPC_PACK.name, GOODS_PACKS.actors.name]);

/** Where an actor keeps which Cast it belongs to. */
const CAST_PATH = `flags.${SYSTEM_ID}.${CAST_FLAG}`;

/** @returns {Map<string, number>} Where each folder of the Actors list stands in the sidebar, counted from its top. */
function folderPlaces() {
	const places = new Map();
	const walk = (node) => {
		for (const child of node?.children ?? []) {
			if (child.folder) places.set(child.folder.id, places.size);
			walk(child);
		}
	};
	walk(game.actors.tree);
	return places;
}

/**
 * What heads whoever is filed together, as the window's lists gather them
 * (byFolder): a folder's own name, without those it is filed in. Two of one
 * name are one heading, so a compendium's Beasts join the world's.
 * @param {string} name
 * @param {number} [place] Where it stands in the sidebar; after every folder that does, left out.
 * @returns {{key: string, name: string, place: number}}
 */
const heading = (name, place = Infinity) => ({ key: searchable(name), name, place });

/**
 * @param {Actor} actor
 * @param {Map<string, number>} places As folderPlaces gives them.
 * @returns {{key: string, name: string, place: number}|null} The folder an actor of the world is filed in; null for one in none.
 */
function filedIn(actor, places) {
	const own = actor.folder;
	const marked = (folder, flag) => Boolean(folder?.getFlag?.(SYSTEM_ID, flag));
	// An NPC Knight's own folder holds only them and theirs, so they're listed among the NPCs rather than each under a heading.
	const folder = marked(own, KNIGHT_FOLDER_FLAG) && marked(own.folder, NPC_FOLDER_FLAG) ? own.folder : own;
	return folder ? heading(folder.name, places.get(folder.id)) : null;
}

/**
 * @param {Actor} actor One of the world's.
 * @returns {string|null} The Myth whose Cast they are of: by their own mark, which is the last word, or else by the
 *   Cast's folder they were filed in by hand.
 */
function castOf(actor) {
	const flag = actor.getFlag?.(SYSTEM_ID, CAST_FLAG);
	return flag ? flag.myth ?? null : actor.folder?.getFlag?.(SYSTEM_ID, CAST_FLAG) ?? null;
}

/** @param {Actor[]} company @returns {Set<Actor|null>} Them and the steeds they ride. */
const withSteeds = (company) => new Set(company.flatMap((actor) => [actor, livingSteedOf(actor)]));

/** @param {Actor} actor @returns {string|null} The id of whoever they follow, or whose Property made them. */
const follows = (actor) => actor.getFlag?.(SYSTEM_ID, COMPANION_FLAG) || null;

/**
 * The Myths in play: those of the Realm on show that may be named, in its
 * order, each by the key its Cast is kept under.
 * @param {object|null} index The art index.
 * @returns {{key: string, name: string}[]}
 */
function mythsInPlay(index) {
	const scene = realmShown();
	// Played alone, a Myth not yet met stays among the book's others.
	const realm = realmKnown(scene ? getRealm(scene)?.realm ?? null : null, scene);
	return (realm?.myths ?? []).filter((myth) => !myth.unknown).map((myth) => ({ key: castKey(scene, myth), name: mythLookup(index, myth).name }));
}

/**
 * Whoever of the world is one of a compendium's own already, so nobody is
 * listed or made twice: a Cast by the entry they were made from, wherever that
 * was, and anybody else by where they were brought in from. A compendium
 * filled again by an older Import PDF had new ids, so those are told by their
 * name there too. The Slain are nobody to fight, so they don't count; nor does
 * anybody on the Company's side, their steeds, their followers or the practice
 * ground's, so another of a Knight's steed's kind can still be faced.
 * @returns {(entry: {uuid: string, name: string, cast: object|null}) => Actor|null}
 */
function broughtIn() {
	const known = new Map();
	const theirs = withSteeds(livingCompany());
	const named = (uuid, name) => `${uuid.slice(0, uuid.lastIndexOf("."))}|${name}`;
	for (const actor of game.actors) {
		if (actor.system?.slain || theirs.has(actor) || isPractice(actor) || fightsWithCompany(actor)) continue;
		const source = actor._stats?.compendiumSource;
		const keys = [castId(actor.getFlag(SYSTEM_ID, CAST_FLAG)), source, source && named(source, actor.name)];
		for (const key of keys) if (key && !known.has(key)) known.set(key, actor);
	}
	return ({ uuid, name, cast }) => known.get(castId(cast)) ?? known.get(uuid) ?? (cast ? null : known.get(named(uuid, name))) ?? null;
}

/**
 * Whoever in the book's compendiums isn't in the world yet. One of a Cast says
 * which Myth's; anybody else is headed by the first folder they are filed
 * under there, as the Seers and each kind of beast are, or by the compendium.
 * @returns {Promise<{name: string, pack: string, id: string, folder: string|null, cast: string|null, filed: object}[]>}
 */
async function packRows() {
	const inWorld = broughtIn();
	const listed = await Promise.all(FOE_PACKS.map(async (name) => {
		const rows = [];
		const pack = game.packs.get(`world.${name}`);
		if (!pack) return rows;
		try {
			const index = await pack.getIndex({ fields: ["folder", CAST_PATH] });
			const title = pack.title ?? pack.metadata?.label ?? name;
			for (const entry of index) {
				const uuid = entry.uuid ?? pack.getUuid(entry._id);
				const cast = foundry.utils.getProperty(entry, CAST_PATH) ?? null;
				if (!FOE_TYPES.includes(entry.type) || inWorld({ uuid, name: entry.name, cast })) continue;
				const path = folderPath(pack, entry.folder);
				rows.push({ name: entry.name, pack: pack.collection, id: entry._id, folder: path.at(-1) ?? null, cast: cast?.myth ?? null, filed: heading(path[0] ?? title) });
			}
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't read ${name} for a Battlefield`, error);
		}
		return rows;
	}));
	return listed.flat();
}

/**
 * Bring whoever is ticked in the compendiums into the world, to fight, all in
 * one write: a copy of each, which keeps its Cast and is filed with it. Whoever
 * is in the world already is given as they are, should somebody have brought
 * them in while the window was open.
 * @param {{pack: string, id: string, folder: string|null}[]} rows
 * @returns {Promise<Map<object, Actor>>} Each row's, but for any no longer in its compendium.
 */
async function fromPacks(rows) {
	const sources = await Promise.all(rows.map(({ pack, id }) => game.packs.get(pack)?.getDocument(id)));
	const inWorld = broughtIn();
	const actors = new Map();
	const making = [];
	for (const [index, row] of rows.entries()) {
		const source = sources[index];
		if (!source) continue;
		const cast = source.getFlag(SYSTEM_ID, CAST_FLAG) ?? null;
		const had = inWorld({ uuid: game.packs.get(row.pack).getUuid(row.id), name: source.name, cast });
		if (had) {
			actors.set(row, had);
			continue;
		}
		// Made from its data, not through importFromCompendium, which also turns the sidebar to the Actors tab.
		const data = game.actors.fromCompendium(source, { clearFolder: true });
		// One at a time, so two of a Cast don't each make its folder.
		const filed = cast?.myth ? await castFolder(cast.myth, row.folder) : null;
		making.push({ row, data: { ...data, ...(filed ? { folder: filed.id } : {}), _id: foundry.utils.randomID() } });
	}
	if (!making.length) return actors;
	// Foundry hands them back in any order, so each is told by the id it was given.
	const made = await Actor.implementation.createDocuments(making.map(({ data }) => data), { keepId: true });
	for (const { row, data } of making) {
		const actor = made.find(({ id }) => id === data._id);
		if (actor) actors.set(row, actor);
	}
	return actors;
}

/** @param {HTMLElement} row A row of the window's lists. @returns {boolean} Whether it is ticked. */
const isTicked = (row) => Boolean(row.querySelector("input[type='checkbox']")?.checked);

/**
 * A fold's heading says how many are filed in it, however deep, and how many
 * of them are ticked once any is, so nobody chosen is lost in a fold that is shut.
 * @param {HTMLElement} fold
 */
function countChosen(fold) {
	// Its own, which comes before those of the folds under it.
	const count = fold.querySelector("[data-fold-count]");
	if (!count) return;
	const total = Number(count.dataset.foldCount);
	const ticked = [...fold.querySelectorAll("[data-search]")].filter(isTicked).length;
	count.textContent = ticked ? t("battlefield.chosen", { ticked, total }) : String(total);
	fold.classList.toggle("is-chosen", ticked > 0);
}

/**
 * The window's lists of foes. Its search hides whoever it doesn't find, but
 * never one already ticked, and opens the folds it finds somebody in
 * (filterBySearch); each fold's heading counts whoever is ticked in it. So
 * nobody chosen is out of mind when the window is sent.
 * @param {HTMLElement|null|undefined} element The dialog.
 */
export function wireFoeLists(element) {
	const box = element?.querySelector(".bastionland-battlefield__search");
	const lists = element?.querySelector(".bastionland-battlefield__lists");
	wireSearchBox(box, lists, ".bastionland-battlefield__none", isTicked);
	if (!box || !lists) return;
	// Whoever comes ticked, as a Cast asked for does, is counted from the start.
	for (const fold of lists.querySelectorAll("[data-fold]")) countChosen(fold);
	lists.addEventListener("change", (event) => {
		// The fold ticked in, and each it is folded under.
		for (let fold = event.target?.closest?.("[data-fold]"); fold; fold = fold.parentElement?.closest?.("[data-fold]")) countChosen(fold);
	});
}

/**
 * Ask who fights, then make a Battlefield for them: a page of parchment with
 * the Company down its left and whoever they face down its right, and a Combat
 * with all of them in it, not yet begun. GMs only.
 * @param {object} [options]
 * @param {string} [options.name] What to call it, unless the window says otherwise.
 * @param {{key: string, name: string, actors: Actor[]}|null} [options.cast] A Myth's Cast to fight: its fold
 *   comes first and stands open, with those of it in the world ticked.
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
	const places = folderPlaces();
	const [index, packed] = await Promise.all([loadArtIndex(), packRows()]);
	const inPlay = mythsInPlay(index);
	// Whether in the world yet or still in a compendium is nothing the Referee need mind: one ticked is brought in.
	// Whoever fights on the Company's side, as a Knight's hound does, is theirs to tick, not a foe.
	const faced = [
		...world.filter((actor) => !fightsWithCompany(actor)).map((actor) => ({
			name: actor.name,
			actor,
			made: true,
			cast: ofCast.has(actor) ? cast.key : castOf(actor),
			filed: filedIn(actor, places),
			...(ofCast.has(actor) ? { checked: true } : {})
		})),
		...packed
	];
	// A Myth by the name the Realm or the window's opener has for it, else the book's, else its folder's.
	const names = new Map([[CITY_CAST, t("cityQuest.title")], ...inPlay.map((myth) => [myth.key, myth.name]), ...(cast ? [[cast.key, cast.name]] : [])]);
	const folderOf = (key) => faced.find((row) => row.cast === key && row.folder)?.folder ?? faced.find((row) => row.cast === key && row.actor?.folder?.name)?.actor.folder.name;
	for (const { cast: key } of faced) {
		if (key && !names.has(key)) names.set(key, findByRoll(index?.myths, key)?.name ?? folderOf(key) ?? t("gmToolkit.cast.title"));
	}
	// Every fold shut, to be opened or searched for: a Myth's Cast under its Myth, those in play first, and everybody
	// else under the folder they are filed in.
	const myths = byMyth(faced.filter((row) => row.cast), {
		inPlay: inPlay.map(({ key }) => key),
		names,
		open: cast?.key ?? null,
		words: { others: t("battlefield.otherMyths"), every: t("battlefield.everyMyth") }
	});
	const sections = foeSections([
		{ legend: t("battlefield.myths"), folds: myths },
		{ legend: t(myths.length ? "battlefield.others" : "battlefield.world"), ...byFolder(faced.filter((row) => !row.cast), t("battlefield.unfiled")) }
	]);
	const foes = foeRows(sections);
	// Numbered on from the foes, since they are ticked and counted as one of those is.
	const followers = world.filter(fightsWithCompany).map((actor, at) => ({ name: actor.name, actor, of: follows(actor), index: foes.length + at }));
	const rows = [...foes, ...followers];
	const groups = squiresUnderKnights(company.map((actor) => ({ actor })));
	const fallback = name || t("battlefield.name");

	const data = await inputDialog({
		title: t("battlefield.title"),
		icon: "fa-solid fa-scroll",
		template: "battlefield",
		context: {
			name: fallback,
			company: companyRows(groups.map(({ rider, squires }) => ({ rider: rider.actor, squires: squires.map(({ actor }) => actor) })), followers),
			sections,
			countMax: COUNT_MAX
		},
		ok: { label: t("battlefield.make"), icon: "fa-solid fa-scroll" },
		// Two columns, or one where no Company stands on the left.
		position: { width: company.length ? 760 : 480 },
		render: (_event, dialog) => wireFoeLists(dialog.element)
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
	const brought = await fromPacks(picks.foes.filter((pick) => !pick.actor));
	const faced = picks.foes.map((pick) => ({ actor: pick.actor ?? brought.get(pick), count: pick.count })).filter(({ actor }) => actor);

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
	// Anybody ticked who is on the Company's side, as a follower is, stands with the Company.
	const allies = faced.filter(({ actor }) => fightsWithCompany(actor));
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
	// Foundry hands them back in any order: the tracker lists them as they were set out.
	const told = ({ actorId, name }) => `${actorId}|${name}`;
	const places = new Map(tokens.map((token, index) => [told(token), index]));
	const inOrder = [...made].sort((a, b) => (places.get(told(a)) ?? tokens.length) - (places.get(told(b)) ?? tokens.length));

	// A fight elsewhere stays the one in hand until everybody is taken here.
	const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id, active: picks.go });
	// Steeds stand by their riders, out of the turn order.
	await joinCombat(combat, inOrder.filter((token) => !idle.has(token.actorId)), scene);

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
	// Beside Create Combat: here it is the usual way to begin a fight.
	Hooks.on("renderCombatTracker", (_app, html) => addCreateButton(html, {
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
