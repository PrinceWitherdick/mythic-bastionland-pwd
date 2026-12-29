import { describe, expect, it } from "vitest";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { generateRealm } from "../../module/rules/realm-generator.js";
import { ROLLS_KEPT, addRoll, realmSketch, rollName, startRolls, turnTo, withShown } from "../../module/rules/realm-rolls.js";
import { realmPalette } from "../../module/rules/realm-skins.js";

/** A Realm, as far as the list tells one from another. */
const realm = (seed) => ({ seed });

describe("the Realms rolled while looking for one to keep", () => {
	it("starts with the Realm on the map", () => {
		const first = realm("first");
		expect(startRolls(first)).toEqual({ realms: [first], at: 0, had: 0, dropped: 0 });
	});

	it("puts each new roll at the end, and on the map", () => {
		const rolls = addRoll(addRoll(startRolls(realm("a")), realm("b")), realm("c"));
		expect(rolls.realms.map(({ seed }) => seed)).toEqual(["a", "b", "c"]);
		expect(rolls.at).toBe(2);
	});

	it("goes back to one rolled earlier without losing those after it", () => {
		const rolls = turnTo(addRoll(addRoll(startRolls(realm("a")), realm("b")), realm("c")), 0, realm("a"));
		expect(rolls.at).toBe(0);
		expect(rolls.realms).toHaveLength(3);
		// Rolled again from there, the new one still goes to the end.
		const again = addRoll(rolls, realm("d"));
		expect(again.realms.map(({ seed }) => seed)).toEqual(["a", "b", "c", "d"]);
		expect(again.at).toBe(3);
	});

	it("keeps the Realm on the map as it stands now, such as with its Myths settled", () => {
		const settled = { seed: "b", myths: ["chosen"] };
		const rolls = withShown(addRoll(startRolls(realm("a")), realm("b")), settled);
		expect(rolls.realms[1]).toBe(settled);
		expect(rolls.realms[0].seed).toBe("a");
		// Gone back to, a Realm is kept as it was laid.
		const laid = { seed: "a", laid: true };
		expect(turnTo(rolls, 0, laid).realms[0]).toBe(laid);
	});

	it("lets the oldest roll go once there are too many, and the rest keep their numbers", () => {
		let rolls = startRolls(realm("1"));
		for (let roll = 2; roll <= 5; roll++) rolls = addRoll(rolls, realm(String(roll)), 3);
		expect(rolls.realms.map(({ seed }) => seed)).toEqual(["3", "4", "5"]);
		expect(rolls.at).toBe(2);
		expect(rolls.realms.map((_, index) => rollName(rolls, index).number)).toEqual([3, 4, 5]);
		expect(ROLLS_KEPT).toBeGreaterThanOrEqual(12);
	});

	it("never lets go of the Realm that stood on the map before anything was rolled", () => {
		const had = realm("had");
		let rolls = startRolls(realm("1"), [had]);
		expect(rolls.at).toBe(1);
		for (let roll = 2; roll <= 6; roll++) rolls = addRoll(rolls, realm(String(roll)), 2);
		expect(rolls.realms.map(({ seed }) => seed)).toEqual(["had", "5", "6"]);
		expect(rollName(rolls, 0)).toMatchObject({ had: true });
		expect(rollName(rolls, 1)).toEqual({ had: false, number: 5 });
		expect(rollName(rolls, 2)).toEqual({ had: false, number: 6 });
	});
});

describe("a Realm drawn small", () => {
	const g = realmGeometry();
	const palette = realmPalette("parchment");
	const rolled = generateRealm({ seed: "sketch", geometry: g });
	const sketch = realmSketch(rolled, g, palette);

	it("is a drawing of the whole map, named by what holds it", () => {
		expect(sketch.startsWith("<svg ")).toBe(true);
		expect(sketch).toContain(`viewBox="0 0 ${g.width} ${g.height}"`);
		expect(sketch).toContain('aria-hidden="true"');
		// Nothing to read in it: no text under the size floor.
		expect(sketch).not.toContain("<text");
	});

	it("fills every hex in its terrain's colour, one shape to a colour", () => {
		// A colour set gives terrains of one kind of ground the same colour, so there are fewer colours than terrains.
		const colours = new Set(rolled.terrain.map((terrain) => palette.solid[terrain - 1]));
		const paths = sketch.match(/<path /g) ?? [];
		expect(paths).toHaveLength(colours.size);
		for (const colour of colours) expect(sketch).toContain(`fill="${colour}" stroke="${colour}"`);
		// Each hex is closed once.
		expect(sketch.match(/Z/g)).toHaveLength(g.cols * g.rows);
	});

	it("draws each river, and a dot for each Holding with the Seat of Power in the accent", () => {
		expect(sketch.match(/<polyline /g)).toHaveLength(rolled.rivers.filter((river) => river.length > 1).length);
		expect(sketch.match(/<circle /g)).toHaveLength(rolled.holdings.length);
		expect(sketch.match(new RegExp(`<circle [^>]*fill="${palette.accent}"`, "g"))).toHaveLength(rolled.holdings.filter(({ seat }) => seat).length);
	});

	it("shows nothing the players haven't found: no Myth, Landmark or Barrier", () => {
		const bare = realmSketch({ ...rolled, myths: [], landmarks: [], barriers: [] }, g, palette);
		expect(bare).toBe(sketch);
	});

	it("draws a Realm with nothing on it yet as bare paper", () => {
		const blank = realmSketch({ terrain: [], rivers: [], holdings: [] }, g, palette);
		expect(blank.match(/<path /g)).toHaveLength(1);
		expect(blank).toContain(`fill="${palette.paper}"`);
		expect(blank).not.toContain("<polyline");
		expect(blank).not.toContain("<circle");
	});

	it("tells two rolls apart", () => {
		expect(realmSketch(generateRealm({ seed: "another", geometry: g }), g, palette)).not.toBe(sketch);
	});
});
