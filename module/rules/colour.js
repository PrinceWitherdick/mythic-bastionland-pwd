/**
 * Colour maths shared by the Realm skins and heraldry, on "#rrggbb" strings.
 * Pure, so it can be tested without Foundry.
 */

/** The ink the system draws its own lines and glyphs in, on the page and on the map. */
export const INK = "#231f1a";

/**
 * A colour as the canvas wants it.
 * @param {string} hex "#rrggbb"
 * @returns {number} Such as 0x231f1a.
 */
export const colourNumber = (hex) => Number(hex.replace("#", "0x"));

/** The same ink for the canvas. */
export const INK_HEX = colourNumber(INK);

/** The page's paper, --bastionland-paper in the stylesheet: what shows through heraldry left unpainted. */
export const PAGE_PAPER = "#efe8d8";

/** The paper the Realm's names and marks are lettered on, for the canvas. */
export const PAPER_HEX = 0xf4ecd8;

/** A colour as the painter keeps it: "#" and six lower-case hex digits. */
export const HEX_COLOR = /^#[0-9a-f]{6}$/;

/**
 * @param {string} hex "#rrggbb"
 * @returns {number[]} [r, g, b], each 0 to 255.
 */
export const channels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/**
 * @param {number[]} values [r, g, b], kept to 0 to 255.
 * @returns {string} "#rrggbb"
 */
export const toHex = (values) => `#${values.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, "0")).join("")}`;

/**
 * @param {string} from "#rrggbb"
 * @param {string} to
 * @param {number} amount 0 is `from`, 1 is `to`.
 * @returns {string}
 */
export function mix(from, to, amount) {
	const a = channels(from);
	const b = channels(to);
	return toHex(a.map((value, index) => value + (b[index] - value) * amount));
}

/** @returns {number} Relative luminance, 0 for black to 1 for white. */
function luminance(hex) {
	const [r, g, b] = channels(hex).map((value) => {
		const share = value / 255;
		return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** @returns {number} WCAG contrast ratio between two colours. */
export function contrast(a, b) {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

/** How wide a step of each channel counts as one colour while they're counted. */
const COLOUR_STEP = 16;

/** How many of those steps a channel has. */
const STEPS = 256 / COLOUR_STEP;

/** Pixels clearer than this show what's under them, not a colour of their own. */
const SOLID = 128;

/**
 * The colour a picture uses most, by area. Colours within a step or so of each
 * other count together, as one tincture comes back a little uneven from a
 * compressed picture, and the answer is their average.
 * @param {ArrayLike<number>} pixels RGBA.
 * @returns {string|null} "#rrggbb", or null for a picture with nothing in it.
 */
export function mostUsedColour(pixels) {
	// How many pixels each step of colour has, then the sum of each of their channels. In one flat array, as a
	// painting with a photograph on it has thousands of colours, and this holds the map up while it runs.
	const counted = new Float64Array(STEPS ** 3 * 4);
	const placeOf = (red, green, blue) => ((red * STEPS + green) * STEPS + blue) * 4;
	const stepOf = (value) => Math.floor(value / COLOUR_STEP);
	const seen = [];
	for (let index = 0; index < pixels.length; index += 4) {
		if (pixels[index + 3] < SOLID) continue;
		const [red, green, blue] = [stepOf(pixels[index]), stepOf(pixels[index + 1]), stepOf(pixels[index + 2])];
		const place = placeOf(red, green, blue);
		if (!counted[place]) seen.push([red, green, blue]);
		counted[place]++;
		for (let channel = 0; channel < 3; channel++) counted[place + 1 + channel] += pixels[index + channel];
	}
	const around = (step) => [step - 1, step, step + 1].filter((near) => near >= 0 && near < STEPS);
	let most = [0, 0, 0, 0];
	for (const steps of seen) {
		const near = [0, 0, 0, 0];
		const [reds, greens, blues] = steps.map(around);
		for (const red of reds) for (const green of greens) for (const blue of blues) {
			const place = placeOf(red, green, blue);
			for (let part = 0; part < 4; part++) near[part] += counted[place + part];
		}
		if (near[0] > most[0]) most = near;
	}
	const [count, ...sums] = most;
	return count ? toHex(sums.map((sum) => sum / count)) : null;
}
