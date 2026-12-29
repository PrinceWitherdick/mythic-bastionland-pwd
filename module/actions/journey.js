import { isActiveGM } from "../active-gm.js";
import { t } from "../chat/cards.js";
import { JOURNEY_VERSION, WALKED_METHODS, forgetVisit, hexesEntered, lastOfEach, normaliseJourney, normaliseVisits, recordVisits, stepsWalked } from "../rules/journey.js";
import { barrierEdges, hexAt, hexKey, parseHexKey, sameHex } from "../rules/realm-geometry.js";
import { SYSTEM_ID } from "../system-id.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { COMPANY_FLAG, NOT_A_MOVE, findCompanyToken, forcedMove, returnedMove, wentSomewhere } from "./company.js";
import { hexFlagEditor } from "./hex-flags.js";
import { sidesWithCompany } from "./knights.js";
import { getRealm, isDrawingRealm, isRealmScene, sceneGeometry } from "./realm.js";
import { timelineArrivals, timelineArrivalsForgotten } from "./timeline-events.js";
import { nameUndoneMoves, undoneMove } from "../canvas/undone-moves.js";

/**
 * Where the Company has been on each Realm, kept on the Realm's Scene beside
 * what the GM has written about its hexes. The active GM's browser counts each
 * hex as the Company comes into it; any GM can count one in by hand, or forget one.
 */

/** The Scene flag holding the hexes the Company has come into. */
export const JOURNEY_FLAG = "journey";

/**
 * Where the Company has been on a Realm.
 * @param {Scene|null} scene
 * @returns {import("../rules/journey.js").Journey} An empty journey for a Scene that isn't a Realm.
 */
export function getJourney(scene) {
	return normaliseJourney(isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, JOURNEY_FLAG) : null);
}

/**
 * Whether the players may know of a Realm: the one on show, one they've been
 * let glimpse, or one the Company has travelled. Never one the Referee is
 * still drawing by hand, whose secrets are in view on it.
 * @param {Scene|null} scene
 * @param {(scene: Scene) => boolean} [glimpsed] Whether the player asked of, or any player, may glimpse the
 *   Scene: this user, unless said.
 * @returns {boolean}
 */
export function realmKnownToPlayers(scene, glimpsed = glimpsedBy(game.user)) {
	if (!isRealmScene(scene) || isDrawingRealm(scene)) return false;
	return Boolean(scene.active) || glimpsed(scene) || travelledAny(scene);
}

/**
 * @param {User} user
 * @returns {(scene: Scene) => boolean} Whether that user may glimpse a Scene.
 */
export const glimpsedBy = (user) => (scene) => Boolean(scene.testUserPermission?.(user, "LIMITED"));

/**
 * @param {Scene} scene
 * @returns {boolean} Whether the Company has come into any hex there, read without reading the whole journey.
 */
function travelledAny(scene) {
	const hexes = scene.getFlag(SYSTEM_ID, JOURNEY_FLAG)?.hexes;
	return Boolean(hexes) && typeof hexes === "object" && Object.entries(hexes).some(([key, visits]) => parseHexKey(key) && normaliseVisits(visits));
}

/**
 * How often, and when, the Company came into one hex. Reads that hex alone.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}} hex
 * @returns {import("../rules/journey.js").HexVisits|null}
 */
export function getHexVisits(scene, hex) {
	if (!isRealmScene(scene)) return null;
	return normaliseVisits(scene.getFlag(SYSTEM_ID, JOURNEY_FLAG)?.hexes?.[hexKey(hex)]);
}

/**
 * Change where the Company has been, in one write. GMs only.
 */
export const editJourney = hexFlagEditor({ flag: JOURNEY_FLAG, version: JOURNEY_VERSION, read: getJourney, besides: ({ next }) => ({ next }) });

/**
 * Count the Company coming into hexes of a Realm, in order, and say which
 * arrival each became, so one move's arrivals can be forgotten and no other's.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes
 * @returns {Promise<Record<string, number>|null>} Each hex's arrival order by its key, or null where nothing was written.
 */
async function recordArrivals(scene, hexes) {
	let orders = null;
	await editJourney(scene, (journey) => {
		const next = recordVisits(journey, hexes, getCalendar());
		orders = next === journey ? null : Object.fromEntries(hexes.map((hex, index) => [hexKey(hex), journey.next + index]));
		return next;
	});
	return orders;
}

/**
 * Count the Company coming into hexes of a Realm, in order.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes
 * @returns {Promise<boolean>}
 */
export const recordHexVisits = async (scene, hexes) => Boolean(await recordArrivals(scene, hexes));

/**
 * Count the Company into a hex by hand, such as one it reached before the
 * toolkit was keeping count.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<boolean>}
 */
export const markHexVisited = (scene, hex) => recordHexVisits(scene, [hex]);

/**
 * Forget one time the Company came into a hex.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {number} order The arrival's.
 * @returns {Promise<boolean>}
 */
export const forgetHexVisit = (scene, hex, order) => editJourney(scene, (journey) => forgetVisit(journey, hex, order));

/**
 * Forget the times the Company came into some hexes on one move, as when dire
 * weather turned out to have kept it from them. Each hex's arrival is the one
 * `orders` names. A hex it doesn't name keeps its arrivals, since the one
 * that's last may be another move's, or the move's own may never have been written.
 * One left with no arrival at all was never come to, so the Timeline forgets it too.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes
 * @param {Record<string, number>|null} [orders] The move's arrival in each hex, by hex key.
 * @returns {Promise<boolean>}
 */
export async function forgetMoveVisits(scene, hexes, orders = null) {
	let never = [];
	const written = await editJourney(scene, (journey) => {
		const after = hexes.reduce((next, hex) => {
			const order = orders?.[hexKey(hex)];
			return Number.isFinite(order) ? forgetVisit(next, hex, order) : next;
		}, journey);
		never = hexes.filter((hex) => journey.hexes[hexKey(hex)] && !after.hexes[hexKey(hex)]);
		return after;
	});
	if (written) await timelineArrivalsForgotten(scene, never);
	return written;
}

/**
 * The Scene flag holding the move dire weather may be holding back, till the
 * Referee lets it on or keeps it back, or the Company moves again: the move's
 * own id, the hex keys it came into, and whether, played alone, nothing there
 * is found meanwhile (`kept`, left out where it is).
 */
export const HELD_BACK_FLAG = "heldBack";

/**
 * The Scene flag holding the Company's last chosen moves, the last last, so a
 * move taken back with Undo forgets its own visits and pace and no other's,
 * after a reload or a change of Referee too. Written by the active GM's browser.
 */
export const COMPANY_MOVES_FLAG = "companyMoves";

/**
 * @param {Scene|null} scene
 * @returns {{move: string|null, hexes: Set<string>, keys: Set<string>}} The move dire weather may be holding back,
 *   the hexes it came into, and those of them kept from being found, played alone, by their keys.
 */
export function heldBack(scene) {
	const flag = isRealmScene(scene) ? scene.getFlag?.(SYSTEM_ID, HELD_BACK_FLAG) : null;
	const raw = Array.isArray(flag) ? flag : Array.isArray(flag?.hexes) ? flag.hexes : [];
	const hexes = new Set(raw.filter((key) => typeof key === "string").map(parseHexKey).filter(Boolean).map(hexKey));
	// Hex keys alone, or with no word of being kept, are from when only a move played alone was written.
	return { move: typeof flag?.move === "string" ? flag.move : null, hexes, keys: flag?.kept === false ? new Set() : hexes };
}

/**
 * @param {Scene|null} scene
 * @param {{col: number, row: number}|null} hex
 * @returns {boolean} Whether dire weather may be keeping the Company from the hex, its Token there or not.
 */
export const heldBackFrom = (scene, hex) => Boolean(hex) && heldBack(scene).keys.has(hexKey(hex));

/**
 * Keep the move dire weather may be holding back, or none. Written only where
 * it changes. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes The hexes it came into.
 * @param {object} [options]
 * @param {string|null} [options.move] The move's own id, so its arrival card can tell whether it's still the one held back.
 * @param {boolean} [options.kept] Whether, played alone, nothing in them is found meanwhile.
 * @returns {Promise<boolean>} Whether it was written.
 */
export async function setHeldBack(scene, hexes, { move = null, kept = true } = {}) {
	if (!game.user.isGM || !isRealmScene(scene)) return false;
	const now = scene.getFlag(SYSTEM_ID, HELD_BACK_FLAG);
	const next = hexes.length ? { move, hexes: hexes.map(hexKey), ...(kept ? {} : { kept: false }) } : null;
	if (JSON.stringify(now ?? null) === JSON.stringify(next)) return false;
	await (next ? scene.setFlag(SYSTEM_ID, HELD_BACK_FLAG, next) : scene.unsetFlag(SYSTEM_ID, HELD_BACK_FLAG));
	return true;
}

/**
 * @param {{count: number, last: {when: object|null}}} visits
 * @returns {string} How often the Company has been to a hex, and when last.
 */
export const visitsLabel = (visits) =>
	t(visits.count === 1 ? "gmToolkit.visits.once" : "gmToolkit.visits.many", {
		count: visits.count,
		when: visits.last.when ? calendarLabel(visits.last.when) : t("gmToolkit.visits.unknown")
	});

/* -------------------------------------------- */
/*  Following the Company                       */
/* -------------------------------------------- */

/**
 * Whether a Token stands for the Company on its Realm: the Company Token where
 * the Realm has one (p7), otherwise any player's Token, or a Token of a Knight
 * riding with the Company, as in solo play.
 * @param {TokenDocument} token
 * @returns {boolean}
 */
export function movesAsCompany(token) {
	const company = findCompanyToken(token.parent);
	return company ? token.id === company.id : sidesWithCompany(token.actor);
}

/**
 * Called on the active GM's client once a Company's move is gathered, with the
 * Scene and `{entered, ended, from, chosen, orders}`: the hexes it came into, each once
 * where it was last come into, so the last is where it ended, whether a move ended in a new hex, the hex it set off from, whether the
 * Company chose to go, rather than being put there as a blind drift puts it, and a promise of the arrival
 * each hex became once the journey is written (null where it wasn't).
 * So each rule that follows the Company hears of a move once, however many
 * Knights' Tokens made it.
 */
export const COMPANY_MOVED_HOOK = `${SYSTEM_ID}.companyMoved`;

/**
 * Called on the active GM's client with the Scene and the hexes the Company
 * was set down in rather than moved into, such as its Token first put on a
 * Realm or stood again after it was lost.
 */
export const COMPANY_PLACED_HOOK = `${SYSTEM_ID}.companyPlaced`;

/**
 * Called on the active GM's client with the Scene, the hex the Company's
 * Token was put back in when a move of its was taken back with Undo, and the
 * id of the move taken back where it's known, so the move's visits and pace
 * can be forgotten.
 */
export const COMPANY_MOVE_UNDONE_HOOK = `${SYSTEM_ID}.companyMoveUndone`;

/**
 * Hexes come into and waiting to be written, by Scene id, so four Knights'
 * Tokens reaching the same hex together are one write. `entered` holds those
 * moved into rather than placed in; `movements` the ids of the Tokens' moves;
 * `orders` promises the arrival each hex becomes, which `written` settles.
 * @type {Map<string, {scene: Scene, hexes: {col: number, row: number}[], entered: {col: number, row: number}[], ended: boolean, from: {col: number, row: number}|null, chosen: boolean, movements: string[], orders: Promise<Record<string, number>|null>, written: Function}>}
 */
const arriving = new Map();

/** How long to wait for the rest of a Company before writing where it went. */
const GATHER = 250;

/**
 * Which arrival a hex just come into becomes, once the journey is written.
 * Asked straight after moving the Company's Token there, so the visit is known
 * from any other the Company makes in that hex.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<number|null>} Null where no visit there is waiting to be written, or it wasn't written.
 */
export async function arrivalToCome(scene, hex) {
	const waiting = arriving.get(scene.id);
	if (!waiting?.hexes.some((each) => sameHex(each, hex))) return null;
	return (await waiting.orders)?.[hexKey(hex)] ?? null;
}

/** @returns {object} What's gathered of a Scene's arrivals, with nothing in it yet. */
function nothingGathered(scene) {
	let written;
	const orders = new Promise((resolve) => (written = resolve));
	return { scene, hexes: [], entered: [], ended: false, from: null, chosen: false, movements: [], orders, written };
}

/**
 * Knights moving together come into the same hex together, which is one visit.
 * @param {{col: number, row: number}[]} hexes
 * @returns {{col: number, row: number}[]}
 */
const onceEach = (hexes) => hexes.filter((hex, index) => index === hexes.findIndex((other) => hexKey(other) === hexKey(hex)));

/** Write what's been gathered, and tell the rules that follow the Company. */
function writeArrivals() {
	const waiting = [...arriving.values()];
	arriving.clear();
	for (const { scene, hexes, entered, ended, from, chosen, movements, orders, written } of waiting) {
		const visited = onceEach(hexes);
		// Read before they're counted: the hexes it comes to for the first time go on the Timeline.
		const first = visited.filter((hex) => !getHexVisits(scene, hex)?.count);
		const recorded = recordArrivals(scene, visited);
		recorded
			.then(() => timelineArrivals(scene, first))
			.catch((error) => console.error(`${SYSTEM_ID} | Couldn't keep the Company's journey`, error));
		// Which arrival each hex became, once written, so a move taken back forgets its own and no other's.
		written(recorded.catch(() => null));
		if (entered.length || ended) Hooks.callAll(COMPANY_MOVED_HOOK, scene, { entered: lastOfEach(entered), ended, from, chosen, orders, movements });
		const moved = new Set(entered.map(hexKey));
		const placed = visited.filter((hex) => !moved.has(hexKey(hex)));
		if (placed.length) Hooks.callAll(COMPANY_PLACED_HOOK, scene, placed);
	}
}

/**
 * @param {Scene} scene
 * @param {{col: number, row: number}[]} hexes
 * @param {object} [move] Left out for a Company put down rather than moved.
 * @param {boolean} [move.ended] Whether the move ended in a new hex.
 * @param {{col: number, row: number}|null} [move.from] The hex it set off from.
 * @param {boolean} [move.forced] Whether it was a move the Company didn't choose.
 * @param {boolean} [move.returned] Whether it put the Company back in the hex it never left, which is no visit.
 * @param {string} [move.id] The Token's move's id, which an Undo of it names.
 */
function gather(scene, hexes, move = null) {
	if (!hexes.length && !move?.ended) return;
	if (!arriving.size) setTimeout(writeArrivals, GATHER);
	const waiting = arriving.get(scene.id) ?? nothingGathered(scene);
	if (!move?.returned) waiting.hexes.push(...hexes);
	if (move) waiting.entered.push(...hexes);
	waiting.ended ||= Boolean(move?.ended);
	// The first leg's start is where the whole move set off from.
	waiting.from ??= move?.from ?? null;
	waiting.chosen ||= Boolean(move) && !move.forced;
	// A long move is handed over a leg at a time, each under the same id.
	if (move?.id && !waiting.movements.includes(move.id)) waiting.movements.push(move.id);
	arriving.set(scene.id, waiting);
}

/**
 * Whether a Token's move has ended in another hex than it set off from. A long
 * move is handed over a leg at a time; it's one move to a new hex.
 * @param {TokenDocument} token
 * @param {object} movement From the `moveToken` hook.
 * @param {object} g
 * @returns {boolean}
 */
function endsInNewHex(token, movement, g) {
	if (movement?.pending?.waypoints?.length || !movement?.origin) return false;
	const from = hexAt(g, token.getCenterPoint(movement.origin));
	const to = hexAt(g, restingPoint(token, movement));
	return Boolean(from && to && hexKey(from) !== hexKey(to));
}

/**
 * Where a leg of a Token's move leaves it. A dragged Token is still read at
 * the place it set off from while the `moveToken` hook runs, so the leg's own
 * destination is taken first, and the Token's place only where a move names none.
 * @param {TokenDocument} token
 * @param {object} [movement] From the `moveToken` hook.
 * @returns {{x: number, y: number}} The centre of the Token there.
 */
export const restingPoint = (token, movement) => token.getCenterPoint(movement?.destination ?? undefined);

/**
 * Only one browser writes each arrival, and it must be a GM's.
 * @returns {boolean}
 */
const keepsTheJourney = () => Boolean(game.user.isGM && isActiveGM());

/**
 * The hexes a leg of a Token's move comes into. A walked move comes into each
 * hex along its way, between its waypoints too, going round any Barrier across
 * the straight line as it was let; anything else only turns up where it ends.
 * Foundry hands a leg over with the hexes between its waypoints filled in, each
 * marked `intermediate`: stepsWalked keeps those the move can have come through.
 * @param {TokenDocument} token
 * @param {object} movement From the `moveToken` hook.
 * @param {object} g
 * @param {Set<string>|null} [barriers] The Realm's Barrier edge keys.
 * @returns {{col: number, row: number}[]}
 */
export function legHexes(token, movement, g, barriers = null) {
	const waypoints = movement?.passed?.waypoints ?? [];
	if (!waypoints.length) return [];
	const at = (position) => (position ? hexAt(g, token.getCenterPoint(position)) : null);
	const from = at(movement.origin);
	if (!WALKED_METHODS.includes(movement.method)) return hexesEntered([at(waypoints.at(-1))], from);
	const steps = waypoints.map((waypoint) => ({ hex: at(waypoint), between: Boolean(waypoint.intermediate) }));
	return hexesEntered(stepsWalked(g, barriers, steps, from), from, { walkedAcross: g, barriers });
}

/**
 * @param {object} movement From the `moveToken` hook.
 * @param {object} [operation] The update that moved it.
 * @returns {boolean} Whether the move was one the Company didn't choose: a drift when travelling blind, or the
 *   Referee setting it down with unconstrained Movement, as it passes Barriers.
 */
export const forcedTravel = (movement, operation) => forcedMove(operation) || Boolean(movement?.constrainOptions?.ignoreWalls);

/**
 * Count the hexes the Company comes into as it moves. Taking a move back isn't
 * travelling anywhere, so it counts nothing.
 * @param {TokenDocument} token
 * @param {object} movement
 * @param {object} [operation] The update that moved it.
 */
function noticeMove(token, movement, operation) {
	const scene = token?.parent;
	if (!isRealmScene(scene) || !keepsTheJourney()) return;
	if (movement?.method === "undo") return noticeUndo(token, movement, operation);
	if (!wentSomewhere(movement, operation) || !movesAsCompany(token)) return;
	const g = sceneGeometry(scene);
	const from = movement?.origin ? hexAt(g, token.getCenterPoint(movement.origin)) : null;
	const barriers = barrierEdges(getRealm(scene)?.realm);
	gather(scene, legHexes(token, movement, g, barriers), { ended: endsInNewHex(token, movement, g), from, forced: forcedTravel(movement, operation), returned: returnedMove(operation), id: movement?.id });
}

/**
 * A move of the Company's taken back with Undo, which puts its Token back in
 * another hex, or names the move it takes back: what follows the Company forgets that move.
 * @param {TokenDocument} token
 * @param {object} movement From the `moveToken` hook.
 * @param {object} [operation] The update that moved it.
 */
function noticeUndo(token, movement, operation) {
	const undone = undoneMove(token, operation);
	if (!movesAsCompany(token) || (!undone && !endsInNewHex(token, movement, sceneGeometry(token.parent)))) return;
	Hooks.callAll(COMPANY_MOVE_UNDONE_HOOK, token.parent, hexAt(sceneGeometry(token.parent), restingPoint(token, movement)), undone);
}

/**
 * The Company's Token put on a Realm starts the Company's journey in its hex.
 * One made again where the Company stood when its Token went isn't a visit.
 * @param {TokenDocument} token
 * @param {object} [options] The creation's.
 */
function noticeCompanyPlaced(token, options) {
	const scene = token?.parent;
	if (!isRealmScene(scene) || !keepsTheJourney() || !token.getFlag(SYSTEM_ID, COMPANY_FLAG) || options?.[NOT_A_MOVE]) return;
	const hex = hexAt(sceneGeometry(scene), token.getCenterPoint());
	if (hex) gather(scene, [hex]);
}

/** Follow the Company about each Realm. Called during init. */
export function registerJourneyHooks() {
	nameUndoneMoves();
	Hooks.on("moveToken", noticeMove);
	Hooks.on("createToken", noticeCompanyPlaced);
}
