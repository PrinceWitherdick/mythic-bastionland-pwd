import { beforeEach, describe, expect, it } from "vitest";
import { describeHexNotes, foggedSummary, readoutLine, readoutPlacement } from "../../module/canvas/hex-readout.js";

const summary = (more = {}) => ({ hex: { col: 5, row: 7 }, terrain: null, holding: null, myth: null, landmark: null, ...more });

beforeEach(() => {
	globalThis.game = {
		i18n: {
			localize: (key) => key,
			format: (key, data) => `${key}(${Object.values(data).join(",")})`
		}
	};
});

describe("describeHexNotes", () => {
	it("gives what the players were told and their note, each cut short to fit", () => {
		expect(describeHexNotes()).toBe("");
		expect(describeHexNotes({ told: "Old stones." })).toBe("bastionland.realm.readout.told(Old stones.)");
		expect(describeHexNotes({ told: "Old stones.", party: "A ford" })).toBe("bastionland.realm.readout.told(Old stones.) · bastionland.realm.readout.party(A ford)");
		const long = describeHexNotes({ party: "word ".repeat(40) });
		expect(long.endsWith("…)")).toBe(true);
		expect(long.length).toBeLessThan(180);
	});
});

/** The line as it reads, with the ring in it left out. */
const describeHex = (...args) => readoutLine(...args).join("");

describe("readoutLine", () => {
	it("names only what's in the hex unless the column and row are asked for", () => {
		expect(describeHex(summary())).toBe("");
		expect(describeHex(summary({ terrain: "forest" }))).toBe("bastionland.realm.terrain.forest");
	});

	it("leads with the column and row when the GM has turned them on", () => {
		expect(describeHex(summary(), { coordinates: true })).toBe("bastionland.realm.readout.coordinates(5,7)");
		expect(describeHex(summary({ terrain: "forest" }), { coordinates: true })).toBe("bastionland.realm.readout.coordinates(5,7) bastionland.realm.terrain.forest");
	});

	it("leads with a hex's name, its column and row after it, set off from what's there", () => {
		expect(describeHex(summary({ terrain: "bog" }), { name: "The Weeping Fen" })).toBe("The Weeping Fen · bastionland.realm.terrain.bog");
		expect(describeHex(summary({ terrain: "bog" }), { name: "The Weeping Fen", coordinates: true }))
			.toBe("The Weeping Fen bastionland.realm.readout.coordinates(5,7) · bastionland.realm.terrain.bog");
		expect(describeHex(summary(), { name: "The Weeping Fen" })).toBe("The Weeping Fen");
	});

	it("marks for a GM the terrain and Holding hidden by hand", () => {
		const text = describeHex(summary({ terrain: "forest", terrainRevealed: false, holding: { style: "town", name: "Oakwall", seat: false, revealed: false } }));
		expect(text).toBe("bastionland.realm.readout.hidden(bastionland.realm.terrain.forest) · bastionland.realm.readout.hidden(Oakwall)");
	});

	it("says something stands where it was seen from afar, in the Referee's words if they wrote any", () => {
		expect(describeHex(summary({ terrain: "hills" }), { sighted: { note: "" } })).toBe("bastionland.realm.terrain.hills · bastionland.seenFromAfar.readout");
		expect(describeHex(summary(), { sighted: { note: "a structure, smoke rising" } })).toBe("bastionland.seenFromAfar.readoutNote(a structure, smoke rising)");
	});

	it("parts the line where the ring stands, right before what was seen from afar", () => {
		const sighted = { note: "" };
		const seen = "bastionland.seenFromAfar.readout";
		expect(readoutLine(summary({ terrain: "hills" }), { sighted, visited: true })).toEqual(["bastionland.realm.terrain.hills · ", `${seen} · bastionland.realm.readout.visited`]);
		expect(readoutLine(summary(), { sighted })).toEqual(["", seen]);
		expect(readoutLine(summary(), { sighted, coordinates: true })).toEqual(["bastionland.realm.readout.coordinates(5,7) ", seen]);
		expect(readoutLine(summary(), { sighted, name: "The Weeping Fen" })).toEqual(["The Weeping Fen · ", seen]);
		expect(readoutLine(summary({ terrain: "hills" }), { visited: true })).toEqual(["bastionland.realm.terrain.hills · bastionland.realm.readout.visited", ""]);
	});

	it("ends with visited where the Company has been", () => {
		expect(describeHex(summary({ terrain: "hills" }), { visited: true })).toBe("bastionland.realm.terrain.hills · bastionland.realm.readout.visited");
		expect(describeHex(summary(), { coordinates: true, visited: true })).toBe("bastionland.realm.readout.coordinates(5,7) bastionland.realm.readout.visited");
	});
});

describe("a hex in the Fog of War", () => {
	const known = summary({ terrain: "forest", holding: { style: "town", name: "Oakwall", seat: false, revealed: true }, myth: { number: 3, revealed: true } });

	it("tells only where it is, and what was seen there from afar", () => {
		const fogged = foggedSummary(known, false);
		expect(fogged).toEqual({ hex: { col: 5, row: 7 }, holding: null });
		expect(describeHex(fogged, { unexplored: true })).toBe("bastionland.realmFog.readout.unexplored");
		expect(describeHex(fogged, { unexplored: true, coordinates: true, sighted: { note: "" } }))
			.toBe("bastionland.realm.readout.coordinates(5,7) bastionland.realmFog.readout.unexplored · bastionland.seenFromAfar.readout");
	});

	it("names its Holding while the Holdings show through", () => {
		const fogged = foggedSummary(known, true);
		expect(describeHex(fogged, { unexplored: true })).toBe("bastionland.realmFog.readout.unexplored · Oakwall");
	});
});

describe("readoutPlacement", () => {
	const screen = { left: 50, top: 40, right: 1500, bottom: 1000 };
	const map = { left: 300, top: 100, right: 1100, bottom: 700 };
	const chip = { width: 200, height: 30, screen };

	it("stands centred under the map's foot", () => {
		expect(readoutPlacement(map, chip)).toEqual({ left: 600, top: 712 });
	});

	it("stays above the hotbar when the map runs off the foot of the screen", () => {
		expect(readoutPlacement({ ...map, bottom: 1400 }, { ...chip, floor: 950 })).toEqual({ left: 600, top: 908 });
	});

	it("stays inside the room at the sides", () => {
		expect(readoutPlacement({ ...map, left: -900, right: -100 }, chip).left).toBe(50);
		expect(readoutPlacement({ ...map, left: 1400, right: 2200 }, chip).left).toBe(1300);
	});

	it("stands under Finish, or over it where the hotbar leaves no room below", () => {
		const under = { top: 712, bottom: 750 };
		expect(readoutPlacement(map, { ...chip, under }).top).toBe(762);
		expect(readoutPlacement(map, { ...chip, under, floor: 780 }).top).toBe(670);
	});
});
