import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Whether the world is played alone. */
let solo = false;
vi.mock("../../module/actions/solo.js", () => ({ isSolo: () => solo }));

const { SYSTEM_ID } = await import("../../module/system-id.js");
const { JOINED_FLAG, OTHERS_AFTER, PLAYERS_FIRST, keepJoiningOrder, placeJoiningCombatant, registerTurnOrder, sideInitiative } = await import("../../module/actions/turn-order.js");

const knight = { hasPlayerOwner: true };
const boar = { hasPlayerOwner: false };

/** When a Combatant joined, as its flags keep it. */
const joinedAt = (order) => ({ [SYSTEM_ID]: { [JOINED_FLAG]: order } });

/** A Combatant as it joins: its actor, and the source it may change. */
const joining = (actor) => ({ actor, updateSource: vi.fn() });

describe("sideInitiative", () => {
	it("puts the players' characters ahead of everybody else (p8)", () => {
		expect(sideInitiative(knight)).toBe(PLAYERS_FIRST);
		expect(sideInitiative(boar)).toBe(OTHERS_AFTER);
		expect(PLAYERS_FIRST).toBeGreaterThan(OTHERS_AFTER);
	});

	it("puts the Referee's own Knights first in solo play, and only then", () => {
		const played = { type: "knight", hasPlayerOwner: false };
		expect(sideInitiative(played)).toBe(OTHERS_AFTER);
		solo = true;
		expect(sideInitiative(played)).toBe(PLAYERS_FIRST);
		expect(sideInitiative({ type: "npc", hasPlayerOwner: false })).toBe(OTHERS_AFTER);
		// A Holding's ruler the Referee marked as one of their own Knights waits with the others.
		expect(sideInitiative({ ...played, getFlag: () => false })).toBe(OTHERS_AFTER);
		solo = false;
	});

	it("puts whoever follows a living Knight of the Company first with them, though no player owns them", () => {
		const knights = {
			alys: { type: "knight", hasPlayerOwner: true, system: {} },
			fallen: { type: "knight", hasPlayerOwner: true, system: { slain: true } },
			rival: { type: "npcKnight", hasPlayerOwner: false, system: {} }
		};
		globalThis.game = { actors: { get: (id) => knights[id] } };
		const hound = (leader) => ({ type: "npc", hasPlayerOwner: false, getFlag: (_scope, key) => (key === "companionOf" ? leader : undefined) });
		expect(["alys", "fallen", "rival", "gone", undefined].map((leader) => sideInitiative(hound(leader))))
			.toEqual([PLAYERS_FIRST, OTHERS_AFTER, OTHERS_AFTER, OTHERS_AFTER, OTHERS_AFTER]);
		delete globalThis.game;
	});

	it("counts a Combatant with no actor among the others", () => {
		expect(sideInitiative(null)).toBe(OTHERS_AFTER);
	});
});

describe("placeJoiningCombatant", () => {
	it("places a joining Combatant by its side, so nobody rolls", () => {
		const combatant = joining(knight);
		placeJoiningCombatant(combatant, {});
		expect(combatant.updateSource).toHaveBeenCalledWith({ initiative: PLAYERS_FIRST });
		const foe = joining(boar);
		placeJoiningCombatant(foe, { initiative: null });
		expect(foe.updateSource).toHaveBeenCalledWith({ initiative: OTHERS_AFTER });
	});

	it("leaves an initiative already given alone", () => {
		const combatant = joining(boar);
		placeJoiningCombatant(combatant, { initiative: 7 });
		expect(combatant.updateSource).not.toHaveBeenCalled();
	});
});

describe("keepJoiningOrder", () => {
	it("puts whoever joins after everybody there, and leaves a place already given", () => {
		const first = joining(boar);
		keepJoiningOrder({ combatants: [] }, [first]);
		expect(first.updateSource).toHaveBeenCalledWith({ flags: joinedAt(1) });
		// A fight from before this was kept has nobody with a place.
		const next = joining(boar);
		keepJoiningOrder({ combatants: [{ flags: joinedAt(3) }, { flags: {} }, { flags: joinedAt(2) }] }, [next]);
		expect(next.updateSource).toHaveBeenCalledWith({ flags: joinedAt(4) });
		const given = { ...joining(boar), flags: joinedAt(2) };
		keepJoiningOrder({ combatants: [] }, [given]);
		expect(given.updateSource).not.toHaveBeenCalled();
	});

	it("gives several who join together a place each, in the order they're added", () => {
		const wolves = [joining(boar), joining(boar), joining(boar)];
		keepJoiningOrder({ combatants: [{ flags: joinedAt(4) }] }, wolves);
		expect(wolves.map(({ updateSource }) => updateSource.mock.calls)).toEqual([5, 6, 7].map((order) => [[{ flags: joinedAt(order) }]]));
	});
});

describe("registerTurnOrder", () => {
	beforeEach(() => {
		globalThis.CONFIG = {
			Combatant: { documentClass: class Combatant { async _preCreate() { return undefined; } static async _preCreateOperation(documents, operation) { operation.seen = documents.map(({ flags }) => flags); } } },
			// Foundry's own order: by initiative, then by random id.
			Combat: { documentClass: class Combat { _sortCombatants(a, b) { return ((b.initiative ?? -Infinity) - (a.initiative ?? -Infinity)) || (a.id > b.id ? 1 : -1); } } }
		};
	});

	afterEach(() => {
		delete globalThis.CONFIG;
	});

	it("places a Combatant by its side as it joins", async () => {
		registerTurnOrder();
		const combatant = new CONFIG.Combatant.documentClass();
		Object.defineProperty(combatant, "actor", { value: knight });
		combatant.updateSource = vi.fn();
		await combatant._preCreate({});
		expect(combatant.updateSource).toHaveBeenCalledWith({ initiative: PLAYERS_FIRST });
	});

	it("numbers those who join together before Foundry works out the turn", async () => {
		registerTurnOrder();
		const wolf = () => ({ updateSource({ flags }) { this.flags = flags; } });
		const operation = { parent: { combatants: [{ flags: joinedAt(1) }] } };
		await CONFIG.Combatant.documentClass._preCreateOperation([wolf(), wolf()], operation, {});
		expect(operation.seen).toEqual([joinedAt(2), joinedAt(3)]);
	});

	it("lists each side in the order they joined, and by Foundry's own order where that isn't kept", () => {
		registerTurnOrder();
		const { _sortCombatants } = new CONFIG.Combat.documentClass();
		const one = (id, initiative, order) => ({ id, initiative, flags: order ? joinedAt(order) : {} });
		// Handed to sort on its own, as Foundry hands it.
		const sorted = (list) => [...list].sort(_sortCombatants).map(({ id }) => id);
		const all = [one("a", 1, 4), one("z", 1, 2), one("m", 1, 3), one("k", 2, 5), one("y", 1), one("b", 1), one("n", null, 1)];
		expect(sorted(all)).toEqual(["k", "b", "y", "z", "m", "a", "n"]);
		expect(sorted(all.toReversed())).toEqual(["k", "b", "y", "z", "m", "a", "n"]);
	});

	it("makes the tracker's Roll Initiative give each side's place, with no dice", async () => {
		registerTurnOrder();
		const combat = new CONFIG.Combat.documentClass();
		const combatants = { a: { id: "a", isOwner: true, actor: knight }, b: { id: "b", isOwner: true, actor: boar }, c: { id: "c", isOwner: false, actor: boar } };
		Object.assign(combat, { turn: 3, combatants: { get: (id) => combatants[id] }, updateEmbeddedDocuments: vi.fn() });
		await combat.rollInitiative(["a", "b", "c"]);
		expect(combat.updateEmbeddedDocuments).toHaveBeenCalledWith("Combatant", [{ _id: "a", initiative: PLAYERS_FIRST }, { _id: "b", initiative: OTHERS_AFTER }], { turnEvents: false });
		await combat.rollInitiative("b", { updateTurn: false });
		expect(combat.updateEmbeddedDocuments).toHaveBeenLastCalledWith("Combatant", [{ _id: "b", initiative: OTHERS_AFTER }], { turnEvents: false, combatTurn: 3 });
	});
});
