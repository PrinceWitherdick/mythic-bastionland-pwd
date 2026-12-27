import { SYSTEM_ID } from "../system-id.js";
import { PLACES_ID } from "../window-ids.js";

/**
 * The Tutorial's lessons, and how far through them somebody is. A lesson is a
 * run of steps, each naming what to press and what shows it was done: the
 * player does the real thing with the real buttons, and the step ticks itself.
 *
 * Nothing here touches Foundry. What is played reaches a lesson as a signal
 * (module/actions/tutorial.js), and the practice ground the lessons are played
 * on is made by module/tutorial/ground.js.
 */

/* -------------------------------------------- */
/*  The practice ground                         */
/* -------------------------------------------- */

/**
 * Marks every document the practice ground makes, as `{role, of?}`: a Realm,
 * the yard, the field, a folder, a chat card, somebody's Knight or foe, a
 * Referee's Warbands, gate and siege engine, or a steed, Squire or follower
 * made for a practice Knight.
 */
export const PRACTICE_FLAG = "practice";

/**
 * What stands on the practice field for each Referee: their Warband and the one
 * it fights, a gate, and an engine to breach it, as stat lines of the system's
 * own. The Rivals have Guard and Vigour enough that one blow of the lesson's
 * seldom routs them before they strike back, and the gate may or may not stand
 * after one of the engine's.
 */
export const FIELD_PIECES = Object.freeze({
	warband: Object.freeze({
		type: "npc",
		scale: "warband",
		virtues: Object.freeze({ vig: 11, cla: 9, spi: 11 }),
		guard: 4,
		armour: 1,
		weapon: Object.freeze({ damage: "d8" })
	}),
	rival: Object.freeze({
		type: "npc",
		scale: "warband",
		virtues: Object.freeze({ vig: 14, cla: 9, spi: 9 }),
		guard: 6,
		armour: 1,
		weapon: Object.freeze({ damage: "d8" })
	}),
	gate: Object.freeze({ type: "structure", kind: "structure", guard: 8, armour: 1 }),
	engine: Object.freeze({ type: "structure", kind: "siege", guard: 6, armour: 0, weapon: Object.freeze({ damage: "d12", blast: true }) })
});

/** Each of them, as a practice actor's role. */
export const FIELD_ROLES = Object.freeze(Object.keys(FIELD_PIECES));

/** Everybody a learner has of their own on the practice ground, as a step names them. */
export const ACTOR_ROLES = Object.freeze(["knight", "foe", ...FIELD_ROLES]);

/** Who on the practice ground is on the players' side: a learner's Knight, whoever is made for them, and what fights beside them. */
export const FRIENDLY_ROLES = Object.freeze(["knight", "companion", "warband", "engine"]);

/**
 * @param {{flags?: object}|null|undefined} document A document, or its data.
 * @returns {{role?: string, of?: string}|null} What the practice ground made it as, or null for anything of the campaign's.
 */
export function practiceOf(document) {
	const flag = document?.flags?.[SYSTEM_ID]?.[PRACTICE_FLAG];
	if (!flag) return null;
	return typeof flag === "object" ? flag : {};
}

/**
 * Whether a document is the practice ground's, so nothing done to it or with
 * it belongs in the campaign's records.
 * @param {{flags?: object}|null|undefined} document
 * @returns {boolean}
 */
export const isPractice = (document) => practiceOf(document) !== null;

/**
 * @param {"realm"|"yard"|"field"|"folder"|"card"|"knight"|"foe"|"warband"|"rival"|"gate"|"engine"|"companion"} role What it's there for.
 * @param {string} [of] The user one of ACTOR_ROLES is for.
 * @returns {object} The flags to make a practice document with.
 */
export const practiceFlags = (role, of) => ({ [SYSTEM_ID]: { [PRACTICE_FLAG]: of ? { role, of } : { role } } });

/* -------------------------------------------- */
/*  Signals                                     */
/* -------------------------------------------- */

/** Fired when something a lesson waits for is played, with its kind and what is known of it. */
export const PLAYED_HOOK = `${SYSTEM_ID}.played`;

/**
 * Say that something was played, for a lesson that may be waiting on it. Safe
 * where there are no Hooks, as in a test of the action that calls it.
 * @param {string} kind e.g. "save".
 * @param {object} [detail] e.g. `{actor}`.
 */
export function played(kind, detail = {}) {
	globalThis.Hooks?.callAll?.(PLAYED_HOOK, kind, detail);
}

/**
 * @typedef {object} Signal Something played.
 * @property {string} kind  "save", "attack", "tab", "click" and so on.
 * @property {(selector: string) => boolean} [matches] A click's or a change's: whether it landed on something a selector names.
 */

/**
 * Whether a signal is what a step waits for: its kind, and every other thing
 * the step asks of it. A step that asks for one of several lists them.
 * @param {{done?: object|null}} step
 * @param {Signal} signal
 * @returns {boolean}
 */
export function stepDoneBy(step, signal) {
	const wanted = step?.done;
	if (!wanted || !signal || wanted.on !== signal.kind) return false;
	return Object.entries(wanted).every(([key, value]) => {
		if (key === "on") return true;
		if (key === "selector") return Boolean(signal.matches?.(value));
		return Array.isArray(value) ? value.includes(signal[key]) : signal[key] === value;
	});
}

/* -------------------------------------------- */
/*  Progress                                    */
/* -------------------------------------------- */

/** The User flag keeping how far through the lessons somebody is: `{lessonId: stepId[]}`. */
export const PROGRESS_FLAG = "tutorial";

/** The User flag keeping the lesson somebody last had open, which the Tutorial opens at again. */
export const LAST_LESSON_FLAG = "tutorialLesson";

/**
 * @param {object|null|undefined} progress The User flag.
 * @param {string} lessonId
 * @returns {string[]} The steps of a lesson already done.
 */
export function stepsDone(progress, lessonId) {
	const done = progress?.[lessonId];
	return Array.isArray(done) ? done : [];
}

/**
 * @param {Lesson} lesson
 * @param {object|null|undefined} progress
 * @returns {object|null} The first step still to do, or null once the lesson is finished.
 */
export function currentStep(lesson, progress) {
	const done = stepsDone(progress, lesson.id);
	return lesson.steps.find((step) => !done.includes(step.id)) ?? null;
}

/**
 * @param {Lesson} lesson
 * @param {object|null|undefined} progress
 * @returns {boolean}
 */
export const isLessonDone = (lesson, progress) => currentStep(lesson, progress) === null;

/**
 * The steps of a lesson a signal finishes. Not only the one being read: a
 * player who does a later thing early has still done it.
 * @param {Lesson} lesson
 * @param {object|null|undefined} progress
 * @param {Signal} signal
 * @returns {string[]} Their ids, in the lesson's order.
 */
export function stepsFinishedBy(lesson, progress, signal) {
	const done = stepsDone(progress, lesson.id);
	return lesson.steps.filter((step) => !done.includes(step.id) && stepDoneBy(step, signal)).map((step) => step.id);
}

/**
 * @param {object|null|undefined} progress
 * @param {string} lessonId
 * @param {string[]} stepIds
 * @returns {object} The progress with those steps done; the same object if they all were already.
 */
export function withStepsDone(progress, lessonId, stepIds) {
	const done = stepsDone(progress, lessonId);
	const added = stepIds.filter((id) => !done.includes(id));
	if (!added.length) return progress ?? {};
	return { ...progress, [lessonId]: [...done, ...added] };
}

/**
 * @param {object|null|undefined} progress
 * @param {string} lessonId
 * @returns {object} The progress with a lesson to play from its first step again.
 */
export function withLessonRestarted(progress, lessonId) {
	const { [lessonId]: _gone, ...rest } = progress ?? {};
	return rest;
}

/* -------------------------------------------- */
/*  The lessons                                 */
/* -------------------------------------------- */

/**
 * @typedef {object} Show Where a step's Show Me looks.
 * @property {"realm"|"yard"|"field"} [scene] The practice Scene to go to, before anything is opened: what is opened may
 *   read the Scene in view, as the Toolkit's Myths do.
 * @property {string} [open]     What to open: the sheet of one of ACTOR_ROLES, "toolkit", or "sparks" for the Spark Tables.
 * @property {string} [tab]      The sheet's or Toolkit's page to turn to.
 * @property {string} [sidebar]  The sidebar tab to bring forward.
 * @property {string} [selector] What to ring: inside the sheet opened, or anywhere on the screen.
 * @property {boolean} [last]    Ring the last thing the selector finds, as the newest chat card is.
 * @property {string} [token]    One of ACTOR_ROLES, or "company": the Token to show on that Scene.
 */

/**
 * @typedef {object} Step
 * @property {string} id
 * @property {Show} [show]
 * @property {object|null} [done] The signal that ticks it, or nothing for a step that is only read.
 */

/**
 * @typedef {object} Lesson
 * @property {string} id
 * @property {"player"|"referee"} seat Who it is for. A Referee may play the players' too.
 * @property {string} icon
 * @property {number[]} pages The rulebook pages it teaches.
 * @property {string[]} needs What it can't be played without: "ground", "kit" (a practice Knight, even an empty page),
 *   "knight" (one chosen or made ready), "field" (the practice field with this Referee's Warbands on it), "book" (the
 *   rulebook's Knights), "referee" (one connected).
 * @property {boolean} [movesTime] Whether playing it may move the calendar on, which is the campaign's own: time it
 *   left moved is offered back as the lesson is finished or the ground put away.
 * @property {Step[]} steps
 */

const CHOOSER = ".bastionland-knight-chooser";
const REALM_BUTTONS = "#bastionland-travels-buttons";
const BANNER = "#bastionland-phase-banner";
const MOVES = ".bastionland-time-banner__moves";
const TRAVEL_RULES = ".bastionland-travel-rules";
const RING = "#bastionland-combat-ring";
const ATTACK_CARD = ".bastionland-card--attack";
const ATTACK = "[data-action='attack']";
const PLACES = `#${PLACES_ID}`;
const HEX_NOTE = `${PLACES} textarea[name='note']`;
const SPARK_DICE = ".bastionland-spark [data-action='roll']";

/** @type {readonly Lesson[]} */
export const LESSONS = Object.freeze([
	{
		id: "makeKnight",
		seat: "player",
		icon: "fa-chess-knight",
		pages: [6, 7],
		needs: ["ground", "kit", "book"],
		steps: [
			{ id: "choose", show: { open: "knight", selector: "[data-action='chooseFresh']" }, done: { on: "window", window: "chooser" } },
			{ id: "scores", show: { selector: `${CHOOSER} [data-action='rollScores']` }, done: { on: "click", selector: `${CHOOSER} [data-action='rollScores']` } },
			{ id: "pick", show: { selector: `${CHOOSER} [data-action='rollKnight']` }, done: { on: "click", selector: `${CHOOSER} :is([data-action='rollKnight'], [data-action='pick'])` } },
			{ id: "apply", show: { selector: `${CHOOSER} [data-action='apply']` }, done: { on: "chosen", who: "knight" } },
			{ id: "todo", show: { open: "knight", selector: ".bastionland-todo" }, done: { on: "click", selector: ".bastionland-todo [data-todo]" } },
			{ id: "property", show: { open: "knight", tab: "property" }, done: { on: "tab", sheet: "knight", tab: "property" } }
		]
	},
	{
		id: "sheet",
		seat: "player",
		icon: "fa-scroll",
		pages: [8, 9],
		needs: ["ground", "knight"],
		steps: [
			{ id: "open", show: { open: "knight" }, done: { on: "window", window: "knight" } },
			{ id: "save", show: { open: "knight", tab: "knight", selector: "[data-action='rollSave'][data-virtue='vig']" }, done: { on: "save", who: "knight" } },
			{ id: "luck", show: { open: "knight", selector: "[data-action='rollLuck']" }, done: { on: "click", selector: "[data-action='rollLuck']" } },
			{ id: "property", show: { open: "knight", tab: "property" }, done: { on: "tab", sheet: "knight", tab: "property" } },
			{ id: "wear", show: { open: "knight", tab: "property", selector: "[data-action='toggleEquipped']" }, done: { on: "click", selector: "[data-action='toggleEquipped']" } },
			{ id: "post", show: { open: "knight", tab: "property", selector: "[data-action='postItem']" }, done: { on: "click", selector: "[data-action='postItem']" } },
			{ id: "condition", show: { open: "knight", tab: "knight", selector: "[data-action='toggleCondition']" }, done: { on: "click", selector: "[data-action='toggleCondition']" } },
			{ id: "rest", show: { open: "knight", tab: "knight", selector: "[data-action='rest']" }, done: { on: "rest", who: "knight" } },
			{ id: "help", show: { open: "knight", selector: "[data-action='showKnighthood']" }, done: { on: "click", selector: "[data-action='showKnighthood']" } }
		]
	},
	{
		id: "combat",
		seat: "player",
		icon: "fa-hand-fist",
		pages: [8, 10],
		needs: ["ground", "knight"],
		steps: [
			{ id: "yard", show: { scene: "yard", token: "knight" }, done: { on: "scene", scene: "yard" } },
			{ id: "target", show: { scene: "yard", token: "foe" }, done: { on: "target", who: "foe" } },
			{ id: "attack", show: { open: "knight", selector: "[data-action='attack']" }, done: { on: "attack", who: "knight" } },
			{ id: "card", show: { sidebar: "chat", selector: ATTACK_CARD, last: true }, done: null },
			{ id: "apply", show: { sidebar: "chat", selector: `${ATTACK_CARD} [data-attack-action='apply']`, last: true }, done: { on: "damage", who: "foe" } },
			{ id: "struck", show: { open: "foe", selector: "[data-action='attack']" }, done: { on: "attack", who: "foe" } },
			{ id: "harm", show: { sidebar: "chat", selector: `${ATTACK_CARD} [data-attack-action='apply']`, last: true }, done: { on: "damage", who: "knight" } },
			{ id: "rest", show: { open: "knight", tab: "knight", selector: "[data-action='rest']" }, done: { on: "rest", who: "knight" } }
		]
	},
	{
		id: "travel",
		seat: "player",
		icon: "fa-person-hiking",
		pages: [18, 19],
		needs: ["ground", "referee"],
		steps: [
			{ id: "realm", show: { scene: "realm", token: "company" }, done: { on: "scene", scene: "realm" } },
			{ id: "move", show: { scene: "realm", token: "company" }, done: { on: "moved" } },
			{ id: "marks", show: { scene: "realm", selector: `${REALM_BUTTONS} [data-action='visitedMarks']` }, done: { on: "click", selector: `${REALM_BUTTONS} [data-action='visitedMarks']` } },
			{ id: "places", show: { scene: "realm", selector: `${REALM_BUTTONS} [data-action='places']` }, done: { on: "window", window: "places" } },
			{ id: "hex", show: { selector: `${PLACES} [data-action='pickTravelsHex']` }, done: { on: "click", selector: `${PLACES} [data-action='pickTravelsHex']` } },
			{ id: "note", show: { selector: `${PLACES} textarea[name='party']` }, done: { on: "change", selector: `${PLACES} textarea[name='party']` } },
			{ id: "rules", show: { scene: "realm", selector: TRAVEL_RULES }, done: null }
		]
	},
	{
		id: "makeRealm",
		seat: "referee",
		icon: "fa-map",
		pages: [14],
		needs: [],
		steps: [
			{ id: "scenes", show: { sidebar: "scenes", selector: "#scenes .bastionland-new-realm" }, done: { on: "click", selector: "#scenes .bastionland-new-realm" } },
			{ id: "make", show: null, done: { on: "realmMade" } },
			{ id: "company", show: null, done: { on: "placed" } },
			{ id: "places", show: { selector: `${REALM_BUTTONS} [data-action='places']` }, done: { on: "window", window: "places" } },
			{ id: "myths", show: { open: "toolkit", tab: "myths" }, done: { on: "tab", sheet: "toolkit", tab: "myths" } },
			{ id: "keep", show: null, done: null }
		]
	},
	{
		id: "time",
		seat: "referee",
		icon: "fa-hourglass-half",
		pages: [17, 18],
		needs: ["ground"],
		movesTime: true,
		steps: [
			{ id: "realm", show: { scene: "realm", token: "company" }, done: { on: "scene", scene: "realm" } },
			{ id: "move", show: { scene: "realm", token: "company" }, done: { on: "moved" } },
			{ id: "banner", show: { selector: BANNER }, done: { on: "click", selector: BANNER } },
			{ id: "phase", show: { selector: `${MOVES} [data-move='phase']` }, done: { on: "phase" } },
			{ id: "wilderness", show: { scene: "realm", selector: `${TRAVEL_RULES} [data-roll='wilderness']` }, done: { on: "wilderness" } },
			{ id: "undo", show: { selector: `${MOVES} [data-move='undo']` }, done: { on: "undone" } },
			{ id: "seasons", show: { open: "toolkit", tab: "time" }, done: { on: "tab", sheet: "toolkit", tab: "time" } }
		]
	},
	{
		id: "fight",
		seat: "referee",
		icon: "fa-skull",
		pages: [10, 11],
		needs: ["ground", "knight"],
		steps: [
			{ id: "yard", show: { scene: "yard", token: "foe" }, done: { on: "scene", scene: "yard" } },
			{ id: "begin", show: { sidebar: "combat" }, done: { on: "combat", state: "begun" } },
			{ id: "ring", show: { scene: "yard", token: "foe" }, done: { on: "click", selector: `${RING} [data-action='ringPress']` } },
			{ id: "attack", show: { open: "foe", selector: "[data-action='attack']" }, done: { on: "attack", who: "foe" } },
			{ id: "harm", show: { sidebar: "chat", selector: `${ATTACK_CARD} [data-attack-action='apply']`, last: true }, done: { on: "damage", who: "knight" } },
			{ id: "morale", show: { open: "foe", selector: "[data-action='rollMorale']" }, done: { on: "save", who: "foe" } },
			{ id: "surprise", show: { sidebar: "combat" }, done: null },
			{ id: "end", show: { sidebar: "combat" }, done: { on: "combat", state: "ended" } }
		]
	},
	{
		// What a Warband changes about a fight, each shown by a blow made for it. Most cards are only read: the
		// Knight is wanted on their feet to lead, and the Rivals unbroken to strike back.
		id: "warfare",
		seat: "referee",
		icon: "fa-chess-rook",
		pages: [11],
		needs: ["ground", "knight", "field"],
		steps: [
			{ id: "field", show: { scene: "field", token: "warband" }, done: { on: "scene", scene: "field" } },
			{ id: "individuals", show: { scene: "field", open: "rival", selector: ATTACK }, done: { on: "attack", who: "rival", at: "knight", blast: true } },
			{ id: "lone", show: { scene: "field", open: "knight", selector: ATTACK }, done: { on: "attack", who: "knight", at: "rival", blast: false } },
			{ id: "blast", show: { scene: "field", open: "knight", selector: ATTACK }, done: { on: "attack", who: "knight", at: "rival", blast: true } },
			{ id: "lead", show: { scene: "field", open: "warband", selector: ATTACK }, done: { on: "attack", who: "warband", at: "rival", led: true } },
			// Applying the lone Knight's card first tells of Damage that did them no harm.
			{ id: "harm", show: { sidebar: "chat", selector: `${ATTACK_CARD} [data-attack-action='apply']`, last: true }, done: { on: "damage", who: "rival", harmed: true } },
			{ id: "shared", show: { scene: "field", open: "rival", selector: ATTACK }, done: { on: "damage", who: "warband" } },
			{ id: "morale", show: { open: "rival", selector: "[data-action='rollMorale']" }, done: { on: "save", who: "rival" } },
			{ id: "siege", show: { scene: "field", open: "engine", selector: ATTACK }, done: { on: "damage", who: "gate", harmed: true } },
			{ id: "upkeep", show: { open: "warband", selector: "[data-action='upkeep']" }, done: { on: "upkeep", who: "warband" } }
		]
	},
	{
		id: "toolkit",
		seat: "referee",
		icon: "fa-toolbox",
		pages: [14, 17],
		needs: [],
		steps: [
			{ id: "open", show: { open: "toolkit" }, done: { on: "window", window: "toolkit" } },
			{ id: "myths", show: { open: "toolkit", tab: "myths" }, done: { on: "tab", sheet: "toolkit", tab: "myths" } },
			{ id: "places", show: { open: "toolkit", tab: "places" }, done: { on: "tab", sheet: "toolkit", tab: "places" } },
			{ id: "time", show: { open: "toolkit", tab: "time" }, done: { on: "tab", sheet: "toolkit", tab: "time" } },
			{ id: "timeline", show: { open: "toolkit", tab: "timeline" }, done: { on: "tab", sheet: "toolkit", tab: "timeline" } },
			{ id: "notes", show: { open: "toolkit", tab: "notes" }, done: { on: "tab", sheet: "toolkit", tab: "notes" } },
			{ id: "settings", show: { open: "toolkit", tab: "settings" }, done: { on: "tab", sheet: "toolkit", tab: "settings" } }
		]
	},
	{
		// The other lessons each teach one tool. This one plays them in the order a session runs: what the Company
		// is told, where it goes, what it meets, and how the session is closed.
		id: "session",
		seat: "referee",
		icon: "fa-people-group",
		pages: [16, 18, 19],
		needs: ["ground"],
		// Its Phase is ended by the roll that stays in it, but the button beside that one moves the calendar on.
		movesTime: true,
		steps: [
			{ id: "recap", show: { open: "toolkit", tab: "time" }, done: { on: "tab", sheet: "toolkit", tab: "time" } },
			{ id: "hex", show: { scene: "realm", token: "company" }, done: { on: "window", window: "places" } },
			{ id: "note", show: { selector: HEX_NOTE }, done: { on: "change", selector: HEX_NOTE } },
			// Only the line that fits the note is on show, and so only its button. Telling a hex of the campaign's ticks nothing.
			{ id: "tell", show: { selector: `${PLACES} [data-told-say]:not([hidden]) [data-action='tellHex']` }, done: { on: "told", scene: "realm" } },
			{ id: "move", show: { scene: "realm", token: "company" }, done: { on: "moved" } },
			{ id: "roll", show: { scene: "realm", selector: BANNER }, done: { on: "wilderness", scene: "realm" } },
			// The Toolkit is turned to the practice Realm: its Myths would otherwise be the campaign's, where that was chosen in it.
			{ id: "omen", show: { scene: "realm", open: "toolkit", tab: "myths", selector: ".bastionland-gm-toolkit__myth" }, done: { on: "omen", scene: "realm" } },
			// Kept in the hex Places shows, or the Company's on the Scene in view, so the practice Realm is stood on first.
			{ id: "sparks", show: { scene: "realm", open: "sparks", selector: SPARK_DICE }, done: { on: "spark", scene: "realm" } },
			// Opened and read, never pressed: ending the session is the campaign's own.
			{ id: "end", show: { scene: "realm", selector: BANNER }, done: { on: "window", window: "sessionEnd" } }
		]
	}
].map((lesson) => Object.freeze({ ...lesson, steps: Object.freeze(lesson.steps.map((step) => Object.freeze(step))) })));

/** Whose lessons come in which order on the rail. */
export const SEATS = Object.freeze(["player", "referee"]);

/**
 * @param {string|null|undefined} id
 * @returns {Lesson|null}
 */
export const lessonById = (id) => LESSONS.find((lesson) => lesson.id === id) ?? null;

/**
 * The lessons somebody may play: a player their own, a Referee every one.
 * @param {{isGM?: boolean}} user
 * @returns {Lesson[]}
 */
export const lessonsFor = ({ isGM = false } = {}) => LESSONS.filter((lesson) => isGM || lesson.seat === "player");

/**
 * What a lesson can't be played without, of what is missing just now.
 * @param {Lesson} lesson
 * @param {{ground?: boolean, kit?: boolean, knight?: boolean, field?: boolean, book?: boolean, referee?: boolean}} have
 * @returns {string|null} The first of its needs not met, or null when it can be played.
 */
export const lessonLacks = (lesson, have = {}) => lesson.needs.find((need) => !have[need]) ?? null;

/**
 * The lesson to open on: the one last read if it's still theirs, else the
 * first they haven't finished, else the first.
 * @param {Lesson[]} lessons Those they may play.
 * @param {object|null|undefined} progress
 * @param {string|null} [last]
 * @returns {Lesson|null}
 */
export function lessonToOpen(lessons, progress, last = null) {
	return lessons.find((lesson) => lesson.id === last)
		?? lessons.find((lesson) => !isLessonDone(lesson, progress))
		?? lessons[0]
		?? null;
}

/** The practice Knight a lesson gives somebody who'd sooner not make one: their scores, as rolled for them. */
export const READY_KNIGHT = Object.freeze({
	start: "wanderer",
	virtues: Object.freeze({ vig: 12, cla: 10, spi: 9 }),
	guard: 5
});

/** The foe each practice Knight fights: a stat line of the system's own. */
export const YARD_MASTER = Object.freeze({
	virtues: Object.freeze({ vig: 10, cla: 8, spi: 8 }),
	guard: 3,
	armour: 1,
	weapon: Object.freeze({ damage: "d6" })
});
