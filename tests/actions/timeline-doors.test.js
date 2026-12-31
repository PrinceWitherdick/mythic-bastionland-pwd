import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The doors that write the new automatic Timeline rows: one action each, so
 * every button that does the thing writes it the same way.
 */

let calendar = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => calendar }));
vi.mock("../../module/apps/ui.js", () => ({ confirmDelete: vi.fn(async () => true), inputDialog: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/knights.js", () => ({ worldKnights: () => [], inCompany: (actor) => actor?.type === "knight" && Boolean(actor.hasPlayerOwner) }));
vi.mock("../../module/actions/property.js", () => ({ makeCompanions: vi.fn(), markCompanions: vi.fn() }));
vi.mock("../../module/actions/timeline-events.js", () => ({
	timelineDesignBegun: vi.fn(),
	timelineDesignForgotten: vi.fn(),
	timelineHeirNamed: vi.fn(),
	timelineJoined: vi.fn()
}));

const { confirmDelete, inputDialog } = await import("../../module/apps/ui.js");
const timeline = await import("../../module/actions/timeline-events.js");
const { askForDesign, beginDesign, designReadyLine, strikeOffDesign } = await import("../../module/actions/grand-designs.js");
const { nameSuccessor } = await import("../../module/actions/succession.js");
const { knightJoined } = await import("../../module/actions/new-knight.js");
const { UNCHOSEN_FLAG } = await import("../../module/rules/unchosen-knight.js");

beforeEach(() => {
	vi.clearAllMocks();
	calendar = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
	globalThis.foundry = { utils: { randomID: () => "g1" } };
});

describe("Grand Designs", () => {
	const domain = () => {
		const actor = { isOwner: true, system: { designs: {} }, update: vi.fn(async (changes) => {
			for (const [key, value] of Object.entries(changes)) {
				const id = key.split(".").at(-1);
				if (key.includes("-=")) delete actor.system.designs[id.slice(2)];
				else actor.system.designs[id] = value;
			}
		}) };
		return actor;
	};

	it("writes a work begun on the Timeline", async () => {
		const actor = domain();
		expect(await beginDesign(actor, "building")).toBe("g1");
		expect(timeline.timelineDesignBegun).toHaveBeenCalledWith(actor, "g1", expect.objectContaining({ scale: "building" }));
		expect(await beginDesign(actor, "palace")).toBeNull();
		expect(timeline.timelineDesignBegun).toHaveBeenCalledTimes(1);
	});

	it("asks what's being created and how big, then begins it", async () => {
		const actor = domain();
		inputDialog.mockResolvedValueOnce({ what: "  A mill ", scale: "building" });
		expect(await askForDesign(actor)).toBe("g1");
		expect(inputDialog.mock.calls[0][0].context.scales.map(({ id }) => id)).toEqual(["works", "building", "grand"]);
		expect(actor.system.designs.g1).toMatchObject({ what: "A mill", scale: "building" });
		expect(timeline.timelineDesignBegun).toHaveBeenCalledTimes(1);
	});

	it("says a work ready in a later year of the same Age is ready by the next such Season", () => {
		const begun = (started) => designReadyLine({ what: "", scale: "works", started, at: 0 }, started);
		expect(begun({ ...calendar, season: "winter" })).toBe("domain.designs.readyByNext");
		expect(begun(calendar)).toBe("domain.designs.readyBy");
	});

	it("begins nothing when the window is closed, or for somebody who doesn't own the Domain", async () => {
		const actor = domain();
		inputDialog.mockResolvedValueOnce(null);
		expect(await askForDesign(actor)).toBeNull();
		expect(await askForDesign({ ...actor, isOwner: false })).toBeNull();
		expect(inputDialog).toHaveBeenCalledTimes(1);
		expect(actor.update).not.toHaveBeenCalled();
	});

	it("takes the row back only for a work struck off unfinished in the Season it was begun", async () => {
		const actor = domain();
		await beginDesign(actor, "building");
		await strikeOffDesign(actor, "g1");
		expect(timeline.timelineDesignForgotten).toHaveBeenCalledWith(actor, "g1");

		vi.clearAllMocks();
		await beginDesign(actor, "building");
		calendar = { ...calendar, season: "harvest" };
		await strikeOffDesign(actor, "g1");
		expect(timeline.timelineDesignForgotten).not.toHaveBeenCalled();
	});

	it("keeps a work the Referee thinks better of striking off", async () => {
		const actor = domain();
		await beginDesign(actor, "building");
		confirmDelete.mockResolvedValueOnce(false);
		expect(await strikeOffDesign(actor, "g1")).toBeNull();
		expect(actor.system.designs).toHaveProperty("g1");
	});
});

describe("a successor named", () => {
	const knight = () => ({ system: { successor: "" }, update: vi.fn(async function (changes) {
		this.system.successor = changes["system.successor"];
	}) });

	it("is written once, and not where the Age's row already says it", async () => {
		const actor = knight();
		const heir = { uuid: "Actor.h" };
		await nameSuccessor(actor, heir);
		await nameSuccessor(actor, heir);
		expect(timeline.timelineHeirNamed).toHaveBeenCalledTimes(1);
		const other = knight();
		await nameSuccessor(other, heir, { record: false });
		expect(other.system.successor).toBe("Actor.h");
		expect(timeline.timelineHeirNamed).toHaveBeenCalledTimes(1);
	});
});

describe("a Knight joining", () => {
	const knight = (more = {}) => ({ type: "knight", hasPlayerOwner: true, system: { isSquire: false }, getFlag: () => false, ...more });

	it("is written for a chosen Knight a player holds", async () => {
		const actor = knight();
		await knightJoined(actor);
		expect(timeline.timelineJoined).toHaveBeenCalledWith(actor);
	});

	it("waits for a Knight still to be chosen, and leaves NPC Knights and Squires out", async () => {
		await knightJoined(knight({ getFlag: (_scope, key) => key === UNCHOSEN_FLAG }));
		await knightJoined(knight({ hasPlayerOwner: false }));
		await knightJoined(knight({ system: { isSquire: true } }));
		await knightJoined(null);
		expect(timeline.timelineJoined).not.toHaveBeenCalled();
	});
});
