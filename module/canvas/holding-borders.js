import { rulersOf } from "../actions/holding-ruler.js";
import { realmSeen } from "../actions/realm-fog.js";
import { getRealm, isDrawingRealm, isRealmScene, sceneGeometry } from "../actions/realm.js";
import { INK, INK_HEX, PAPER_HEX, colourNumber, contrast } from "../rules/colour.js";
import { holdingLands } from "../rules/dominion.js";
import { hexAt, regionBorders, sameHex } from "../rules/realm-geometry.js";
import { armsBorne } from "../rules/squires.js";
import { SYSTEM_ID } from "../system-id.js";
import { armsColour } from "./arms-colour.js";
import { watchPointer } from "./map-pointer.js";
import { marksLayer } from "./marks-layer.js";

/**
 * The borders of the land a Holding rules (p20), drawn on the Realm while the
 * pointer is on the Holding, in the colour its ruler's heraldry uses most. Each
 * client draws its own, from the Holdings it can see.
 */

/** Under the arms the Holdings fly, over the Realm's Tiles. */
const redraw = marksLayer(945);

/** The line's width and its edging's, as a share of a hex's height. */
const LINE = 1 / 14;
const EDGED = 1 / 8;

/** A colour nearer the ink than this is edged in paper, or it wouldn't show on the edging. */
const PLAIN_ON_INK = 2;

/** @type {string|null} The Holding pointed at, by its Tile's id. */
let shown = null;

/** Counts the draws, so one overtaken while its painting loaded is dropped. */
let draws = 0;

const pointer = watchPointer(() => updateHoldingBorders());

/** @returns {boolean} Whether a Realm tool that paints is in hand, whose own marks the borders would hide. */
const painting = () => Boolean(canvas.realm?.active) && canvas.realm.tool !== "inspect";

/**
 * The heraldry of the Knight ruling a Holding.
 * @param {Scene} scene
 * @param {{id: string}} holding
 * @returns {{src: string, shape: string}|undefined} None where no Knight rules it, or theirs is unpainted.
 */
const rulersArms = (scene, holding) => rulersOf(scene, holding).map(({ knight }) => armsBorne(knight?.system, null)).find(({ src }) => src);

/**
 * @param {object} g
 * @param {{x: number, y: number}[][]} borders
 * @param {string} colour "#rrggbb"
 */
function draw(g, borders, colour) {
	redraw(JSON.stringify([canvas.scene.id, colour, borders]), (layer) => {
		const line = layer.addChild(new PIXI.Graphics());
		// Edged, so it stands out on pale land and dark alike.
		const edging = contrast(colour, INK) < PLAIN_ON_INK ? PAPER_HEX : INK_HEX;
		for (const [width, color] of [[g.size * EDGED, edging], [g.size * LINE, colourNumber(colour)]]) {
			line.lineStyle({ width, color, alpha: 1, join: PIXI.LINE_JOIN.ROUND });
			for (const border of borders) line.drawPolygon(border);
		}
	});
}

/** Take the borders off the map. */
function clear() {
	if (shown === null) return;
	shown = null;
	redraw("", () => {});
}

/**
 * Show the borders of the Holding under the pointer, or none.
 * @param {object} [options]
 * @param {boolean} [options.force] Work them out again though the pointer is on the same Holding, as after the Realm changed.
 * @returns {Promise<void>}
 */
export async function updateHoldingBorders({ force = false } = {}) {
	const scene = canvas?.ready ? canvas.scene : null;
	// Players don't see a Realm while it's drawn by hand.
	if (!pointer.over() || !isRealmScene(scene) || painting() || (!game.user.isGM && isDrawingRealm(scene))) return clear();
	try {
		const g = sceneGeometry(scene);
		const hex = hexAt(g, canvas.mousePosition);
		// Looked for in the whole Realm first: this runs on every move of the pointer.
		const here = hex && getRealm(scene).realm.holdings.find((holding) => holding.id && sameHex(holding.hex, hex));
		if (!here) return clear();
		if (here.id === shown && !force) return;
		// Only from the Holdings this client can see, so its borders give no other away.
		const realm = realmSeen(scene);
		if (!realm.holdings.some(({ id }) => id === here.id)) return clear();
		if (here.id !== shown) clear();
		shown = here.id;
		const drawing = ++draws;
		const borders = regionBorders(g, [here.hex, ...holdingLands(realm, g, here.id)]);
		const arms = rulersArms(scene, here);
		const colour = await armsColour(arms?.src, arms?.shape);
		// The pointer may have moved on, or the Realm or its rulers changed, while the painting loaded.
		if (drawing === draws && shown === here.id && canvas.ready && canvas.scene === scene) draw(g, borders, colour ?? INK);
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't draw a Holding's borders`, error);
	}
}

/** Watch the pointer on a Realm Scene. Called when the canvas is ready. */
export function attachHoldingBorders() {
	detachHoldingBorders();
	if (!isRealmScene(canvas.scene)) return;
	pointer.attach();
}

/** Stop watching, as the canvas goes and takes what's drawn on it. */
export function detachHoldingBorders() {
	pointer.detach();
	shown = null;
}
