import { INK, PAGE_PAPER } from "../rules/colour.js";
import { PAINT_MARGIN, PAINTING_HEIGHT, PAINTING_WIDTH, SHIELD_BORDER, SHIELD_OUTLINE_PATH, SHIELD_PATH, coverFit } from "../rules/heraldry.js";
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
 * Paint a shield, its ink border and its field painted with a picture, into a 2D canvas.
 * What the picture leaves clear shows paper, as it does on the sheet, not the ink beneath.
 * @param {PIXI.Texture} texture The picture.
 * @param {ReturnType<import("../rules/token-heraldry.js").heraldryBadge>} badge Its size.
 * @param {"fill"|"cover"} fit
 * @returns {{canvas: HTMLCanvasElement, perPixel: number}} The canvas, and its pixels to each Scene pixel.
 */
function paintShield(texture, badge, fit) {
	const perPixel = Math.min(PAINT_RESOLUTION, MAX_PAINT_HEIGHT / badge.height);
	// The shield's paths are in their own units, `badge.scale` Scene pixels each.
	const perUnit = badge.scale * perPixel;
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(badge.width * perPixel);
	canvas.height = Math.ceil(badge.height * perPixel);
	const context = canvas.getContext("2d");
	context.imageSmoothingQuality = "high";
	context.scale(perUnit, perUnit);
	context.fillStyle = INK;
	context.fill(new Path2D(SHIELD_OUTLINE_PATH));

	const source = texture.baseTexture?.resource?.source;
	if (source) {
		context.translate(SHIELD_BORDER, SHIELD_BORDER);
		const field = new Path2D(SHIELD_PATH);
		context.clip(field);
		context.fillStyle = PAGE_PAPER;
		context.fill(field);
		const area = { width: PAINTING_WIDTH, height: PAINTING_HEIGHT };
		const box = fit === "cover" ? coverFit(texture, area) : { ...area, x: 0, y: 0 };
		const frame = texture.frame ?? { x: 0, y: 0, width: texture.width, height: texture.height };
		context.drawImage(source, frame.x, frame.y, frame.width, frame.height,
			box.x - PAINT_MARGIN, box.y - PAINT_MARGIN, box.width, box.height);
	}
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
	canvas.width = Math.ceil(painting.width * scale);
	canvas.height = Math.ceil(painting.height * scale);
	const context = canvas.getContext("2d");
	context.imageSmoothingQuality = "high";
	context.drawImage(painting, 0, 0, painting.width * scale, painting.height * scale);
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
 */
export function drawShield(container, texture, badge, { fit = "fill" } = {}) {
	const { canvas: painting, perPixel } = paintShield(texture, badge, fit);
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
	shield.position.set(badge.outline.x, badge.outline.y);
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
