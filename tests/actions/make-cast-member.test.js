import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * Whoever the Referee Toolkit makes of a Cast is read as the NPCs compendium
 * reads them, the marks the book gives them away from their stat block included.
 */

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/npc.js", () => ({
	castData: vi.fn((block, key) => ({ type: "npc", name: block.name.split(",")[0], system: { scale: key === "5-04" ? "warband" : "individual" }, items: [{ type: "weapon", name: "Spear" }] }))
}));

const { castData } = await import("../../module/actions/npc.js");
const { makeCastMember } = await import("../../module/actions/myth-cast.js");

// Names here are invented so no book text lives in the repository.
const member = { printed: "Reed Spears, of the Marsh", name: "Reed Spears", stats: { vig: 10, cla: 10, spi: 10, guard: 3 }, lines: ["Spear (d8 long)"] };
let created;

beforeEach(() => {
	created = [];
	vi.mocked(castData).mockClear();
	globalThis.game = { folders: [{ id: "f1", type: "Actor", getFlag: (scope, key) => (scope === SYSTEM_ID && key === "cast" ? "5-04" : null) }] };
	globalThis.Actor = { implementation: { create: vi.fn(async (data) => (created.push(data), data)) } };
});

afterEach(() => {
	for (const key of ["game", "Actor"]) delete globalThis[key];
});

describe("makeCastMember", () => {
	it("reads the stat block for the Cast it's in, so the book's marks for that Cast are kept", async () => {
		await makeCastMember(member, { key: "5-04", img: "art/marsh.webp", myth: "The Marsh" });
		expect(castData).toHaveBeenCalledWith({ name: member.printed, stats: member.stats, lines: member.lines }, "5-04");
		expect(created).toEqual([{
			name: "Reed Spears",
			type: "npc",
			img: "art/marsh.webp",
			folder: "f1",
			system: { scale: "warband" },
			items: [{ type: "weapon", name: "Spear" }],
			flags: { [SYSTEM_ID]: { cast: { myth: "5-04", from: member.printed } } }
		}]);
	});
});
