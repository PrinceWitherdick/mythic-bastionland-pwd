import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rollArrival } from "../../module/rules/company.js";
import { LAKE, REALM_FLAG } from "../../module/rules/realm.js";
import { hexCentre, hexIndex, hexTopLeft, realmGeometry } from "../../module/rules/realm-geometry.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry();

/** Terrain for the Realm to be read with, in place of its Scene's own, where a test sets it. */
const painted = vi.hoisted(() => ({ terrain: null }));
vi.mock("../../module/actions/realm.js", async (original) => {
	const realm = await original();
	return { ...realm, getRealm: (scene) => (painted.terrain ? { realm: painted } : realm.getRealm(scene)) };
});

/** The picture the Company is carried as: square, so it fits the hex's height. */
const TEXTURE = { width: 100, height: 100 };

/** Just enough of a PIXI display object to be drawn into and thrown away. */
class FakeDisplay {
	children = [];
	visible = true;
	alpha = 1;
	eventMode = "auto";
	x = 0;
	y = 0;
	destroyed = false;
	position = { set: (x, y) => { this.x = x; this.y = y; } };
	addChild(child) {
		this.children.push(child);
		return child;
	}
	destroy() {
		this.destroyed = true;
	}
}

class FakeSprite extends FakeDisplay {
	anchor = { set: vi.fn() };
	constructor(texture) {
		super();
		this.texture = texture;
		this.width = texture.width;
		this.height = texture.height;
	}
}

class FakeGraphics extends FakeDisplay {
	drawn = 0;
	clear() {
		this.drawn = 0;
	}
	lineStyle() {}
	moveTo() {
		this.drawn += 1;
	}
	lineTo() {
		this.drawn += 1;
	}
	closePath() {}
}

globalThis.PIXI = { Container: FakeDisplay, Graphics: FakeGraphics, Sprite: FakeSprite, LINE_JOIN: { ROUND: "round" } };
globalThis.foundry = {
	applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (Base) => class extends Base {} } },
	utils: { deepClone: structuredClone },
	canvas: { loadTexture: async () => TEXTURE }
};

const { arriveAtEdge, cancelCompanyPlacement, isPlacingCompany, isPlacingWanderers, startCompanyPlacement } = await import("../../module/canvas/company-placement.js");

/** @type {Record<string, Function[]>} */
let listeners;
/** @type {Function[]} */
let pointerMoves;
let scene;
let controls;
let note;

/** The canvas element clicks land on. */
class Element {}
const board = Object.assign(new Element(), { id: "board" });
const sidebar = Object.assign(new Element(), { id: "sidebar" });

/** Put the pointer in the middle of a hex, or past the edge of the Realm. */
function pointAt(hex) {
	canvas.mousePosition = hex ? hexCentre(g, hex) : { x: -100, y: -100 };
	pointerMoves.forEach((handler) => handler());
}

/** @returns {object} A pointer event as it reaches a window listener. */
const pointerEvent = (button, { target = board, x = 0, y = 0 } = {}) => ({
	button,
	target,
	clientX: x,
	clientY: y,
	preventDefault: vi.fn(),
	stopImmediatePropagation: vi.fn()
});

const fire = (type, event) => (listeners[type] ?? []).forEach((handler) => handler(event));

beforeEach(() => {
	listeners = {};
	pointerMoves = [];
	note = { id: "note" };
	controls = new FakeDisplay();
	scene = {
		id: "realm1",
		flags: { [SYSTEM_ID]: { [REALM_FLAG]: { size: g.size, cols: g.cols, rows: g.rows } } },
		tokens: [],
		getFlag: () => undefined,
		createEmbeddedDocuments: vi.fn(async (_type, [data]) => [data])
	};

	globalThis.Element = Element;
	globalThis.CONST = { TOKEN_DISPOSITIONS: { FRIENDLY: 1 } };
	globalThis.game = { user: { isGM: true }, i18n: { localize: (key) => key, format: (key) => key } };
	globalThis.ui = { notifications: { info: vi.fn(() => note), warn: vi.fn(), remove: vi.fn() } };
	globalThis.Hooks = { on: vi.fn(() => 7), off: vi.fn(), callAll: vi.fn() };
	globalThis.canvas = {
		ready: true,
		scene,
		controls,
		mousePosition: { x: 0, y: 0 },
		stage: {
			on: (type, handler) => { if (type === "pointermove") pointerMoves.push(handler); },
			off: (type, handler) => { if (type === "pointermove") pointerMoves = pointerMoves.filter((each) => each !== handler); }
		}
	};
	globalThis.window = {
		addEventListener: (type, handler) => (listeners[type] ??= []).push(handler),
		removeEventListener: (type, handler) => { listeners[type] = (listeners[type] ?? []).filter((each) => each !== handler); }
	};
});

afterEach(() => {
	cancelCompanyPlacement({ quiet: true });
	vi.restoreAllMocks();
	for (const key of ["Element", "CONST", "game", "ui", "Hooks", "canvas", "window"]) delete globalThis[key];
});

describe("carrying the Company to a hex", () => {
	const hex = { col: 4, row: 3 };

	it("hands the GM a half-there Company that follows the pointer from hex to hex", async () => {
		await expect(startCompanyPlacement(scene, { start: "wanderer" })).resolves.toBe(true);
		const [marks] = controls.children;
		const [ring, ghost] = marks.children;

		pointAt(hex);
		expect(marks.visible).toBe(true);
		expect(ghost).toMatchObject(hexCentre(g, hex));
		expect(ghost.alpha).toBeLessThan(1);
		// Drawn as the Token will sit: the picture contained in the box around the hex.
		expect(ghost.height).toBe(g.hexHeight);
		expect(ring.drawn).toBe(6);

		// Past the edge of the Realm there's no hex to stand in, so nothing is shown.
		pointAt(null);
		expect(marks.visible).toBe(false);
	});

	it("stands the Company in the hex clicked, and takes the click from the tool in hand", async () => {
		await startCompanyPlacement(scene, { start: "wanderer" });
		pointAt(hex);
		const click = pointerEvent(0);
		fire("pointerdown", click);
		await vi.waitFor(() => expect(scene.createEmbeddedDocuments).toHaveBeenCalled());

		const corner = hexTopLeft(g, hex);
		expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({ x: Math.round(corner.x), y: Math.round(corner.y) })], {});
		expect(click.stopImmediatePropagation).toHaveBeenCalled();
		expect(isPlacingCompany()).toBe(false);
		expect(ui.notifications.remove).toHaveBeenCalledWith(note);
		expect(controls.children[0].destroyed).toBe(true);
	});

	it("leaves a click past the edge of the Realm, or one on a window, to whatever it was meant for", async () => {
		await startCompanyPlacement(scene, { start: "wanderer" });
		pointAt(null);
		const wide = pointerEvent(0);
		fire("pointerdown", wide);
		expect(wide.stopImmediatePropagation).not.toHaveBeenCalled();

		pointAt(hex);
		fire("pointerdown", pointerEvent(0, { target: sidebar }));
		expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(isPlacingCompany()).toBe(true);
	});

	it("gives the Company up on Escape, leaving the map as it was", async () => {
		await startCompanyPlacement(scene, { start: "wanderer" });
		const escape = { key: "Escape", preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
		fire("keydown", escape);

		expect(escape.stopImmediatePropagation).toHaveBeenCalled();
		expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(isPlacingCompany()).toBe(false);
		expect(ui.notifications.info).toHaveBeenLastCalledWith("bastionland.company.placing.later");
	});

	it("gives it up on a right click, but keeps it in hand through a right drag that pans the map", async () => {
		await startCompanyPlacement(scene, { start: "wanderer" });
		fire("pointerdown", pointerEvent(2, { x: 100, y: 100 }));
		fire("pointerup", pointerEvent(2, { x: 400, y: 260 }));
		expect(isPlacingCompany()).toBe(true);

		fire("pointerdown", pointerEvent(2, { x: 100, y: 100 }));
		fire("pointerup", pointerEvent(2, { x: 102, y: 101 }));
		expect(isPlacingCompany()).toBe(false);
	});

	it("is only carried by a GM, over the Realm they're looking at", async () => {
		globalThis.game.user.isGM = false;
		await expect(startCompanyPlacement(scene, { start: "wanderer" })).resolves.toBe(false);

		globalThis.game.user.isGM = true;
		await expect(startCompanyPlacement({ flags: {} }, { start: "wanderer" })).resolves.toBe(false);

		canvas.scene = { id: "elsewhere" };
		await expect(startCompanyPlacement(scene, { start: "wanderer" })).resolves.toBe(false);
		expect(controls.children).toHaveLength(0);
	});
});

describe("Wanderers arriving at the edge of the Realm", () => {
	beforeEach(() => {
		// Enough of the Realm's documents for its terrain to be read: none, so every hex is blank.
		Object.assign(scene, { tiles: [], drawings: [] });
	});

	it("offers it while the Company carried are Wanderers, and says so", async () => {
		await startCompanyPlacement(scene, { start: "wanderer" });
		expect(isPlacingWanderers()).toBe(true);
		expect(ui.notifications.info).toHaveBeenCalledWith(
			"bastionland.company.choose.wanderer bastionland.company.placing.orEdge bastionland.company.placing.stop", { permanent: true });
	});

	it("stands them in a hex rolled along the edge, ending the carrying", async () => {
		vi.spyOn(Math, "random").mockReturnValue(0);
		await startCompanyPlacement(scene, { start: "wanderer" });
		expect(arriveAtEdge()).toBe(true);
		await vi.waitFor(() => expect(scene.createEmbeddedDocuments).toHaveBeenCalled());

		// The dice held still, the same hex along the edge comes up again.
		const corner = hexTopLeft(g, rollArrival(null, g));
		expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({ x: Math.round(corner.x), y: Math.round(corner.y) })], {});
		expect(isPlacingCompany()).toBe(false);
		expect(isPlacingWanderers()).toBe(false);
		expect(ui.notifications.remove).toHaveBeenCalledWith(note);
		await vi.waitFor(() => expect(ui.notifications.info).toHaveBeenLastCalledWith("bastionland.company.placing.arrived"));
	});

	it("keeps them out of a Lake only where dry land is asked for", async () => {
		// A Realm of Lake but for its last hex, which dry land leaves as the only one to roll.
		const terrain = Array(g.cols * g.rows).fill(LAKE);
		const shore = { col: g.cols, row: g.rows };
		terrain[hexIndex(g, shore)] = 1;
		vi.spyOn(Math, "random").mockReturnValue(0);
		painted.terrain = terrain;
		const wet = rollArrival({ terrain }, g);
		expect(wet).not.toEqual(shore);
		for (const [dry, hex] of [[false, wet], [true, shore]]) {
			scene.createEmbeddedDocuments.mockClear();
			await startCompanyPlacement(scene, { start: "wanderer" });
			arriveAtEdge({ dry });
			await vi.waitFor(() => expect(scene.createEmbeddedDocuments).toHaveBeenCalled());
			const { x, y } = hexTopLeft(g, hex);
			expect(scene.createEmbeddedDocuments).toHaveBeenCalledWith("Token", [expect.objectContaining({ x: Math.round(x), y: Math.round(y) })], {});
		}
		painted.terrain = null;
	});

	it("knows Wanderers by the Realm's Start when carried from the button over the map", async () => {
		scene.getFlag = (scope, key) => (scope === SYSTEM_ID && key === "companyStart" ? "wanderer" : undefined);
		await startCompanyPlacement(scene);
		expect(isPlacingWanderers()).toBe(true);
	});

	it("isn't offered for any other Start, nor once nothing is carried", async () => {
		await startCompanyPlacement(scene, { start: "ruler" });
		expect(isPlacingWanderers()).toBe(false);
		expect(arriveAtEdge()).toBe(false);
		expect(ui.notifications.info).toHaveBeenCalledWith("bastionland.company.choose.ruler bastionland.company.placing.stop", { permanent: true });

		cancelCompanyPlacement({ quiet: true });
		expect(arriveAtEdge()).toBe(false);
		expect(scene.createEmbeddedDocuments).not.toHaveBeenCalled();
	});
});
