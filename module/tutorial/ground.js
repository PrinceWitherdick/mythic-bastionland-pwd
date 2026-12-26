/**
 * The Tutorial's practice ground: a small Realm to walk, a yard to fight in,
 * and for everybody a practice Knight and a foe of their own, so a lesson is
 * played with the real buttons and nothing of the campaign is touched. A
 * Referee sets it out and puts it away; every document it makes is marked
 * (PRACTICE_FLAG), and whatever a rule keeps for the campaign passes a marked
 * document by (isPractice).
 *
 * Each learner owns both their Knight and their foe, so a player can play the
 * whole of a fight, both blows, without the Referee applying anything for them.
 */
import { COMPANION_FLAG, linkedActor } from "../actions/belonging.js";
import { setCompanyHex } from "../actions/company.js";
import { deleteHexJournals } from "../actions/hex-journals.js";
import { createRealmScene, getRealm } from "../actions/realm.js";
import { askActiveGM } from "../ask-gm.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { gmAsker } from "../gm-asker.js";
import { registerQuery } from "../queries.js";
import { STANDARD_KIT, knightItems, knightUpdate, startFor } from "../rules/creation.js";
import { propertyItems } from "../rules/property.js";
import { PRACTICE_FLAG, READY_KNIGHT, YARD_MASTER, isPractice, practiceFlags, practiceOf } from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { VIRTUES } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";

/** The seed the practice Realm is rolled from, so every table walks the same map. */
export const PRACTICE_SEED = "practice-ground";

const FOLDER_COLOR = "#5b6f4a";

/** The yard, in pixels: a lane across it for each learner, their Knight facing their foe. */
const YARD = Object.freeze({ grid: 100, width: 1600, left: 500, right: 900, top: 300, lane: 200, paper: "#cdbf9c" });

/** The query a player's client asks the active Referee's for a practice Knight and foe, or a blank Knight again. */
const KIT_QUERY = `${SYSTEM_ID}.practiceKit`;

/** Marks the Referee's button on the card a player asks for the ground with, and the one that opens the Tutorial. */
const SET_OUT_SELECTOR = "[data-tutorial-ground]";
const OPEN_SELECTOR = "[data-tutorial-open]";

/* -------------------------------------------- */
/*  Finding it                                  */
/* -------------------------------------------- */

/**
 * @param {"realm"|"yard"} role
 * @returns {Scene|null} The practice Realm or the yard, once the ground is set out.
 */
export const practiceScene = (role) => game.scenes?.find((scene) => practiceOf(scene)?.role === role) ?? null;

/**
 * @param {"knight"|"foe"} role
 * @param {string} [userId] Whose. This user's unless given.
 * @returns {Actor|null}
 */
export function practiceActor(role, userId = game.user?.id) {
	return game.actors?.find((actor) => {
		const made = practiceOf(actor);
		return made?.role === role && made.of === userId;
	}) ?? null;
}

/** @returns {boolean} Whether the practice ground is set out in this world. */
export const hasGround = () => Boolean(practiceScene("realm") || practiceScene("yard"));

/**
 * What a practice actor is in the lessons of whoever is at this screen.
 * @param {Actor|null|undefined} actor
 * @returns {"knight"|"foe"|null} Null for anybody else's, and for anything of the campaign's.
 */
export function practiceRole(actor) {
	const made = practiceOf(actor);
	return made?.of === game.user?.id && (made.role === "knight" || made.role === "foe") ? made.role : null;
}

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether a practice Knight is still an empty page, to be chosen or made ready.
 */
export const isBlankKnight = (actor) => Boolean(actor?.getFlag?.(SYSTEM_ID, UNCHOSEN_FLAG));

/* -------------------------------------------- */
/*  Setting it out                              */
/* -------------------------------------------- */

/** Whether the ground is being set out or put away, so a second press doesn't start it twice. */
let busy = false;

/** Tag each card this browser posts while the ground is set out, so putting it away finds them. */
function tagCard(message, _data, _options, userId) {
	if (userId === game.user.id) message.updateSource({ flags: practiceFlags("card") });
}

/**
 * Set out the practice ground: its Realm with the Company on it, the yard,
 * and a Knight and a foe for everybody. GMs only.
 * @returns {Promise<boolean>} Whether it is set out.
 */
export async function setOutGround() {
	if (!game.user.isGM) return false;
	if (hasGround()) return true;
	if (busy) return false;
	busy = true;
	ui.notifications.info(t("tutorial.ground.building"));
	const hook = Hooks.on("preCreateChatMessage", tagCard);
	try {
		const Folder = foundry.utils.getDocumentClass("Folder");
		const folders = {};
		for (const type of ["Actor", "Scene"]) {
			folders[type] = await Folder.create({ name: t("tutorial.ground.name"), type, color: FOLDER_COLOR, flags: practiceFlags("folder") });
		}
		// The yard first: the Realm is the Scene left in view.
		await makeYard(folders.Scene);
		await makeRealm(folders.Scene);
		for (const user of game.users) await makeKit(user);
		await postCard(null, "note", {
			icon: "fa-solid fa-graduation-cap",
			text: t("tutorial.ground.setOut"),
			action: { data: "tutorial-open", icon: "fa-solid fa-graduation-cap", label: t("tutorial.open") }
		}, { mode: "public" });
		return true;
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't set out the practice ground`, error);
		ui.notifications.error(t("tutorial.ground.failed"));
		return false;
	} finally {
		Hooks.off("preCreateChatMessage", hook);
		busy = false;
	}
}

/** What everybody may see and travel: a Scene a player can go to without the Referee sending them. */
const seenByAll = () => ({ default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });

/**
 * Roll the practice Realm and stand the Company at its Seat of Power.
 * @param {Folder} folder
 * @returns {Promise<Scene>}
 */
async function makeRealm(folder) {
	// Left off the map as it's rolled, so nothing offers to place the Company before it's stood there below.
	const scene = await createRealmScene({ name: t("tutorial.ground.realm"), seed: PRACTICE_SEED, companyLeftOff: true });
	if (!scene) throw new Error("The practice Realm couldn't be made");
	await scene.update({ folder: folder.id, navigation: true, ownership: seenByAll(), flags: practiceFlags("realm") });
	const { realm } = getRealm(scene);
	const seat = realm.holdings.find((holding) => holding.seat) ?? realm.holdings[0];
	await setCompanyHex(scene, seat?.hex ?? { col: 1, row: 1 }, { name: t("tutorial.ground.company") });
	return scene;
}

/**
 * A plain Scene to fight in, with nothing hidden on it.
 * @param {Folder} folder
 * @returns {Promise<Scene>}
 */
async function makeYard(folder) {
	const lanes = Math.max(4, game.users.size);
	return CONFIG.Scene.documentClass.create({
		name: t("tutorial.ground.yard"),
		folder: folder.id,
		navigation: true,
		ownership: seenByAll(),
		width: YARD.width,
		height: YARD.top * 2 + YARD.lane * lanes,
		padding: 0,
		backgroundColor: YARD.paper,
		grid: { size: YARD.grid },
		tokenVision: false,
		flags: practiceFlags("yard")
	});
}

/**
 * @param {User} user
 * @returns {object} Ownership of a practice actor: its learner's, and nobody else's to change.
 */
const ownedBy = (user) => (user.isGM ? {} : { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });

/**
 * Make somebody their practice Knight, an empty page until they choose or are
 * given one ready, and their foe, and stand both in the yard. GMs only.
 * @param {User} user
 * @returns {Promise<{knight: Actor, foe: Actor}|null>} Null where the ground isn't set out.
 */
export async function makeKit(user) {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard || !user) return null;
	const folder = game.folders.find((kept) => kept.type === "Actor" && isPractice(kept))?.id ?? null;
	const knight = practiceActor("knight", user.id) ?? await Actor.implementation.create({
		name: t("tutorial.knight.name", { name: user.name }),
		type: "knight",
		folder,
		ownership: ownedBy(user),
		prototypeToken: { actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		flags: practiceFlags("knight", user.id)
	});
	const foe = practiceActor("foe", user.id) ?? await Actor.implementation.create({
		...yardMasterData(),
		name: t("tutorial.foe.name", { name: user.name }),
		folder,
		ownership: ownedBy(user),
		prototypeToken: { actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE },
		flags: practiceFlags("foe", user.id)
	});
	await standInYard(yard, [knight, foe]);
	return { knight, foe };
}

/** @returns {object} The Yard-Master's actor data: an old soldier with a blunted sword, of the system's own invention. */
function yardMasterData() {
	const track = (value) => ({ value, max: value });
	return {
		type: "npc",
		system: {
			virtues: Object.fromEntries(VIRTUES.map((key) => [key, track(YARD_MASTER.virtues[key])])),
			guard: track(YARD_MASTER.guard),
			armour: YARD_MASTER.armour,
			armourNote: t("tutorial.foe.armour"),
			notes: t("tutorial.foe.notes")
		},
		items: [{ type: "weapon", name: t("tutorial.foe.weapon"), system: { ...YARD_MASTER.weapon, equipped: true } }]
	};
}

/**
 * Stand a learner's Knight and foe in the yard, facing each other in the next
 * empty lane. One already standing there is left where it is.
 * @param {Scene} yard
 * @param {Actor[]} pair Their Knight, then their foe.
 */
async function standInYard(yard, [knight, foe]) {
	const standing = (actor) => yard.tokens.some((token) => token.actorId === actor.id);
	const lane = new Set(yard.tokens.map((token) => token.y)).size;
	const y = YARD.top + YARD.lane * lane;
	const tokens = [];
	if (knight && !standing(knight)) tokens.push((await knight.getTokenDocument({ x: YARD.left, y })).toObject());
	if (foe && !standing(foe)) tokens.push((await foe.getTokenDocument({ x: YARD.right, y })).toObject());
	if (tokens.length) await yard.createEmbeddedDocuments("Token", tokens);
}

/* -------------------------------------------- */
/*  A Knight made ready                         */
/* -------------------------------------------- */

/** @returns {object} The practice Knight a lesson gives somebody, in the shape the art index gives a Knight of the book. */
function readyKnightEntry() {
	return {
		name: t("tutorial.knight.type"),
		property: ["sword", "shield", "cloak"].map((key) => t(`tutorial.knight.property.${key}`)),
		ability: { name: t("tutorial.knight.ability.name"), text: t("tutorial.knight.ability.text") },
		passion: { name: t("tutorial.knight.passion.name"), text: t("tutorial.knight.passion.text") }
	};
}

/**
 * Fill a practice Knight still an empty page with a Knight of the system's
 * own, for a lesson that needs one and a learner who would sooner not make
 * theirs first. Whoever owns the Knight can.
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether they were made ready.
 */
export async function readyKnight(actor) {
	if (!actor?.isOwner || !isPractice(actor) || !isBlankKnight(actor)) return false;
	const knight = readyKnightEntry();
	const kitNames = Object.fromEntries(STANDARD_KIT.map(({ key }) => [key, t(`chooser.kit.${key}`)]));
	const { items } = propertyItems(knight.property);
	await actor.update({
		...knightUpdate({ start: startFor(READY_KNIGHT.start), virtues: READY_KNIGHT.virtues, guard: READY_KNIGHT.guard, knight }),
		[`flags.${SYSTEM_ID}.${UNCHOSEN_FLAG}`]: false
	});
	await actor.createEmbeddedDocuments("Item", [...items, ...knightItems({ ...knight, property: [] }, kitNames)]);
	return true;
}

/**
 * The steed, Squire and followers made for a practice Knight, and the Squire's
 * own. One of the campaign's they took on is only theirs for the lesson, so it isn't among them.
 * @param {Actor} knight
 * @returns {Actor[]}
 */
function madeFor(knight) {
	const squire = linkedActor(knight.system?.squire);
	const linked = [squire, linkedActor(knight.system?.steed), linkedActor(squire?.system?.steed)];
	const leaders = [knight.id, squire?.id].filter(Boolean);
	return game.actors.filter((actor) => practiceOf(actor)?.role === "companion"
		&& (linked.includes(actor) || leaders.includes(actor.getFlag(SYSTEM_ID, COMPANION_FLAG))));
}

/**
 * Give somebody a blank practice Knight again, to make from the first: the
 * old one goes, with its Token and whoever was made for them, and a new empty
 * page stands in its lane. GMs only.
 * @param {User} user
 * @returns {Promise<Actor|null>}
 */
export async function blankKnightAgain(user) {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard || !user) return null;
	const old = practiceActor("knight", user.id);
	const spot = old ? yard.tokens.find((token) => token.actorId === old.id) : null;
	const where = spot ? { x: spot.x, y: spot.y } : null;
	const company = old ? madeFor(old) : [];
	for (const token of yard.tokens.filter((kept) => company.some((actor) => actor.id === kept.actorId))) await token.delete();
	if (spot) await spot.delete();
	for (const actor of company) await actor.delete();
	if (old) await old.delete();
	const made = await makeKit(user);
	// Back in the lane their foe stands in, not the next one down.
	const token = made && where ? yard.tokens.find((kept) => kept.actorId === made.knight.id) : null;
	if (token) await token.update(where, { animate: false });
	return made?.knight ?? null;
}

/**
 * Ask for this user's practice Knight and foe, or a blank Knight again: a
 * Referee makes them here, and a player's client asks the active Referee's.
 * @param {"kit"|"blank"} [what]
 * @returns {Promise<boolean>} Whether it was done.
 */
export async function askForKit(what = "kit") {
	if (game.user.isGM) return Boolean(await (what === "blank" ? blankKnightAgain(game.user) : makeKit(game.user)));
	if (!game.users.activeGM) {
		warn("tutorial.ground.needsReferee");
		return false;
	}
	return Boolean(await askActiveGM(KIT_QUERY, { what }, "Couldn't ask the Referee for a practice Knight"));
}

/**
 * The active Referee's answer to a player asking for their kit.
 * @param {{what?: string}} data
 * @param {object} context
 * @returns {Promise<boolean>}
 */
export async function onKitQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker || !hasGround()) return false;
	return Boolean(await (data.what === "blank" ? blankKnightAgain(asker) : makeKit(asker)));
}

/* -------------------------------------------- */
/*  Putting it away                             */
/* -------------------------------------------- */

/**
 * Put the practice ground away: everything it made and every card played on
 * it is deleted. Nothing of the campaign's was changed, so nothing is put back. GMs only.
 * @returns {Promise<boolean>} Whether it was put away.
 */
export async function putAwayGround() {
	if (!game.user.isGM || busy) return false;
	busy = true;
	try {
		const remove = async (documentName, collection, test = isPractice) => {
			const ids = (collection?.filter(test) ?? []).map((document) => document.id);
			if (ids.length) await foundry.utils.getDocumentClass(documentName).deleteDocuments(ids);
			return ids.length;
		};
		const scenes = game.scenes.filter(isPractice);
		const sceneIds = new Set(scenes.map((scene) => scene.id));
		await remove("ChatMessage", game.messages);
		// A fight left standing in the yard goes with it.
		await remove("Combat", game.combats, (combat) => sceneIds.has(combat.scene?.id));
		// The Realm's hex entries are made by the system as hexes are opened, so they go by the Realm they're for.
		await deleteHexJournals([...sceneIds]);
		await remove("Scene", game.scenes);
		await remove("Actor", game.actors);
		await remove("Folder", game.folders);
		if (!canvas.scene && game.scenes.active) await game.scenes.active.view();
		ui.notifications.info(t("tutorial.ground.putAway"));
		return true;
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't put the practice ground away`, error);
		ui.notifications.error(t("tutorial.ground.failed"));
		return false;
	} finally {
		busy = false;
	}
}

/* -------------------------------------------- */
/*  Cards                                       */
/* -------------------------------------------- */

/**
 * Whether a card being posted is of the practice ground: spoken by a practice
 * actor, about a practice Scene, or posted by somebody standing on one. Such
 * cards go when the ground is put away.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
export function isPracticeCard(message) {
	const actor = message.speaker?.actor ? game.actors?.get(message.speaker.actor) : null;
	if (isPractice(actor)) return true;
	const flags = message.flags?.[SYSTEM_ID] ?? {};
	const named = [message.speaker?.scene, flags.arrival, flags.askReferee?.scene].filter((id) => typeof id === "string");
	if (named.some((id) => isPractice(game.scenes?.get(id)))) return true;
	// Whatever the system posts for somebody who is on the practice ground just now is about what they did there.
	return isPractice(globalThis.canvas?.scene) && String(message.content ?? "").includes("bastionland-card");
}

/**
 * A player with no ground asks the Referee for it: whispered to the Referee,
 * with the button that sets it out.
 * @returns {Promise<ChatMessage|null>}
 */
export function askForGround() {
	if (!game.users.activeGM) {
		warn("tutorial.ground.needsReferee");
		return null;
	}
	return postCard(null, "note", {
		icon: "fa-solid fa-hand",
		text: t("tutorial.ground.asks", { name: game.user.name }),
		action: { data: "tutorial-ground", icon: "fa-solid fa-graduation-cap", label: t("tutorial.ground.setOutButton") }
	}, { mode: "gm" });
}

/**
 * Called during init, on every client: cards of the practice ground are
 * marked as they're posted, and so is anybody made in its folder, as a practice
 * Knight's steed and Squire are, to go when it's put away. The Referee answers a player asking for their
 * kit, and a player who signs in to a ground already set out is given theirs.
 * @param {() => unknown} openTutorial What the card's Open the Tutorial button does.
 */
export function registerPracticeGround(openTutorial) {
	Hooks.on("preCreateChatMessage", (message, _data, _options, userId) => {
		if (userId !== game.user?.id || message.flags?.[SYSTEM_ID]?.[PRACTICE_FLAG] || !hasGround()) return;
		if (isPracticeCard(message)) message.updateSource({ flags: practiceFlags("card") });
	});
	Hooks.on("preCreateActor", (actor, _data, _options, userId) => {
		if (userId !== game.user?.id || isPractice(actor)) return;
		if (isPractice(game.folders?.get(actor._source?.folder))) actor.updateSource({ flags: practiceFlags("companion") });
	});
	registerQuery(KIT_QUERY, onKitQuery);
	registerCardButtons({ selector: SET_OUT_SELECTOR, gmOnly: true, fromPlayers: true, handler: () => setOutGround() });
	registerCardButtons({ selector: OPEN_SELECTOR, handler: () => openTutorial() });
	Hooks.on("userConnected", (user, connected) => {
		if (!connected || !game.users.activeGM?.isSelf || !hasGround() || practiceActor("knight", user.id)) return;
		makeKit(user).catch((error) => console.error(`${SYSTEM_ID} | Couldn't make a practice Knight for ${user.name}`, error));
	});
}
