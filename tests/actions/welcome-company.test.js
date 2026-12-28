import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../module/actions/new-knight.js", () => ({ giveKnightTo: vi.fn(async () => {}), knightPlayer: () => null }));

const { giveKnightTo } = await import("../../module/actions/new-knight.js");
const { knightTheCompany } = await import("../../module/actions/welcome-company.js");

afterEach(() => {
	for (const key of ["game", "CONFIG", "Actor"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("knightTheCompany", () => {
	it("gives each player the Knight named for them, whatever order the server hands the Knights back in", async () => {
		const players = ["Ada", "Bea", "Cai"].map((name) => ({ id: name.toLowerCase(), name, active: true, isGM: false, role: 1 }));
		const users = Object.assign(new Map(players.map((user) => [user.id, user])), { contents: players });
		globalThis.game = { user: { isGM: true }, users, actors: [], i18n: { localize: () => "Knight" } };
		globalThis.CONFIG = { Actor: { typeLabels: { knight: "TYPES.Actor.knight" } } };
		globalThis.Actor = { implementation: { createDocuments: async (data) => data.map((actor) => ({ ...actor })).reverse() } };

		const { made, given } = await knightTheCompany(4);
		expect(made).toHaveLength(4);
		expect(given).toEqual(players);
		expect(giveKnightTo.mock.calls.map(([knight, userId]) => [knight.name, userId])).toEqual([["Ada", "ada"], ["Bea", "bea"], ["Cai", "cai"]]);
	});
});
