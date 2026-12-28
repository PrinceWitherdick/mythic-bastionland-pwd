import { hexTarget } from "../chat/hex-target.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { cardHexes } from "../chat/card-hexes.js";
import { featureAt } from "../rules/realm.js";
import { hexKey, sameHex } from "../rules/realm-geometry.js";
import { COMPANY_PACE_SETTING, companyPace, paceSoFar } from "../rules/journey.js";
import { keyedSerialWrites } from "../rules/queue.js";
import { samePhase } from "../rules/time.js";
import { nextOmen } from "../rules/wilderness.js";
import { SYSTEM_ID } from "../system-id.js";
import { getCalendar } from "./calendar.js";
import { companyTokenHex, findCompanyToken, setCompanyHex, undoCompanyMove } from "./company.js";
import { hexLabel } from "./hex-names.js";
import { inCompany, worldKnights } from "./knights.js";
import { settleBlindTravel } from "./night-travel.js";
import { indulgeOffered, passionsDue } from "./passions.js";
import { companyRecord, keepCompanyRecord } from "./practice-record.js";
import { hexesReached, keptBackByWeather } from "./held-back.js";
import { rollFirstArrival } from "./hex-lore.js";
import { forgetSeenAtHolding, progressRoll, threadArrivalNotes } from "./holding-threads.js";
import { welcomeHome } from "./homecoming.js";
import { COMPANY_MOVED_HOOK, COMPANY_MOVES_FLAG, COMPANY_MOVE_UNDONE_HOOK, arrivalToCome, forgetMoveVisits, heldBack, setHeldBack } from "./journey.js";
import { liveRealm } from "./myth-notes.js";
import { getRealm, isRealmScene } from "./realm.js";
import { realmKnown, revealMythsReached, secretsKeptOn } from "./solo.js";
import { rollLocalMood } from "./local-mood.js";
import { revealSighted } from "./sighted.js";
import { timelineArrivals } from "./timeline-events.js";
import { gallop } from "./steeds.js";
import { advancePhase } from "./time.js";
import { wildernessRoll } from "./wilderness.js";
import { shiftKeyed } from "../rules/realm-growth.js";

/**
 * What the book has happen as the Company comes into a hex, beyond the
 * questions of the dark and the fog (night-travel.js): a Myth's hex shows its
 * next Omen (p27), dire weather keeps the Company where it was (p18), a
 * Holding's mood is gauged on arriving (p18), and a second hex in a Phase is a
 * Gallop (p18). Each is told to the Referee on a card of their own, with a
 * button for what the book has them do, since a Token dragged by mistake
 * shouldn't spend an Omen or a steed's VIG. Travelling takes the whole Phase
 * (p18), so a move that ends in a new hex also offers the Phase's end.
 */

/** What marks the arrival card's buttons. */
const ARRIVAL_SELECTOR = "[data-arrival]";

/**
 * The Myths whose hexes the move came into. Played alone, only those found,
 * so a Company dire weather held back isn't told of one.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} entered
 * @param {object} realm The Realm, or liveRealm's, which leaves its resolved Myths out.
 * @returns {object[]}
 */
function mythsEntered(scene, entered, realm) {
	const known = realmKnown(realm, scene);
	return entered.map((hex) => featureAt(known, hex).myth).filter(Boolean);
}

/**
 * Count the hexes come into this Phase, and say what pace that makes (p18).
 * @param {Scene} scene
 * @param {number} entered
 * @param {import("../rules/time.js").Calendar} now
 * @returns {Promise<{before: string, after: string, count: number, counted: number}>} With the hexes come into this
 *   Phase, and those kept in the count.
 */
async function countPace(scene, entered, now) {
	const before = paceSoFar(companyRecord(scene, COMPANY_PACE_SETTING), now);
	const count = before + entered;
	const pace = { before: companyPace(before), after: companyPace(count), count, counted: 0 };
	// Past a Cruise, more hexes make no other pace, so there's nothing new to keep.
	if (pace.before !== "beyond") {
		await keepCompanyRecord(scene, COMPANY_PACE_SETTING, { when: { ...now }, count });
		pace.counted = entered;
	}
	return pace;
}

/**
 * Take a move's hexes back off the Phase's pace, as dire weather sends the
 * Company back where it set off (p18): it travelled no hexes at all. Only
 * while the count is still the Phase's it was counted in.
 * @param {Scene} scene
 * @param {{when?: object, paced?: number}|undefined} arrived As the arrival card keeps it.
 * @returns {Promise<unknown>}
 */
async function uncountPace(scene, { when, paced } = {}) {
	const said = companyRecord(scene, COMPANY_PACE_SETTING);
	if (!paced || !said || !samePhase(said.when, when)) return null;
	return keepCompanyRecord(scene, COMPANY_PACE_SETTING, { ...said, count: Math.max(0, (Number(said.count) || 0) - paced) });
}

/**
 * What the Referee is told of the Myth hexes come into, and the buttons that show their Omens
 * and restore the SPI of whoever's Passion it is to come there.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} entered
 * @returns {{lines: string[], actions: object[]}}
 */
function mythNotes(scene, entered) {
	const lines = [];
	const actions = [];
	const { realm } = getRealm(scene);
	// Entering a Myth's hex reveals its next Omen (p27), but a resolved Myth shows no more.
	for (const myth of mythsEntered(scene, entered, liveRealm(scene, realm)).filter((each) => !nextOmen(each).complete)) {
		lines.push(t("arrival.myth", { hex: hexLabel(myth.hex, scene) }));
		actions.push({ key: "omen", hex: hexKey(myth.hex), icon: "fa-solid fa-eye", label: t("arrival.omen") });
	}
	// Coming into any Myth's hex, resolved or not, is a Passion's moment (p92).
	const due = mythsEntered(scene, entered, realm).length ? passionsDue(worldKnights(inCompany), "mythHex") : [];
	for (const { actor, item } of due) {
		lines.push(t("arrival.passion", { name: actor.name, passion: item.name }));
		actions.push({ key: "passion", actor: actor.uuid, icon: "fa-solid fa-wine-glass", label: t("arrival.passionButton", { name: actor.name }) });
	}
	return { lines, actions };
}

/**
 * @param {...({lines: string[], actions: object[]}|null)} notes
 * @returns {{lines: string[], actions: object[]}} Their lines and buttons, in order.
 */
const joinNotes = (...notes) => ({
	lines: notes.flatMap((note) => note?.lines ?? []),
	actions: notes.flatMap((note) => note?.actions ?? [])
});

/**
 * A Holding reached has its Local Mood rolled (p18).
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} here Where the Company stopped.
 * @returns {{lines: string[], actions: object[]}} Nothing where no Holding stands there.
 */
function holdingNotes(scene, here) {
	const holding = here ? featureAt(getRealm(scene).realm, here).holding : null;
	if (!holding) return { lines: [], actions: [] };
	return {
		lines: [t("arrival.holding", { hex: hexLabel(here, scene) })],
		actions: [{ key: "mood", icon: "fa-solid fa-masks-theater", label: t("arrival.mood"), hex: hexKey(here) }]
	};
}

/**
 * What the Referee is told of a move, and the buttons that act on it.
 * @param {Scene} scene
 * @param {{entered: object[], ended: boolean, from: object|null}} move
 * @param {import("../rules/time.js").Calendar} now
 * @returns {Promise<{lines: string[], actions: object[], paced: number, held: boolean, thread: object|null}>} With the
 *   hexes counted toward the pace, whether dire weather may have held the Company back, and what the Thread of the
 *   Holding reached was before (holding-threads.js).
 */
async function arrivalNotes(scene, { entered, ended, from }, now) {
	const lines = [];
	const actions = [];
	const here = entered.at(-1) ?? null;

	// Dire weather keeps the Company in the hex it's in (p18).
	const held = keptBackByWeather({ entered, ended, from }, now);
	if (held) {
		lines.push(t("arrival.dire", { hex: hexLabel(from, scene) }));
		// One or the other: pressing either takes both off the card.
		actions.push({ key: "stay", hex: hexKey(from), group: "held", icon: "fa-solid fa-cloud-showers-heavy", label: t("arrival.stay") });
		// Played alone, what the hexes ahead hold is found only once the Referee lets the Company on into them.
		if (secretsKeptOn(scene)) actions.push({ key: "onward", group: "held", icon: "fa-solid fa-person-hiking", label: t("arrival.onward") });
	}

	// Trek is a hex a Phase; a second is a Gallop, and a third only by boat or road (p18).
	const pace = await countPace(scene, entered.length, now);
	if (pace.after !== pace.before && pace.after !== "trek") {
		lines.push(t(`arrival.${pace.after}`));
		if (pace.after === "gallop") actions.push({ key: "gallop", icon: "fa-solid fa-horse", label: t("arrival.gallopButton") });
	}
	// Travelling takes the whole Phase (p18): once the Company stops, the Referee ends it here. Not while dire
	// weather may be keeping it where it was, which Stay or Onward settles first.
	const ends = ended && !held;
	// A Holding's mood only once the Company is there, and whether its Thread moved on while it was away.
	const thread = ends ? await threadArrivalNotes(scene, here, now) : null;
	const notes = joinNotes({ lines, actions }, mythNotes(scene, entered), ends ? holdingNotes(scene, here) : null, thread);
	if (ends) {
		const phase = t(`time.phases.${now.phase}`);
		notes.lines.unshift(t("arrival.travelled", { count: pace.count, phase }));
		notes.actions.push({ key: "endPhase", icon: "fa-solid fa-hourglass-end", label: t("arrival.endPhase", { phase }) });
	}
	return { ...notes, paced: pace.counted, held, thread: thread?.noted ?? null };
}

/**
 * Tell the Referee what the Company's move calls for. Heard on the active GM's
 * client alone. A move it didn't choose, such as a blind drift, calls for nothing.
 * @param {Scene} scene
 * @param {{entered?: object[], ended?: boolean, from?: object|null, chosen?: boolean}} moved
 * @param {object} [heldMove] Where dire weather may hold the move back.
 * @param {string|null} [heldMove.move] The id it's held back under.
 * @param {Record<string, number>|Promise<Record<string, number>|null>|null} [heldMove.orders] The arrival each hex
 *   it came into became, by hex key, or the journey's write that will say.
 * @param {{col: number, row: number}[]} [heldMove.chose] The hexes the Company chose to come into, where a blind
 *   roll then moved it, for Undo to forget; the hexes entered otherwise.
 * @param {string[]} [heldMove.movements] The ids of the Tokens' moves that made it, which an Undo of one names.
 * @param {Promise<number|null>|null} [heldMove.drift] The arrival a blind roll's own move of the Token became.
 * @returns {Promise<ChatMessage|null>}
 */
export async function noticeArrival(scene, { entered = [], ended = false, from = null, chosen = true }, { move = null, orders = null, chose = null, movements = [], drift = null } = {}) {
	if (!game.user.isGM || !chosen || !isRealmScene(scene) || !entered.length) return null;
	const now = getCalendar();
	const { lines, actions, paced, held, thread } = await arrivalNotes(scene, { entered, ended, from }, now);
	keepMove(scene, { movements, from, entered: chose ?? entered, at: entered.at(-1), orders, drift, paced, when: { ...now }, held: held ? move : null, thread })
		.catch((error) => console.error(`${SYSTEM_ID} | Couldn't keep the Company's move for Undo`, error));
	// The card keeps the arrivals only of a move held back, so only then does it wait for the journey's write.
	if (held) orders = (await orders) ?? null;
	if (!lines.length) return null;
	const here = entered.at(-1);
	// A Token dragged to the wrong hex is taken back from the card that tells of it, as Undo takes it. Only the
	// Company's own Token: Knights who each moved a Token of their own each take theirs back with Undo.
	const undoable = Boolean(movements.length && from && findCompanyToken(scene));
	if (undoable) actions.push({ key: "takeBack", icon: "fa-solid fa-rotate-left", label: t("arrival.takeBack") });
	// The Phase it came in and the hexes counted toward its pace, kept for buttons pressed later,
	// the hexes dire weather may have held it back from, with the move they were held back on
	// and the arrivals there, so Stay forgets this move's and no later one's, and the ids of the
	// Tokens' moves that made it, so the card is known for the move's once that's taken back.
	const arrived = { when: { ...now }, paced, ...(movements.length ? { movements } : {}), ...(held ? { held: entered, ...heldRecord(entered, move, orders) } : {}) };
	return postArrivalCard(scene, here, { lines, actions }, arrived);
}

/**
 * @param {{col: number, row: number}[]} entered
 * @param {string|null} move
 * @param {Record<string, number>|null} orders
 * @returns {{move?: string, orders?: Record<string, number>}} What an arrival card keeps of a held move.
 */
function heldRecord(entered, move, orders) {
	const mine = orders ? pickOrders(orders, entered) : {};
	return { ...(move ? { move } : {}), ...(Object.keys(mine).length ? { orders: mine } : {}) };
}

/**
 * Post an arrival card to the Referee. Its buttons read the Scene and what
 * `arrived` keeps, so both go in its flags.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex The hex the card speaks of.
 * @param {{lines: object[], actions: object[]}} notes
 * @param {{when?: object, paced?: number, held?: object[], move?: string, orders?: Record<string, number>}} arrived
 * @returns {Promise<ChatMessage>}
 */
function postArrivalCard(scene, hex, { lines, actions }, arrived) {
	return postCard(null, "arrival", { title: t("arrival.title"), target: hexTarget(hex, scene), lines, actions },
		{ mode: "gm", flags: { [SYSTEM_ID]: { arrival: scene.id, arrived } } });
}

/**
 * @typedef {object} MoveMade A chosen move of the Company's, kept for Undo.
 * @property {string[]} movements The ids of the Tokens' moves that made it.
 * @property {{col: number, row: number}|null} from
 * @property {{col: number, row: number}[]} entered
 * @property {{col: number, row: number}} at Where it left the Company, a blind drift counted.
 * @property {Record<string, number>|null} orders The arrival each of its hexes became, by hex key.
 * @property {number|null} drift The arrival in `at` that a blind roll made there, where one did.
 * @property {number} paced The hexes it counted toward the Phase's pace.
 * @property {object} when The Phase it came in.
 * @property {string|null} held The id it's held back under by dire weather.
 * @property {import("./holding-threads.js").ThreadNoted|null} [thread] What the Thread of the Holding it reached was before.
 */

/** How many moves back Undo can take the Company's visits and pace with it. */
const MOVES_KEPT = 20;

/** Each Realm's kept moves are written one change at a time, so none is written over another. */
const movesWrites = keyedSerialWrites();

/**
 * @param {Scene} scene
 * @returns {MoveMade[]} The Company's moves kept for Undo on a Realm, the last last.
 */
function movesKept(scene) {
	const kept = scene.getFlag?.(SYSTEM_ID, COMPANY_MOVES_FLAG);
	return Array.isArray(kept) ? kept.filter((made) => made && typeof made === "object") : [];
}

/**
 * Change the moves kept for Undo on a Realm, after any change already being made.
 * @template T
 * @param {Scene} scene
 * @param {(moves: MoveMade[]) => {moves?: MoveMade[], result?: T}|Promise<{moves?: MoveMade[], result?: T}>} change
 *   The moves to keep, where they change, and what to answer.
 * @returns {Promise<T>}
 */
function changeMovesKept(scene, change) {
	return movesWrites(scene.id)(async () => {
		const { moves, result } = await change(movesKept(scene));
		if (moves) await (moves.length ? scene.setFlag(SYSTEM_ID, COMPANY_MOVES_FLAG, moves) : scene.unsetFlag(SYSTEM_ID, COMPANY_MOVES_FLAG));
		return result;
	});
}

/**
 * Keep a chosen move for Undo, once the journey's write says what arrivals its
 * hexes became, so the arrival card needn't wait for it.
 * @param {Scene} scene
 * @param {Omit<MoveMade, "orders"|"drift"> & {orders: Record<string, number>|Promise<Record<string, number>|null>|null, drift: Promise<number|null>|null}} made
 * @returns {Promise<void>}
 */
function keepMove(scene, made) {
	// Waited for in turn, so the moves are kept in the order they were made.
	return changeMovesKept(scene, async (moves) => {
		const kept = await made.orders;
		const orders = kept ? pickOrders(kept, made.entered) : null;
		const drift = (await made.drift) ?? null;
		return { moves: [...moves, { ...made, orders, drift }].slice(-MOVES_KEPT) };
	});
}

/**
 * @param {Record<string, number>} orders
 * @param {{col: number, row: number}[]} entered
 * @returns {Record<string, number>} The arrivals a move's own hexes became.
 */
const pickOrders = (orders, entered) => Object.fromEntries(entered.map(hexKey).filter((key) => Number.isFinite(orders[key])).map((key) => [key, orders[key]]));

/**
 * A move of the Company's taken back with Undo, its Token put back in the hex
 * it set off from: the visits it made, the hexes it counted toward the Phase's
 * pace, and that it was at a Holding with a Thread, are forgotten, and it's no
 * longer held back by dire weather. What it found stays found. Its arrival card
 * goes too, whose buttons would act on a move never made. The move is the one
 * the Undo names; where it names none, the last kept, if it set off from where
 * the Token was put back. A move not kept is left alone. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} back The hex the Token was put back in.
 * @param {string|null} [undone] The id of the Token's move the Undo took back.
 * @returns {Promise<boolean>} Whether a move was taken back.
 */
export async function takeBackMove(scene, back, undone = null) {
	if (!game.user.isGM || !scene) return false;
	const made = await changeMovesKept(scene, (moves) => {
		const index = undone ? moves.findLastIndex((move) => move.movements?.includes(undone)) : moves.length - 1;
		const last = moves[index];
		if (!last || (!undone && !sameHex(last.from, back))) return { result: null };
		return { moves: moves.toSpliced(index, 1), result: last };
	});
	if (!made) return false;
	// Each forgets a part of its own, so none waits on another.
	await Promise.all([
		made.orders ? forgetMoveVisits(scene, made.entered, made.orders) : null,
		forgetDrift(scene, made),
		uncountPace(scene, { when: made.when, paced: made.paced }),
		made.thread ? forgetSeenAtHolding(scene, made.thread) : null,
		made.held && heldBack(scene).move === made.held ? setHeldBack(scene, []) : null,
		dropArrivalCards(scene, made)
	]);
	return true;
}

/**
 * Forget the visit a blind drift made on a move taken back. The drift is a
 * move of the Token's own, so the hex it ended in isn't among the move's
 * arrivals. Only the drift's own is forgotten, so any other visit there stays.
 * @param {Scene} scene
 * @param {MoveMade|null} made
 * @returns {Promise<boolean>|null}
 */
function forgetDrift(scene, made) {
	if (!made?.at || !Number.isFinite(made.drift)) return null;
	return forgetMoveVisits(scene, [made.at], { [hexKey(made.at)]: made.drift });
}

/**
 * Take away the arrival cards that tell of a move taken back: End the Phase,
 * Gallop or an Omen pressed there would act on a move the Company never made.
 * @param {Scene} scene
 * @param {MoveMade} made
 * @returns {Promise<unknown>}
 */
async function dropArrivalCards(scene, made) {
	const ids = (game.messages?.filter((message) => {
		const flags = message.flags?.[SYSTEM_ID];
		return flags?.arrival === scene.id && Boolean(flags.arrived?.movements?.some((id) => made.movements?.includes(id)));
	}) ?? []).map((message) => message.id);
	return ids.length ? ChatMessage.implementation.deleteDocuments(ids) : null;
}

/**
 * The Company's last move kept for Undo, once any change to those kept is written: a card pressed as
 * soon as it's posted may be ahead of its own move being kept.
 * @param {Scene} scene
 * @returns {Promise<MoveMade|null>}
 */
const lastMoveKept = (scene) => changeMovesKept(scene, (moves) => ({ result: moves.at(-1) ?? null }));

/**
 * Forget a move kept for Undo that dire weather sent back, which Stay took back already.
 * @param {Scene} scene
 * @param {string|undefined} move The held move's id.
 * @returns {Promise<MoveMade|null>} The move forgotten, if it was kept.
 */
function dropHeldMove(scene, move) {
	if (!move) return Promise.resolve(null);
	return changeMovesKept(scene, (moves) => {
		const held = moves.find((made) => made.held === move);
		return held ? { moves: moves.filter((made) => made.held !== move), result: held } : { result: null };
	});
}

/**
 * Keep with a held move, once it's let on, what the Thread of the Holding it reached was before, for Undo.
 * @param {Scene} scene
 * @param {string|undefined} move The held move's id.
 * @param {import("./holding-threads.js").ThreadNoted|null|undefined} thread
 * @returns {Promise<void>}
 */
function keepThreadNoted(scene, move, thread) {
	if (!move || !thread) return Promise.resolve();
	return changeMovesKept(scene, (moves) => ({ moves: moves.map((made) => (made.held === move ? { ...made, thread } : made)) }));
}

/**
 * The move as it ended: where a blind roll sent the Company back, it came no
 * further than the hex before; where it drifted, into the hex it drifted to.
 * @param {{entered?: object[], from?: object|null}} moved
 * @param {{col: number, row: number}|null} landing
 * @returns {object}
 */
function landedMove(moved, landing) {
	if (!landing) return moved;
	const before = (moved.entered ?? []).slice(0, -1);
	const back = sameHex(landing, before.at(-1) ?? moved.from);
	return { ...moved, entered: back ? before : [...before, landing] };
}

/**
 * A blind roll put the Company somewhere else, so it never came into the hex
 * it made for (p18): the visit the journey kept as its Token got there is
 * forgotten, on the Timeline too, and the hex is no more been to than before.
 * @param {Scene} scene
 * @param {{entered?: object[], orders?: Record<string, number>|Promise<Record<string, number>|null>|null}} moved
 * @param {{col: number, row: number}} landing Where the roll put the Company.
 * @returns {Promise<void>}
 */
async function forgetHexMissed(scene, moved, landing) {
	const missed = moved.entered?.at(-1);
	if (!missed || sameHex(missed, landing)) return;
	await forgetMoveVisits(scene, [missed], await moved.orders);
}

/**
 * Keep the move dire weather may be holding back under its own id, or settle
 * the one that was: any other move of the Company's settles it, but for a blind
 * drift on that move, which puts the Company among the hexes held back from.
 * Played alone, nothing in them is found or explored meanwhile.
 * @param {Scene} scene
 * @param {{entered?: object[], chosen?: boolean}} move
 * @param {string|null} id The move's id, where it's held back.
 * @returns {Promise<boolean>}
 */
function keepHeldBack(scene, move, id) {
	if (move.chosen !== false) return setHeldBack(scene, id ? (move.entered ?? []) : [], { move: id, kept: secretsKeptOn(scene) });
	const here = move.entered?.at(-1);
	return here && heldBack(scene).hexes.has(hexKey(here)) ? Promise.resolve(false) : setHeldBack(scene, []);
}

/**
 * What the Company finds in the hexes it surely reached: played alone, the
 * Myths there; and whatever it saw from afar. Asked only once a blind drift or
 * dire weather has settled where it really went. The journey put the hexes come
 * into for the first time on the Timeline as the players then knew them, before
 * anything there was found, so each hex found something in now gets its row:
 * written once by its key, it's never there twice.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes
 * @returns {Promise<void>}
 */
async function findWhatsReached(scene, hexes) {
	const myths = await revealMythsReached(scene, hexes);
	const sighted = await revealSighted(scene, hexes);
	const found = new Map([...myths.map((myth) => myth.hex), ...sighted].map((hex) => [hexKey(hex), hex]));
	if (found.size) await timelineArrivals(scene, [...found.values()]);
}

/**
 * Follow one of the Company's moves: first whether it travelled blind and
 * where that left it, then, played alone, the Myth hexes it really came into
 * are found, and last what coming there calls for, so the card speaks of the
 * hex the Company is in. GMs only.
 * @param {Scene} scene
 * @param {object} moved As the journey tells of it.
 * @returns {Promise<ChatMessage|null>}
 */
async function followMove(scene, moved) {
	const now = getCalendar();
	// Dire weather may hold a chosen move back (p18). Kept before travelling blind asks anything, so nothing
	// in the hexes ahead is found or explored while it's asked.
	const chosen = moved.chosen !== false;
	const move = chosen && keptBackByWeather(moved, now) ? foundry.utils.randomID() : null;
	await keepHeldBack(scene, moved, move);
	const landing = await settleBlindTravel(scene, moved);
	// Asked for before anything else is waited on, while the roll's own move is still to be written.
	const drift = landing ? arrivalToCome(scene, landing) : null;
	if (landing) await forgetHexMissed(scene, moved, landing);
	const landed = landedMove(moved, landing);
	// Still held back where a blind roll moved it on, not where it sent it back where it set off.
	const held = Boolean(move) && keptBackByWeather(landed, now);
	if (landing) await keepHeldBack(scene, landed, held ? move : null);
	// Till the Referee lets it on, the hexes it set off toward aren't found. Chosen to set off from again, the
	// Company plainly stayed there, so the hex it leaves is found too; not one it was put back from, by Stay or
	// a blind roll, having never been there, nor one a drift put it in among those held back from.
	const into = held ? [] : chosen ? (landed.entered ?? []) : hexesReached(scene, landed);
	await findWhatsReached(scene, [...(chosen && landed.from ? [landed.from] : []), ...into]);
	return noticeArrival(scene, landed, { move: held ? move : null, orders: landed.orders ?? null, chose: chosen ? (moved.entered ?? []) : null, movements: moved.movements ?? [], drift });
}

/**
 * @param {Scene} scene
 * @param {{move?: string}} arrived
 * @returns {boolean} Whether the move an arrival card speaks of is still the one dire weather is holding back:
 *   any later move settles it. A card from before moves were kept is taken at its word while none is held.
 */
const stillHeld = (scene, arrived) => heldBack(scene).move === (arrived.move ?? null);

/**
 * Let the Company on into the hexes dire weather held it back from, played
 * alone: what each rule that follows the Company held back from them is done
 * now, as if it had just come in.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} entered
 * @returns {Promise<void>}
 */
async function reachHeldHexes(scene, entered) {
	await findWhatsReached(scene, entered);
	await rollFirstArrival({ scene, hex: entered.at(-1) });
	welcomeHome(scene, entered).catch((error) => console.error(`${SYSTEM_ID} | Couldn't welcome the Company home`, error));
}

/**
 * The Company has moved since the card was posted, so its Stay or Onward is done with.
 * @returns {true}
 */
function movedOn() {
	ui.notifications.info(t("arrival.movedOn"));
	return true;
}

/**
 * What each of the arrival card's buttons does, with the Phase the Company
 * came in and the hexes it counted toward the pace. GMs only.
 * @type {Record<string, (scene: Scene, hex: {col: number, row: number}|null, arrived: {when?: object, paced?: number, held?: object[], move?: string, orders?: object}, actor?: string) => Promise<unknown>>}
 */
const ARRIVAL_ACTIONS = {
	// Back where it was, put there rather than gone there by choice, having travelled nowhere:
	// the hexes it was held back from weren't come into, so a Myth there isn't found later as one been to.
	async stay(scene, hex, arrived) {
		if (!hex) return null;
		if (!stillHeld(scene, arrived)) return movedOn();
		const moved = await setCompanyHex(scene, hex, { forced: true, returned: true });
		await uncountPace(scene, arrived);
		if (arrived.held?.length) await forgetMoveVisits(scene, arrived.held, arrived.orders ?? null);
		await setHeldBack(scene, []);
		// Taken back already, so Undo has nothing more to take.
		await forgetDrift(scene, await dropHeldMove(scene, arrived.move));
		return moved;
	},
	// Played alone, let on through dire weather: the hexes it came into are found, any Myth's Omen offered,
	// and a Holding's mood. Its card is the move's as much as the first, so it goes with it when that's taken back.
	async onward(scene, _hex, arrived) {
		const entered = arrived.held ?? [];
		if (!entered.length) return null;
		if (!stillHeld(scene, arrived)) return movedOn();
		await setHeldBack(scene, []);
		await reachHeldHexes(scene, entered);
		const thread = await threadArrivalNotes(scene, entered.at(-1), getCalendar());
		await keepThreadNoted(scene, arrived.move, thread?.noted);
		const notes = joinNotes(mythNotes(scene, entered), holdingNotes(scene, entered.at(-1)), thread);
		if (!notes.lines.length) return true;
		return postArrivalCard(scene, entered.at(-1), notes, { when: arrived.when, paced: 0, ...(arrived.movements?.length ? { movements: arrived.movements } : {}) });
	},
	gallop: () => gallop(),
	// A Token dragged to the wrong hex: put back where the move set off, as Foundry's Undo puts it, which this
	// world's Undo rules then hear of as they hear Ctrl+Z (takeBackMove), forgetting the move and taking this
	// card away. Only the last move kept, since an earlier one would leave the Company's later visits standing, and
	// only while the Company stands where it ended: a move it didn't choose since, as past a Barrier with
	// Unconstrained Movement, isn't kept, but it has moved all the same.
	async takeBack(scene, _hex, arrived) {
		const made = await lastMoveKept(scene);
		const move = arrived.movements?.find((id) => made?.movements?.includes(id));
		const here = findCompanyToken(scene) ? companyTokenHex(scene) : null;
		const back = sameHex(here, made?.from);
		if (!move || !(back || (made.from && sameHex(here, made.at ?? made.entered?.at(-1))))) {
			ui.notifications.info(t("arrival.cantTakeBack"));
			return false;
		}
		// Already standing there, no move puts it back, so nothing would be heard: forgotten here instead.
		if (back) await takeBackMove(scene, made.from, move);
		else await undoCompanyMove(scene, made.from, move);
		ui.notifications.info(t("arrival.tookBack", { hex: hexLabel(made.from, scene) }));
		// The card goes with the move, so no press is kept on it.
		return false;
	},
	async omen(scene, hex, arrived) {
		if (!hex) return null;
		// Shown as they came in, so the Phase they came in has had its Omen, whenever the button was pressed.
		return wildernessRoll({ scene, hex, enteredAt: arrived.when ?? getCalendar() });
	},
	// The SPI a Knight's Passion restores for coming into a Myth's hex (p92). Pressed rather than done as they
	// come, since a Token dragged by mistake restores nothing, and the card it posts tells of the Myth.
	passion: (_scene, _hex, _arrived, actor) => indulgeOffered(actor, "mythHex"),
	mood: (scene, hex) => rollLocalMood(scene, hex),
	// How far the Holding's Thread ran on while the Company was away, where Holding Threads are in use.
	progress: (scene, hex) => (hex ? progressRoll(scene, hex) : null),
	// The Phase the Company travelled in ends (p18), in the window that asks how it was spent, ticked as travelling.
	// A card from a Phase already over has nothing left to end. Closing the window leaves the button to press again.
	async endPhase(scene, _hex, arrived) {
		if (arrived.when && !samePhase(arrived.when, getCalendar())) {
			ui.notifications.info(t("arrival.phaseGone"));
			return true;
		}
		return advancePhase({ scene, mode: "travel" });
	}
};

/** Register what the Company's moves are counted in, follow its moves, and wire the card. Called during init. */
export function registerArrivals() {
	game.settings.register(SYSTEM_ID, COMPANY_PACE_SETTING, { scope: "world", config: false, type: Object, default: null });
	Hooks.on(COMPANY_MOVED_HOOK, (scene, move) => {
		followMove(scene, move).catch((error) => console.error(`${SYSTEM_ID} | Couldn't follow the Company's move`, error));
	});
	Hooks.on(COMPANY_MOVE_UNDONE_HOOK, (scene, back, undone) => {
		takeBackMove(scene, back, undone).catch((error) => console.error(`${SYSTEM_ID} | Couldn't take the Company's move back`, error));
	});
	registerCardButtons({
		selector: ARRIVAL_SELECTOR,
		gmOnly: true,
		// Each does its work once: an Omen revealed twice, or a second gallop, would cost twice.
		once: true,
		handler: async (button, message) => {
			const scene = game.scenes.get(message?.flags?.[SYSTEM_ID]?.arrival ?? "");
			if (!isRealmScene(scene)) {
				warn("arrival.realmGone");
				return false;
			}
			const act = ARRIVAL_ACTIONS[button.dataset.arrival];
			// A card posted before the map grew names its hexes as they were numbered then.
			// Land a put-back took away, east and south as well as west and north, leaves no hex.
			const card = cardHexes(message, scene);
			const hex = card.hex(button.dataset.arrivalHex);
			const arrived = message.flags[SYSTEM_ID].arrived ?? {};
			const now = {
				...arrived,
				...(Array.isArray(arrived.held) ? { held: arrived.held.map(card.shift).filter(Boolean) } : {}),
				...(arrived.orders ? { orders: shiftKeyed(arrived.orders, card.offset, card.g) } : {})
			};
			return Boolean(act && (await act(scene, hex, now, button.dataset.arrivalActor)));
		}
	});
}
