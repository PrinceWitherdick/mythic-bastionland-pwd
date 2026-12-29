import { beforeEach, describe, expect, it, vi } from "vitest";

// A Knight's Rest reaches whoever rides with them and needs it: their steed and
// followers, and their Squire with theirs.
vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: vi.fn(), inputDialog: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: () => ({}) }));
vi.mock("../../module/actions/saves.js", () => ({ acceptAfterTelling: vi.fn() }));
vi.mock("../../module/actions/time.js", () => ({ advancePhase: vi.fn(), chooseCompany: vi.fn() }));
vi.mock("../../module/actions/ask-referee.js", () => ({ askReferee: vi.fn() }));
vi.mock("../../module/actions/stance-lapse.js", () => ({ lapseStances: vi.fn(async () => {}) }));
vi.mock("../../module/actions/belonging.js", () => ({ servingSquire: vi.fn(() => null) }));
vi.mock("../../module/actions/fallen.js", () => ({ companionsOf: vi.fn(() => []), worldCompanions: vi.fn(() => []) }));

const { updateActors } = await import("../../module/actions/actor-updates.js");
const { postCard } = await import("../../module/chat/cards.js");
const { chooseCompany } = await import("../../module/actions/time.js");
const { lapseStances } = await import("../../module/actions/stance-lapse.js");
const { servingSquire } = await import("../../module/actions/belonging.js");
const { companionsOf } = await import("../../module/actions/fallen.js");
const { restTogether } = await import("../../module/actions/recovery.js");

const someone = (name, guard, { isOwner = true, ...system } = {}) => ({
	uuid: `Actor.${name}`,
	name,
	type: "npc",
	isOwner,
	items: { contents: [] },
	system: { guard: { value: guard, max: 3 }, fatigued: false, exposed: false, ...system },
	update: vi.fn(async () => {})
});

/** Set who rides with whom, by the actor they ride with. */
const riding = (squire, ...pairs) => {
	const with_ = new Map(pairs);
	servingSquire.mockImplementation((actor) => (actor.name === "Knight" ? squire : null));
	companionsOf.mockImplementation((actor) => with_.get(actor) ?? []);
};
const tickAll = () => chooseCompany.mockImplementation(async ({ present }) => present.map((actor) => ({ actor })));

beforeEach(() => {
	vi.clearAllMocks();
	tickAll();
});

describe("restTogether", () => {
	it("rests a Knight at once, without asking, where nobody with them needs it", async () => {
		const knight = someone("Knight", 0);
		riding(null, [knight, [someone("Steed", 3)]]);
		expect(await restTogether(knight)).toEqual([knight]);
		expect(chooseCompany).not.toHaveBeenCalled();
		expect(knight.update).toHaveBeenCalledOnce();
	});

	it("offers the steed, the Squire and the Squire's pony that need it, and rests them with one card", async () => {
		const [knight, steed, squire, pony] = [someone("Knight", 3), someone("Steed", 0), someone("Squire", 3, { fatigued: true }), someone("Pony", 1)];
		riding(squire, [knight, [steed]], [squire, [pony]]);
		expect(await restTogether(knight)).toEqual([knight, steed, squire, pony]);
		expect(chooseCompany.mock.calls[0][0]).toMatchObject({ present: [knight, steed, squire, pony], onlyGiven: true });
		expect(updateActors.mock.calls[0][0].map(([actor]) => actor)).toEqual([knight, steed, squire, pony]);
		expect(updateActors.mock.calls[0][0][1][1]).toMatchObject({ "system.guard.value": 3, "system.fatigued": false });
		expect(postCard).toHaveBeenCalledOnce();
		expect(postCard.mock.calls[0][2].text).toBe("recovery.restedTogether");
		expect(lapseStances).toHaveBeenCalledTimes(4);
	});

	it("leaves out the Slain, and those this user doesn't play", async () => {
		const knight = someone("Knight", 0);
		riding(someone("Squire", 0, { isOwner: false }), [knight, [someone("Steed", 0, { slain: true })]]);
		await restTogether(knight);
		expect(chooseCompany).not.toHaveBeenCalled();
	});

	it("rests nobody when the window is closed or everybody is unticked", async () => {
		const [knight, steed] = [someone("Knight", 0), someone("Steed", 0)];
		riding(null, [knight, [steed]]);
		for (const answer of [null, []]) {
			chooseCompany.mockResolvedValueOnce(answer);
			expect(await restTogether(knight)).toBeNull();
		}
		expect(knight.update).not.toHaveBeenCalled();
		expect(updateActors).not.toHaveBeenCalled();
	});

	it("rests the one left ticked as they'd rest alone", async () => {
		const [knight, steed] = [someone("Knight", 0), someone("Steed", 0)];
		riding(null, [knight, [steed]]);
		chooseCompany.mockResolvedValueOnce([{ actor: steed }]);
		expect(await restTogether(knight)).toEqual([steed]);
		expect(steed.update).toHaveBeenCalledOnce();
		expect(knight.update).not.toHaveBeenCalled();
	});
});
