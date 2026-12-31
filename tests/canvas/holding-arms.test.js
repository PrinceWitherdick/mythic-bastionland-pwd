import { beforeEach, describe, expect, it, vi } from "vitest";
import { INK, PAGE_PAPER } from "../../module/rules/colour.js";
import { holdingArmsBadge } from "../../module/rules/holding-arms.js";
import { REALM_FLAG } from "../../module/rules/realm.js";
import { hexAt, hexKey, realmGeometry } from "../../module/rules/realm-geometry.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Just enough of a PIXI display object to be drawn into and thrown away. */
class FakeDisplay {
	children = [];
	destroyed = false;
	eventMode = "auto";
	zIndex = 0;
	alpha = 1;
	x = 0;
	y = 0;
	position = { set: (x, y) => { this.x = x; this.y = y; } };
	listeners = {};
	/** How large the map's zoom shows it, set by each test. */
	worldTransform = { a: 1, b: 0 };
	updateTransform() {
		this.placed = (this.placed ?? 0) + 1;
	}
	on(event, listener) {
		(this.listeners[event] ??= []).push(listener);
	}
	addChild(child) {
		this.children.push(child);
		child.parent = this;
		return child;
	}
	removeChildren() {
		return this.children.splice(0);
	}
	destroy() {
		this.destroyed = true;
		for (const listener of this.listeners.destroyed ?? []) listener();
	}
}

class FakeSprite extends FakeDisplay {
	constructor(texture) {
		super();
		this.texture = texture;
	}
}

/** A texture painted from a canvas, which records what was painted on it. */
class FakeTexture {
	constructor(baseTexture) {
		this.baseTexture = baseTexture;
	}
	destroy(base) {
		this.destroyed = base ? "with its base" : true;
	}
}

class FakeBaseTexture {
	constructor(source, options) {
		Object.assign(this, { source, options });
	}
}

/** A 2D canvas, keeping the calls its shield was painted with. */
function fakeCanvas() {
	const calls = [];
	const context = new Proxy({}, {
		get: (target, name) => (name in target ? target[name] : (...args) => calls.push([name, ...args, ...(["fill", "fillRect"].includes(name) ? [target.fillStyle] : [])])),
		set: (target, name, value) => { target[name] = value; return true; }
	});
	return { width: 0, height: 0, calls, getContext: () => context };
}

/** The clear pixels across a painted shield, both sides together. */
const CLEAR = 4;

/** Each picture's load, held back until a test lets it go. */
let loads;
globalThis.PIXI = {
	Container: FakeDisplay,
	Sprite: FakeSprite,
	Texture: FakeTexture,
	BaseTexture: FakeBaseTexture,
	MIPMAP_MODES: { OFF: "no mipmap" },
	SCALE_MODES: { LINEAR: "linear" }
};
globalThis.document = { createElement: () => fakeCanvas() };
globalThis.Path2D = class { constructor(path) { this.path = path; } };
globalThis.foundry = {
	canvas: {
		loadTexture: (src) => new Promise((resolve) => loads.push({ src, resolve: (texture = { src, width: 10, height: 10, baseTexture: { resource: { source: `image:${src}` } } }) => resolve(texture) }))
	}
};

/** What the world holds: which Scene is a Realm, the look it shows, and each Domain's arms. */
let isRealm;
let drawing;
let look;
let domains;
/** The Fog of War: the hexes this client can't see into, and whether Holdings show through. */
let fogged;
let fog;
const fogGeometry = realmGeometry({ cols: 6, rows: 6 });

vi.mock("../../module/actions/realm.js", () => ({
	REALM_LOOK_HOOK: "look",
	REALM_PREVIEW_HOOK: "preview",
	// Each Tile's source data, its x and y at its middle, as v14 places a Tile the system draws.
	tileCentreOn: () => ({ id, ...data }) => ({ _id: id, ...data }),
	isRealmScene: () => isRealm,
	isDrawingRealm: () => drawing,
	realmLookShown: () => look,
	sceneGeometry: () => fogGeometry
}));
vi.mock("../../module/actions/realm-fog.js", () => ({ holdingsFoggedForMe: () => (fog.on && fog.holdings ? new Set() : fogged) }));
vi.mock("../../module/actions/homecoming.js", () => ({ realmHoldings: () => [] }));
vi.mock("../../module/actions/dominion.js", () => ({ worldDomains: () => domains }));
vi.mock("../../module/actions/domain-arms.js", () => ({ domainArmsView: (domain) => domain.shown, knightChangesArms: () => true }));
const updateHoldingBorders = vi.fn();
vi.mock("../../module/canvas/holding-borders.js", () => ({ updateHoldingBorders: (...args) => updateHoldingBorders(...args) }));

const { drawHoldingArms, registerHoldingArmsHooks } = await import("../../module/canvas/holding-arms.js");

/** A Realm Tile of a kind, 80 pixels square, placed by its middle: its icon spans 100 to 180 each way. */
const tile = (id, kind, more = {}) => ({ id, x: 140, y: 140, width: 80, height: 80, alpha: 1, hidden: false, flags: { [SYSTEM_ID]: { [REALM_FLAG]: { kind } } }, ...more });

/** A Domain given a Holding of the Scene in view. */
const domain = (holdingId, shown) => ({ name: holdingId, system: { holding: `Scene.s1.Tile.${holdingId}` }, shown });

/** Let every picture still loading finish, and the draws waiting on them. */
async function finishLoads() {
	await Promise.resolve();
	while (loads.length) loads.shift().resolve();
	await new Promise((resolve) => setTimeout(resolve, 0));
}

const layer = () => canvas.interface.children[0];

beforeEach(() => {
	loads = [];
	isRealm = true;
	drawing = false;
	look = { arms: true };
	domains = [domain("castle", { heraldry: "arms.webp", bearer: "Sir A" }), domain("tower", { heraldry: "", bearer: "Sir B" })];
	fogged = new Set();
	fog = { on: false, holdings: false };
	globalThis.game = { user: { isGM: false } };
	globalThis.canvas = {
		ready: true,
		interface: new FakeDisplay(),
		scene: { id: "s1", tiles: [tile("castle", "holding"), tile("crown", "seat"), tile("tower", "holding"), tile("town", "holding")] }
	};
});

describe("drawHoldingArms", () => {
	it("flies a shield over each Holding a Domain with painted arms rules", async () => {
		const drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		expect(layer().eventMode).toBe("none");
		expect(layer().children).toHaveLength(1);
		const [shield] = layer().children;
		const [sprite] = shield.children;
		// Painted once, smoothly, in a 2D canvas: the arms, a ring of ink over them, then the whole shield cut out.
		const { source, options } = sprite.texture.baseTexture;
		expect(options).toEqual({ mipmap: "no mipmap", scaleMode: "linear" });
		const names = source.calls.map(([name]) => name);
		// Clipping the arms to the field lost the ink beside it on some graphics cards.
		expect(names).not.toContain("clip");
		const image = source.calls.find(([name]) => name === "drawImage");
		expect(image[1]).toBe("image:arms.webp");
		expect(names.slice(names.indexOf("drawImage"))).toEqual(["drawImage", "fill", "fill"]);
		expect(source.getContext().globalCompositeOperation).toBe("destination-in");
	});

	it("lays paper under the arms, so what they leave unpainted isn't the border's ink", async () => {
		const drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		const { calls } = layer().children[0].children[0].texture.baseTexture.source;
		const names = calls.map(([name]) => name);
		const ground = names.indexOf("fillRect");
		expect(calls[ground].at(-1)).toBe(PAGE_PAPER);
		expect(ground).toBeLessThan(names.indexOf("drawImage"));
		expect(calls[names.indexOf("fill")].at(-1)).toBe(INK);
	});

	it("flies none in a hex the Fog of War hides, unless the Holdings show through it", async () => {
		fog = { on: true, holdings: false };
		fogged = new Set([hexKey(hexAt(fogGeometry, { x: 140, y: 140 }))]);
		let drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		expect(layer()?.children ?? []).toHaveLength(0);
		fog = { on: true, holdings: true };
		drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		expect(layer().children).toHaveLength(1);
	});

	it("throws its painted shield away with it", async () => {
		const drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		const [sprite] = layer().children[0].children;
		const whole = sprite.texture;
		sprite.updateTransform();
		const shrunk = sprite.texture;
		expect(shrunk).not.toBe(whole);
		sprite.destroy();
		for (const texture of [whole, shrunk]) expect(texture.destroyed).toBe("with its base");
	});

	it("shows its painting shrunk to suit the zoom, in the same place at the same size", async () => {
		const drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		const [sprite] = layer().children[0].children;
		const badge = holdingArmsBadge({ x: 100, y: 100, width: 80, height: 80 });
		const painting = sprite.texture.baseTexture.source;
		const seenAt = (zoom) => {
			sprite.parent.worldTransform = { a: zoom, b: 0 };
			sprite.updateTransform();
			return sprite.texture.baseTexture.source;
		};
		for (const zoom of [0.3, 0.5, 1]) {
			const { width } = seenAt(zoom);
			expect(width).toBeGreaterThanOrEqual(badge.width * zoom);
			expect(width).toBeLessThan(badge.width * zoom * 1.42 + CLEAR + 1);
			// Over only by the clear pixels left round it, and those each canvas rounds up to: the painting's, 3 to a Scene pixel, then its own.
			expect(sprite.width).toBeGreaterThanOrEqual(badge.width - 1e-6);
			expect(sprite.width - badge.width).toBeLessThan((CLEAR + 1) / zoom + 1 / 3);
		}
		// Each size is painted once, and close up it's the painting itself.
		expect(seenAt(0.5)).toBe(seenAt(0.5));
		expect(seenAt(3)).toBe(painting);
		// A sharper screen needs more of it.
		canvas.app = { renderer: { resolution: 2 } };
		expect(seenAt(0.5).width).toBeGreaterThanOrEqual(badge.width);
		expect(sprite.placed).toBeGreaterThan(0);
	});

	it("sets the shield at the icon's top right, though the Tile is placed by its middle", async () => {
		const drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		const [sprite] = layer().children[0].children;
		const badge = holdingArmsBadge({ x: 100, y: 100, width: 80, height: 80 });
		// Out by the clear pixels left round the shield, 3 to a Scene pixel, so the shield itself lies on the badge.
		expect(sprite.x + CLEAR / 2 / 3).toBeCloseTo(badge.outline.x, 6);
		expect(sprite.y + CLEAR / 2 / 3).toBeCloseTo(badge.outline.y, 6);
		// As large as the badge, give or take the canvas rounding up to whole pixels.
		expect(sprite.width - CLEAR / 3).toBeCloseTo(badge.width, 0);
		expect(sprite.height - CLEAR / 3).toBeCloseTo(badge.height, 0);
		// Hanging a little past the icon's right edge, not half an icon beyond it.
		expect(sprite.x + sprite.width).toBeLessThan(220);
		expect(sprite.y).toBeLessThan(120);
	});

	it("fades with its Holding, and keeps a hidden one from the players", async () => {
		canvas.scene.tiles[0].alpha = 0.5;
		let drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		expect(layer().children[0].alpha).toBe(0.5);
		canvas.scene.tiles[0].hidden = true;
		drawn = drawHoldingArms();
		await finishLoads();
		await drawn;
		expect(layer().children).toHaveLength(0);
	});

	it("shows none where the look switches them off, off a Realm, or to players while it's drawn by hand", async () => {
		for (const set of [() => (look = { arms: false }), () => (isRealm = false), () => (drawing = true)]) {
			look = { arms: true };
			[isRealm, drawing] = [true, false];
			set();
			const drawn = drawHoldingArms();
			await finishLoads();
			await drawn;
			expect(layer()?.children ?? []).toHaveLength(0);
		}
	});

	it("draws the shields again rather than on top", async () => {
		for (let i = 0; i < 2; i++) {
			const drawn = drawHoldingArms();
			await finishLoads();
			await drawn;
		}
		expect(canvas.interface.children).toHaveLength(1);
		expect(layer().children).toHaveLength(1);
	});

	it("drops a draw overtaken while its pictures were loading", async () => {
		const first = drawHoldingArms();
		await Promise.resolve();
		look = { arms: false };
		const second = drawHoldingArms();
		await finishLoads();
		await Promise.all([first, second]);
		expect(layer()?.children ?? []).toHaveLength(0);
	});

	it("leaves out a picture that wouldn't load", async () => {
		const drawn = drawHoldingArms();
		await Promise.resolve();
		loads.shift().resolve(null);
		await drawn;
		expect(layer()?.children ?? []).toHaveLength(0);
	});
});

describe("a Knight's arms or a Domain's Holding changed", () => {
	it("draws the borders of the Holding pointed at again too", () => {
		const hooks = {};
		globalThis.Hooks = { on: (name, listener) => { hooks[name] = listener; } };
		foundry.utils = { debounce: (run) => run, hasProperty: (changes, path) => path in changes };
		canvas.ready = false;
		registerHoldingArmsHooks();
		hooks.updateActor({ type: "npc" }, { "system.heraldry": "new.webp" });
		expect(updateHoldingBorders).not.toHaveBeenCalled();
		hooks.updateActor({ type: "knight" }, { "system.heraldry": "new.webp" });
		hooks.updateActor({ type: "domain" }, { "system.ruler": "Sir C" });
		expect(updateHoldingBorders.mock.calls).toEqual([[{ force: true }], [{ force: true }]]);
	});
});
