/**
 * The Tutorial at play: what somebody does with the real buttons is heard
 * here as a signal and ticks the steps of the lesson they have open, and a
 * step's Show Me opens what holds its button and rings it. The lessons and
 * the progress through them are rules/tutorial.js; the practice ground they
 * are played on is tutorial/ground.js; the window is apps/Tutorial.js.
 */
import { clearRing, ringAround } from "../apps/tutorial-ring.js";
import { showSidebarTab } from "../apps/realm-tour.js";
import { placesChosenHex } from "../apps/places-hex.js";
import { drawSparkTables } from "../apps/SparkTables.js";
import { openHex } from "../apps/TravelsPlaces.js";
import { loadArtIndex } from "../book-art/art-index.js";
import { attackOf } from "../chat/attack-flag.js";
import { t, warn } from "../chat/cards.js";
import { deletionEntry } from "../compat.js";
import { attackersOf } from "../rules/attack.js";
import { isRealmDocument } from "../rules/realm-documents.js";
import { SPARK_PAGES } from "../rules/spark-tables.js";
import {
	ACTOR_ROLES, LAST_LESSON_FLAG, PLAYED_HOOK, PROGRESS_FLAG, currentStep, isLessonDone, isPractice, lessonById, practiceOf, stepsFinishedBy, withLessonRestarted, withStepsDone
} from "../rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../rules/unchosen-knight.js";
import { SYSTEM_ID } from "../system-id.js";
import { freshField, hasField, hasGround, isBlankKnight, practiceActor, practiceRole, practiceScene } from "../tutorial/ground.js";
import { PLACES_ID, SESSION_END_ID } from "../window-ids.js";
import { CALENDAR_HOOK } from "./calendar.js";
import { COMPANY_FLAG, companyTokenHex, findCompanyToken } from "./company.js";
import { openGmToolkit, theGmToolkit } from "./gm-toolkit.js";
import { movesAsCompany } from "./journey.js";
import { advanceOver, advanceRecords, ownAdvanceId } from "./time-capture.js";
import { undoAdvance } from "./time-undo.js";

/** Fired on this client when its user's progress through the lessons changes, or the lesson they have open does. */
export const TUTORIAL_HOOK = `${SYSTEM_ID}.tutorial`;

/* -------------------------------------------- */
/*  Progress                                    */
/* -------------------------------------------- */

/** The lesson open in this user's Tutorial window, whose steps are the only ones ticking. @type {string|null} */
let openLesson = null;

/** Their progress as this client last left it: written to their User, but read from here so two signals at once don't undo each other. */
let kept = null;

/** @returns {object} This user's progress through the lessons. */
export function progress() {
	kept ??= foundry.utils.deepClone(game.user?.getFlag(SYSTEM_ID, PROGRESS_FLAG) ?? {});
	return kept;
}

/** @returns {string|null} The lesson open in the Tutorial window, or null while it's shut. */
export const lessonOpen = () => openLesson;

/** The lesson they last had open, as this client last left it; not yet read from their User while undefined. @type {string|null|undefined} */
let lastOpen;

/**
 * @returns {string|null} The lesson this user last had open, in this session or an earlier one, which the
 *   Tutorial opens at again.
 */
export function lessonLastOpen() {
	if (lastOpen === undefined) lastOpen = game.user?.getFlag(SYSTEM_ID, LAST_LESSON_FLAG) ?? null;
	return lastOpen;
}

/**
 * Keep the lesson open with the user's progress, so a reload or another day opens the Tutorial there.
 * @param {string} id
 */
function keepLastOpen(id) {
	if (lessonLastOpen() === id) return;
	lastOpen = id;
	Promise.resolve(game.user.update({ [`flags.${SYSTEM_ID}.${LAST_LESSON_FLAG}`]: id }))
		.catch((error) => console.warn(`${SYSTEM_ID} | Couldn't keep which lesson of the Tutorial you had open`, error));
}

/**
 * Say which lesson is open, so its steps tick, or that the window is shut. The
 * lesson is kept as the one to open at next time; shutting the window leaves that be.
 * @param {string|null} id
 */
export function setLessonOpen(id) {
	if (id) keepLastOpen(id);
	if (openLesson === id) return;
	openLesson = id;
	clearRing();
	// Opened by somebody already standing on the practice Scene its first step sends them to.
	if (id) hearScene();
}

/** The Scene in view, as a step that sends a learner to a practice Scene waits to hear. */
function hearScene() {
	hear({ kind: "scene", scene: practiceOf(globalThis.canvas?.scene)?.role ?? null });
}

/**
 * Keep the user's progress, and tell the window.
 * @param {object} next
 * @param {string} [gone] A lesson whose steps were all taken away, to play again.
 */
async function keepProgress(next, gone) {
	if (next === kept) return;
	kept = next;
	Hooks.callAll(TUTORIAL_HOOK);
	try {
		const path = `flags.${SYSTEM_ID}.${PROGRESS_FLAG}`;
		if (gone) await game.user.update(Object.fromEntries([deletionEntry(`${path}.${gone}`)]));
		else await game.user.update({ [path]: next });
	} catch (error) {
		console.warn(`${SYSTEM_ID} | Couldn't keep how far through the Tutorial you are`, error);
	}
}

/**
 * Tick steps of a lesson as done.
 * @param {string} lessonId
 * @param {string[]} stepIds
 */
export function markSteps(lessonId, stepIds) {
	const lesson = lessonById(lessonId);
	if (!lesson) return Promise.resolve();
	const was = progress();
	const before = currentStep(lesson, was);
	const next = withStepsDone(was, lessonId, stepIds);
	// The button a finished step ringed needs no ring.
	if (before && stepIds.includes(before.id)) clearRing();
	const keeping = keepProgress(next);
	// A lesson that moves the campaign's own calendar offers, as it's finished, to put back what it left moved.
	if (lesson.movesTime && before && isLessonDone(lesson, next)) offerLessonUndo();
	return keeping;
}

/**
 * Play a lesson from its first step again. One on the practice field has it
 * stood fresh: a Warband routed or a gate broken the last time through has
 * nothing left to show.
 * @param {string} lessonId
 */
export async function restartLesson(lessonId) {
	if (lessonById(lessonId)?.needs.includes("field")) await freshField();
	return keepProgress(withLessonRestarted(progress(), lessonId), lessonId);
}

/* -------------------------------------------- */
/*  What a lesson needs                         */
/* -------------------------------------------- */

/** Whether the world's book has Knights to choose from, once read. @type {boolean|null} */
let bookHasKnights = null;

/**
 * What this user has of what lessons need: the practice ground, a practice
 * Knight (their `kit`, and `knight` once it's more than an empty page), the
 * practice field with a Referee's Warbands on it, the rulebook's Knights, and
 * a Referee connected.
 * @returns {Promise<{ground: boolean, kit: boolean, knight: boolean, field: boolean, book: boolean, referee: boolean}>}
 */
export async function lessonMeans() {
	if (bookHasKnights === null) {
		const index = await Promise.resolve(loadArtIndex()).catch(() => null);
		bookHasKnights = Boolean(index?.knights?.length);
	}
	const knight = practiceActor("knight");
	return {
		ground: hasGround(),
		kit: Boolean(knight),
		knight: Boolean(knight) && !isBlankKnight(knight),
		field: hasField(),
		book: bookHasKnights,
		referee: Boolean(game.users.activeGM)
	};
}

/** Read again whether the book has Knights, as after an import. */
export function forgetBook() {
	bookHasKnights = null;
}

/* -------------------------------------------- */
/*  Signals                                     */
/* -------------------------------------------- */

/**
 * Something was played: tick whichever steps of the open lesson it finishes.
 * @param {import("../rules/tutorial.js").Signal} signal
 */
export function hear(signal) {
	const lesson = lessonById(openLesson);
	if (!lesson) return;
	// Every advance a lesson that moves time is open for, not only the one a step of it waited on.
	if (lesson.movesTime) noteAdvance(signal);
	const done = stepsFinishedBy(lesson, progress(), signal);
	if (done.length) markSteps(lesson.id, done);
}

/**
 * @param {string|null|undefined} uuid A Token's or an Actor's.
 * @returns {Actor|null}
 */
function actorOf(uuid) {
	const found = uuid ? globalThis.fromUuidSync?.(uuid) : null;
	return found?.actor ?? found ?? null;
}

/**
 * What an open window is to a lesson, and the page it shows.
 * @param {object} app An application.
 * @returns {{window: string, sheet?: string, tab?: string}|null}
 */
export function windowOf(app) {
	const classes = app?.element?.classList;
	if (!classes) return null;
	if (app.id === PLACES_ID) return { window: "places" };
	if (app.id === SESSION_END_ID) return { window: "sessionEnd" };
	if (classes.contains("bastionland-knight-chooser")) return { window: "chooser" };
	const document = app.document;
	const tab = app.tabGroups?.primary;
	if (document?.type === "gmToolkit") return { window: "toolkit", sheet: "toolkit", tab };
	const role = practiceRole(document);
	return role ? { window: role, sheet: role, tab } : null;
}

/** @param {object} app A window just drawn. */
function hearWindow(app) {
	const shown = windowOf(app);
	if (!shown) return;
	hear({ kind: "window", window: shown.window });
	if (shown.sheet && shown.tab) hear({ kind: "tab", sheet: shown.sheet, tab: shown.tab });
}

/**
 * A click or a change on the page: any step that waits on what it landed on, and a sheet's page turned.
 * @param {Event} event
 */
function hearPage(event) {
	if (!openLesson || !(event.target instanceof Element)) return;
	const target = event.target;
	hear({ kind: event.type, matches: (selector) => Boolean(target.closest(selector)) });
	if (event.type !== "click") return;
	const tab = target.closest(".bastionland-tab-rail__item[data-tab]");
	const id = tab?.closest(".application")?.id;
	const shown = id ? windowOf(foundry.applications.instances.get(id)) : null;
	if (shown?.sheet) hear({ kind: "tab", sheet: shown.sheet, tab: tab.dataset.tab });
}

/**
 * @param {string} kind What was played.
 * @param {{actor?: Actor, record?: string, scene?: Scene, outcome?: string}} detail
 * @returns {import("../rules/tutorial.js").Signal} As a step asks of it, with only what is known.
 */
const playedSignal = (kind, { actor, record, scene, outcome }) => ({
	kind,
	who: practiceRole(actor),
	...(record ? { record } : {}),
	...(scene ? { scene: practiceOf(scene)?.role ?? null } : {}),
	// A blow that can't harm them, as one Knight's at a Warband, is applied all the same.
	...(outcome ? { harmed: outcome !== "unharmed" } : {})
});

/**
 * An Attack rolled: who made it, at whom where it was at one alone, whether it
 * was a Blast, and whether somebody leads a Warband's from the front.
 * @param {import("../rules/attack.js").AttackState} attack
 */
function hearAttack(attack) {
	const targets = attack.targets ?? [];
	const at = targets.length === 1 ? practiceRole(actorOf(targets[0].uuid)) : null;
	for (const uuid of attackersOf(attack)) {
		hear({ kind: "attack", who: practiceRole(actorOf(uuid)), at, blast: Boolean(attack.blast), led: Boolean(attack.leader) });
	}
}

/** Hear what is played. Called once the game is ready, on every client. */
export function listenForPlay() {
	Hooks.on(PLAYED_HOOK, (kind, detail = {}) => hear(playedSignal(kind, detail)));
	Hooks.on("createChatMessage", (message) => {
		const attack = attackOf(message);
		if (attack) hearAttack(attack);
	});
	Hooks.on("targetToken", (user, token, targeted) => {
		if (targeted && user?.id === game.user.id) hear({ kind: "target", who: practiceRole(token?.actor) });
	});
	Hooks.on("canvasReady", hearScene);
	Hooks.on("moveToken", (token, _movement, _operation, user) => {
		if (user?.id === game.user.id && isPractice(token?.parent) && movesAsCompany(token)) hear({ kind: "moved" });
	});
	Hooks.on(CALENDAR_HOOK, (after, before) => {
		if (after?.phase !== before?.phase || after?.day !== before?.day) hear({ kind: "phase" });
	});
	Hooks.on("updateActor", (actor, changes) => {
		if (foundry.utils.getProperty(changes, `flags.${SYSTEM_ID}.${UNCHOSEN_FLAG}`) === false) hear({ kind: "chosen", who: practiceRole(actor) });
		// A Knight made, or a blank one again, changes which lessons can be played.
		if (isPractice(actor)) Hooks.callAll(TUTORIAL_HOOK);
	});
	Hooks.on("createScene", (scene) => {
		if (isRealmDocument(scene) && !isPractice(scene)) hear({ kind: "realmMade" });
	});
	Hooks.on("createToken", (token) => {
		if (token.flags?.[SYSTEM_ID]?.[COMPANY_FLAG] && !isPractice(token.parent)) hear({ kind: "placed" });
	});
	Hooks.on("combatStart", () => hear({ kind: "combat", state: "begun" }));
	Hooks.on("deleteCombat", () => hear({ kind: "combat", state: "ended" }));
	Hooks.on("renderApplicationV2", hearWindow);
	// The ground set out or put away, and somebody's Knight made or gone.
	for (const hook of ["createScene", "deleteScene", "createActor", "deleteActor"]) {
		Hooks.on(hook, (document) => isPractice(document) && Hooks.callAll(TUTORIAL_HOOK));
	}
	Hooks.on("updateScene", (scene, changes) => {
		if (foundry.utils.hasProperty(changes, `flags.${SYSTEM_ID}`) && isPractice(scene)) Hooks.callAll(TUTORIAL_HOOK);
	});
	Hooks.on("userConnected", () => Hooks.callAll(TUTORIAL_HOOK));
	for (const kind of ["click", "change"]) globalThis.document?.addEventListener?.(kind, hearPage, { capture: true });
}

/* -------------------------------------------- */
/*  Time moved in a lesson                      */
/* -------------------------------------------- */

/** The time advances made in a lesson that moves time and not yet taken back, by their Undo record. @type {Set<string>} */
const advances = new Set();

/**
 * Keep which advance was made in a lesson that moves time, or forget the one
 * its Undo took back: the calendar is the campaign's own, so a lesson that
 * moved it offers to put it back.
 * @param {{kind: string, record?: string}} signal
 */
function noteAdvance({ kind, record }) {
	if (kind === "undone") advances.delete(record);
	if (kind !== "phase") return;
	// Heard as the calendar turns, before the advance has a record: that is written once all it does is done.
	const id = ownAdvanceId();
	if (id) advances.add(id);
}

/**
 * Offer to take back time a lesson moved on and left so: the newest advance,
 * if a lesson made it, then the one before, until one is kept. The Undo's own
 * window asks each time. GMs only.
 * @returns {Promise<boolean>} Whether any time was taken back.
 */
export async function offerLessonUndo() {
	if (!game.user.isGM || !advances.size) return false;
	// The step that finished the lesson may be part of an advance still running, which has no record yet.
	await advanceOver();
	const newest = () => {
		const id = advanceRecords().at(-1)?.id;
		return advances.has(id) ? id : null;
	};
	let undone = false;
	for (let id = newest(); id; id = newest()) {
		if (!undone) ui.notifications.info(t("tutorial.timeMoved"));
		if (!(await undoAdvance(id))) break;
		advances.delete(id);
		undone = true;
	}
	return undone;
}

/* -------------------------------------------- */
/*  Show Me                                     */
/* -------------------------------------------- */

/**
 * @param {string} which One of ACTOR_ROLES, or "company".
 * @param {Scene} scene
 * @returns {TokenDocument|null} Their Token on a practice Scene.
 */
function practiceToken(which, scene) {
	if (which === "company") return findCompanyToken(scene);
	const actor = practiceActor(which);
	return actor ? scene.tokens.find((token) => token.actorId === actor.id) ?? null : null;
}

/**
 * Go to a practice Scene, or say that it's the one in view already.
 * @param {"realm"|"yard"|"field"} role
 * @returns {Promise<Scene|null>} Null where the ground isn't set out.
 */
async function goToScene(role) {
	const scene = practiceScene(role);
	if (!scene) return null;
	if (canvas.scene?.id !== scene.id) await scene.view();
	// Already there, no Scene came into view to say so.
	else hearScene();
	return scene;
}

/**
 * Open what holds a step's button and ring it; for a Token, go to its Scene
 * and show where it stands.
 * @param {import("../rules/tutorial.js").Step} step
 * @returns {Promise<boolean>} Whether there was something to show.
 */
export async function showStep(step) {
	const show = step?.show;
	if (!show) return false;
	clearRing();
	if (show.sidebar) await showSidebarTab(show.sidebar);
	// What is opened next reads the Scene in view, so the practice one is stood on first.
	const scene = show.scene ? await goToScene(show.scene) : null;
	if (show.scene && !scene) return notShown();

	let root = document;
	if (ACTOR_ROLES.includes(show.open)) {
		const actor = practiceActor(show.open);
		if (!actor) return notShown();
		await actor.sheet.render({ force: true, ...(show.tab ? { tab: show.tab } : {}) });
		actor.sheet.bringToFront?.();
		root = actor.sheet.element;
	} else if (show.open === "toolkit") {
		const sheet = await openGmToolkit(show.tab, { scene });
		root = sheet?.element ?? theGmToolkit()?.sheet?.element ?? document;
	} else if (show.open === "sparks") {
		// A roll is kept in the hex Places shows before the Company's, so one it shows of the campaign's is turned from.
		const kept = placesChosenHex();
		const company = scene && kept && kept.scene.id !== scene.id ? companyTokenHex(scene) : null;
		if (company) await openHex({ scene, hex: company });
		// At a page of the book's tables, each with dice of its own: the Wilderness Hex page, if left open, has none.
		root = (await drawSparkTables({ page: SPARK_PAGES[0].key })).element ?? document;
	}

	let shown = Boolean(show.open || show.sidebar || show.scene);
	if (show.token && scene) {
		const centre = practiceToken(show.token, scene)?.object?.center;
		if (centre) {
			await canvas.animatePan({ x: centre.x, y: centre.y, duration: 400 });
			canvas.ping(centre);
			shown = true;
		}
	}
	if (show.selector) {
		const found = [...(root?.querySelectorAll?.(show.selector) ?? [])];
		const target = show.last ? found.at(-1) : found[0];
		if (!target) return notShown();
		ringAround(target);
		shown = true;
	}
	return shown;
}

/** @returns {false} Having said the button isn't on screen yet. */
function notShown() {
	warn("tutorial.notShown");
	return false;
}
