/**
 * The Tutorial's practice ground: a small Realm to walk, a yard to fight in,
 * and for everybody a practice Knight and a foe of their own, so a lesson is
 * played with the real buttons and nothing of the campaign is touched. Each
 * Referee has a field beside it, with Warbands, a gate and a siege engine. A
 * Referee sets it out and puts it away; every document it makes is marked
 * (PRACTICE_FLAG), and whatever a rule keeps for the campaign passes a marked
 * document by (isPractice).
 *
 * Each learner owns both their Knight and their foe, so a player can play the
 * whole of a fight, both blows, without the Referee applying anything for them.
 */
import { isActiveGM } from "../active-gm.js";
import { COMPANION_FLAG, linkedActor } from "../actions/belonging.js";
import { setCompanyHex } from "../actions/company.js";
import { deleteHexJournals } from "../actions/hex-journals.js";
import { standardKitNames } from "../actions/knight-gear.js";
import { seenByTable } from "../actions/knights-seen.js";
import { createRealmScene, getRealm } from "../actions/realm.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { gmAsker } from "../gm-asker.js";
import { registerQuery } from "../queries.js";
import { knightItems, knightUpdate, startFor } from "../rules/creation.js";
import { propertyItems } from "../rules/property.js";
import { serialWrites } from "../rules/queue.js";
import { ACTOR_ROLES, FIELD_PIECES, FIELD_ROLES, FRIENDLY_ROLES, PRACTICE_FLAG, READY_KNIGHT, YARD_MASTER, isPractice, practiceFlags, practiceOf } from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { track, virtueTracks } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { tutorialOn } from "./preview.js";

/** The seed the practice Realm is rolled from, so every table walks the same map. */
export const PRACTICE_SEED = "practice-ground";

const FOLDER_COLOR = "#5b6f4a";

/** The yard, in pixels: a lane across it for each learner, their Knight facing their foe. */
const YARD = Object.freeze({
	grid: 100, width: 1600, top: 300, lane: 200, paper: "#cdbf9c",
	spots: Object.freeze({
		knight: Object.freeze({ x: 500, y: 0 }),
		foe: Object.freeze({ x: 900, y: 0 })
	})
});

/**
 * The field, in pixels: a stretch of it for each Referee, their Knight and
 * Warband facing the Rivals, and below them the siege engine facing the gate.
 * A Warband, gate or engine is two squares across.
 */
const FIELD = Object.freeze({
	grid: 100, width: 1600, top: 200, lane: 600, paper: "#b9bd93", size: 2,
	spots: Object.freeze({
		knight: Object.freeze({ x: 300, y: 0 }),
		warband: Object.freeze({ x: 500, y: 0 }),
		rival: Object.freeze({ x: 1000, y: 0 }),
		engine: Object.freeze({ x: 500, y: 300 }),
		gate: Object.freeze({ x: 1000, y: 300 })
	})
});

/** The query a player's client asks the active Referee's for a practice Knight and foe, or a blank Knight again. */
const KIT_QUERY = `${SYSTEM_ID}.practiceKit`;

/** Marks the Referee's button on the card a player asks for the ground with, and the one that opens the Tutorial. */
const SET_OUT_SELECTOR = "[data-tutorial-ground]";
const OPEN_SELECTOR = "[data-tutorial-open]";

/* -------------------------------------------- */
/*  Finding it                                  */
/* -------------------------------------------- */

/**
 * @param {"realm"|"yard"|"field"} role
 * @returns {Scene|null} The practice Realm, the yard or the field, once the ground is set out.
 */
export const practiceScene = (role) => game.scenes?.find((scene) => practiceOf(scene)?.role === role) ?? null;

/**
 * @param {string} role One of ACTOR_ROLES.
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
 * @returns {boolean} Whether the field is set out with all this user has on it. A ground set out before
 *   there was a field has none until its Referee asks for it.
 */
export const hasField = () => Boolean(practiceScene("field")) && FIELD_ROLES.every((role) => practiceActor(role));

/**
 * What a practice actor is in the lessons of whoever is at this screen.
 * @param {Actor|null|undefined} actor
 * @returns {string|null} One of ACTOR_ROLES, or null for anybody else's, and for anything of the campaign's.
 */
export function practiceRole(actor) {
	const made = practiceOf(actor);
	return made?.of === game.user?.id && ACTOR_ROLES.includes(made.role) ? made.role : null;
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
 * Set out the practice ground: its Realm with the Company on it, the yard, a
 * Knight and a foe for everybody, and a field for each Referee. GMs only.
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
		await makeYard(folders.Scene.id);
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

/**
 * Roll the practice Realm and stand the Company at its Seat of Power.
 * @param {Folder} folder
 * @returns {Promise<Scene>}
 */
async function makeRealm(folder) {
	// Left off the map as it's rolled, so nothing offers to place the Company before it's stood there below.
	const scene = await createRealmScene({
		name: t("tutorial.ground.realm"),
		seed: PRACTICE_SEED,
		companyLeftOff: true,
		// Marked as it's made, so nothing that hears of a new Scene takes it for one of the campaign's Realms. Seen by
		// everybody, a Scene is one a player can go to without the Referee sending them.
		more: { folder: folder.id, navigation: true, ownership: seenByTable(), flags: practiceFlags("realm") }
	});
	if (!scene) throw new Error("The practice Realm couldn't be made");
	const { realm } = getRealm(scene);
	const seat = realm.holdings.find((holding) => holding.seat) ?? realm.holdings[0];
	await setCompanyHex(scene, seat?.hex ?? { col: 1, row: 1 }, { name: t("tutorial.ground.company") });
	return scene;
}

/**
 * A plain Scene to fight in, with nothing hidden on it.
 * @param {"yard"|"field"} role
 * @param {{grid: number, width: number, paper: string}} layout
 * @param {number} height In pixels.
 * @param {string|null} folder The practice Scenes' folder.
 * @param {object} [more] Anything else of its own.
 * @returns {Promise<Scene>}
 */
const makePlainScene = (role, { grid, width, paper }, height, folder, more = {}) => CONFIG.Scene.documentClass.create({
	name: t(`tutorial.ground.${role}`),
	folder,
	navigation: true,
	width,
	height,
	padding: 0,
	backgroundColor: paper,
	grid: { size: grid },
	tokenVision: false,
	flags: practiceFlags(role),
	...more
});

/**
 * @param {string|null} folder The practice Scenes' folder.
 * @returns {Promise<Scene>} The yard, which everybody may see.
 */
const makeYard = (folder) => makePlainScene("yard", YARD, YARD.top * 2 + YARD.lane * Math.max(4, game.users.size), folder, { ownership: seenByTable() });

/**
 * @param {string|null} folder The practice Scenes' folder.
 * @returns {Promise<Scene>} The field, whose lesson is the Referee's, so players aren't shown it.
 */
const makeField = (folder) => makePlainScene("field", FIELD, FIELD.top + FIELD.lane * Math.max(2, game.users.filter((user) => user.isGM).length), folder);

/**
 * @param {"Actor"|"Scene"} type
 * @returns {string|null} The folder the practice ground keeps its actors or Scenes in.
 */
const practiceFolder = (type) => game.folders.find((kept) => kept.type === type && isPractice(kept))?.id ?? null;

/**
 * @param {User} user
 * @returns {object} Ownership of a practice actor: its learner's, and nobody else's to change.
 */
const ownedBy = (user) => (user.isGM ? {} : { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });

/**
 * @param {User} user
 * @param {string|null} folder The practice actors' folder.
 * @returns {object[]} The data of whoever of their own they haven't got: their practice Knight and foe, and what a
 *   Referee has on the field.
 */
function missingFrom(user, folder) {
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	const roles = user.isGM ? ACTOR_ROLES : ["knight", "foe"];
	return roles.filter((role) => !practiceActor(role, user.id)).map((role) => {
		const piece = FIELD_PIECES[role];
		const words = piece ? `tutorial.field.${role}` : `tutorial.${role}`;
		return {
			...(role === "knight" ? { type: "knight" } : fighterData(piece ?? { type: "npc", ...YARD_MASTER }, words)),
			name: t(`${words}.name`, { name: user.name }),
			folder,
			ownership: ownedBy(user),
			prototypeToken: {
				actorLink: true,
				disposition: FRIENDLY_ROLES.includes(role) ? FRIENDLY : HOSTILE,
				...(piece ? { width: FIELD.size, height: FIELD.size } : {})
			},
			flags: practiceFlags(role, user.id)
		};
	});
}

/** One change to anybody's kit at a time, so two calls at once can't each find it missing and make it twice. */
const inTurn = serialWrites();

/**
 * Make each user their practice Knight, an empty page until they choose or are
 * given one ready, and their foe, and stand every pair in the yard. A Referee
 * is given what they have on the field too, and the field if there is none. GMs
 * only, and only from inside the queue above.
 * @param {User[]} users
 * @param {Map<string, {x: number, y: number}>} [spots] By Scene, where a Knight made anew is to stand, if not at the head of
 *   their lane. For one user at a time.
 * @returns {Promise<boolean>} False where the ground isn't set out.
 */
async function standKits(users, spots = new Map()) {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard) return false;
	const referees = users.filter((user) => user.isGM);
	const field = referees.length ? practiceScene("field") ?? await makeField(practiceFolder("Scene")) : null;
	const folder = practiceFolder("Actor");
	const missing = users.flatMap((user) => missingFrom(user, folder));
	if (missing.length) await Actor.implementation.createDocuments(missing);
	await Promise.all([
		standOn(yard, YARD, users, spots.get(yard.id)),
		field && standOn(field, FIELD, referees, spots.get(field.id))
	]);
	return true;
}

/** @type {typeof standKits} */
const makeKits = (users) => inTurn(() => standKits(users));

/**
 * Make somebody their practice Knight and foe, and a Referee what they have on the field, or whichever they're
 * without. GMs only.
 * @param {User} user
 * @returns {Promise<boolean>} False where the ground isn't set out.
 */
export const makeKit = async (user) => Boolean(user) && makeKits([user]);

/**
 * The actor data of somebody or something to fight, of the system's own
 * invention: the Yard-Master, or what stands on the field.
 * @param {object} stats Its type and scores, as FIELD_PIECES gives them.
 * @param {string} words Where its words are kept: what it wears, wields, and its notes.
 * @returns {object}
 */
function fighterData({ type, kind, scale, virtues, guard, armour, weapon }, words) {
	return {
		type,
		system: {
			...(kind ? { kind } : {}),
			...(scale ? { scale } : {}),
			...(virtues ? { virtues: virtueTracks(virtues) } : {}),
			guard: track(guard),
			armour,
			armourNote: armour ? t(`${words}.armour`) : "",
			notes: t(`${words}.notes`)
		},
		items: weapon ? [{ type: "weapon", name: t(`${words}.weapon`), system: { ...weapon, equipped: true } }] : []
	};
}

/**
 * Stand what each user has for a practice Scene on it, where its layout has
 * them, in the lane they already have there or the next empty one. Whatever
 * stands there already is left where it is.
 * @param {Scene} scene
 * @param {{top: number, lane: number, spots: Record<string, {x: number, y: number}>}} layout YARD or FIELD.
 * @param {User[]} users
 * @param {{x: number, y: number}} [knightAt] Where to stand the Knight, if not at the layout's spot.
 */
async function standOn(scene, layout, users, knightAt) {
	/** Whose lane each is, by where their Tokens stand. @type {Map<string, number>} */
	const lanes = new Map();
	for (const token of scene.tokens) {
		const owner = practiceOf(game.actors.get(token.actorId))?.of;
		if (owner && !lanes.has(owner)) lanes.set(owner, Math.max(0, Math.floor((token.y - layout.top) / layout.lane)));
	}
	const standing = new Set(scene.tokens.map((token) => token.actorId));
	const tokens = [];
	for (const user of users) {
		if (!lanes.has(user.id)) {
			const taken = new Set(lanes.values());
			let next = 0;
			while (taken.has(next)) next += 1;
			lanes.set(user.id, next);
		}
		const top = layout.top + layout.lane * lanes.get(user.id);
		for (const [role, { x, y }] of Object.entries(layout.spots)) {
			const actor = practiceActor(role, user.id);
			if (!actor || standing.has(actor.id)) continue;
			const spot = role === "knight" && knightAt ? knightAt : { x, y: top + y };
			tokens.push((await actor.getTokenDocument(spot)).toObject());
		}
	}
	if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
}

/**
 * Take some actors' Tokens off a practice Scene, as Foundry leaves them there when their actor is deleted.
 * @param {Scene} scene
 * @param {string[]} actorIds
 */
async function clearFrom(scene, actorIds) {
	const standing = scene.tokens.filter((token) => actorIds.includes(token.actorId)).map((token) => token.id);
	if (standing.length) await scene.deleteEmbeddedDocuments("Token", standing);
}

/**
 * Give this Referee everything they have on the field unhurt and in its place, for
 * the lesson to be played again: a Warband that fled makes no Attack, and a gate
 * broken has nothing left to breach. Their Knight is left as they are. GMs only.
 * @returns {Promise<boolean>} Whether it was done. False where there is no field.
 */
export const freshField = () => inTurn(async () => {
	const field = practiceScene("field");
	if (!game.user.isGM || !field || !practiceScene("yard")) return false;
	const worn = FIELD_ROLES.map((role) => practiceActor(role)?.id).filter(Boolean);
	await clearFrom(field, worn);
	if (worn.length) await foundry.utils.getDocumentClass("Actor").deleteDocuments(worn);
	return standKits([game.user]);
});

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
	const kitNames = standardKitNames();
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
 * old one goes, with its Tokens and whoever was made for them, and a new empty
 * page stands wherever it stood. GMs only.
 * @param {User} user
 * @returns {Promise<Actor|null>}
 */
export const blankKnightAgain = (user) => inTurn(async () => {
	const yard = practiceScene("yard");
	if (!game.user.isGM || !yard || !user) return null;
	const old = practiceActor("knight", user.id);
	const scenes = [yard, practiceScene("field")].filter(Boolean);
	const spots = new Map();
	for (const scene of scenes) {
		const token = old && scene.tokens.find((each) => each.actorId === old.id);
		if (token) spots.set(scene.id, { x: token.x, y: token.y });
	}
	const gone = old ? [...madeFor(old), old].map((actor) => actor.id) : [];
	await Promise.all(scenes.map((scene) => clearFrom(scene, gone)));
	if (gone.length) await foundry.utils.getDocumentClass("Actor").deleteDocuments(gone);
	return (await standKits([user], spots)) ? practiceActor("knight", user.id) : null;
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
 * kit, and a player who signs in to a ground already set out is given theirs, in a world that has the Tutorial.
 * @param {() => unknown} openTutorial What the card's Open the Tutorial button does, and its Referee's one in a world
 *   without the Tutorial, where it says so.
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
	registerCardButtons({ selector: SET_OUT_SELECTOR, gmOnly: true, fromPlayers: true, handler: () => (tutorialOn() ? setOutGround() : openTutorial()) });
	registerCardButtons({ selector: OPEN_SELECTOR, handler: () => openTutorial() });
	Hooks.on("userConnected", (user, connected) => {
		if (!connected || !tutorialOn() || !isActiveGM() || !hasGround() || practiceActor("knight", user.id)) return;
		makeKit(user).catch((error) => console.error(`${SYSTEM_ID} | Couldn't make a practice Knight for ${user.name}`, error));
	});
}
