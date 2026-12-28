import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { companyPace } from "../../module/rules/journey.js";
import { practiceFlags } from "../../module/rules/tutorial.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry();
const hex = (col, row) => ({ col, row });

/** The Realm, its Myth notes, the calendar, the weather, and the world's settings. */
let realm;
let notes;
let calendar;
let weather;
let settings;
/** Where a blind roll puts the Company, or null where it stays. */
let landing;
/** The move dire weather is holding back, and the hex keys it came into, as the Scene keeps them. */
let heldMove;
/** The arrival a blind roll's own move of the Token becomes, as the journey says. */
let driftOrder = null;
let heldKeys;

vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(async () => ({})),
	registerCardButtons: vi.fn(),
	t: (key) => key,
	warn: vi.fn()
}));
vi.mock("../../module/chat/hex-target.js", () => ({ hexTarget: (at) => at }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ ...calendar }) }));
/** The Company's own Token on the Realm, where it has one, and the hex it stands in. */
let companyToken = null;
let companyHex = null;
vi.mock("../../module/actions/company.js", () => ({
	companyTokenHex: () => companyHex,
	findCompanyToken: () => companyToken,
	setCompanyHex: vi.fn(),
	undoCompanyMove: vi.fn(async () => companyToken)
}));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: ({ col, row }) => `${col},${row}` }));
vi.mock("../../module/actions/journey.js", () => ({
	COMPANY_MOVED_HOOK: "moved",
	COMPANY_MOVES_FLAG: "companyMoves",
	COMPANY_MOVE_UNDONE_HOOK: "undone",
	arrivalToCome: vi.fn(async () => driftOrder),
	forgetMoveVisits: vi.fn(async () => true),
	heldBack: () => ({ move: heldMove, hexes: new Set(heldKeys), keys: solo ? new Set(heldKeys) : new Set() }),
	setHeldBack: vi.fn(async (_scene, hexes, { move = null } = {}) => {
		heldMove = hexes.length ? move : null;
		heldKeys = hexes.map(({ col, row }) => `${col},${row}`);
		return true;
	})
}));
// What else follows the Company into a hex, done once the Referee lets it on through dire weather.
vi.mock("../../module/actions/hex-lore.js", () => ({ rollFirstArrival: vi.fn(async () => []) }));
// What a Holding's Thread makes of an arrival, where a test says; otherwise as holding-threads.js works it out.
let threadNotes = null;
vi.mock("../../module/actions/holding-threads.js", async (importOriginal) => {
	const real = await importOriginal();
	return { ...real, forgetSeenAtHolding: vi.fn(async () => true), threadArrivalNotes: vi.fn(async (...args) => threadNotes ?? real.threadArrivalNotes(...args)) };
});
vi.mock("../../module/actions/homecoming.js", () => ({ welcomeHome: vi.fn(async () => []) }));
vi.mock("../../module/actions/sighted.js", () => ({ revealSighted: vi.fn(async () => []) }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineArrivals: vi.fn(async () => {}) }));
vi.mock("../../module/actions/night-travel.js", () => ({ settleBlindTravel: vi.fn(async () => landing) }));
vi.mock("../../module/actions/myth-notes.js", async () => {
	const { withoutResolved } = await import("../../module/rules/myth-notes.js");
	return { liveRealm: (_scene, from = realm) => withoutResolved(from, notes) };
});
vi.mock("../../module/actions/realm.js", () => ({ getRealm: () => ({ realm }), isRealmScene: (scene) => Boolean(scene?.realm), sceneGeometry: () => g }));
vi.mock("../../module/actions/referee-rolls.js", () => ({ rollRefereeTable: vi.fn(), weatherIn: () => weather }));
vi.mock("../../module/actions/steeds.js", () => ({ gallop: vi.fn() }));
// The Phase's end is time.js's to test: here only that it's asked, and what it answers.
vi.mock("../../module/actions/time.js", () => ({ advancePhase: vi.fn(async () => ({ phase: "afternoon" })) }));
vi.mock("../../module/actions/wilderness.js", () => ({ wildernessRoll: vi.fn() }));
// What solo play finds in the hexes reached is solo.js's to work out; here only which hexes it's asked about.
let solo = false;
vi.mock("../../module/actions/solo.js", async () => {
	const { soloRealm } = await import("../../module/rules/solo.js");
	return { isSolo: () => solo, revealMythsReached: vi.fn(async () => []), realmKnown: (realm) => (solo ? soloRealm(realm) : realm), secretsKeptOn: () => solo };
});

// What indulging a Passion does is recovery.js's to test; here only whose is.
vi.mock("../../module/actions/recovery.js", () => ({ indulgePassion: vi.fn(async () => true) }));

const { indulgePassion } = await import("../../module/actions/recovery.js");
const { noticeArrival, takeBackMove } = await import("../../module/actions/arrivals.js");
const { advancePhase } = await import("../../module/actions/time.js");
const { postCard, registerCardButtons } = await import("../../module/chat/cards.js");
const { setCompanyHex, undoCompanyMove } = await import("../../module/actions/company.js");
const { wildernessRoll } = await import("../../module/actions/wilderness.js");
const { revealMythsReached } = await import("../../module/actions/solo.js");
const { forgetMoveVisits, setHeldBack } = await import("../../module/actions/journey.js");
const { settleBlindTravel } = await import("../../module/actions/night-travel.js");
const { rollFirstArrival } = await import("../../module/actions/hex-lore.js");
const { forgetSeenAtHolding } = await import("../../module/actions/holding-threads.js");
const { welcomeHome } = await import("../../module/actions/homecoming.js");
const { revealSighted } = await import("../../module/actions/sighted.js");
const { timelineArrivals } = await import("../../module/actions/timeline-events.js");

/**
 * A Realm's Scene, keeping its flags as a Scene does. Made again from what it
 * keeps, it's the Scene after a reload, which remembers only its flags.
 * @param {string} id
 * @param {object} [flags]
 */
const realmScene = (id, flags = {}) => ({
	id,
	realm: true,
	flags,
	getFlag: (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined),
	setFlag: vi.fn(async (_scope, key, value) => {
		flags[key] = structuredClone(value);
	}),
	unsetFlag: vi.fn(async (_scope, key) => {
		delete flags[key];
	})
});

const scene = realmScene("realm");

/** What the card posted last says, and the buttons it carries. */
const lastCard = () => vi.mocked(postCard).mock.calls.at(-1)?.[2] ?? null;

beforeEach(() => {
	driftOrder = null;
	vi.mocked(postCard).mockClear();
	vi.mocked(forgetSeenAtHolding).mockClear();
	threadNotes = null;
	realm = emptyRealm(g, "wild");
	realm.myths = [{ id: "m1", hex: hex(8, 6), number: 1, d6: 1, d12: 1, omen: 2, revealed: false }];
	realm.holdings = [{ id: "h1", hex: hex(2, 2), style: "castle", seat: true, name: "" }];
	notes = { version: 1, myths: {} };
	calendar = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
	weather = null;
	settings = new Map();
	landing = null;
	companyToken = null;
	companyHex = null;
	heldMove = null;
	heldKeys = [];
	let moves = 0;
	globalThis.foundry = { utils: { randomID: () => `move${++moves}` } };
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
	globalThis.game = {
		user: { isGM: true },
		settings: { get: (_scope, key) => settings.get(key) ?? null, set: vi.fn(async (_scope, key, value) => settings.set(key, value)) }
	};
});

/** A Knight with a Passion and some SPI spent, who a player plays unless told otherwise. */
const passionate = (name, { now, trigger = "mythHex", owned = true }) => ({
	uuid: `Actor.${name}`,
	name,
	type: "knight",
	hasPlayerOwner: owned,
	system: { virtues: { spi: { value: now, max: 10 } } },
	items: { contents: [{ id: "passion", name: "Wonders", type: "passion", system: { trigger } }] }
});

describe("companyPace", () => {
	it("reads a Phase's hexes as a Trek, Gallop or Cruise (p18)", () => {
		expect([0, 1, 2, 3, 4].map(companyPace)).toEqual(["trek", "trek", "gallop", "cruise", "beyond"]);
	});
});

describe("noticeArrival", () => {
	it("offers the Phase's end after a single hex's Trek into the wilds, which takes the whole Phase (p18)", async () => {
		expect(await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) })).not.toBeNull();
		expect(lastCard().lines).toEqual(["arrival.travelled"]);
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["endPhase"]);
	});

	it("offers no Phase's end for a move that hasn't stopped in a new hex", async () => {
		expect(await noticeArrival(scene, { entered: [hex(5, 5)], ended: false, from: hex(5, 4) })).toBeNull();
	});

	it("offers a Myth's next Omen on entering its hex (p27), but not a resolved Myth's", async () => {
		await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["omen", "endPhase"]);

		notes = { version: 1, myths: { 1: { roll: "1-01", note: "", resolved: true } } };
		vi.mocked(postCard).mockClear();
		calendar.phase = "afternoon";
		await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["endPhase"]);
	});

	it("offers the SPI of a Knight whose Passion is to come into a Myth's hex, resolved or not (p92)", async () => {
		const lance = passionate("Lance", { now: 4 });
		game.actors = { contents: [lance, passionate("Full", { now: 10 }), passionate("Other", { now: 4, trigger: "" }), passionate("Stranger", { now: 4, owned: false })] };
		await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		expect(lastCard().actions.map(({ key, actor }) => [key, actor])).toEqual([["omen", undefined], ["passion", "Actor.Lance"], ["endPhase", undefined]]);
		expect(lastCard().lines).toContain("arrival.passion");

		// A resolved Myth has no Omen to show, but its Hex is still a Myth's.
		notes = { version: 1, myths: { 1: { roll: "1-01", note: "", resolved: true } } };
		calendar.phase = "afternoon";
		await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["passion", "endPhase"]);

		// Any other hex offers nothing.
		calendar.phase = "night";
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		expect(lastCard().actions.map(({ key }) => key)).not.toContain("passion");
	});

	it("tells a Referee playing alone of a Myth's hex only once it's found", async () => {
		solo = true;
		try {
			weather = "dire";
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			expect(lastCard().actions.map(({ key }) => key)).toEqual(["stay", "onward"]);
			realm.myths[0].revealed = true;
			calendar.phase = "afternoon";
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			expect(lastCard().actions.map(({ key }) => key)).toEqual(["stay", "onward", "omen"]);
		} finally {
			solo = false;
		}
	});

	it("calls a second hex in a Phase a Gallop, once, and a fresh Phase a Trek again", async () => {
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		await noticeArrival(scene, { entered: [hex(5, 6)], ended: true, from: hex(5, 5) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["gallop", "endPhase"]);
		await noticeArrival(scene, { entered: [hex(5, 7)], ended: true, from: hex(5, 6) });
		expect(lastCard().lines).toEqual(["arrival.travelled", "arrival.cruise"]);

		vi.mocked(postCard).mockClear();
		calendar.phase = "afternoon";
		await noticeArrival(scene, { entered: [hex(5, 8)], ended: true, from: hex(5, 7) });
		expect(lastCard().lines).toEqual(["arrival.travelled"]);
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["endPhase"]);
	});

	it("counts the practice Company's pace on its own Scene, and leaves the campaign's as it was", async () => {
		const practice = realmScene("practice", practiceFlags("realm")[SYSTEM_ID]);
		practice.flags = { [SYSTEM_ID]: practice.flags };
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		const campaign = structuredClone(settings.get("companyPace"));
		await noticeArrival(practice, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) }, { movements: ["m1"] });
		// A first hex there is a Trek, whatever the campaign's Company has travelled.
		expect(lastCard().lines).toEqual(["arrival.travelled"]);
		expect(practice.getFlag(SYSTEM_ID, "companyPace")).toMatchObject({ count: 1 });
		await vi.waitFor(() => expect(practice.getFlag(SYSTEM_ID, "companyMoves")).toHaveLength(1));
		await takeBackMove(practice, hex(5, 4), "m1");
		expect(practice.getFlag(SYSTEM_ID, "companyPace")).toMatchObject({ count: 0 });
		expect(settings.get("companyPace")).toEqual(campaign);
	});

	it("gauges a Holding's mood on arriving (p18)", async () => {
		await noticeArrival(scene, { entered: [hex(2, 2)], ended: true, from: hex(2, 3) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["mood", "endPhase"]);
	});

	it("offers the Progress Roll at a Holding whose Thread the Company saw begin, after a long time away", async () => {
		settings.set("holdingThreads", true);
		const court = realmScene("court", { holdingThreads: { version: 1, holdings: { h1: { name: "A Cold Hearth", omens: ["One", "Two"], met: 1, seen: { ...calendar } } } } });
		court.update = vi.fn(async () => {});
		// Back within a few days: only its mood.
		calendar.day = 3;
		await noticeArrival(court, { entered: [hex(2, 2)], ended: true, from: hex(2, 3) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["mood", "endPhase"]);
		calendar.day = 9;
		await noticeArrival(court, { entered: [hex(2, 2)], ended: true, from: hex(2, 3) });
		expect(lastCard().lines).toEqual(["arrival.travelled", "arrival.holding", "holdingThreads.arrival.away"]);
		expect(lastCard().actions.map(({ key, hex: at }) => [key, at])).toEqual([["mood", "2,2"], ["progress", "2,2"], ["endPhase", undefined]]);
		// Each arrival notes the Company as there, so its days away are counted from when it last was.
		expect(court.update).toHaveBeenCalledTimes(2);
	});

	it("keeps the Company in its hex in dire weather, with no mood for a Holding it may not have reached", async () => {
		weather = "dire";
		await noticeArrival(scene, { entered: [hex(2, 2)], ended: true, from: hex(2, 3) });
		expect(lastCard().actions).toEqual([expect.objectContaining({ key: "stay", hex: "2,3" })]);
	});


	it("leaves a move the Company didn't choose alone", async () => {
		weather = "dire";
		expect(await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5), chosen: false })).toBeNull();
		expect(postCard).not.toHaveBeenCalled();
	});
});

describe("a move followed", () => {
	/** The Company moved hook, as registerArrivals hangs it. */
	let follow;

	beforeEach(async () => {
		const hooks = new Map();
		globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn) };
		game.settings.register = vi.fn();
		const { registerArrivals } = await import("../../module/actions/arrivals.js");
		registerArrivals();
		follow = hooks.get("moved");
	});

	it("tells of the hex a blind roll drifted the Company into, not the one it made for (p18)", async () => {
		landing = hex(2, 2);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(lastCard().target).toEqual(hex(2, 2));
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["mood", "endPhase"]);
	});

	it("forgets the visit to the hex a blind roll kept the Company out of (p18)", async () => {
		landing = hex(2, 2);
		vi.mocked(forgetMoveVisits).mockClear();
		follow(scene, { entered: [hex(8, 5), hex(8, 6)], ended: true, from: hex(8, 4), orders: Promise.resolve({ "8,5": 3, "8,6": 4 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		// Only the last hex was missed: the one before it was passed through on the way.
		expect(forgetMoveVisits).toHaveBeenCalledExactlyOnceWith(scene, [hex(8, 6)], { "8,5": 3, "8,6": 4 });

		// A roll that leaves the Company where it made for forgets nothing.
		landing = null;
		vi.mocked(forgetMoveVisits).mockClear();
		vi.mocked(postCard).mockClear();
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5), orders: Promise.resolve({ "8,6": 5 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(forgetMoveVisits).not.toHaveBeenCalled();
	});

	/**
	 * Press one of the last arrival card's buttons.
	 * @param {string} key
	 * @param {string} [at] The hex it carries.
	 * @param {object} [on] The Scene it speaks of.
	 * @param {string} [actor] Whose button it is.
	 */
	const press = (key, at, on = scene, actor = undefined) => {
		const { handler } = vi.mocked(registerCardButtons).mock.calls.at(-1)[0];
		const [, , , { flags }] = vi.mocked(postCard).mock.calls.at(-1);
		game.scenes = { get: () => on };
		return handler({ dataset: { arrival: key, arrivalHex: at, arrivalActor: actor } }, { flags });
	};

	it("takes a move dire weather sent back off the Phase's pace, so the next hex is no Gallop (p18)", async () => {
		weather = "dire";
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		await press("stay", "5,4");
		expect(setCompanyHex).toHaveBeenCalledWith(scene, hex(5, 4), { forced: true, returned: true });
		expect(settings.get("companyPace").count).toBe(0);
		// Never come into, so not kept as been to.
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(5, 5)], null);

		weather = null;
		vi.mocked(postCard).mockClear();
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		expect(lastCard().actions.map(({ key }) => key)).toEqual(["endPhase"]);
	});

	it("does nothing for a hex past the map's edge, as land a put-back took away leaves it", async () => {
		weather = "dire";
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		const moves = vi.mocked(setCompanyHex).mock.calls.length;
		expect(await press("stay", "14,5")).toBe(false);
		expect(setCompanyHex).toHaveBeenCalledTimes(moves);
		weather = null;
	});

	it("indulges the Passion of the Knight whose button is pressed (p92)", async () => {
		const lance = passionate("Lance", { now: 4 });
		game.actors = { contents: [lance] };
		globalThis.fromUuidSync = (uuid) => (uuid === lance.uuid ? lance : null);
		try {
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			expect(await press("passion", undefined, scene, lance.uuid)).toBe(true);
			expect(indulgePassion).toHaveBeenCalledWith(lance, lance.items.contents[0]);
			indulgePassion.mockClear();
			expect(await press("passion", undefined, scene, "Actor.gone")).toBe(false);
			expect(indulgePassion).not.toHaveBeenCalled();
		} finally {
			delete globalThis.fromUuidSync;
		}
	});

	it("ends the Phase the Company travelled in, asked as spent travelling (p18)", async () => {
		vi.mocked(advancePhase).mockClear();
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		expect(await press("endPhase")).toBe(true);
		expect(advancePhase).toHaveBeenCalledWith({ scene, mode: "travel" });

		// Closed without ending it, the button stays to press again.
		vi.mocked(advancePhase).mockResolvedValueOnce(null);
		expect(await press("endPhase")).toBe(false);
	});

	it("ends nothing from a card whose Phase is over already", async () => {
		vi.mocked(advancePhase).mockClear();
		await noticeArrival(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		calendar.phase = "afternoon";
		expect(await press("endPhase")).toBe(true);
		expect(advancePhase).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenCalledWith("arrival.phaseGone");
	});

	it("takes a move back with Undo: its visits and its hexes of the Phase's pace are forgotten", async () => {
		const scene = realmScene("undo1");
		follow(scene, { entered: [hex(5, 5), hex(5, 6)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 4, "5,6": 5 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(settings.get("companyPace").count).toBe(2);
		vi.mocked(forgetMoveVisits).mockClear();

		// Put back anywhere but where it set off, it isn't this move that was taken back.
		expect(await takeBackMove(scene, hex(5, 5))).toBe(false);
		expect(await takeBackMove(scene, hex(5, 4))).toBe(true);
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(5, 5), hex(5, 6)], { "5,5": 4, "5,6": 5 });
		expect(settings.get("companyPace").count).toBe(0);
		// Taken back once only.
		expect(await takeBackMove(scene, hex(5, 4))).toBe(false);
	});

	it("has Undo forget the Company was at a Holding with a Thread, at once or let on through dire weather", async () => {
		const noted = { id: "h1", seen: null, met: 1, when: { ...calendar } };
		threadNotes = { lines: [], actions: [], noted };
		const reached = realmScene("undoThread1");
		follow(reached, { entered: [hex(2, 2)], ended: true, from: hex(2, 3), orders: Promise.resolve({ "2,2": 1 }) });
		await vi.waitFor(() => expect(reached.flags.companyMoves).toHaveLength(1), { interval: 1 });
		expect(await takeBackMove(reached, hex(2, 3))).toBe(true);
		expect(forgetSeenAtHolding).toHaveBeenCalledExactlyOnceWith(reached, noted);

		vi.mocked(forgetSeenAtHolding).mockClear();
		solo = true;
		try {
			weather = "dire";
			const held = realmScene("undoThread2");
			follow(held, { entered: [hex(2, 2)], ended: true, from: hex(2, 3), orders: Promise.resolve({ "2,2": 1 }) });
			await vi.waitFor(() => expect(held.flags.companyMoves).toHaveLength(1), { interval: 1 });
			// Not there yet, so there's nothing of it to forget until it's let on.
			expect(held.flags.companyMoves[0].thread).toBeNull();
			await vi.waitFor(() => expect(lastCard().actions.map(({ key }) => key)).toContain("onward"), { interval: 1 });
			await press("onward", undefined, held);
			expect(held.flags.companyMoves[0]).toMatchObject({ thread: noted, paced: 1 });
			expect(await takeBackMove(held, hex(2, 3))).toBe(true);
			expect(forgetSeenAtHolding).toHaveBeenCalledExactlyOnceWith(held, noted);
		} finally {
			solo = false;
		}
	});

	it("offers to take the move back on its card, where the Company's own Token made it", async () => {
		const moved = { entered: [hex(5, 5)], ended: true, from: hex(5, 4) };
		const offered = () => lastCard().actions.map(({ key }) => key);
		// Knights who each moved a Token of their own take theirs back with Undo.
		await noticeArrival(scene, moved, { movements: ["tokMove"] });
		expect(offered()).not.toContain("takeBack");
		companyToken = { id: "company" };
		await noticeArrival(scene, moved, { movements: ["tokMove"] });
		// Last, after what the move calls for.
		expect(offered().slice(-2)).toEqual(["endPhase", "takeBack"]);
		expect(vi.mocked(postCard).mock.calls.at(-1)[3].flags[SYSTEM_ID].arrived.movements).toEqual(["tokMove"]);
		// A move nobody's Token is known to have made has nothing to name for Undo.
		await noticeArrival(scene, moved);
		expect(offered()).not.toContain("takeBack");
	});

	it("takes the move back from its card as Undo does, putting the Token back where it set off", async () => {
		const scene = realmScene("undo6");
		companyToken = { id: "company" };
		companyHex = hex(5, 5);
		vi.mocked(undoCompanyMove).mockClear();
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		// Pressed as soon as the card is posted, it waits for the move to be kept. The card goes with the move, so no press is kept.
		expect(await press("takeBack", undefined, scene)).toBe(false);
		expect(undoCompanyMove).toHaveBeenCalledWith(scene, hex(5, 4), "tokMove1");
		expect(ui.notifications.info).toHaveBeenCalledWith("arrival.tookBack");
	});

	it("forgets the move itself where the Token already stands where it set off, as no move puts it back", async () => {
		const scene = realmScene("undo7");
		companyToken = { id: "company" };
		companyHex = hex(5, 4);
		vi.mocked(undoCompanyMove).mockClear();
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();
		await press("takeBack", undefined, scene);
		expect(undoCompanyMove).not.toHaveBeenCalled();
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(5, 5)], { "5,5": 1 });
		expect(scene.flags.companyMoves).toBeUndefined();
	});

	it("takes back only the Company's last move from a card, and none once it's taken back or the Token is gone", async () => {
		const scene = realmScene("undo8");
		companyToken = { id: "company" };
		companyHex = hex(5, 6);
		vi.mocked(undoCompanyMove).mockClear();
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["first"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		const earlier = vi.mocked(postCard).mock.calls.at(-1)[3].flags;
		follow(scene, { entered: [hex(5, 6)], ended: true, from: hex(5, 5), orders: Promise.resolve({ "5,6": 2 }), movements: ["second"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(2), { interval: 1 });
		const { handler } = vi.mocked(registerCardButtons).mock.calls.at(-1)[0];
		game.scenes = { get: () => scene };

		// The earlier move's card: the Company has moved since.
		expect(await handler({ dataset: { arrival: "takeBack" } }, { flags: earlier })).toBe(false);
		expect(undoCompanyMove).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenLastCalledWith("arrival.cantTakeBack");

		// The last move's, with no Company Token left to put back.
		companyToken = null;
		await press("takeBack", undefined, scene);
		expect(undoCompanyMove).not.toHaveBeenCalled();

		// Taken back with Undo meanwhile, its card has nothing left to take.
		companyToken = { id: "company" };
		expect(await takeBackMove(scene, hex(5, 5), "second")).toBe(true);
		await press("takeBack", undefined, scene);
		expect(undoCompanyMove).not.toHaveBeenCalled();
	});

	it("takes nothing back once the Company has moved on without choosing to, as past a Barrier, which isn't kept", async () => {
		const scene = realmScene("undo10");
		companyToken = { id: "company" };
		companyHex = hex(5, 5);
		vi.mocked(undoCompanyMove).mockClear();
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		follow(scene, { entered: [hex(9, 9)], ended: true, from: hex(5, 5), chosen: false, movements: ["tokMove2"] });
		companyHex = hex(9, 9);
		expect(await press("takeBack", undefined, scene)).toBe(false);
		expect(undoCompanyMove).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenLastCalledWith("arrival.cantTakeBack");
	});

	it("takes back a move a blind roll drifted, from the hex it drifted into", async () => {
		const scene = realmScene("undo11");
		companyToken = { id: "company" };
		landing = hex(2, 2);
		companyHex = hex(2, 2);
		vi.mocked(undoCompanyMove).mockClear();
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5), orders: Promise.resolve({ "8,6": 1 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		await press("takeBack", undefined, scene);
		expect(undoCompanyMove).toHaveBeenCalledWith(scene, hex(8, 5), "tokMove1");
	});

	it("forgets the hex a drift ended in with the move, by the arrival the drift made", async () => {
		const scene = realmScene("undo12");
		landing = hex(2, 2);
		// The Company went on elsewhere, arrival 6, while the Referee was asked about the dark.
		driftOrder = 7;
		follow(scene, { entered: [hex(8, 5), hex(8, 6)], ended: true, from: hex(8, 4), orders: Promise.resolve({ "8,5": 4, "8,6": 5 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();
		expect(await takeBackMove(scene, hex(8, 4), "tokMove1")).toBe(true);
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(8, 5), hex(8, 6)], { "8,5": 4, "8,6": 5 });
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(2, 2)], { "2,2": 7 });
	});

	it("forgets no visit for a drift that made none, as where the Token stood there already", async () => {
		const scene = realmScene("undo14");
		landing = hex(2, 2);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5), orders: Promise.resolve({ "8,6": 5 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();
		expect(await takeBackMove(scene, hex(8, 5), "tokMove1")).toBe(true);
		expect(forgetMoveVisits).toHaveBeenCalledExactlyOnceWith(scene, [hex(8, 6)], { "8,6": 5 });
	});

	it("forgets the hex a drift ended in as Stay keeps the Company from it", async () => {
		const scene = realmScene("undo13");
		weather = "dire";
		landing = hex(8, 6);
		driftOrder = 4;
		follow(scene, { entered: [hex(9, 5)], ended: true, from: hex(8, 5), orders: Promise.resolve({ "9,5": 3 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();
		await press("stay", "8,5", scene);
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(8, 6)], { "8,6": 4 });
	});

	it("takes a move's arrival card away with the move, and no other's", async () => {
		const scene = realmScene("undo9");
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(scene.setFlag).toHaveBeenCalled(), { interval: 1 });
		const card = (id, arrival, movements) => ({ id, flags: { [SYSTEM_ID]: { arrival, arrived: { movements } } } });
		game.messages = [card("mine", "undo9", ["tokMove1"]), card("later", "undo9", ["tokMove2"]), card("elsewhere", "other", ["tokMove1"]), { id: "plain", flags: {} }];
		const deleteDocuments = vi.fn(async () => []);
		globalThis.ChatMessage = { implementation: { deleteDocuments } };
		expect(await takeBackMove(scene, hex(5, 4), "tokMove1")).toBe(true);
		expect(deleteDocuments).toHaveBeenCalledWith(["mine"]);
	});

	it("takes moves back with Undo the last first", async () => {
		const scene = realmScene("undo2");
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		follow(scene, { entered: [hex(5, 6)], ended: true, from: hex(5, 5), orders: Promise.resolve({ "5,6": 2 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(2), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();
		expect(await takeBackMove(scene, hex(5, 5))).toBe(true);
		expect(forgetMoveVisits).toHaveBeenLastCalledWith(scene, [hex(5, 6)], { "5,6": 2 });
		expect(await takeBackMove(scene, hex(5, 4))).toBe(true);
		expect(forgetMoveVisits).toHaveBeenLastCalledWith(scene, [hex(5, 5)], { "5,5": 1 });
	});

	it("keeps the moves for Undo on the Scene, so a reload or another Referee can still take one back", async () => {
		const scene = realmScene("undo4");
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 7 }), movements: ["tokMove1"] });
		await vi.waitFor(() => expect(scene.setFlag).toHaveBeenCalled(), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();

		// Nothing but the Scene's flags is left of the move after a reload.
		const reloaded = realmScene("undo4", structuredClone(scene.flags));
		expect(await takeBackMove(reloaded, hex(5, 4), "tokMove1")).toBe(true);
		expect(forgetMoveVisits).toHaveBeenCalledWith(reloaded, [hex(5, 5)], { "5,5": 7 });
		expect(settings.get("companyPace").count).toBe(0);
		expect(reloaded.flags.companyMoves).toBeUndefined();
	});

	it("takes back the move an Undo names, though another set off from the same hex since", async () => {
		const scene = realmScene("undo5");
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 1 }), movements: ["first"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(1), { interval: 1 });
		calendar.phase = "afternoon";
		follow(scene, { entered: [hex(5, 3)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,3": 2 }), movements: ["second"] });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(2), { interval: 1 });
		vi.mocked(forgetMoveVisits).mockClear();

		// Another Knight's Undo of the same move, or one of a move never kept, takes back nothing.
		expect(await takeBackMove(scene, hex(5, 4), "unkept")).toBe(false);
		expect(await takeBackMove(scene, hex(5, 4), "first")).toBe(true);
		expect(forgetMoveVisits).toHaveBeenLastCalledWith(scene, [hex(5, 5)], { "5,5": 1 });
		expect(await takeBackMove(scene, hex(5, 4), "first")).toBe(false);
		expect(await takeBackMove(scene, hex(5, 4), "second")).toBe(true);
		expect(forgetMoveVisits).toHaveBeenLastCalledWith(scene, [hex(5, 3)], { "5,3": 2 });
	});

	it("has Undo settle a move dire weather was holding back, and leaves one Stay sent back to Stay", async () => {
		const scene = realmScene("undo3");
		weather = "dire";
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 3 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(heldMove).toBe("move1");
		expect(await takeBackMove(scene, hex(5, 4))).toBe(true);
		expect(heldMove).toBeNull();

		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 6 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalledTimes(2), { interval: 1 });
		await press("stay", "5,4", scene);
		vi.mocked(forgetMoveVisits).mockClear();
		expect(await takeBackMove(scene, hex(5, 4))).toBe(false);
		expect(forgetMoveVisits).not.toHaveBeenCalled();
	});

	it("keeps an Omen shown on entering for the Phase the Company came in, though pressed later (p27)", async () => {
		vi.mocked(wildernessRoll).mockResolvedValueOnce({});
		await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		calendar.phase = "afternoon";
		await press("omen", "8,6");
		expect(wildernessRoll).toHaveBeenLastCalledWith({ scene, hex: hex(8, 6), enteredAt: expect.objectContaining({ phase: "morning" }) });
	});

	it("finds a Myth only in the hexes the Company really came into, after a blind roll or dire weather (p18)", async () => {
		vi.mocked(revealMythsReached).mockClear();
		landing = hex(2, 2);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(revealMythsReached).toHaveBeenCalled(), { interval: 1 });
		expect(revealMythsReached).toHaveBeenLastCalledWith(scene, [hex(8, 5), hex(2, 2)]);

		// Dire weather may hold a chosen move back, so only the hex set off from is found.
		vi.mocked(revealMythsReached).mockClear();
		landing = null;
		weather = "dire";
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(revealMythsReached).toHaveBeenCalled(), { interval: 1 });
		expect(revealMythsReached).toHaveBeenLastCalledWith(scene, [hex(8, 5)]);

		// A drift the Company didn't choose has no Stay to press: it is where it drifted. Put there, as by
		// Stay or a blind roll sending it back, it was never in the hex it was put back from.
		vi.mocked(revealMythsReached).mockClear();
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5), chosen: false });
		await vi.waitFor(() => expect(revealMythsReached).toHaveBeenCalled(), { interval: 1 });
		expect(revealMythsReached).toHaveBeenLastCalledWith(scene, [hex(8, 6)]);
	});

	it("finds what was seen from afar only once a blind roll has settled where the Company went (p18, p197)", async () => {
		vi.mocked(revealSighted).mockClear();
		// Circled back to where it set off: the hex it made for, seen from afar, keeps its secret.
		landing = hex(8, 5);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(revealSighted).toHaveBeenCalled(), { interval: 1 });
		expect(revealSighted).toHaveBeenCalledOnce();
		expect(revealSighted).toHaveBeenLastCalledWith(scene, [hex(8, 5)]);

		// Drifted elsewhere, it finds what's where it drifted to, never in the hex it made for.
		vi.mocked(revealSighted).mockClear();
		landing = hex(2, 2);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(revealSighted).toHaveBeenCalled(), { interval: 1 });
		expect(revealSighted).toHaveBeenLastCalledWith(scene, [hex(8, 5), hex(2, 2)]);
		expect(vi.mocked(revealSighted).mock.calls.flat(2)).not.toContainEqual(hex(8, 6));
	});

	it("puts a Myth's hex found on arriving on the Timeline, as the Company's journey couldn't yet", async () => {
		vi.mocked(timelineArrivals).mockClear();
		vi.mocked(revealMythsReached).mockImplementationOnce(async () => [realm.myths[0]]);
		vi.mocked(revealSighted).mockImplementationOnce(async () => [hex(8, 6)]);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(timelineArrivals).toHaveBeenCalled(), { interval: 1 });
		// The Myth's hex and the hex seen from afar are one hex, so one row.
		expect(timelineArrivals).toHaveBeenCalledWith(scene, [hex(8, 6)]);

		// Nothing found, nothing more to write.
		vi.mocked(timelineArrivals).mockClear();
		vi.mocked(postCard).mockClear();
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(timelineArrivals).not.toHaveBeenCalled();
	});

	it("finds the hexes dire weather held the Company back from once the Referee lets it go on", async () => {
		solo = true;
		try {
			weather = "dire";
			heldMove = "move9";
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) }, { move: "move9" });
			vi.mocked(revealMythsReached).mockClear();
			// Found as it's let on, its Myth's Omen is offered on a card of its own.
			vi.mocked(revealMythsReached).mockImplementationOnce(async () => {
				realm.myths[0].revealed = true;
				return [realm.myths[0]];
			});
			await press("onward");
			expect(setHeldBack).toHaveBeenLastCalledWith(scene, []);
			expect(revealMythsReached).toHaveBeenCalledWith(scene, [hex(8, 6)]);
			// And all else held back from it: what was seen there from afar, its land rolled, a ruler home.
			expect(revealSighted).toHaveBeenCalledWith(scene, [hex(8, 6)]);
			expect(rollFirstArrival).toHaveBeenCalledWith({ scene, hex: hex(8, 6) });
			expect(welcomeHome).toHaveBeenCalledWith(scene, [hex(8, 6)]);
			expect(lastCard().actions).toEqual([expect.objectContaining({ key: "omen", hex: "8,6" })]);
		} finally {
			solo = false;
		}
	});

	it("gauges the mood of a Holding dire weather let the Company on into, played alone", async () => {
		solo = true;
		try {
			weather = "dire";
			await noticeArrival(scene, { entered: [hex(2, 2)], ended: true, from: hex(2, 3) }, { movements: ["tokMove1"] });
			expect(lastCard().actions.map(({ key }) => key)).toEqual(["stay", "onward"]);
			await press("onward");
			expect(lastCard().actions.map(({ key }) => key)).toEqual(["mood"]);
			// The same move's card, so it goes with the first when the move is taken back.
			expect(vi.mocked(postCard).mock.calls.at(-1)[3].flags[SYSTEM_ID].arrived.movements).toEqual(["tokMove1"]);
		} finally {
			solo = false;
		}
	});

	it("keeps the move dire weather may hold the Company back on, under its own id, till another move", async () => {
		weather = "dire";
		landing = null;
		vi.mocked(setHeldBack).mockClear();
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		// Played together, kept for its card's sake, with nothing kept from being found.
		expect(setHeldBack).toHaveBeenLastCalledWith(scene, [hex(8, 6)], { move: "move1", kept: false });

		solo = true;
		try {
			vi.mocked(postCard).mockClear();
			follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
			// Under the move's own id, which its card keeps.
			expect(setHeldBack).toHaveBeenLastCalledWith(scene, [hex(8, 6)], { move: "move2", kept: true });
			expect(vi.mocked(postCard).mock.calls.at(-1)[3].flags[SYSTEM_ID].arrived).toMatchObject({ held: [hex(8, 6)], move: "move2" });

			weather = null;
			vi.mocked(setHeldBack).mockClear();
			follow(scene, { entered: [hex(8, 7)], ended: true, from: hex(8, 6) });
			await vi.waitFor(() => expect(setHeldBack).toHaveBeenCalled(), { interval: 1 });
			expect(setHeldBack).toHaveBeenLastCalledWith(scene, [], { move: null, kept: true });
		} finally {
			solo = false;
		}
	});

	it("keeps the hexes held back from before travelling blind asks anything", async () => {
		solo = true;
		try {
			weather = "dire";
			let keptWhileAsked = null;
			vi.mocked(settleBlindTravel).mockImplementationOnce(async () => {
				keptWhileAsked = heldKeys;
				return null;
			});
			follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
			expect(keptWhileAsked).toEqual(["8,6"]);
		} finally {
			solo = false;
		}
	});

	it("leaves the hexes held back from held as a blind drift on that move puts the Company in them", async () => {
		solo = true;
		try {
			weather = "dire";
			follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
			vi.mocked(setHeldBack).mockClear();
			vi.mocked(revealMythsReached).mockClear();
			follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(7, 6), chosen: false });
			await vi.waitFor(() => expect(revealMythsReached).toHaveBeenCalled(), { interval: 1 });
			// Still held back, so its Myth isn't found, and Stay or Onward still answers it.
			expect(revealMythsReached).toHaveBeenLastCalledWith(scene, []);
			expect(setHeldBack).not.toHaveBeenCalled();
			expect(heldMove).toBe("move1");

			// Put somewhere else by the Referee, it's settled.
			follow(scene, { entered: [hex(2, 2)], ended: true, from: hex(8, 6), chosen: false });
			await vi.waitFor(() => expect(setHeldBack).toHaveBeenCalledWith(scene, []), { interval: 1 });
			expect(heldMove).toBeNull();
		} finally {
			solo = false;
		}
	});

	it("does nothing on an old Stay once the Company has moved since, played together too", async () => {
		weather = "dire";
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		weather = null;
		follow(scene, { entered: [hex(5, 6)], ended: true, from: hex(5, 5) });
		await vi.waitFor(() => expect(heldMove).toBeNull(), { interval: 1 });
		vi.mocked(setCompanyHex).mockClear();
		vi.mocked(forgetMoveVisits).mockClear();
		expect(await press("stay", "5,4")).toBe(true);
		expect(setCompanyHex).not.toHaveBeenCalled();
		expect(forgetMoveVisits).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenCalledWith("arrival.movedOn");
	});

	it("keeps on the card the arrivals the held move made, so Stay forgets those and no later one", async () => {
		weather = "dire";
		follow(scene, { entered: [hex(5, 5)], ended: true, from: hex(5, 4), orders: Promise.resolve({ "5,5": 7, "9,9": 3 }) });
		await vi.waitFor(() => expect(postCard).toHaveBeenCalled(), { interval: 1 });
		expect(vi.mocked(postCard).mock.calls.at(-1)[3].flags[SYSTEM_ID].arrived.orders).toEqual({ "5,5": 7 });
		vi.mocked(forgetMoveVisits).mockClear();
		await press("stay", "5,4");
		expect(forgetMoveVisits).toHaveBeenCalledWith(scene, [hex(5, 5)], { "5,5": 7 });
	});

	it("makes Stay and Onward one choice, so pressing either takes both off", async () => {
		solo = true;
		try {
			weather = "dire";
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
			const held = lastCard().actions.filter((action) => ["stay", "onward"].includes(action.key));
			expect(held.map((action) => action.group)).toEqual(["held", "held"]);
		} finally {
			solo = false;
		}
	});

	it("does nothing on an old card once the Company has moved since, played alone", async () => {
		solo = true;
		try {
			weather = "dire";
			await noticeArrival(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) }, { move: "old" });
			heldMove = "newer";
			vi.mocked(setCompanyHex).mockClear();
			vi.mocked(setHeldBack).mockClear();
			vi.mocked(revealMythsReached).mockClear();
			// Done with, so the buttons go, but nothing is moved, forgotten, found or settled.
			expect(await press("stay", "8,5")).toBe(true);
			expect(await press("onward")).toBe(true);
			expect(setCompanyHex).not.toHaveBeenCalled();
			expect(revealMythsReached).not.toHaveBeenCalled();
			expect(setHeldBack).not.toHaveBeenCalled();
			expect(heldMove).toBe("newer");
			expect(ui.notifications.info).toHaveBeenCalledWith("arrival.movedOn");
		} finally {
			solo = false;
		}
	});

	it("tells nothing where a blind roll sent the Company back where it set off", async () => {
		landing = hex(8, 5);
		follow(scene, { entered: [hex(8, 6)], ended: true, from: hex(8, 5) });
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(postCard).not.toHaveBeenCalled();
	});
});
