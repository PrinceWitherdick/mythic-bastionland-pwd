import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { practiceFlags } from "../../module/rules/tutorial.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/*
 * Nothing done on the Tutorial's practice ground is the campaign's: a practice
 * Knight is on no roster and takes no Knight of the book, nothing about one or
 * about the practice Realm is written on the Timeline, and the practice Realm
 * isn't the world's first.
 */

vi.mock("../../module/actions/solo.js", () => ({ isSolo: () => false }));
vi.mock("../../module/actions/timeline-store.js", () => ({
	mutateTrack: vi.fn(async () => ({})),
	removeKeyEverywhere: vi.fn(),
	trackFor: (target) => ({ trackId: target?.id ?? String(target), secret: false })
}));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ season: "spring", age: 1, year: 1 }) }));

const { companyKnights, inCompany, playerCharacter, sidesWithCompany, worldKnights } = await import("../../module/actions/knights.js");
const { recordOnTrack, recordOnTracks } = await import("../../module/actions/timeline-record.js");
const { mutateTrack } = await import("../../module/actions/timeline-store.js");
const { worldHasRealm } = await import("../../module/apps/realm-tour.js");

const knight = (id, more = {}) => ({ id, type: "knight", hasPlayerOwner: true, system: {}, flags: {}, getFlag: () => undefined, ...more });
const practiceKnight = knight("p", { flags: practiceFlags("knight", "u1") });
const practiceFoe = { id: "f", type: "npc", hasPlayerOwner: true, system: {}, flags: practiceFlags("foe", "u1") };
const real = knight("r");

beforeEach(() => {
	globalThis.game = { actors: { contents: [real, practiceKnight, practiceFoe] }, user: { id: "u1" }, users: { get: () => null } };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
});

afterEach(() => {
	for (const key of ["game", "CONST"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("a practice Knight", () => {
	it("is on no roster of the world's Knights or the Company's", () => {
		expect(worldKnights().map((actor) => actor.id)).toEqual(["r"]);
		expect(companyKnights().map((actor) => actor.id)).toEqual(["r"]);
		expect(inCompany(real)).toBe(true);
		expect(inCompany(practiceKnight)).toBe(false);
	});

	it("is still played as a player's own in a fight, against a foe who is not", () => {
		expect(playerCharacter(practiceKnight)).toBe(true);
		expect(sidesWithCompany(practiceKnight)).toBe(true);
		// The learner owns the foe too, which mustn't put it on the players' side.
		expect(sidesWithCompany(practiceFoe)).toBe(false);
		expect(sidesWithCompany({ id: "h", type: "npc", hasPlayerOwner: true, system: {}, flags: practiceFlags("companion") })).toBe(true);
		expect(sidesWithCompany(real)).toBe(true);
	});
});

describe("the Timeline", () => {
	it("keeps no row on a practice Knight's or the practice Realm's thread", async () => {
		expect(await recordOnTrack(practiceKnight, { source: "scar", key: "scar:1" })).toBeNull();
		expect(await recordOnTrack({ id: "s", flags: practiceFlags("realm") }, { source: "arrival", key: "a" })).toBeNull();
		expect(mutateTrack).not.toHaveBeenCalled();
		await recordOnTrack(real, { source: "scar", key: "scar:1" });
		expect(mutateTrack).toHaveBeenCalledTimes(1);
	});

	it("keeps a row told of a practice thing off the Company's thread too", async () => {
		await recordOnTracks(["company", { id: "s", flags: practiceFlags("realm") }], { source: "arrival", key: "a" });
		await recordOnTrack("company", { source: "joined", key: "j", about: [practiceKnight] });
		expect(mutateTrack).not.toHaveBeenCalled();
		await recordOnTracks(["company", { id: "s2", flags: {} }], { source: "arrival", key: "a" });
		expect(mutateTrack).toHaveBeenCalledTimes(2);
	});
});

describe("the world's first Realm", () => {
	const realm = (flags = {}) => ({ flags: { [SYSTEM_ID]: { realm: { version: 1 }, ...flags[SYSTEM_ID] } } });

	it("is not the practice Realm", () => {
		const practice = realm(practiceFlags("realm"));
		game.scenes = [practice];
		expect(worldHasRealm()).toBe(false);
		game.scenes = [practice, realm()];
		expect(worldHasRealm()).toBe(true);
	});
});
