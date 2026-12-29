import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Whether the world is played alone, and whether an NPC Knight may be made a Knight. */
let solo;
let joins;

vi.mock("../../module/chat/cards.js", async (original) => ({
	...(await original()),
	t: (key) => key,
	warn: (key, data) => ui.notifications.warn(key, data)
}));
vi.mock("../../module/actions/solo.js", async (original) => ({ ...(await original()), isSolo: () => solo }));
vi.mock("../../module/actions/new-knight.js", () => ({ knightJoined: vi.fn(async () => {}) }));
vi.mock("../../module/actions/knights-seen.js", () => ({ showJoined: vi.fn(async () => {}) }));
vi.mock("../../module/actions/npc-knights.js", () => ({
	joinCompany: vi.fn(async (actor) => {
		if (joins) actor.type = "knight";
		return joins;
	})
}));

const { addToCompany, removeFromCompany } = await import("../../module/actions/company-knights.js");
const { COMPANY_KNIGHT_FLAG, inCompany } = await import("../../module/actions/knights.js");
const { showJoined } = await import("../../module/actions/knights-seen.js");
const { knightJoined } = await import("../../module/actions/new-knight.js");
const { joinCompany } = await import("../../module/actions/npc-knights.js");

let world;

/** An actor in the world, whose flags are kept as they're set. */
function actor(id, { type = "knight", owned = false, system = {}, flags = {}, ...more } = {}) {
	const made = {
		id,
		uuid: `Actor.${id}`,
		documentName: "Actor",
		name: id,
		type,
		hasPlayerOwner: owned,
		system: { isSquire: false, serves: "", slain: false, ...system },
		flags: { [SYSTEM_ID]: flags },
		getFlag: (_scope, key) => flags[key],
		setFlag: vi.fn(async (_scope, key, value) => {
			flags[key] = value;
			return made;
		}),
		unsetFlag: vi.fn(async (_scope, key) => {
			delete flags[key];
			return made;
		}),
		...more
	};
	world.push(made);
	return made;
}

beforeEach(() => {
	solo = false;
	joins = true;
	world = [];
	globalThis.game = { user: { isGM: true }, actors: { get: (id) => world.find((one) => one.id === id && !one.isToken) } };
	globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn() } };
	globalThis.fromUuidSync = (uuid) => world.find((one) => one.uuid === uuid) ?? null;
});

afterEach(() => {
	for (const key of ["game", "ui", "fromUuidSync"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("adding a Knight to the Company", () => {
	it("has a Knight no player owns ride with it, and says so", async () => {
		const spare = actor("spare");
		expect(inCompany(spare)).toBe(false);
		expect(await addToCompany(spare)).toBe(spare);
		expect(inCompany(spare)).toBe(true);
		expect(joinCompany).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenCalledWith("gmToolkit.company.added");
		// On the Timeline as anybody who joins is.
		expect(knightJoined).toHaveBeenCalledWith(spare);
		// Made before every player could look at the Company's Knights, they may be hidden still.
		expect(showJoined).toHaveBeenCalledWith(spare);
	});

	it("makes an NPC Knight one of the Company's Knights first, and says that too", async () => {
		const ruler = actor("ruler", { type: "npcKnight" });
		expect(await addToCompany(ruler)).toBe(ruler);
		expect(ruler.type).toBe("knight");
		expect(inCompany(ruler)).toBe(true);
		expect(ui.notifications.info).toHaveBeenCalledWith("gmToolkit.company.addedNpc");
	});

	it("marks nobody where the NPC Knight couldn't be made a Knight", async () => {
		joins = false;
		const ruler = actor("ruler", { type: "npcKnight" });
		expect(await addToCompany(ruler)).toBeNull();
		expect(ruler.setFlag).not.toHaveBeenCalled();
		expect(showJoined).not.toHaveBeenCalled();
	});

	it("adds the Actor a Token was placed from, not the Token's own copy", async () => {
		const spare = actor("spare");
		const token = actor("spare", { isToken: true });
		expect(await addToCompany(token)).toBe(spare);
		expect(token.setFlag).not.toHaveBeenCalled();
	});

	it("takes a Squire with no Knight in the Company", async () => {
		actor("away");
		const tam = actor("tam", { system: { isSquire: true, serves: "Actor.away" } });
		expect(await addToCompany(tam)).toBe(tam);
		expect(inCompany(tam)).toBe(true);
	});

	it("brings their Squire with them, whom nobody owns either, and takes them out together", async () => {
		const spare = actor("spare");
		const tam = actor("tam", { system: { isSquire: true, serves: "Actor.spare" } });
		expect(inCompany(tam)).toBe(false);
		await addToCompany(spare);
		expect(inCompany(tam)).toBe(true);
		// Theirs already, so there's nothing to add them to.
		expect(await addToCompany(tam)).toBeNull();
		expect(ui.notifications.warn).toHaveBeenLastCalledWith("gmToolkit.company.already", { name: "tam" });
		await removeFromCompany(spare);
		expect(inCompany(tam)).toBe(false);
	});

	it("can add a Squire whose Knight is Slain, who rides by that Knight no longer", async () => {
		actor("fallen", { flags: { [COMPANY_KNIGHT_FLAG]: true }, system: { slain: true } });
		const tam = actor("tam", { system: { isSquire: true, serves: "Actor.fallen" } });
		expect(inCompany(tam)).toBe(false);
		expect(await addToCompany(tam)).toBe(tam);
		expect(inCompany(tam)).toBe(true);
	});

	it("can add a Squire once marked as not riding, though their Knight does", async () => {
		actor("eve", { owned: true });
		const tam = actor("tam", { system: { isSquire: true, serves: "Actor.eve" }, flags: { [COMPANY_KNIGHT_FLAG]: false } });
		expect(inCompany(tam)).toBe(false);
		expect(await addToCompany(tam)).toBe(tam);
		expect(inCompany(tam)).toBe(true);
	});

	it("adds nobody it can't, and says why", async () => {
		actor("eve", { owned: true });
		actor("ruler", { type: "npcKnight" });
		const refused = [
			["onlyKnights", actor("horse", { type: "npc" })],
			["fromDirectory", actor("packed", { pack: "world.knights" })],
			["practice", actor("learner", { flags: { practice: { role: "knight" } } })],
			["slain", actor("fallen", { system: { slain: true } })],
			["servesNpc", actor("page", { system: { isSquire: true, serves: "Actor.ruler" } })],
			["already", actor("ben", { owned: true })],
			["already", actor("added", { flags: { [COMPANY_KNIGHT_FLAG]: true } })],
			// In their Knight's band already, whoever plays them.
			["already", actor("tam", { system: { isSquire: true, serves: "Actor.eve" } })]
		];
		for (const [key, who] of refused) {
			expect(await addToCompany(who)).toBeNull();
			expect(ui.notifications.warn).toHaveBeenLastCalledWith(`gmToolkit.company.${key}`, { name: who.name });
			expect(who.setFlag).not.toHaveBeenCalled();
		}
		expect(knightJoined).not.toHaveBeenCalled();
	});

	it("says a Knight already rides when played alone, where every Knight does", async () => {
		solo = true;
		expect(await addToCompany(actor("spare"))).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledWith("gmToolkit.company.already", { name: "spare" });
	});

	it("is the Referee's to do", async () => {
		game.user.isGM = false;
		const spare = actor("spare");
		expect(await addToCompany(spare)).toBeNull();
		expect(spare.setFlag).not.toHaveBeenCalled();
	});
});

describe("taking one out again", () => {
	it("leaves a Knight no player owns out of it, and a player's in", async () => {
		const spare = actor("spare", { flags: { [COMPANY_KNIGHT_FLAG]: true } });
		await removeFromCompany(spare);
		expect(inCompany(spare)).toBe(false);
		const eve = actor("eve", { owned: true, flags: { [COMPANY_KNIGHT_FLAG]: true } });
		expect(await removeFromCompany(eve)).toBeNull();
		expect(eve.unsetFlag).not.toHaveBeenCalled();
		expect(inCompany(eve)).toBe(true);
	});

	it("is the Referee's to do, and does nothing played alone, where every Knight rides", async () => {
		const spare = actor("spare", { flags: { [COMPANY_KNIGHT_FLAG]: true } });
		game.user.isGM = false;
		await removeFromCompany(spare);
		game.user.isGM = true;
		solo = true;
		await removeFromCompany(spare);
		expect(spare.unsetFlag).not.toHaveBeenCalled();
	});
});
