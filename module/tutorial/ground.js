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
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { gmAsker } from "../gm-asker.js";
import { registerQuery } from "../queries.js";
import { STANDARD_KIT, knightItems, knightUpdate, startFor } from "../rules/creation.js";
import { propertyItems } from "../rules/property.js";
import { serialWrites } from "../rules/queue.js";
import { PRACTICE_FLAG, READY_KNIGHT, YARD_MASTER, isPractice, practiceFlags, practiceOf } from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { VIRTUES, track } from "../rules/virtues.js";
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
		await makeKits(Array.from(game.users));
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
 * @param {User} user
 * @param {string|null} folder The practice actors' folder.
 * @returns {object[]} The data of whichever of their practice Knight and foe they haven't got.
 */
function missingFrom(user, folder) {
	const theirs = (role, disposition) => ({ folder, ownership: ownedBy(user), prototypeToken: { actorLink: true, disposition }, flags: practiceFlags(role, user.id) });
	return [
		practiceActor("knight", user.id) ? null : { name: t("tutorial.knight.name", { name: user.name }), type: "knight", ...theirs("knight", CONST.TOKEN_DISPOSITIONS.FRIENDLY) },
		practiceActor("foe", user.id) ? null : { ...yardMasterData(), name: t("tutorial.foe.name", { name: user.name }), ...theirs("foe", CONST.TOKEN_DISPOSITIONS.HOSTILE) }
	].filter(Boolean);
}

/** One change to anybody's kit at a time, so two calls at once can't each find it missing and make it twice. */
const inTurn = serialWrites();

/**
 * Make each user their practice Knight, an empty page until they choose or are
 * given one ready, and their foe, and stand every pair in the yard. GMs only,
 * and only from inside the queue above.
 * @param {User[]} users
 * @returns {Promise<{knight: Actor, foe: Actor}[]|null>} In the users' order, or null where the ground isn't set out.
 */
async function standKits(users) {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard) return null;
	const folder = game.folders.find((kept) => kept.type === "Actor" && isPractice(kept))?.id ?? null;
	const missing = users.flatMap((user) => missingFrom(user, folder));
	if (missing.length) await Actor.implementation.createDocuments(missing);
	const kits = users.map((user) => ({ knight: practiceActor("knight", user.id), foe: practiceActor("foe", user.id) }));
	await standInYard(yard, kits);
	return kits;
}

/** @type {typeof standKits} */
const makeKits = (users) => inTurn(() => standKits(users));

/**
 * Make somebody their practice Knight and foe, or whichever they're without. GMs only.
 * @param {User} user
 * @returns {Promise<{knight: Actor, foe: Actor}|null>} Null where the ground isn't set out.
 */
export const makeKit = async (user) => (user ? (await makeKits([user]))?.[0] ?? null : null);

/** @returns {object} The Yard-Master's actor data: an old soldier with a blunted sword, of the system's own invention. */
function yardMasterData() {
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
 * Stand each learner's Knight and foe in the yard, facing each other in the
 * next empty lane. One already standing there is left where it is.
 * @param {Scene} yard
 * @param {{knight: Actor, foe: Actor}[]} kits
 */
async function standInYard(yard, kits) {
	const standing = new Set(yard.tokens.map((token) => token.actorId));
	let lane = new Set(yard.tokens.map((token) => token.y)).size;
	const tokens = [];
	for (const { knight, foe } of kits) {
		const y = YARD.top + YARD.lane * lane;
		const absent = [[knight, YARD.left], [foe, YARD.right]].filter(([actor]) => actor && !standing.has(actor.id));
		for (const [actor, x] of absent) tokens.push((await actor.getTokenDocument({ x, y })).toObject());
		if (absent.length) lane += 1;
	}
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
export const blankKnightAgain = (user) => inTurn(async () => {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard || !user) return null;
	const old = practiceActor("knight", user.id);
	const spot = old ? yard.tokens.find((token) => token.actorId === old.id) : null;
	const where = spot ? { x: spot.x, y: spot.y } : null;
	const company = old ? madeFor(old) : [];
	const gone = [...company, old].filter(Boolean).map((actor) => actor.id);
	const standing = yard.tokens.filter((token) => gone.includes(token.actorId)).map((token) => token.id);
	if (standing.length) await yard.deleteEmbeddedDocuments("Token", standing);
	if (gone.length) await foundry.utils.getDocumentClass("Actor").deleteDocuments(gone);
	const [made] = (await standKits([user])) ?? [];
	// Back in the lane their foe stands in, not the next one down.
	const token = made && where ? yard.tokens.find((kept) => kept.actorId === made.knight.id) : null;
	if (token) await token.update(where, { animate: false });
	return made?.knight ?? null;
});

/**
 * @param {User} user
 * @param {"kit"|"blank"} [what] Their practice Knight and foe, or a blank Knight again.
 * @returns {Promise<boolean>} Whether it was done. GMs only.
 */
const giveKit = async (user, what) => Boolean(await (what === "blank" ? blankKnightAgain(user) : makeKit(user)));

/**
 * Ask for this user's practice Knight and foe, or a blank Knight again: a
 * Referee makes them here, and a player's client asks the active Referee's.
 * @param {"kit"|"blank"} [what]
 * @returns {Promise<boolean>} Whether it was done.
 */
export async function askForKit(what = "kit") {
	if (game.user.isGM) return giveKit(game.user, what);
	return Boolean(await askActiveGMOrWarn(KIT_QUERY, { what }, "Couldn't ask the Referee for a practice Knight", {
		absent: "tutorial.ground.needsReferee",
		refused: "tutorial.ground.notGiven"
	}));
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
	return giveKit(asker, data.what);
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
