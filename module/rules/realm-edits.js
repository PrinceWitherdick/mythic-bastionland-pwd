/**
 * The changes the GM's Realm tools make. Each takes a Realm and returns a new
 * one, which planRealmSync then writes to the Scene. A feature keeps its id
 * while it stays the same kind of thing, so its Tile is changed rather than
 * replaced. Pure, so it can be tested without Foundry.
 */
import { isDie } from "./book-art.js";
import { isOwnRecord } from "./knight-refs.js";
import { isOwnMyth } from "./own-myths.js";
import {
	HOLDING_STYLES,
	LANDMARK_TYPES,
	LANDMARK_VARIANTS,
	MYTH_COUNT,
	OMEN_COUNT,
	PAIRED_LANDMARK,
	TERRAIN,
	featureAt,
	isLandmarkVariant,
	isPairNumber,
	landmarkExtras,
	realmSeats
} from "./realm.js";
import { MAP_ROLES, normaliseRealmPicture } from "./realm-map.js";
import { rollFreeMyth, rollFreeSeer } from "./realm-myths.js";
import { hexDistance, hexIndex, hexLine, inRealm, parseEdgeKey, sameHex } from "./realm-geometry.js";
import { brokenPictures, emptyVariants, mendPictures, paintPictures } from "./realm-pictures.js";

/** What a hex can hold, one at a time. */
export const FEATURE_KINDS = Object.freeze(["holding", "myth", "landmark"]);

/** The states a Barrier tool cycles an edge through. */
export const BARRIER_STATES = Object.freeze(["none", "hidden", "revealed"]);

/**
 * @param {import("./realm.js").Realm} realm
 * @returns {import("./realm.js").Realm} A copy nothing else shares.
 */
const copyRealm = (realm) => ({
	...realm,
	terrain: [...realm.terrain],
	...(realm.variants ? { variants: [...realm.variants] } : {}),
	rivers: realm.rivers.map((course) => course.map((hex) => ({ ...hex }))),
	holdings: realm.holdings.map((holding) => ({ ...holding, hex: { ...holding.hex } })),
	myths: realm.myths.map((myth) => ({ ...myth, hex: { ...myth.hex } })),
	landmarks: realm.landmarks.map((landmark) => ({ ...landmark, hex: { ...landmark.hex }, seer: landmark.seer && { ...landmark.seer } })),
	barriers: realm.barriers.map((barrier) => ({ ...barrier }))
});

/**
 * An edit that picks again, once it's made, any group of pictures a river or a
 * Holding now cuts through, or that no longer lies as drawn. The edits that
 * lay a river or a Holding, or lay the hexes out anew, are made this way, so
 * they needn't see to the pictures themselves. Painting sees to its own, and a
 * Barrier cuts no picture. A group comes apart only when something cuts it, so
 * where nothing has, the pictures stay as they were.
 * @template {(realm: import("./realm.js").Realm, g: object, ...rest: any[]) => import("./realm.js").Realm} Edit
 * @param {Edit} edit Returns a Realm of its own, or the one it was given when nothing changed.
 * @returns {Edit}
 */
const mending = (edit) => (realm, g, ...rest) => {
	const next = edit(realm, g, ...rest);
	if (next !== realm && next.variants) mendPictures(g, next);
	return next;
};

/**
 * Each hex painted picks which of its skin's pictures of the terrain it shows,
 * matching it to its neighbours of that terrain as the example map drew them,
 * hexes painted earlier in the stroke among them, or laying a group drawn as
 * one across hexes painted in the stroke. A hex that already has the terrain
 * is passed over, so extending a forest leaves the forest as it was, unless
 * `step` is set: then it moves on to its next picture, so clicking it over
 * and over goes through every one. A group a painted hex was part of is
 * picked again.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}[]} hexes
 * @param {number} terrain 1-12.
 * @param {object} [options]
 * @param {boolean} [options.step] Move a hex that already has the terrain on to its next picture.
 * @param {() => number} [options.random] From 0 up to 1, for the pictures' rolls.
 * @returns {import("./realm.js").Realm}
 */
export function paintTerrain(realm, g, hexes, terrain, { step = false, random = Math.random } = {}) {
	if (!isDie(terrain, TERRAIN.length)) return realm;
	const next = copyRealm(realm);
	next.variants ??= emptyVariants(next.terrain);
	const painted = [];
	for (const hex of hexes) {
		if (!inRealm(g, hex) || painted.some((done) => sameHex(done.hex, hex))) continue;
		const index = hexIndex(g, hex);
		const same = next.terrain[index] === terrain;
		if (same && !step) continue;
		painted.push({ hex, same });
		next.terrain[index] = terrain;
	}
	if (!painted.length) return realm;
	paintPictures(g, realm, next, painted, random);
	return next;
}

/**
 * Follow the pointer one hex further along a river being drawn. Hexes the
 * pointer jumped over are filled in, and going back over the course takes
 * back what was drawn past that hex, so a course never crosses itself.
 * @param {object} g
 * @param {{col: number, row: number}[]} course The hexes drawn so far, in order.
 * @param {{col: number, row: number}|null} hex The hex under the pointer.
 * @returns {{col: number, row: number}[]} The course now.
 */
export function traceCourse(g, course, hex) {
	if (!inRealm(g, hex)) return course;
	if (!course.length) return [{ ...hex }];
	let next = course;
	for (const step of hexLine(g, course.at(-1), hex)) {
		const back = next.findIndex((drawn) => sameHex(drawn, step));
		next = back >= 0 ? next.slice(0, back + 1) : [...next, { ...step }];
	}
	return next;
}

/**
 * @param {{col: number, row: number}[][]} courses
 * @returns {(hex: {col: number, row: number}) => number[]} The courses that run through a hex, by their place in `courses`.
 */
const coursesThrough = (courses) => (hex) => courses.flatMap((course, index) => (course.some((wet) => sameHex(wet, hex)) ? [index] : []));

/**
 * @param {import("./realm.js").Realm} realm
 * @param {{col: number, row: number}[][]} courses
 * @returns {import("./realm.js").Realm} The Realm with these courses as its rivers. A course of one hex is dropped,
 *   since it draws no water.
 */
function withCourses(realm, courses) {
	return { ...copyRealm(realm), rivers: courses.filter((course) => course.length > 1).map((course) => course.map(({ col, row }) => ({ col, row }))) };
}

/**
 * The ends of a Realm's rivers that a drag carries on: those that don't join
 * another river.
 * @param {import("./realm.js").Realm} realm
 * @returns {{col: number, row: number}[]}
 */
export function riverEnds(realm) {
	const courses = realm.rivers;
	const through = coursesThrough(courses);
	return courses.flatMap((course, index) => [...new Set([course[0], course.at(-1)])]
		.filter((hex) => hex && through(hex).every((other) => other === index)));
}

/**
 * Lay a river the GM drew. Drawing only ever adds water. A course that starts
 * at a river's loose end carries that river on, back from its source or on
 * from its mouth. One that starts partway along a river branches off it
 * there, and one that starts anywhere else is a new river. New water that
 * reaches another river joins it there and stops, and stops short of the
 * river it came from rather than cross it.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}[]} course Neighbouring hexes, in the order they were drawn.
 * @returns {import("./realm.js").Realm} Unchanged when no new water was drawn.
 */
export const layRiver = mending(function layRiver(realm, g, course) {
	const drawn = course.filter((hex) => inRealm(g, hex));
	if (drawn.length < 2) return realm;
	const courses = realm.rivers;
	const through = coursesThrough(courses);
	const [start, ...steps] = drawn;
	const onEnd = riverEnds(realm).some((end) => sameHex(end, start))
		? courses.findIndex((wet) => sameHex(wet[0], start) || sameHex(wet.at(-1), start))
		: -1;

	// The rivers the new water comes from, which it stops short of rather than cross or run along.
	const own = onEnd >= 0 ? [onEnd] : through(start);
	const added = [];
	for (const hex of steps) {
		const wet = through(hex);
		if (!wet.length) {
			added.push(hex);
			continue;
		}
		if (!wet.some((index) => own.includes(index))) added.push(hex);
		break;
	}
	if (!added.length) return realm;

	if (onEnd < 0) return withCourses(realm, [...courses, [start, ...added]]);
	const carried = courses[onEnd];
	const fromSource = carried.length > 1 && sameHex(carried[0], start);
	return withCourses(realm, courses.with(onEnd, fromSource ? [...added.reverse(), ...carried] : [...carried, ...added]));
});

/**
 * Take a hex off a river, with everything from it to the nearer end. Where
 * rivers meet, the one that loses least is cut.
 * @param {import("./realm.js").Realm} realm
 * @param {{col: number, row: number}} hex
 * @returns {import("./realm.js").Realm} Unchanged when no river runs through the hex.
 */
export function trimRiver(realm, hex) {
	const courses = realm.rivers;
	let best = null;
	courses.forEach((course, index) => {
		const at = course.findIndex((wet) => sameHex(wet, hex));
		if (at < 0) return;
		const fromStart = at < course.length - 1 - at;
		const lost = fromStart ? at + 1 : course.length - at;
		if (!best || lost < best.lost) best = { index, lost, kept: fromStart ? course.slice(at + 1) : course.slice(0, at) };
	});
	return best ? withCourses(realm, courses.with(best.index, best.kept)) : realm;
}

/**
 * @param {import("./realm.js").Realm} realm
 * @returns {import("./realm.js").Realm} The Realm with no rivers.
 */
export function clearRiver(realm) {
	if (!realm.rivers.length) return realm;
	return withCourses(realm, []);
}

/**
 * @param {import("./realm.js").Realm} realm
 * @returns {number[]} Myth numbers no Myth has yet.
 */
export function unusedMythNumbers(realm) {
	const used = new Set(realm.myths.map((myth) => myth.number));
	return Array.from({ length: MYTH_COUNT }, (_, index) => index + 1).filter((number) => !used.has(number));
}

/**
 * What crowning a Holding does to the Seats already standing. A Realm has one
 * Seat of Power (p14), so a new Seat takes the crown off the old one, unless
 * the claim is disputed (p202): the new Seat or one already standing is marked
 * so. Marking a Seat undisputed settles
 * the dispute in its favour, and the others lose the crown.
 * @param {import("./realm.js").Realm} realm The Realm without the Holding being placed.
 * @param {{seat?: boolean, disputed?: boolean}} feature
 * @param {object|null} before The Seat that stood in the hex before, whose mark it keeps unless told otherwise.
 * @returns {{disputed: boolean, unseat: boolean}} Whether the Holding placed is a disputed Seat,
 *   and whether every other Holding loses the crown.
 */
function seatClaim(realm, feature, before) {
	if (!feature.seat) return { disputed: false, unseat: false };
	const others = realmSeats(realm);
	// Unticking it settles the dispute.
	if (feature.disputed === false) return { disputed: false, unseat: others.length > 0 };
	const disputed = (feature.disputed ?? before?.disputed) === true || others.some((holding) => holding.disputed);
	return { disputed, unseat: !disputed && others.length > 0 };
}

/**
 * Put a Holding, Myth or Landmark in a hex, replacing whatever was there, or
 * clear the hex. A Myth takes its number with it: a Myth already carrying that
 * number elsewhere moves here. A new Seat of Power unseats the old one, unless
 * the Seat is disputed (seatClaim).
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @param {object|null} feature `{kind: "holding", style, name, seat}`, `{kind: "myth", number, d6, d12, omen, revealed}`,
 *   `{kind: "landmark", type, name, seer, revealed}`, or null to clear the hex.
 * @param {object} [options]
 * @param {{pick: <T>(list: T[]) => T|undefined}} [options.random] Given when the Referee places by hand: a new Myth
 *   given no roll rolls one the Realm hasn't got (p27), and a Sanctum with no Seer rolls one (p14, p26), as a
 *   rolled Realm's do. Without it, either is left at its default.
 * @returns {import("./realm.js").Realm}
 */
export const placeFeature = mending(function placeFeature(realm, g, hex, feature, { random = null } = {}) {
	if (!inRealm(g, hex)) return realm;
	const here = featureAt(realm, hex);
	const next = copyRealm(realm);
	const elsewhere = (item) => !sameHex(item.hex, hex);
	next.holdings = next.holdings.filter(elsewhere);
	next.myths = next.myths.filter(elsewhere);
	next.landmarks = next.landmarks.filter(elsewhere);
	if (!feature) return settleDispute(realm, next);

	switch (feature.kind) {
		case "holding": {
			const seat = Boolean(feature.seat);
			const { disputed, unseat } = seatClaim(next, feature, seat ? here.holding : null);
			if (unseat) {
				for (const holding of next.holdings) {
					holding.seat = false;
					delete holding.disputed;
				}
			}
			// Every Holding claiming a disputed Seat is marked, so each says it's contested.
			if (disputed) realmSeats(next).forEach((holding) => { holding.disputed = true; });
			next.holdings.push({
				id: here.holding?.id ?? null,
				hex: { ...hex },
				style: HOLDING_STYLES.includes(feature.style) ? feature.style : here.holding?.style ?? HOLDING_STYLES[0],
				seat,
				name: String(feature.name ?? here.holding?.name ?? ""),
				...(seat && disputed ? { disputed: true } : {})
			});
			break;
		}

		case "myth": {
			const number = isDie(feature.number, MYTH_COUNT) ? feature.number : here.myth?.number ?? unusedMythNumbers(next)[0];
			if (!number) return realm;
			const moving = next.myths.find((myth) => myth.number === number);
			next.myths = next.myths.filter((myth) => myth.number !== number);
			const base = here.myth ?? moving ?? null;
			// A Myth the Referee wrote has no roll. Naming one makes the Myth that one, and
			// dice make it one of the book's again; given neither, it stays whichever it was.
			const rolled = isDie(feature.d6, 6) || isDie(feature.d12, 12);
			const own = isOwnMyth(feature) ? feature.own : feature.own === undefined && !rolled && isOwnMyth(base) ? base.own : null;
			// A Myth new to the Realm, placed by hand, is rolled on the Myths table like the others: never one it has.
			const fresh = !own && !rolled && !base && random ? rollFreeMyth(random, next.myths) : null;
			next.myths.push({
				id: base?.id ?? null,
				hex: { ...hex },
				number,
				d6: own ? null : isDie(feature.d6, 6) ? feature.d6 : base?.d6 ?? fresh?.d6 ?? 1,
				d12: own ? null : isDie(feature.d12, 12) ? feature.d12 : base?.d12 ?? fresh?.d12 ?? 1,
				...(own ? { own } : {}),
				omen: Math.min(OMEN_COUNT, Math.max(0, Number.isInteger(feature.omen) ? feature.omen : base?.omen ?? 0)),
				revealed: feature.revealed ?? base?.revealed ?? false
			});
			next.myths.sort((a, b) => a.number - b.number);
			break;
		}

		case "landmark": {
			const type = LANDMARK_TYPES.includes(feature.type) ? feature.type : here.landmark?.type ?? LANDMARK_TYPES[0];
			// Edit this hex sends a Seer roll one die at a time, so half a roll is kept, with the other die as it was or 1.
			// A Seer the Referee wrote has no roll: dice make the Seer one of the book's again.
			const before = here.landmark?.seer ?? null;
			const rolled = { d6: isDie(feature.seer?.d6, 6), d12: isDie(feature.seer?.d12, 12) };
			const seer = type !== "sanctum" ? null
				: rolled.d6 || rolled.d12 ? { d6: rolled.d6 ? feature.seer.d6 : before?.d6 ?? 1, d12: rolled.d12 ? feature.seer.d12 : before?.d12 ?? 1 }
					: isOwnRecord(feature.seer) ? { own: feature.seer.own }
					// Every Sanctum is home to a Seer: one placed by hand rolls for theirs.
					: before ?? (random ? rollFreeSeer(random, next.landmarks) : null);
			// The Myth a Ruin echoes, once rolled, stays with it; another type forgets it.
			const echo = type !== "ruin" ? null : feature.echo === undefined ? here.landmark?.echo ?? null : feature.echo;
			// What only some kinds carry is kept while the Landmark stays that kind, and forgotten when it becomes another.
			const same = here.landmark?.type === type;
			const variant = landmarkVariant(next, type, feature.variant, same ? here.landmark.variant : undefined);
			const pair = feature.pair !== undefined ? feature.pair : same ? here.landmark.pair : null;
			const won = feature.won ?? (same ? here.landmark.won : false);
			// A Bridge's Glory once given stays given, whatever the Landmark is made meanwhile, so it's never given twice.
			const gloried = feature.gloried ?? here.landmark?.gloried ?? false;
			next.landmarks.push({
				id: here.landmark?.id ?? null,
				hex: { ...hex },
				type,
				name: String(feature.name ?? here.landmark?.name ?? ""),
				seer,
				revealed: feature.revealed ?? here.landmark?.revealed ?? false,
				...(echo ? { echo: { d6: echo.d6, d12: echo.d12 } } : {}),
				...landmarkExtras({ type, variant, pair, won, gloried })
			});
			break;
		}

		default:
			return realm;
	}
	return settleDispute(realm, next);
});

/**
 * Which of a few a Grotto, Fountain or Willow is: the one asked for, else the
 * one it was, else the first the Realm doesn't have yet, so a brush laying
 * three Fountains lays the Red, the Mossy and the Inky.
 * @param {import("./realm.js").Realm} realm Without the Landmark being laid.
 * @param {string} type
 * @param {unknown} asked
 * @param {unknown} was
 * @returns {string|null} Null for a kind that isn't one of a few.
 */
function landmarkVariant(realm, type, asked, was) {
	const variants = LANDMARK_VARIANTS[type];
	if (!variants) return null;
	if (isLandmarkVariant(type, asked)) return asked;
	if (isLandmarkVariant(type, was)) return was;
	const taken = new Set(realm.landmarks.filter((landmark) => landmark.type === type).map((landmark) => landmark.variant));
	return variants.find((variant) => !taken.has(variant)) ?? variants[0];
}

/**
 * Pair the Pond in one hex with the Pond in another, so entering either leads
 * out of the other. Whatever either was paired with before is left unpaired,
 * and so leads out of this Realm. No partner leaves the Pond unpaired.
 * @param {import("./realm.js").Realm} realm
 * @param {{col: number, row: number}} hex
 * @param {{col: number, row: number}|null} partnerHex
 * @param {object} [options]
 * @param {boolean} [options.keepHidden] Played alone: a Pond not yet found keeps its pair, so nothing is changed that would unpair one.
 * @returns {import("./realm.js").Realm} Unchanged unless both hexes hold a Pond.
 */
export function pairPonds(realm, hex, partnerHex, { keepHidden = false } = {}) {
	const isPond = (at) => featureAt(realm, at).landmark?.type === PAIRED_LANDMARK;
	if (!isPond(hex) || (partnerHex && (!isPond(partnerHex) || sameHex(hex, partnerHex)))) return realm;
	const next = copyRealm(realm);
	const ponds = next.landmarks.filter((landmark) => landmark.type === PAIRED_LANDMARK);
	const mine = ponds.find((pond) => sameHex(pond.hex, hex));
	const theirs = partnerHex ? ponds.find((pond) => sameHex(pond.hex, partnerHex)) : null;
	const freed = new Set([mine.pair, theirs?.pair].filter(isPairNumber));
	if (keepHidden && ponds.some((pond) => freed.has(pond.pair) && !pond.revealed && pond !== mine && pond !== theirs)) return realm;
	for (const pond of ponds) if (freed.has(pond.pair)) delete pond.pair;
	if (theirs) {
		const used = new Set(ponds.map((pond) => pond.pair).filter(isPairNumber));
		let number = 1;
		while (used.has(number)) number += 1;
		mine.pair = number;
		theirs.pair = number;
	}
	return next;
}

/**
 * The Pond a Pond leads to.
 * @param {import("./realm.js").Realm} realm
 * @param {{hex: {col: number, row: number}, type: string, pair?: number}} pond
 * @returns {object|null} Null where it has no partner in this Realm.
 */
export function pondPartner(realm, pond) {
	if (pond?.type !== PAIRED_LANDMARK || !isPairNumber(pond.pair)) return null;
	return realm.landmarks.find((other) => other.type === PAIRED_LANDMARK && other.pair === pond.pair && !sameHex(other.hex, pond.hex)) ?? null;
}

/**
 * The Pond a Pond leads to as somebody knows the Realm. Played alone, a
 * partner still to be found is only said to be unfound, not named.
 * @param {import("./realm.js").Realm} realm The whole Realm.
 * @param {import("./realm.js").Realm} known The Realm as they know it.
 * @param {object} pond
 * @returns {{partner: object|null, unfound: boolean}}
 */
export function knownPondPartner(realm, known, pond) {
	const partner = pondPartner(known, pond);
	return { partner, unfound: !partner && Boolean(pondPartner(realm, pond)) };
}

/**
 * A disputed Seat whose rivals have all lost the crown, or gone, holds it
 * alone, so its claim is no longer disputed. A lone Seat marked disputed
 * before any rival is crowned keeps its mark, as Edit this hex offers.
 * @param {import("./realm.js").Realm} before
 * @param {import("./realm.js").Realm} next Changed in place.
 * @returns {import("./realm.js").Realm} next
 */
function settleDispute(before, next) {
	const seats = realmSeats(next);
	if (realmSeats(before).length > 1 && seats.length === 1) delete seats[0].disputed;
	return next;
}

/**
 * Whether a hex already holds what a brush would lay: a Holding of the same
 * style, already crowned if the brush grants the crown, or a Landmark of the
 * same type. Clicking with that brush takes it away rather than laying it
 * again, the way clicking a Barrier takes the Barrier away.
 * @param {import("./realm.js").Realm} realm
 * @param {{col: number, row: number}} hex
 * @param {object|null} feature As placeFeature takes it.
 * @returns {boolean}
 */
export function featureStands(realm, hex, feature) {
	const here = featureAt(realm, hex);
	if (feature?.kind === "holding") {
		return Boolean(here.holding) && here.holding.style === feature.style && (!feature.seat || Boolean(here.holding.seat));
	}
	if (feature?.kind === "landmark") return Boolean(here.landmark) && here.landmark.type === feature.type;
	return false;
}

/**
 * Change part of the Holding, Myth or Landmark in a hex and keep the rest of
 * it. Edit this hex writes each field this way as it changes, so two changes
 * made close together can't undo each other.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @param {object} changes Some of the feature's properties, such as `{name}`, `{seat}` or `{seer: {d6}}`.
 * @returns {import("./realm.js").Realm} Unchanged when the hex holds nothing.
 */
export function editFeature(realm, g, hex, changes, options = {}) {
	const here = featureAt(realm, hex);
	const kind = FEATURE_KINDS.find((candidate) => here[candidate]);
	if (!kind) return realm;
	const { id: _id, hex: _hex, ...current } = here[kind];
	const merged = { ...current, ...changes, kind };
	if (changes.seer) merged.seer = { ...current.seer, ...changes.seer };
	// A die typed in for a Myth the Referee wrote makes it a Myth of the book's table.
	// One that isn't a die leaves the Myth as it was.
	if (kind === "myth" && !("own" in changes) && (isDie(changes.d6, 6) || isDie(changes.d12, 12))) merged.own = null;
	return placeFeature(realm, g, hex, merged, options);
}

/**
 * Put a Myth of the book, or one the Referee wrote, under one of the Realm's
 * numbers, in its hex. Its Omens start unmet: they belong to the Myth, not to the place.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{number: number, hex: {col: number, row: number}, d6?: number, d12?: number, own?: string}} myth
 * @returns {import("./realm.js").Realm}
 */
export const placeMyth = (realm, g, { number, hex, d6, d12, own }) => placeFeature(realm, g, hex, { kind: "myth", number, ...(own ? { own } : { d6, d12 }), omen: 0 });

/**
 * Have a Seer live at the Sanctum in a hex, in place of the one there. They
 * are placed whole, not merged as editFeature would, since a Seer the Referee
 * wrote has no roll and one of the book's has nothing else.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @param {{own: string}|{d6: number, d12: number}|null} seer
 * @returns {import("./realm.js").Realm} Unchanged when no Sanctum stands there, or no Seer is given.
 */
export function placeSeer(realm, g, hex, seer) {
	const { landmark } = featureAt(realm, hex);
	return seer && landmark?.type === "sanctum" ? placeFeature(realm, g, hex, { kind: "landmark", type: landmark.type, seer }) : realm;
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {string} edge An edge key.
 * @returns {"none"|"hidden"|"revealed"}
 */
export function barrierState(realm, edge) {
	const barrier = realm.barriers.find((candidate) => candidate.edge === edge);
	if (!barrier) return "none";
	return barrier.revealed ? "revealed" : "hidden";
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {object} g
 * @param {string} edge An edge key between two hexes of the Realm.
 * @param {"none"|"hidden"|"revealed"} state
 * @returns {import("./realm.js").Realm}
 */
export function setBarrier(realm, g, edge, state) {
	const hexes = parseEdgeKey(g, edge);
	if (!hexes || !hexes.every((hex) => inRealm(g, hex)) || !BARRIER_STATES.includes(state)) return realm;
	const next = copyRealm(realm);
	const index = next.barriers.findIndex((barrier) => barrier.edge === edge);
	if (state === "none") {
		if (index >= 0) next.barriers.splice(index, 1);
	} else if (index >= 0) {
		next.barriers[index].revealed = state === "revealed";
	} else {
		next.barriers.push({ id: null, edge, revealed: state === "revealed" });
	}
	return next;
}

/**
 * Show or hide a hex's Myth or Landmark.
 * @param {import("./realm.js").Realm} realm
 * @param {{col: number, row: number}} hex
 * @param {boolean} revealed
 * @returns {import("./realm.js").Realm}
 */
export function setRevealed(realm, hex, revealed) {
	const next = copyRealm(realm);
	for (const item of [...next.myths, ...next.landmarks]) {
		if (sameHex(item.hex, hex)) item.revealed = Boolean(revealed);
	}
	return next;
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {number} number The Myth's number.
 * @param {number} omen How many of its Omens have been seen, 0-6.
 * @returns {import("./realm.js").Realm}
 */
export function setOmen(realm, number, omen) {
	const next = copyRealm(realm);
	const myth = next.myths.find((candidate) => candidate.number === number);
	if (myth) myth.omen = Math.min(OMEN_COUNT, Math.max(0, Math.trunc(Number(omen) || 0)));
	return next;
}

/**
 * @param {import("./realm.js").Realm} realm
 * @param {object|null} picture The Realm's pictures as they should be, or null to draw the Realm in the system's own ink again.
 * @returns {import("./realm.js").Realm}
 */
function withPicture(realm, picture) {
	const next = copyRealm(realm);
	if (picture) next.picture = picture;
	else delete next.picture;
	return next;
}

/**
 * Give a Realm one of its pictures, or take it away.
 * @param {import("./realm.js").Realm} realm
 * @param {string} role One of MAP_ROLES.
 * @param {{src: string}|null} picture Null to take that one away.
 * @returns {import("./realm.js").Realm}
 */
export function setMapPicture(realm, role, picture) {
	if (!MAP_ROLES.includes(role)) return realm;
	const src = typeof picture?.src === "string" ? picture.src.trim() : "";
	// A picture changed is a picture to line up again, so only what the caller gives is kept.
	const map = src ? { ...picture, src } : null;
	return withPicture(realm, normaliseRealmPicture({ ...realm.picture, [role]: map }));
}

/**
 * Say where one of a Realm's pictures lies, once it has been lined up. A
 * measured picture keeps its shape: it may be moved and sized evenly, never
 * stretched, so its height follows its width. One never measured, which lay
 * over the whole map, takes the place it was lined up at as it is.
 * @param {import("./realm.js").Realm} realm
 * @param {string} role One of MAP_ROLES.
 * @param {{x: number, y: number, width: number, height: number}} rect
 * @returns {import("./realm.js").Realm}
 */
export function placeMapPicture(realm, role, rect) {
	const map = MAP_ROLES.includes(role) ? realm.picture?.[role] : null;
	if (!map || !rect) return realm;
	const place = map.width > 0 ? { ...rect, height: rect.width * (map.height / map.width) } : rect;
	return withPicture(realm, normaliseRealmPicture({ ...realm.picture, [role]: { ...map, ...place } }));
}

/**
 * A Realm about to have its hexes laid out another way (REALM_LAYOUTS). Each
 * hex keeps what it holds, since a hex is still the same column and row; but
 * which hexes meet changes, so a river is kept a stretch at a time where its
 * hexes still meet, a Barrier only where its two hexes still share an edge,
 * and a group of hexes drawn as one only where its hexes still lie as drawn.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g The new layout's geometry.
 * @returns {import("./realm.js").Realm} The Realm itself when all of it still holds together.
 */
export const relayRealm = mending(function relayRealm(realm, g) {
	const rivers = realm.rivers.flatMap((course) => {
		const stretches = [[]];
		for (const hex of course) {
			const stretch = stretches.at(-1);
			if (stretch.length && hexDistance(g, stretch.at(-1), hex) !== 1) stretches.push([hex]);
			else stretch.push(hex);
		}
		// A lone hex broken off a river is no river; one the GM had only begun is left as it was.
		return stretches.length > 1 ? stretches.filter((stretch) => stretch.length > 1) : stretches;
	});
	const barriers = realm.barriers.filter((barrier) => parseEdgeKey(g, barrier.edge));
	const broken = brokenPictures(g, realm).length > 0;
	const unchanged = barriers.length === realm.barriers.length
		&& rivers.length === realm.rivers.length
		&& rivers.every((course, index) => course.length === realm.rivers[index].length);
	if (unchanged && !broken) return realm;
	return {
		...copyRealm(realm),
		rivers: rivers.map((course) => course.map(({ col, row }) => ({ col, row }))),
		barriers: barriers.map((barrier) => ({ ...barrier }))
	};
});

/**
 * Whether laying a Realm's hexes out anew cut a river back or dropped a
 * Barrier, rather than only picking some of its pictures again.
 * @param {import("./realm.js").Realm} before
 * @param {import("./realm.js").Realm} after What relayRealm made of it.
 * @param {object} [options]
 * @param {boolean} [options.foundOnly] Count only the Barriers found, for a solo Referee from whom the rest are kept.
 * @returns {boolean}
 */
export function relayCutBack(before, after, { foundOnly = false } = {}) {
	const barriers = (realm) => (foundOnly ? realm.barriers.filter((barrier) => barrier.revealed) : realm.barriers).length;
	return barriers(after) !== barriers(before)
		|| after.rivers.length !== before.rivers.length
		|| after.rivers.some((course, index) => course.length !== before.rivers[index].length);
}
