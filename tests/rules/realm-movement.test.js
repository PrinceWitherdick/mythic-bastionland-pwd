import { describe, expect, it } from "vitest";
import { edgeKey, hexCentre, hexDistance, hexLine, realmGeometry } from "../../module/rules/realm-geometry.js";
import { barriersMet, movePathProblem, openWay, realmMoveProblem, wayOpen } from "../../module/rules/realm-movement.js";

const g = realmGeometry();
const hex = (col, row) => ({ col, row });

describe("realmMoveProblem", () => {
	const barriers = new Set([edgeKey(hex(1, 1), hex(2, 1))]);

	it("refuses a step across a Barrier and allows one beside it", () => {
		expect(realmMoveProblem(g, barriers, hex(1, 1), hex(2, 1))).toBe("barrier");
		expect(realmMoveProblem(g, barriers, hex(2, 1), hex(1, 1))).toBe("barrier");
		expect(realmMoveProblem(g, barriers, hex(1, 1), hex(1, 2))).toBeNull();
	});

	it("refuses a longer move when every shortest way there crosses a Barrier", () => {
		// Along the top row the only way from (1,1) to (3,1) in two steps is through (2,1).
		expect(realmMoveProblem(g, barriers, hex(1, 1), hex(3, 1))).toBe("barrier");
	});

	it("allows a longer move while any shortest way is clear", () => {
		const oneWayBlocked = new Set([edgeKey(hex(2, 2), hex(3, 3))]);
		expect(realmMoveProblem(g, oneWayBlocked, hex(2, 2), hex(3, 4))).toBeNull();
		const bothBlocked = new Set([...oneWayBlocked, edgeKey(hex(2, 2), hex(2, 3))]);
		expect(realmMoveProblem(g, bothBlocked, hex(2, 2), hex(3, 4))).toBe("barrier");
	});

	it("allows going round a Barrier a hex at a time", () => {
		const detour = [hex(1, 1), hex(1, 2), hex(2, 2), hex(2, 1)];
		detour.slice(1).forEach((to, index) => expect(realmMoveProblem(g, barriers, detour[index], to)).toBeNull());
	});

	it("names the Barriers a refused move ran into, and only those", () => {
		const across = edgeKey(hex(2, 2), hex(3, 3));
		const down = edgeKey(hex(2, 2), hex(2, 3));
		const elsewhere = edgeKey(hex(8, 8), hex(8, 9));
		expect(barriersMet(g, new Set([across, down, elsewhere]), hex(2, 2), hex(3, 4)).sort()).toEqual([across, down].sort());
		expect(barriersMet(g, barriers, hex(1, 1), hex(2, 1))).toEqual([edgeKey(hex(1, 1), hex(2, 1))]);
		expect(barriersMet(g, barriers, hex(1, 1), null)).toEqual([]);
	});

	it("refuses leaving the Realm, but lets a token come onto it", () => {
		expect(realmMoveProblem(g, barriers, hex(1, 1), null)).toBe("offMap");
		expect(realmMoveProblem(g, barriers, hex(12, 1), hex(13, 1))).toBe("offMap");
		expect(realmMoveProblem(g, barriers, null, hex(4, 4))).toBeNull();
		expect(realmMoveProblem(g, barriers, hex(4, 4), hex(4, 4))).toBeNull();
	});
});

describe("movePathProblem", () => {
	const barriers = new Set([edgeKey(hex(5, 5), hex(5, 6))]);
	const centre = (col, row) => hexCentre(g, hex(col, row));

	it("allows a clear path", () => {
		expect(movePathProblem(g, barriers, [centre(4, 4), centre(4, 5), centre(4, 7)])).toBeNull();
	});

	it("names the first step that is refused", () => {
		expect(movePathProblem(g, barriers, [centre(5, 4), centre(5, 5), centre(5, 6)]))
			.toEqual({ reason: "barrier", from: hex(5, 5), to: hex(5, 6) });
		expect(movePathProblem(g, barriers, [centre(2, 2), { x: 230.94, y: 10 }]))
			.toEqual({ reason: "offMap", from: hex(2, 2), to: null });
	});
});

describe("wayOpen", () => {
	const barriers = new Set([edgeKey(hex(3, 3), hex(4, 3))]);

	it("is open a hex at a time across the Realm", () => {
		expect(wayOpen(g, barriers, hex(3, 3), [hex(4, 2), hex(5, 3)])).toBe(true);
		expect(wayOpen(g, null, hex(3, 3), [hex(4, 3), hex(4, 3), hex(5, 3)])).toBe(true);
		// From nowhere on the Realm, the first hex is where the way starts.
		expect(wayOpen(g, barriers, null, [hex(4, 3), hex(5, 3)])).toBe(true);
	});

	it("is shut by a Barrier, a hex off the Realm or a step further than the next hex", () => {
		expect(wayOpen(g, barriers, hex(3, 3), [hex(4, 3), hex(5, 3)])).toBe(false);
		expect(wayOpen(g, barriers, hex(9, 1), [null, hex(11, 1)])).toBe(false);
		expect(wayOpen(g, barriers, hex(9, 1), [hex(10, 0), hex(11, 1)])).toBe(false);
		expect(wayOpen(g, barriers, hex(2, 2), [hex(5, 2)])).toBe(false);
	});
});

describe("openWay", () => {
	const from = hex(2, 2);
	const to = hex(5, 6);
	const line = hexLine(g, from, to);
	const steps = (way) => way.map((step, index) => edgeKey(index ? way[index - 1] : from, step));

	it("follows the straight line where nothing bars it", () => {
		expect(openWay(g, new Set(), from, to)).toEqual(line);
		expect(openWay(g, null, from, to)).toEqual(line);
		expect(openWay(g, new Set([edgeKey(hex(9, 9), hex(9, 10))]), from, to)).toEqual(line);
	});

	it("goes round a Barrier across the line by a shortest way that crosses none", () => {
		const barriers = new Set([edgeKey(line[0], line[1])]);
		expect(realmMoveProblem(g, barriers, from, to)).toBeNull();
		const way = openWay(g, barriers, from, to);
		expect(way).toHaveLength(line.length);
		expect(way.at(-1)).toEqual(to);
		expect(way).not.toEqual(line);
		for (const step of steps(way)) expect(barriers.has(step)).toBe(false);
		way.forEach((step, index) => expect(hexDistance(g, index ? way[index - 1] : from, step)).toBe(1));
	});

	it("keeps to the line where every shortest way is barred", () => {
		expect(openWay(g, new Set([edgeKey(hex(1, 1), hex(2, 1))]), hex(1, 1), hex(3, 1))).toEqual(hexLine(g, hex(1, 1), hex(3, 1)));
	});
});
