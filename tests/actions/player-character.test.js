import { beforeEach, describe, expect, it } from "vitest";
import { COMPANY_KNIGHT_FLAG, changesRiding, inCompany, playerCharacter, servesNpcKnight } from "../../module/actions/knights.js";
import { isCompanyKnight } from "../../module/rules/knight-types.js";

/** Whether the world is set to solo play. */
let solo;

beforeEach(() => {
	solo = false;
	globalThis.game = { settings: { get: (_scope, key) => (key === "soloPlay" ? solo : undefined) } };
});

/** A Knight, with the flags a solo Referee may have set on them. */
const knight = (system = {}, hasPlayerOwner = false, flags = {}) => ({
	type: "knight",
	hasPlayerOwner,
	system,
	getFlag: (_scope, key) => flags[key]
});

describe("inCompany", () => {
	it("counts a Knight a player owns, and none of the Referee's, with others at the table", () => {
		expect(inCompany(knight({}, true))).toBe(true);
		expect(inCompany(knight())).toBe(false);
		expect(inCompany({ type: "npc", hasPlayerOwner: true, system: {} })).toBe(false);
		expect(inCompany(null)).toBe(false);
	});

	it("counts a Knight the Referee added, whoever owns them", () => {
		const added = { [COMPANY_KNIGHT_FLAG]: true };
		expect(inCompany(knight({}, false, added))).toBe(true);
		// Their Morale is a player's Knight's, then, and not an NPC's.
		expect(playerCharacter(knight({}, false, added))).toBe(true);
		// An NPC Knight never rides, whatever the mark says.
		expect(inCompany({ ...knight({}, false, added), type: "npcKnight" })).toBe(false);
	});

	it("counts the Referee's Knights in solo play, unless marked as one of their own", () => {
		solo = true;
		expect(inCompany(knight())).toBe(true);
		expect(inCompany(knight({}, false, { [COMPANY_KNIGHT_FLAG]: true }))).toBe(true);
		expect(inCompany(knight({}, false, { [COMPANY_KNIGHT_FLAG]: false }))).toBe(false);
		// A Knight a player holds rides with the Company whatever the mark says.
		expect(inCompany(knight({}, true, { [COMPANY_KNIGHT_FLAG]: false }))).toBe(true);
	});
});

describe("changesRiding", () => {
	it("tells of all that says who rides, for them and for a Squire of theirs, and of nothing else", () => {
		for (const changes of [{ ownership: {} }, { type: "knight" }, { system: { isSquire: true } }, { system: { serves: "Actor.k" } }, { system: { slain: false } }]) {
			expect(changesRiding(changes)).toBe(true);
		}
		expect(changesRiding({ system: { glory: 3 } })).toBe(false);
		expect(changesRiding({ name: "Eve" })).toBe(false);
	});
});

describe("an NPC Knight", () => {
	const npcKnight = (hasPlayerOwner = false) => ({ ...knight({}, hasPlayerOwner), type: "npcKnight" });

	it("never rides with the Company, alone or with others at the table, and wavers as NPCs do", () => {
		expect(inCompany(npcKnight())).toBe(false);
		solo = true;
		expect(inCompany(npcKnight())).toBe(false);
		expect(playerCharacter(npcKnight())).toBe(false);
	});

	it("keeps a Squire serving them out of the Company too, and wavering as NPCs do", () => {
		const master = npcKnight();
		globalThis.fromUuidSync = (uuid) => (uuid === "Actor.npc" ? master : uuid === "Actor.k" ? knight({}, true) : null);
		try {
			const theirs = knight({ isSquire: true, serves: "Actor.npc" });
			expect(servesNpcKnight(theirs)).toBe(true);
			expect(playerCharacter(theirs)).toBe(false);
			solo = true;
			expect(inCompany(theirs)).toBe(false);
			// A Squire of the Company's Knight, or serving nobody, is the Company's still.
			const companys = knight({ isSquire: true, serves: "Actor.k" });
			expect(servesNpcKnight(companys)).toBe(false);
			expect(inCompany(companys)).toBe(true);
			expect(playerCharacter(knight({ isSquire: true, serves: "" }))).toBe(true);
			expect(servesNpcKnight(master)).toBe(false);
		} finally {
			delete globalThis.fromUuidSync;
		}
	});

	it("leaves a Squire a player owns in the Company, whoever they serve", () => {
		const master = npcKnight();
		globalThis.fromUuidSync = () => master;
		try {
			const tam = knight({ isSquire: true, serves: "Actor.npc" }, true);
			expect(servesNpcKnight(tam)).toBe(false);
			expect(inCompany(tam)).toBe(true);
			expect(playerCharacter(tam)).toBe(true);
		} finally {
			delete globalThis.fromUuidSync;
		}
	});

	it("is never counted in what the whole Company does, though a Knight no player holds yet may be", () => {
		expect(isCompanyKnight(npcKnight())).toBe(false);
		expect(isCompanyKnight({ type: "npc", system: {} })).toBe(false);
		expect(isCompanyKnight(knight())).toBe(true);
		expect(isCompanyKnight(knight({ isSquire: true }))).toBe(true);
	});
});

describe("playerCharacter", () => {

	it("counts a Knight a player owns, and any Squire", () => {
		expect(playerCharacter(knight({}, true))).toBe(true);
		expect(playerCharacter(knight({ isSquire: true }))).toBe(true);
	});

	it("leaves the Referee's own Knights to waver as NPCs do (p10)", () => {
		expect(playerCharacter(knight())).toBe(false);
		expect(playerCharacter({ type: "npc", hasPlayerOwner: true, system: {} })).toBe(false);
	});

	it("counts a Knight riding with the Company in solo play, where the Referee plays it", () => {
		solo = true;
		expect(playerCharacter(knight())).toBe(true);
	});

	it("leaves a Holding's ruler the solo Referee marked as theirs to waver as NPCs do", () => {
		solo = true;
		expect(playerCharacter(knight({}, false, { [COMPANY_KNIGHT_FLAG]: false }))).toBe(false);
		expect(playerCharacter(knight({ isSquire: true }, false, { [COMPANY_KNIGHT_FLAG]: false }))).toBe(true);
	});
});
