import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * Every player may look at a Knight of the Company's, at whoever rides with
 * them, and at their Domain and its Warbands: asked for by the user on
 * 2026-12-28, when only a Knight's own player and the Referee could open their sheet.
 */

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/knights.js", () => ({
	inCompany: (actor) => Boolean(actor.rides),
	playersOf: () => [],
	worldKnights: (keep = () => true) => game.actors.filter((actor) => ["knight", "npcKnight"].includes(actor.type) && keep(actor))
}));

const { KNIGHTS_SEEN_STEP, kindSight, registerKnightsSeen, retinueSight, seenByTable, showExistingKnights, showJoined } = await import("../../module/actions/knights-seen.js");

const getProperty = (object, path) => (path in object ? object[path] : path.split(".").reduce((value, key) => value?.[key], object));

/**
 * An actor as far as this looks at one.
 * @param {string} id
 * @param {object} [details]
 * @returns {object}
 */
function actor(id, { type = "npc", level, system = {}, follows, mustered, ...rest } = {}) {
	const flags = { [SYSTEM_ID]: { ...(follows ? { companionOf: follows } : {}), ...(mustered ? { musteredBy: mustered } : {}) } };
	return {
		id,
		uuid: `Actor.${id}`,
		documentName: "Actor",
		type,
		ownership: level === undefined ? {} : { default: level },
		system,
		flags,
		getFlag: (scope, key) => flags[scope]?.[key],
		updateSource: vi.fn(),
		...rest
	};
}

/** Put actors in the world, found by uuid as Foundry finds them. */
function world(...actors) {
	game.actors = actors;
	globalThis.fromUuidSync = (uuid) => actors.find((one) => one.uuid === uuid) ?? null;
}

let hooks;
beforeEach(() => {
	hooks = {};
	globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 } };
	globalThis.foundry = { utils: { getProperty } };
	globalThis.game = { actors: [] };
	globalThis.Actor = { implementation: { updateDocuments: vi.fn(async () => []) } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	registerKnightsSeen();
});

afterEach(() => {
	for (const name of ["Hooks", "CONST", "foundry", "game", "Actor", "ui", "fromUuidSync"]) delete globalThis[name];
});

/** What a preCreateActor wrote to the actor being made, if anything. */
const written = (made) => made.updateSource.mock.calls[0]?.[0];

describe("a new Knight", () => {
	it("is made for every player to look at, whoever makes them, a Squire too", () => {
		const knight = actor("k", { type: "knight" });
		const squire = actor("s", { type: "knight", system: { isSquire: true } });
		hooks.preCreateActor(knight, { name: "Sir Tal", type: "knight" }, {});
		hooks.preCreateActor(squire, { name: "Ned", type: "knight", ownership: { alys: 3 } }, {});
		expect(written(knight)).toEqual({ "ownership.default": 2 });
		expect(written(squire)).toEqual({ "ownership.default": 2 });
		expect(seenByTable()).toEqual({ default: 2 });
	});

	it("keeps what its create data says everybody has: a copy is seen as its source, a Squire as the Knight they're made for", () => {
		const copy = actor("k", { type: "knight" });
		const squire = actor("s", { type: "knight", system: { isSquire: true } });
		hooks.preCreateActor(copy, { type: "knight", ownership: { default: 0, alys: 3 } }, {});
		hooks.preCreateActor(squire, { type: "knight", "ownership.default": 0 }, {});
		expect(copy.updateSource).not.toHaveBeenCalled();
		expect(squire.updateSource).not.toHaveBeenCalled();
	});

	it("stays the Referee's alone as an NPC Knight, and so does any other actor, one in a compendium, and a practice Knight", () => {
		const rival = actor("r", { type: "npcKnight" });
		const foe = actor("f");
		const packed = actor("p", { type: "knight" });
		const practice = actor("t", { type: "knight" });
		practice.flags = { [SYSTEM_ID]: { practice: { role: "knight" } } };
		practice.getFlag = (scope, key) => practice.flags[scope]?.[key];
		hooks.preCreateActor(rival, {}, {});
		hooks.preCreateActor(foe, {}, {});
		hooks.preCreateActor(packed, {}, { pack: "world.knights" });
		hooks.preCreateActor(practice, {}, {});
		for (const made of [rival, foe, packed, practice]) expect(made.updateSource).not.toHaveBeenCalled();
	});
});

describe("a Knight who changes kind", () => {
	it("is hidden as an NPC Knight where the table was only looking, and shown again in the Company", () => {
		expect(kindSight(actor("k", { type: "knight", level: 2 }), true)).toEqual({ "ownership.default": 0 });
		expect(kindSight(actor("k", { type: "npcKnight", level: 0 }), false)).toEqual({ "ownership.default": 2 });
		expect(kindSight(actor("k", { type: "npcKnight" }), false)).toEqual({ "ownership.default": 2 });
	});

	it("keeps what the Referee set by hand", () => {
		expect(kindSight(actor("k", { type: "knight", level: 1 }), true)).toEqual({});
		expect(kindSight(actor("k", { type: "knight", level: 0 }), true)).toEqual({});
		expect(kindSight(actor("k", { type: "npcKnight", level: 3 }), false)).toEqual({});
	});

	it("takes their steed, Squire, the Squire's pony and their followers with them", async () => {
		const knight = actor("k", { type: "npcKnight", level: 0, system: { steed: "Actor.h" } });
		const horse = actor("h", { level: 2 });
		const squire = actor("s", { type: "knight", level: 2, system: { isSquire: true, serves: "Actor.k", steed: "Actor.p" } });
		const pony = actor("p", { level: 2 });
		const hound = actor("b", { level: 2, follows: "k" });
		const hawk = actor("w", { level: 2, follows: "s" });
		const stray = actor("x", { level: 2 });
		world(knight, horse, squire, pony, hound, hawk, stray);
		await retinueSight(knight, true);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith(["h", "s", "p", "w", "b"].map((_id) => ({ _id, "ownership.default": 0 })));
		for (const one of [horse, squire, pony, hound, hawk]) one.ownership.default = 0;
		await retinueSight(knight, false);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith(["h", "s", "p", "w", "b"].map((_id) => ({ _id, "ownership.default": 2 })));
	});

	it("takes the Domain they rule and its Warbands with them, the Circle's players keeping their look", async () => {
		const knight = actor("k", { type: "npcKnight", level: 0, system: { domain: "Actor.d" } });
		const domain = actor("d", { type: "domain", level: 2 });
		domain.ownership.ben = 2;
		const band = actor("w", { level: 2, mustered: "d" });
		const others = actor("o", { level: 2, mustered: "d9" });
		world(knight, domain, band, others);
		await retinueSight(knight, true);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith(["d", "w"].map((_id) => ({ _id, "ownership.default": 0 })));
		domain.ownership.default = 0;
		band.ownership.default = 0;
		await retinueSight(knight, false);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith(["d", "w"].map((_id) => ({ _id, "ownership.default": 2 })));
	});

	it("leaves a Squire a player owns for the table to look at, whoever they serve", async () => {
		const knight = actor("k", { type: "npcKnight", level: 0 });
		const squire = actor("s", { type: "knight", level: 2, hasPlayerOwner: true, system: { isSquire: true, serves: "Actor.k" } });
		world(knight, squire);
		await retinueSight(knight, true);
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});
});

describe("a Knight who joins the Company after the Knights already in it were shown", () => {
	it("is shown to every player with whoever rides with them", async () => {
		const knight = actor("k", { type: "knight", level: 0, system: { steed: "Actor.h" }, update: vi.fn() });
		const horse = actor("h", { level: 0 });
		const squire = actor("s", { type: "knight", level: 0, system: { isSquire: true, serves: "Actor.k" } });
		const stray = actor("x", { level: 0 });
		world(knight, horse, squire, stray);
		await showJoined(knight);
		expect(knight.update).toHaveBeenCalledWith({ "ownership.default": 2 });
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith(["h", "s"].map((_id) => ({ _id, "ownership.default": 2 })));
	});

	it("is left as they are where everybody could look already or has more", async () => {
		const knight = actor("k", { type: "knight", level: 3, system: { steed: "Actor.h" }, update: vi.fn() });
		world(knight, actor("h", { level: 2 }));
		await showJoined(knight);
		expect(knight.update).not.toHaveBeenCalled();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});
});

describe("the Knights already in the world", () => {
	it("are shown to every player with whoever rides with them, and the Referee is told", async () => {
		const knight = actor("k", { type: "knight", level: 0, rides: true, system: { steed: "Actor.h" } });
		const horse = actor("h", { level: 0 });
		const squire = actor("s", { type: "knight", level: 0, system: { isSquire: true, serves: "Actor.k", steed: "Actor.p" } });
		const pony = actor("p", { level: 1 });
		const hound = actor("b", { follows: "k" });
		world(knight, horse, squire, pony, hound);
		await showExistingKnights();
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith(["k", "h", "s", "p", "b"].map((_id) => ({ _id, "ownership.default": 2 })));
		expect(ui.notifications.info).toHaveBeenCalledWith("knightsSeen.shown", { permanent: true });
		expect(KNIGHTS_SEEN_STEP).toBe("companySeenByAll");
	});

	it("are shown with the Domain they rule and the Warbands it mustered", async () => {
		const knight = actor("k", { type: "knight", level: 2, rides: true, system: { domain: "Actor.d" } });
		const domain = actor("d", { type: "domain", level: 0 });
		const band = actor("w", { level: 0, mustered: "d" });
		const seat = actor("d2", { type: "domain", level: 0 });
		world(knight, domain, band, seat);
		await showExistingKnights();
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith(["d", "w"].map((_id) => ({ _id, "ownership.default": 2 })));
	});

	it("leaves the Referee's own: NPC Knights, Knights no player has yet, and whoever rides with those or is ruled by them", async () => {
		const rival = actor("r", { type: "npcKnight", level: 0, system: { steed: "Actor.h", domain: "Actor.d" } });
		const horse = actor("h", { level: 0 });
		const realm = actor("d", { type: "domain", level: 0 });
		const spare = actor("k", { type: "knight", level: 0 });
		const theirs = actor("s", { type: "knight", level: 0, system: { isSquire: true, serves: "Actor.r" } });
		world(rival, horse, realm, spare, theirs);
		await showExistingKnights();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
		expect(ui.notifications.info).not.toHaveBeenCalled();
	});

	it("writes nothing, and says nothing, where everybody could look already or has more", async () => {
		const knight = actor("k", { type: "knight", level: 2, rides: true, system: { steed: "Actor.h" } });
		const horse = actor("h", { level: 3 });
		world(knight, horse);
		await showExistingKnights();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
		expect(ui.notifications.info).not.toHaveBeenCalled();
	});

	it("leaves a steed still in a compendium alone", async () => {
		const knight = actor("k", { type: "knight", level: 2, rides: true, system: { steed: "Actor.h" } });
		const horse = actor("h", { level: 0, pack: "world.steeds" });
		world(knight, horse);
		// Found by its uuid, but no actor of the world's.
		game.actors = [knight];
		await showExistingKnights();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});
});
