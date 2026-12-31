import { mostUsedColour } from "../rules/colour.js";
import { PAINTING_HEIGHT, PAINTING_WIDTH, PAINT_MARGIN } from "../rules/heraldry.js";
import { shapeOf } from "../rules/shield-shapes.js";
import { SYSTEM_ID } from "../system-id.js";

/** @type {Map<string, Promise<string|null>>} Each painting's colour, by where it's kept, which changes as it's repainted, and its shield's shape. */
const colours = new Map();

/** The most kept: a painting may be kept as its own address, which is long. */
const KEPT = 50;

/**
 * @param {string} src
 * @param {string} shape
 * @returns {Promise<string|null>}
 */
async function readColour(src, shape) {
	const texture = await foundry.canvas.loadTexture(src);
	const source = texture?.baseTexture?.resource?.source;
	if (!source) return null;
	const canvas = document.createElement("canvas");
	[canvas.width, canvas.height] = [PAINTING_WIDTH, PAINTING_HEIGHT];
	const context = canvas.getContext("2d", { willReadFrequently: true });
	// Shrunk without smoothing, which would mix colours the painting doesn't have.
	context.imageSmoothingEnabled = false;
	context.drawImage(source, 0, 0, PAINTING_WIDTH, PAINTING_HEIGHT);
	// A painting fills its whole box, and only what lies inside the shield is seen.
	context.globalCompositeOperation = "destination-in";
	context.translate(PAINT_MARGIN, PAINT_MARGIN);
	context.fill(new Path2D(shapeOf(shape).path));
	return mostUsedColour(context.getImageData(0, 0, PAINTING_WIDTH, PAINTING_HEIGHT).data);
}

/**
 * The colour a Knight's heraldry uses most.
 * @param {string} src The painting.
 * @param {string} [shape] The shield's shape, by its key in rules/shield-shapes.js.
 * @returns {Promise<string|null>} "#rrggbb", or null where the painting is empty or can't be read.
 */
export function armsColour(src, shape = "") {
	if (!src) return Promise.resolve(null);
	const key = `${shape} ${src}`;
	if (!colours.has(key)) {
		if (colours.size >= KEPT) colours.delete(colours.keys().next().value);
		colours.set(key, readColour(src, shape).catch((error) => {
			console.warn(`${SYSTEM_ID} | Couldn't read the colours of a Knight's heraldry`, error);
			return null;
		}));
	}
	return colours.get(key);
}
