import { beforeEach, describe, expect, it, vi } from "vitest";
import { INK_HEX, PAPER_HEX } from "../../module/rules/colour.js";
import { hexCentre, hexKey, realmGeometry } from "../../module/rules/realm-geometry.js";

const g = realmGeometry({ cols: 7, rows: 1 });
const west = { id: "west", hex: { col: 1, row: 1 } };
const middle = { id: "middle", hex: { col: 4, row: 1 } };
const east = { id: "east", hex: { col: 7, row: 1 } };

/** The hexes whose Holdings this client can't see, and whether the Realm is being drawn. */
let unseen;
let drawing;
/** The Knight ruling the west, and the colour of their heraldry. */
let ruler;
let colour;
/** The lines on the map: each Graphics' styles, and the corners drawn. */
let layer;

class FakeDisplay {
	children = [];
	addChild(child) {
		this.children.push(child);
		child.parent = this;
		return child;
	}
	removeChildren() {
		return this.children.splice(0);
	}
	destroy() {}
}
class FakeGraphics extends FakeDisplay {
	styles = [];
	corners = 0;
	lineStyle(style) {
		this.styles.push(style);
	}
	drawPolygon(points) {
		this.corners += points.length;
	}
}
globalThis.PIXI = { Container: FakeDisplay, Graphics: FakeGraphics, LINE_JOIN: { ROUND: "round" } };

vi.mock("../../module/actions/holding-ruler.js", () => ({ rulersOf: (_scene, { id }) => (id === "west" ? [{ knight: ruler }] : []) }));
vi.mock("../../module/actions/realm-fog.js", () => ({ realmSeen: () => ({ holdings: [west, middle, east].filter(({ hex }) => !unseen.has(hexKey(hex))) }) }));
vi.mock("../../module/actions/realm.js", () => ({
	getRealm: () => ({ realm: { holdings: [west, middle, east] } }),
	isDrawingRealm: () => drawing,
	isRealmScene: Boolean,
	sceneGeometry: () => g
}));
const armsColour = vi.fn(async () => colour);
vi.mock("../../module/canvas/arms-colour.js", () => ({ armsColour: (...args) => armsColour(...args) }));

const { attachHoldingBorders, updateHoldingBorders } = await import("../../module/canvas/holding-borders.js");

/** The pointer moves to a hex, or off the map. */
async function pointAt(hex) {
	canvas.mousePosition = hex ? hexCentre(g, hex) : { x: -500, y: -500 };
	canvas.move();
	await new Promise((resolve) => setTimeout(resolve, 0));
	layer = canvas.interface.children[0];
	return layer?.children[0] ?? null;
}

beforeEach(() => {
	[unseen, drawing, ruler, colour] = [new Set(), false, { system: { heraldry: "arms.webp", heraldryShape: "kite" } }, "#b0261e"];
	armsColour.mockClear();
	globalThis.game = { user: { isGM: true } };
	globalThis.canvas = { ready: true, scene: { id: "s" }, interface: new FakeDisplay(), stage: { on: (_name, listener) => { canvas.move = listener; }, off: () => {} } };
	attachHoldingBorders();
});

describe("a Holding pointed at", () => {
	it("shows the borders of its land in its ruler's colour, edged in ink, till the pointer leaves it", async () => {
		const line = await pointAt(west.hex);
		expect(armsColour).toHaveBeenCalledWith("arms.webp", "kite");
		expect(line.styles.map(({ color }) => color)).toEqual([INK_HEX, 0xb0261e]);
		// Its own hex and the one beyond: ten corners round the two, for the edging and the line.
		expect(line.corners).toBe(20);
		expect(await pointAt({ col: 2, row: 1 })).toBeNull();
		expect(await pointAt(west.hex)).not.toBeNull();
		expect(await pointAt(null)).toBeNull();
	});

	it("is ruled off in plain ink, edged in paper, with no arms to take a colour from", async () => {
		[ruler, colour] = [null, null];
		const line = await pointAt(west.hex);
		expect(armsColour).toHaveBeenCalledWith(undefined, undefined);
		expect(line.styles.map(({ color }) => color)).toEqual([PAPER_HEX, INK_HEX]);
	});

	it("shows a player nothing of a Holding they can't see, nor by where another's borders stop", async () => {
		game.user.isGM = false;
		unseen.add(hexKey(middle.hex));
		expect(await pointAt(middle.hex)).toBeNull();
		// Halfway to the east now, as if the middle weren't there.
		expect((await pointAt(west.hex)).corners).toBeGreaterThan(20);
	});

	it("shows none while a painting tool is in hand, nor to players while the Realm is drawn", async () => {
		canvas.realm = { active: true, tool: "terrain" };
		expect(await pointAt(west.hex)).toBeNull();
		canvas.realm.tool = "inspect";
		expect(await pointAt(west.hex)).not.toBeNull();
		drawing = true;
		game.user.isGM = false;
		await updateHoldingBorders();
		expect(canvas.interface.children[0].children).toEqual([]);
	});

	it("takes its ruler's new colour as they repaint, with the pointer still on it", async () => {
		await pointAt(west.hex);
		colour = "#2a4d8f";
		await updateHoldingBorders();
		expect(canvas.interface.children[0].children[0].styles[1].color).toBe(0xb0261e);
		await updateHoldingBorders({ force: true });
		expect(canvas.interface.children[0].children[0].styles[1].color).toBe(0x2a4d8f);
	});

	it("keeps the newer colour when an older painting loads after it", async () => {
		let load;
		armsColour.mockImplementationOnce(() => new Promise((resolve) => { load = resolve; }));
		await pointAt(west.hex);
		colour = "#2a4d8f";
		await updateHoldingBorders({ force: true });
		load("#b0261e");
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(canvas.interface.children[0].children[0].styles[1].color).toBe(0x2a4d8f);
	});

	it("still draws when the pointer moves within the Holding while its painting loads", async () => {
		let load;
		armsColour.mockImplementationOnce(() => new Promise((resolve) => { load = resolve; }));
		await pointAt(west.hex);
		await pointAt(west.hex);
		load("#b0261e");
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(canvas.interface.children[0].children[0].styles[1].color).toBe(0xb0261e);
	});

	it("draws nothing once the pointer has moved on before the painting loads", async () => {
		let load;
		armsColour.mockImplementationOnce(() => new Promise((resolve) => { load = resolve; }));
		await pointAt(west.hex);
		await pointAt({ col: 2, row: 1 });
		load("#b0261e");
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(canvas.interface.children.flatMap(({ children }) => children)).toEqual([]);
	});
});
