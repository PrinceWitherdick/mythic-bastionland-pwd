import { describe, expect, it } from "vitest";
import { CUP, STRAW, lipAt } from "../../module/rules/straw-art.js";
import { STRAW_SIZES, asDraw, clearLift, drawerNow, isTaken, mayPull, newDraw, pull, pulledStraws, shortDrawer, shuffled, strawLayout, strawsLeft } from "../../module/rules/straws.js";

const knights = (count) => Array.from({ length: count }, (_, index) => ({ actorId: `k${index}`, name: `Knight ${index}`, img: `k${index}.webp` }));

/** A source of numbers that gives each of these in turn, then the last for ever. */
const fixed = (...values) => {
	let index = 0;
	return () => values[Math.min(index++, values.length - 1)];
};

describe("newDraw", () => {
	it("calls on every Knight once, with a straw for each", () => {
		const draw = newDraw(knights(5), { id: "a", random: fixed(0.9, 0.1, 0.5, 0.3) });
		expect(draw.order.map((drawer) => drawer.actorId).sort()).toEqual(["k0", "k1", "k2", "k3", "k4"]);
		expect(draw.straws).toEqual([null, null, null, null, null]);
		expect(draw).toMatchObject({ id: "a", turn: 0, ended: false });
	});

	it("needs two Knights", () => {
		expect(newDraw(knights(1), { id: "a" })).toBeNull();
		expect(newDraw([], { id: "a" })).toBeNull();
	});

	it("keeps nothing of a Knight but who they are and their picture", () => {
		const draw = newDraw([{ actorId: "a", name: "A", img: "a.webp", squire: true }, { actorId: "b", name: "B", img: "b.webp" }], { id: "x" });
		for (const drawer of draw.order) expect(Object.keys(drawer).sort()).toEqual(["actorId", "img", "name"]);
	});
});

describe("shuffled", () => {
	it("keeps everything, and leaves the list it was given alone", () => {
		const list = [1, 2, 3, 4];
		expect(shuffled(list, fixed(0.2, 0.7, 0.4)).sort()).toEqual([1, 2, 3, 4]);
		expect(list).toEqual([1, 2, 3, 4]);
	});
});

describe("pull", () => {
	it("moves on to the next Knight after a long straw", () => {
		const draw = newDraw(knights(3), { id: "a" });
		const after = pull(draw, 1, () => 0.99);
		expect(after.straws[1]).toEqual({ by: 0, short: false });
		expect(after).toMatchObject({ turn: 1, ended: false });
		expect(drawerNow(after)).toEqual(draw.order[1]);
		expect(strawsLeft(after)).toBe(2);
	});

	it("ends the draw on the short straw, with whoever pulled it", () => {
		const draw = newDraw(knights(3), { id: "a" });
		const after = pull(pull(draw, 0, () => 0.99), 2, () => 0);
		expect(after.ended).toBe(true);
		expect(drawerNow(after)).toBeNull();
		expect(shortDrawer(after)).toEqual(draw.order[1]);
		expect(pulledStraws(after).map(({ slot, short }) => [slot, short])).toEqual([[0, false], [2, true]]);
	});

	it("makes the last straw the short one, whatever is rolled", () => {
		let draw = newDraw(knights(3), { id: "a" });
		draw = pull(draw, 0, () => 0.99);
		draw = pull(draw, 1, () => 0.99);
		draw = pull(draw, 2, () => 0.99);
		expect(draw.ended).toBe(true);
		expect(shortDrawer(draw)).toEqual(draw.order[2]);
	});

	it("refuses a straw already out, one that isn't there, and any once the draw has ended", () => {
		const draw = pull(newDraw(knights(3), { id: "a" }), 0, () => 0.99);
		expect(pull(draw, 0)).toBeNull();
		expect(pull(draw, 3)).toBeNull();
		expect(pull(draw, -1)).toBeNull();
		expect(pull(draw, 1.5)).toBeNull();
		expect(pull(draw, NaN)).toBeNull();
		expect(pull(pull(draw, 1, () => 0), 2)).toBeNull();
	});

	it("leaves the draw it was given as it was", () => {
		const draw = newDraw(knights(2), { id: "a" });
		pull(draw, 0, () => 0);
		expect(draw.straws).toEqual([null, null]);
	});

	// A pull is short one time in as many as there are straws left. Worked through exactly,
	// each Knight's chance of the short straw is then one in the number of Knights.
	it.each([2, 3, 5, 8])("gives each of %i Knights the same chance of the short straw", (count) => {
		let reached = 1;
		for (let turn = 0; turn < count; turn++) {
			const left = count - turn;
			expect(reached / left).toBeCloseTo(1 / count, 12);
			reached *= 1 - 1 / left;
		}
		expect(reached).toBeCloseTo(0, 12);
	});

	it("rolls against one in the straws left", () => {
		const draw = newDraw(knights(4), { id: "a" });
		expect(pull(draw, 0, () => 0.2499).ended).toBe(true);
		expect(pull(draw, 0, () => 0.25).ended).toBe(false);
		const next = pull(draw, 0, () => 0.9);
		expect(pull(next, 1, () => 0.3332).ended).toBe(true);
		expect(pull(next, 1, () => 0.3334).ended).toBe(false);
	});
});

describe("mayPull", () => {
	const draw = newDraw(knights(3), { id: "a", random: () => 0.99 });
	const turn = draw.order[0].actorId;

	it("lets a player pull for their own Knight on its turn only", () => {
		expect(mayPull(draw, { isGM: false, owns: (id) => id === turn })).toBe(true);
		expect(mayPull(draw, { isGM: false, owns: (id) => id === draw.order[1].actorId })).toBe(false);
	});

	it("lets the Referee pull for anyone", () => {
		expect(mayPull(draw, { isGM: true, owns: () => false })).toBe(true);
	});

	it("lets nobody pull once the draw has ended", () => {
		const ended = pull(draw, 0, () => 0);
		expect(mayPull(ended, { isGM: true, owns: () => true })).toBe(false);
	});
});

describe("asDraw", () => {
	it("knows a draw from the empty setting and from anything else", () => {
		const draw = newDraw(knights(2), { id: "a" });
		expect(asDraw(draw)).toBe(draw);
		for (const not of [null, undefined, {}, "draw", { id: "a" }, { ...draw, straws: [null] }, { ...draw, turn: "0" }]) expect(asDraw(not)).toBeNull();
	});
});

describe("strawLayout", () => {
	it("stands the straws across the mouth, leaning outward as a fan", () => {
		const layout = strawLayout(5);
		expect(layout.map((place) => place.across)).toEqual([0, 0.25, 0.5, 0.75, 1]);
		expect(layout[0].lean).toBeLessThan(0);
		expect(layout[4].lean).toBeGreaterThan(0);
		expect(layout.map((place) => place.flip)).toEqual([true, true, false, false, false]);
		for (let index = 1; index < layout.length; index++) expect(layout[index].lean).toBeGreaterThan(layout[index - 1].lean);
	});

	it("stands a lone straw in the middle", () => {
		expect(strawLayout(1)[0].across).toBe(0.5);
	});

	it("never leans a straw past where it would lie down", () => {
		for (const count of [2, 6, 12, 20]) for (const { lean } of strawLayout(count)) expect(Math.abs(lean)).toBeLessThan(35);
	});
});

describe("the sizes", () => {
	// Else a short straw's foot would show while it could still be put back, and give it away.
	it("takes a straw before a short one's foot leaves the cup", () => {
		expect(STRAW_SIZES.take).toBeLessThan(STRAW_SIZES.short - STRAW_SIZES.showing);
		expect(isTaken(STRAW_SIZES.take)).toBe(true);
		expect(isTaken(STRAW_SIZES.take - 0.01)).toBe(false);
	});

	it("makes the short straw plainly shorter, and brings either clear of the cup", () => {
		expect(STRAW_SIZES.long - STRAW_SIZES.short).toBeGreaterThan(0.25);
		expect(clearLift(true)).toBeLessThan(clearLift(false));
		expect(clearLift(true)).toBeGreaterThan(STRAW_SIZES.short - STRAW_SIZES.showing);
	});

	it("shows only the ear and some stem above the lip, the same for every straw", () => {
		expect(STRAW_SIZES.showing).toBeGreaterThan(STRAW_SIZES.ear);
	});

	it("hides a long straw's foot inside the cup, and has picture enough for its length", () => {
		const deepest = Math.max(...CUP.lip.map(([, y]) => y));
		expect(STRAW_SIZES.long - STRAW_SIZES.showing).toBeLessThan(1 - deepest);
		expect(STRAW_SIZES.ear / STRAW.ear).toBeGreaterThanOrEqual(STRAW_SIZES.long);
	});
});

describe("lipAt", () => {
	it("follows the front of the cup's mouth, and holds its ends beyond it", () => {
		const [first] = CUP.lip;
		const last = CUP.lip.at(-1);
		expect(lipAt(first[0])).toBe(first[1]);
		expect(lipAt(0)).toBe(first[1]);
		expect(lipAt(1)).toBe(last[1]);
		const [x0, y0] = CUP.lip[2];
		const [x1, y1] = CUP.lip[3];
		expect(lipAt((x0 + x1) / 2)).toBeCloseTo((y0 + y1) / 2, 10);
	});

	it("has the straws stand within the mouth", () => {
		expect(CUP.mouth[0]).toBeGreaterThanOrEqual(CUP.lip[0][0]);
		expect(CUP.mouth[1]).toBeLessThanOrEqual(CUP.lip.at(-1)[0]);
		expect(CUP.mouth[0]).toBeLessThan(CUP.mouth[1]);
	});
});
