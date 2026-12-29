import { describe, expect, it } from "vitest";
import { COMPANY_STARTS, arrivalHexes, companyButtonPlacement, companyStart, realmStart, rollArrival } from "../../module/rules/company.js";
import { LAKE } from "../../module/rules/realm.js";
import { allHexes, hexIndex, realmGeometry } from "../../module/rules/realm-geometry.js";

const realm = (holdings) => ({ holdings });
const at = (col, row, seat = false) => ({ hex: { col, row }, seat });

describe("COMPANY_STARTS", () => {
	it("is the book's three Starts, in its order", () => {
		expect(COMPANY_STARTS).toEqual(["wanderer", "courtier", "ruler"]);
	});
});

describe("realmStart", () => {
	it("gives the Start the only Realm remembers", () => {
		expect(realmStart([{ start: "courtier" }])).toBe("courtier");
	});

	it("asks the Realm in view first, then the active one, then the one made last", () => {
		const older = { start: "ruler" };
		const active = { start: "courtier", active: true };
		const viewed = { start: "wanderer", viewed: true };
		expect(realmStart([older, active, viewed])).toBe("wanderer");
		expect(realmStart([older, active, { start: "ruler" }])).toBe("courtier");
		expect(realmStart([{ start: "courtier" }, older])).toBe("ruler");
	});

	it("passes over a Realm in view that remembers no Start", () => {
		expect(realmStart([{ start: "courtier" }, { viewed: true }])).toBe("courtier");
	});

	it("gives null where no Realm remembers one, or only one that isn't a Start", () => {
		expect(realmStart([])).toBeNull();
		expect(realmStart([{}, { start: "pilgrim", viewed: true }])).toBeNull();
		expect(realmStart(null)).toBeNull();
	});
});

describe("companyStart", () => {
	const full = realm([at(8, 2), at(3, 4, true), at(5, 9)]);

	it("seats a Courtier at the Seat of Power", () => {
		expect(companyStart(full, "courtier")).toEqual({ col: 3, row: 4 });
	});

	it("leaves a Wanderer and a Ruler for the Referee to place, as the book names no hex for them", () => {
		expect(companyStart(full, "wanderer")).toBeNull();
		expect(companyStart(full, "ruler")).toBeNull();
	});

	it("leaves a Courtier for the Referee to place when the Realm has no Seat", () => {
		expect(companyStart(realm([at(8, 2)]), "courtier")).toBeNull();
		expect(companyStart(null, "courtier")).toBeNull();
	});
});

describe("arrivalHexes", () => {
	const g = realmGeometry();
	const onEdge = ({ col, row }) => col === 1 || row === 1 || col === g.cols || row === g.rows;

	it("is every hex along the Realm's edge, and none within it", () => {
		const hexes = arrivalHexes(null, g);
		expect(hexes).toEqual(allHexes(g).filter(onEdge));
		expect(hexes).toHaveLength((2 * g.cols) + (2 * g.rows) - 4);
	});

	it("follows a Realm of another size or layout", () => {
		const rows = realmGeometry({ cols: 5, rows: 4, layout: "oddRows" });
		expect(arrivalHexes(null, rows)).toHaveLength(14);
	});

	it("takes in the lakes on the edge, unless dry land is asked for", () => {
		const terrain = allHexes(g).map(() => 1);
		terrain[hexIndex(g, { col: 1, row: 1 })] = LAKE;
		expect(arrivalHexes({ terrain }, g)).toEqual(allHexes(g).filter(onEdge));

		const hexes = arrivalHexes({ terrain }, g, { dry: true });
		expect(hexes).not.toContainEqual({ col: 1, row: 1 });
		expect(hexes).toHaveLength((2 * g.cols) + (2 * g.rows) - 5);
	});

	it("brings them ashore on an island, on the dry hexes nearest the edge", () => {
		// Sea two hexes deep all round, and one hex of it reaching a third hex in.
		const deep = ({ col, row }) => Math.min(col - 1, row - 1, g.cols - col, g.rows - row);
		const bay = { col: 6, row: 3 };
		const terrain = allHexes(g).map((hex) => (deep(hex) < 2 || (hex.col === bay.col && hex.row === bay.row) ? LAKE : 1));
		const hexes = arrivalHexes({ terrain }, g, { dry: true });
		expect(hexes.length).toBeGreaterThan(0);
		expect(hexes.every((hex) => deep(hex) === 2)).toBe(true);
		expect(hexes).not.toContainEqual(bay);
		// The whole third ring but the bay.
		expect(hexes).toHaveLength(allHexes(g).filter((hex) => deep(hex) === 2).length - 1);
	});

	it("leaves them the edge of a Realm that is water through and through", () => {
		const drowned = allHexes(g).map(() => LAKE);
		expect(arrivalHexes({ terrain: drowned }, g, { dry: true })).toEqual(allHexes(g).filter(onEdge));
	});
});

describe("rollArrival", () => {
	const g = realmGeometry();

	it("rolls one of the hexes along the edge", () => {
		const hexes = arrivalHexes(null, g);
		expect(rollArrival(null, g, { random: { pick: (list) => list[0] } })).toEqual(hexes[0]);
		expect(rollArrival(null, g, { random: { pick: (list) => list.at(-1) } })).toEqual(hexes.at(-1));
		expect(hexes).toContainEqual(rollArrival(null, g));
	});

	it("rolls a lake only where dry land isn't asked for", () => {
		const terrain = allHexes(g).map(() => 1);
		terrain[hexIndex(g, { col: 1, row: 1 })] = LAKE;
		const random = { pick: (list) => list[0] };
		expect(rollArrival({ terrain }, g, { random })).toEqual({ col: 1, row: 1 });
		expect(rollArrival({ terrain }, g, { dry: true, random })).not.toEqual({ col: 1, row: 1 });
	});
});

describe("companyButtonPlacement", () => {
	const map = { left: 200, right: 800, top: 300, bottom: 900 };
	const button = { width: 160, height: 32 };

	it("centres the button over the map, above its top edge", () => {
		expect(companyButtonPlacement(map, button)).toEqual({ left: 420, top: 300 - 12 - 32 });
	});

	it("drops below the scene navigation when the map is panned up under it", () => {
		expect(companyButtonPlacement({ ...map, top: 20 }, { ...button, ceiling: 60 })).toEqual({ left: 420, top: 72 });
	});

	it("never leaves the button adrift below the map, whatever stands at the top of the screen", () => {
		// A tall thing at the top of the screen would otherwise push it past the foot of a small map.
		const small = { left: 200, right: 800, top: 100, bottom: 240 };
		expect(companyButtonPlacement(small, { ...button, ceiling: 540 }).top).toBe(240 - 12 - 32);
		// And a map wholly under it keeps the button over its top edge rather than anywhere else.
		expect(companyButtonPlacement({ ...small, top: 700, bottom: 900 }, { ...button, ceiling: 540 }).top).toBe(700 - 12 - 32);
	});

	it("grows the gap and the button with the interface scale", () => {
		const { left, top } = companyButtonPlacement(map, { ...button, scale: 1.5 });
		expect(left).toBe(Math.round(500 - (160 * 1.5 / 2)));
		expect(top).toBe(300 - (12 * 1.5) - (32 * 1.5));
	});
});
