import { INK, PAGE_PAPER } from "../rules/colour.js";
import { OUTLINE_HEIGHT, OUTLINE_WIDTH, PAINT_MARGIN, PAINTING_HEIGHT, PAINTING_WIDTH, SHIELD_BORDER, coverFit } from "../rules/heraldry.js";
import { shapeOf } from "../rules/shield-shapes.js";
import { shrinkSteps } from "../rules/token-heraldry.js";

/**
 * The heraldry shield drawn on the canvas: on a Knight's Token, and on the
 * Holdings a Knight rules on the Realm map.
 *
 * It's painted into a 2D canvas and shown as a picture, not drawn with PIXI
 * shapes and a mask: Foundry's canvas doesn't smooth the edges of shapes or
 * masks, so those came out jagged, and the 2D canvas smooths both the edge and
 * the heraldry shrunk to fit.
 *
 * Zoomed out, the graphics card skips pixels of a picture it shrinks to less
 * than half, which is jagged again, and its own mipmaps blur. So the painting
 * is shrunk in the 2D canvas too, to about the size it's seen at.
 */

/** Canvas pixels painted for each Scene pixel of the shield, at most: enough to stay sharp zoomed in. */
const PAINT_RESOLUTION = 3;

/** The tallest the painted shield gets, in canvas pixels, however large it's drawn. */
const MAX_PAINT_HEIGHT = 1024;

/**
 * Kept off the graphics card, which smooths a path's edge more coarsely and
 * not alike on every machine. It's drawn once and then only copied.
 * @param {HTMLCanvasElement} canvas
 * @returns {CanvasRenderingContext2D}
 */
const smoothContext = (canvas) => canvas.getContext("2d", { willReadFrequently: true });

/**
 * Clear pixels left round the painted shield at every size. The canvas doesn't
 * smooth a picture's own edges, so a shield reaching right to them had hard
 * sides; with these, every edge is inside the picture.
 */
const CLEAR = 2;

/**
 * Paint a shield, its ink border and its field painted with a picture, into a 2D canvas.
 * What the picture leaves clear shows paper, as it does on the sheet, not the ink.
 *
 * It's laid as the sheet lays it: the picture, a ring of ink over it, then all
 * of it cut out at once. Clipping the picture to the field over a shield of ink
 * lost the ink beside a curved field where the browser draws canvases on the
 * graphics card.
 * @param {PIXI.Texture} texture The picture.
 * @param {ReturnType<import("../rules/token-heraldry.js").heraldryBadge>} badge Its size.
 * @param {"fill"|"cover"} fit
 * @param {string} shape The shield's shape, by its key.
 * @returns {{canvas: HTMLCanvasElement, perPixel: number}} The canvas, and its pixels to each Scene pixel.
 */
function paintShield(texture, badge, fit, shape) {
	const drawn = shapeOf(shape);
	const perPixel = Math.min(PAINT_RESOLUTION, MAX_PAINT_HEIGHT / badge.height);
	// The shield's paths are in their own units, `badge.scale` Scene pixels each.
	const perUnit = badge.scale * perPixel;
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(badge.width * perPixel) + CLEAR * 2;
	canvas.height = Math.ceil(badge.height * perPixel) + CLEAR * 2;
	const context = smoothContext(canvas);
	context.imageSmoothingQuality = "high";
	context.translate(CLEAR, CLEAR);
	context.scale(perUnit, perUnit);

	const source = texture.baseTexture?.resource?.source;
	if (source) {
		context.fillStyle = PAGE_PAPER;
		context.fillRect(0, 0, OUTLINE_WIDTH, OUTLINE_HEIGHT);
		const area = { width: PAINTING_WIDTH, height: PAINTING_HEIGHT };
		const box = fit === "cover" ? coverFit(texture, area) : { ...area, x: 0, y: 0 };
		const frame = texture.frame ?? { x: 0, y: 0, width: texture.width, height: texture.height };
		const inset = SHIELD_BORDER - PAINT_MARGIN;
		context.drawImage(source, frame.x, frame.y, frame.width, frame.height, box.x + inset, box.y + inset, box.width, box.height);
	}
	context.fillStyle = INK;
	if (source) context.fill(new Path2D(drawn.ring), "evenodd");
	else context.fillRect(0, 0, OUTLINE_WIDTH, OUTLINE_HEIGHT);
	context.globalCompositeOperation = "destination-in";
	context.fill(new Path2D(drawn.outline));
	return { canvas, perPixel };
}

/**
 * A painted shield, shrunk smoothly.
 * @param {HTMLCanvasElement} painting
 * @param {number} scale Its new size, as a share of the painting's.
 * @returns {HTMLCanvasElement}
 */
function shrinkPainting(painting, scale) {
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil((painting.width - CLEAR * 2) * scale) + CLEAR * 2;
	canvas.height = Math.ceil((painting.height - CLEAR * 2) * scale) + CLEAR * 2;
	const context = smoothContext(canvas);
	context.imageSmoothingQuality = "high";
	// The shield starts as far in as ever, though the clear pixels round it shrank too.
	const start = CLEAR - CLEAR * scale;
	context.drawImage(painting, start, start, painting.width * scale, painting.height * scale);
	return canvas;
}

/**
 * Draw a shield, its ink border and its field painted with a picture, into a container.
 * @param {PIXI.Container} container
 * @param {PIXI.Texture} texture
 * @param {ReturnType<import("../rules/token-heraldry.js").heraldryBadge>} badge Where it goes.
 * @param {object} [options]
 * @param {"fill"|"cover"} [options.fit="fill"] "fill" for heraldry painted to the shield's box; "cover" for
 *   any other picture, which keeps its shape and is cut to the shield.
 * @param {string} [options.shape] The shield's shape, by its key in rules/shield-shapes.js.
 */
export function drawShield(container, texture, badge, { fit = "fill", shape = "" } = {}) {
	const { canvas: painting, perPixel } = paintShield(texture, badge, fit, shape);
	/** The painting at each size it's been seen at, by the steps it was shrunk. Made when first seen. */
	const sizes = new Map();
	const sized = (steps) => {
		if (!sizes.has(steps)) {
			// Shrunk from our own painting, not painted afresh: Foundry may have let the picture go since.
			const source = steps ? shrinkPainting(painting, Math.SQRT1_2 ** steps) : painting;
			const picture = new PIXI.Texture(new PIXI.BaseTexture(source, { mipmap: PIXI.MIPMAP_MODES.OFF, scaleMode: PIXI.SCALE_MODES.LINEAR }));
			sizes.set(steps, { picture, source });
		}
		return sizes.get(steps);
	};

	const shield = container.addChild(new PIXI.Sprite(sized(0).picture));
	let shown = null;
	const show = (steps) => {
		if (steps === shown) return;
		shown = steps;
		const { picture, source } = sized(steps);
		shield.texture = picture;
		// Each size rounds up to whole pixels, so its box is worked out from its own.
		const pixels = perPixel * Math.SQRT1_2 ** steps;
		shield.width = source.width / pixels;
		shield.height = source.height / pixels;
		shield.position.set(badge.outline.x - CLEAR / pixels, badge.outline.y - CLEAR / pixels);
	};
	show(0);

	// Before it's placed for each frame, pick the size to suit how large the map's zoom, and the screen, show it.
	const place = shield.updateTransform;
	shield.updateTransform = function() {
		const { a, b } = this.parent.worldTransform;
		show(shrinkSteps(perPixel, Math.hypot(a, b) * (canvas?.app?.renderer?.resolution ?? 1)));
		place.call(this);
	};

	// Painted for this shield alone, so they go with it.
	shield.on("destroyed", () => {
		for (const { picture } of sizes.values()) picture.destroy(true);
	});
}
