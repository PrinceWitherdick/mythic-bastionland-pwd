/**
 * The shapes a Knight's shield can be, each after one carried or drawn in its
 * day. Every shape lies in the same box as the first, SHIELD_WIDTH by
 * SHIELD_HEIGHT, so the sheet, the painter, the Tokens and the Realm map leave
 * the same room for all of them.
 *
 * A shape is written as its field alone. The ink border's outer edge is worked
 * out from it here, since a clip path can't be given a stroke.
 */
import {
	CHARGE_SCALE,
	FESS_POINT,
	OUTLINE_HEIGHT,
	OUTLINE_WIDTH,
	PAINT_MARGIN,
	PAINTING_HEIGHT,
	PAINTING_WIDTH,
	SHIELD_BORDER,
	SHIELD_HEIGHT,
	SHIELD_OUTLINE_PATH,
	SHIELD_PATH,
	SHIELD_WIDTH,
	mapPath
} from "./heraldry.js";

/** How far a curve may stray when drawn as short straight lines, in the sheet's pixels: too little to see however far the map is zoomed in. */
const FLATNESS = 0.01;

/** How far past a corner its border's point may reach, as a multiple of the border. A sharper one is cut off square there. */
const POINT_LIMIT = 2.2;

/** Corners turning less than this, in radians, are part of a curve. */
const CORNER = 0.2;

/** How far past the shield's edge its clip paths reach, in the sheet's pixels, to leave that edge to the mask. */
const CLIP_ROOM = 2;

/** How many numbers each path command takes. The shapes use only these, and never relative ones. */
const COMMAND_NUMBERS = Object.freeze({ M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, Z: 0 });

const round = (value) => Math.round(value * 1000) / 1000;

/**
 * @param {string} path
 * @returns {{command: string, numbers: number[]}[]}
 */
function commandsOf(path) {
	return [...path.matchAll(/([MLHVQCZ])([^MLHVQCZ]*)/g)].map(([, command, args]) => {
		const numbers = args.trim() ? args.trim().split(/[\s,]+/).map(Number) : [];
		if (numbers.length !== COMMAND_NUMBERS[command] || !numbers.every(Number.isFinite)) throw new Error(`Not a shield's path: ${path}`);
		return { command, numbers };
	});
}

/**
 * A closed path's corners, its curves drawn as short straight lines.
 * @param {string} path
 * @returns {number[][]} Without the first corner again at the end.
 */
export function flattenPath(path) {
	const points = [];
	let at = [0, 0];
	const add = (point) => {
		if (!points.length || Math.hypot(point[0] - at[0], point[1] - at[1]) > 1e-6) points.push(point);
		at = point;
	};
	for (const { command, numbers } of commandsOf(path)) {
		if (command === "M" || command === "L") add(numbers);
		else if (command === "H") add([numbers[0], at[1]]);
		else if (command === "V") add([at[0], numbers[0]]);
		else if (command !== "Z") {
			const curve = [at];
			for (let index = 0; index < numbers.length; index += 2) curve.push(numbers.slice(index, index + 2));
			const degree = curve.length - 1;
			// A curve strays from its chords by at most an eighth of its bend, over the square of how many there are.
			const bend = Math.max(...curve.slice(2).map(([x, y], index) =>
				Math.hypot(x - 2 * curve[index + 1][0] + curve[index][0], y - 2 * curve[index + 1][1] + curve[index][1])));
			const steps = Math.max(1, Math.ceil(Math.sqrt((degree * (degree - 1) * bend) / (8 * FLATNESS))));
			for (let step = 1; step <= steps; step++) add(pointOnCurve(curve, step / steps));
		}
	}
	const [first] = points;
	const last = points.at(-1);
	if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-6) points.pop();
	return points;
}

/**
 * @param {number[][]} curve A Bézier curve's points.
 * @param {number} share From 0 at its start to 1 at its end.
 * @returns {number[]}
 */
function pointOnCurve(curve, share) {
	let points = curve;
	while (points.length > 1) {
		points = points.slice(1).map(([x, y], index) => [
			points[index][0] + (x - points[index][0]) * share,
			points[index][1] + (y - points[index][1]) * share
		]);
	}
	return points[0];
}

/**
 * @param {number[][]} points
 * @returns {{x: number, y: number, width: number, height: number}} The box round them.
 */
function boundsOf(points) {
	const across = points.map(([x]) => x);
	const down = points.map(([, y]) => y);
	const [x, y] = [Math.min(...across), Math.min(...down)];
	return { x, y, width: Math.max(...across) - x, height: Math.max(...down) - y };
}

/**
 * Where two lines cross, if they do.
 * @param {number[]} a Where the first starts.
 * @param {number[]} b Where it ends.
 * @param {number[]} c Where the second starts.
 * @param {number[]} d Where it ends.
 * @returns {{share: number, point: number[]}|null} How far along the first, from 0 to 1, and the point.
 */
function crossing(a, b, c, d) {
	const [abx, aby, cdx, cdy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
	const cross = abx * cdy - aby * cdx;
	if (Math.abs(cross) < 1e-12) return null;
	const share = ((c[0] - a[0]) * cdy - (c[1] - a[1]) * cdx) / cross;
	const other = ((c[0] - a[0]) * aby - (c[1] - a[1]) * abx) / cross;
	if (share <= 1e-9 || share > 1 || other < 0 || other > 1) return null;
	return { share, point: [a[0] + abx * share, a[1] + aby * share] };
}

/**
 * Take out the small loops an outline makes where it was pushed out of a
 * hollow and crosses itself.
 * @param {number[][]} points A closed outline.
 * @returns {number[][]}
 */
function withoutLoops(points) {
	// The leftmost point is on the outside, wherever the loops are.
	const start = points.reduce((best, point, index) => (point[0] < points[best][0] ? index : best), 0);
	const ring = [...points.slice(start), ...points.slice(0, start), points[start]];
	const reach = Math.floor(ring.length / 2);
	const kept = [ring[0]];
	let at = ring[0];
	let index = 0;
	while (index < ring.length - 1) {
		let next = null;
		const last = Math.min(ring.length - 2, index + reach);
		const end = ring[index + 1];
		const [left, right] = [Math.min(at[0], end[0]), Math.max(at[0], end[0])];
		const [top, bottom] = [Math.min(at[1], end[1]), Math.max(at[1], end[1])];
		for (let other = index + 2; other <= last; other++) {
			const from = ring[other];
			const to = ring[other + 1];
			// Lines whose boxes lie apart can't cross, which is nearly all of them. The shapes are worked out as the game loads.
			if ((from[0] < left && to[0] < left) || (from[0] > right && to[0] > right) || (from[1] < top && to[1] < top) || (from[1] > bottom && to[1] > bottom)) continue;
			const found = crossing(at, end, from, to);
			// The first line's start is the last one's end, which isn't a crossing.
			if (!found || (index === 0 && other === ring.length - 2)) continue;
			if (!next || found.share < next.share) next = { ...found, other };
		}
		at = next ? next.point : end;
		index = next ? next.other : index + 1;
		kept.push(at);
	}
	kept.pop();
	return kept;
}

/**
 * The outer edge of a border round a shape, the same width all round, its
 * corners drawn out to points as a shield's are.
 * @param {number[][]} points The shape's corners.
 * @param {number} width The border's.
 * @returns {number[][]}
 */
export function outlineRound(points, width) {
	const area = points.reduce((sum, [x, y], index) => {
		const [nx, ny] = points[(index + 1) % points.length];
		return sum + x * ny - nx * y;
	}, 0);
	const out = Math.sign(area);
	const pushed = points.flatMap((point, index) => {
		const before = points.at(index - 1);
		const after = points[(index + 1) % points.length];
		const heading = (a, b) => {
			const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
			return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
		};
		const [from, to] = [heading(before, point), heading(point, after)];
		const turn = Math.atan2(from[0] * to[1] - from[1] * to[0], from[0] * to[0] + from[1] * to[1]) * out;
		// Straight out from each side, and any distance on along it.
		const beside = ([hx, hy], along) => [point[0] + hy * out * width + hx * along, point[1] - hx * out * width + hy * along];
		// A sharp hollow leaves the two sides crossing, for withoutLoops to trim.
		if (turn < -CORNER) return [beside(from, 0), beside(to, 0)];
		const half = turn / 2;
		if (1 / Math.cos(half) <= POINT_LIMIT) return [beside(from, width * Math.tan(half))];
		const along = (width * POINT_LIMIT - width * Math.cos(half)) / Math.sin(half);
		return [beside(from, along), beside(to, -along)];
	});
	return withoutLoops(pushed);
}

const pathOf = (points) => `M${points.map((point) => point.map(round).join(" ")).join(" L")} Z`;

/**
 * @typedef {object} ShieldShape
 * @property {string} key What's kept on the Knight, "" for the first shape.
 * @property {string} name Its name's key in the language file.
 * @property {string} path The field, in the sheet's pixels.
 * @property {string} outline The ink border's outer edge, from a border's width above and left of the field's box.
 * @property {string} clip The outline grown by CLIP_ROOM, to keep clicks to the shield. It fills even-odd, as the ring does.
 * @property {string} ring The ink border to lay over the painting: all that's outside the field, to CLIP_ROOM past the shield's box.
 * @property {{x: number, y: number, width: number, height: number}} box The field's own box, which lines across it run to.
 * @property {number} fess Where the shield's lines cross, down its box.
 * @property {{x: number, y: number, scale: number}} charge Where a charge arrives: its middle, in the sheet's
 *   pixels, and its size as a Placement's.
 */

/**
 * A shape with the two paths that cut it out.
 *
 * The border is a ring laid over the painting rather than ink showing round a
 * field clipped to shape. Two clips' soft edges side by side left a pale seam
 * between the paint and the ink; one ring on top has nothing pale beneath it.
 *
 * The clip only keeps clicks to the shield: its mask (shieldMask) is what cuts
 * it out. A browser clips the paper, the paint and the ring each by itself,
 * softening the edge three times over, which let the paint show through all
 * round the outside and left it nearly jagged. The ring runs past its box for
 * the same reason, so the mask alone draws its outer edge.
 * @param {Omit<ShieldShape, "clip"|"ring">} each
 * @returns {ShieldShape}
 */
function cutOut(each) {
	const box = `M${-CLIP_ROOM} ${-CLIP_ROOM} H${OUTLINE_WIDTH + CLIP_ROOM} V${OUTLINE_HEIGHT + CLIP_ROOM} H${-CLIP_ROOM} Z`;
	return Object.freeze({
		...each,
		clip: pathOf(outlineRound(flattenPath(each.outline), CLIP_ROOM)),
		ring: `${box} ${mapPath(each.path, (value) => round(value + SHIELD_BORDER))}`
	});
}

/**
 * @param {string} key
 * @param {string} path
 * @param {number} fess
 * @param {number[]} charge Its middle across and down, then its size.
 * @returns {ShieldShape}
 */
function shape(key, path, fess, [x, y, scale]) {
	const points = flattenPath(path);
	const outline = pathOf(outlineRound(points, SHIELD_BORDER).map(([across, down]) => [across + SHIELD_BORDER, down + SHIELD_BORDER]));
	return cutOut({ key, name: key, path, outline, box: Object.freeze(boundsOf(points)), fess, charge: Object.freeze({ x, y, scale }) });
}

/** The shield every Knight bears until they choose another. */
export const FIRST_SHAPE = cutOut({
	key: "",
	name: "classic",
	path: SHIELD_PATH,
	outline: SHIELD_OUTLINE_PATH,
	box: Object.freeze({ x: 0, y: 0, width: SHIELD_WIDTH, height: SHIELD_HEIGHT }),
	fess: FESS_POINT,
	charge: Object.freeze({ x: SHIELD_WIDTH / 2, y: PAINTING_HEIGHT * FESS_POINT - PAINT_MARGIN, scale: CHARGE_SCALE })
});

/** @type {readonly ShieldShape[]} Knights' shields first, then those of others and other lands, then those only arms were drawn on. */
export const SHIELD_SHAPES = Object.freeze([
	FIRST_SHAPE,
	shape("heater", "M0 0 H136 V43.9 C136 92.3 110.1 137.1 68 161.3 C25.9 137.1 0 92.3 0 43.9 Z", 0.43, [68, 66, 0.7]),
	shape("early", "M9 8.9 Q68 -8.8 127 8.9 C133 65.5 114 123.1 68 160.7 C22 123.1 3 65.5 9 8.9 Z", 0.43, [68, 67, 0.64]),
	shape("kite", "M68 0 C97 0 115 19.6 115 46.1 C115 84.4 91 125.6 68 158.9 C45 125.6 21 84.4 21 46.1 C21 19.6 39 0 68 0 Z", 0.36, [68, 56, 0.54]),
	shape("flatKite", "M15 0 H121 C125 53 102 109.9 68 158.9 C34 109.9 11 53 15 0 Z", 0.38, [68, 58, 0.58]),
	shape("tudor", "M0 0 H136 V103.7 C136 125.7 124 137.6 106 144.6 L68 161.6 L30 144.6 C12 137.6 0 125.7 0 103.7 Z", 0.48, [68, 76, 0.78]),
	shape("roundBased", "M0 0 H136 V94 C136 131.6 105.6 162 68 162 C30.4 162 0 131.6 0 94 Z", 0.5, [68, 78, 0.78]),
	shape("square", "M0 6 H136 V156 H0 Z", 0.5, [68, 81, 0.8]),
	shape("french", "M0 0 H136 V134 C136 145 130 150 119 150 H94 C82 150 74 153 68 160 C62 153 54 150 42 150 H17 C6 150 0 145 0 134 Z", 0.47, [68, 75, 0.8]),
	shape("eared", "M3 2.9 H59 L68 13.9 L77 2.9 H133 V28.9 C123 32.9 120 40.9 120 53.9 V103.9 C120 139.9 96 161.9 68 161.9 C40 161.9 16 139.9 16 103.9 V53.9 C16 40.9 13 32.9 3 28.9 Z", 0.48, [68, 82, 0.66]),
	shape("scalloped", "M2 3.6 Q20 20.2 40 10.4 Q55 3.6 68 14.3 Q81 3.6 96 10.4 Q116 20.2 134 3.6 C139 25 124 44.5 125 67.7 C126 87.1 136 94.9 135 112.4 C133 142.4 94 140.5 68 160.9 C42 140.5 3 142.4 1 112.4 C0 94.9 10 87.1 11 67.7 C12 44.5 -3 25 2 3.6 Z", 0.48, [68, 78, 0.66]),
	shape("targe", "M26 9 Q80 20.8 133 2.1 C126 33.6 129 63.2 134 92.8 C139 130.3 104 151 68 161.8 C32 152 -1 134.2 3 96.7 C5 82.9 9 73.1 10 63.2 C22 64.2 32 56.3 32 44.5 C32 33.6 23 25.7 12 25.7 C14 18.8 19 12.9 26 9 Z", 0.5, [72, 88, 0.64]),
	shape("horsehead", "M42 5 Q68 -5 94 5 C98 17 112 21 126 17 C138 35.9 131 53.8 118 67.8 C108 81.8 112 97.7 116 111.7 C119 137.6 92 149.5 68 161.5 C44 149.5 17 137.6 20 111.7 C24 97.7 28 81.8 18 67.8 C5 53.8 -2 35.9 10 17 C24 21 38 17 42 5 Z", 0.47, [68, 76, 0.6]),
	shape("hungarian", "M13 64.1 C58 64.1 98 44.3 121 4.9 C125 48.3 122 109.3 125 153.6 Q70 166.4 15 159.5 C18 129 11 97.5 13 64.1 Z", 0.62, [71, 107, 0.56]),
	shape("pavise", "M30 4 Q68 -3.9 106 4 Q116 6 117 18 C121 60 120 110 115 148 Q114 158 104 159 Q68 165 32 159 Q22 158 21 148 C16 110 15 60 19 18 Q20 6 30 4 Z", 0.5, [68, 81, 0.66]),
	shape("adarga", "M68 15 C59 2 45 -2 33 4 C11 15 2 45 8 78 C14 114 27 148 46 159 C57 165 66 159 68 147 C70 159 79 165 90 159 C109 148 122 114 128 78 C134 45 125 15 103 4 C91 -2 77 2 68 15 Z", 0.47, [68, 80, 0.66]),
	shape("battersea", "M68 0 C93 0 107 11 108 32 C109 51 105 64 105 81 C105 98 109 111 108 130 C107 151 93 162 68 162 C43 162 29 151 28 130 C27 111 31 98 31 81 C31 64 27 51 28 32 C29 11 43 0 68 0 Z", 0.5, [68, 81, 0.5]),
	shape("round", "M68 13 C105.6 13 136 43.4 136 81 C136 118.6 105.6 149 68 149 C30.4 149 0 118.6 0 81 C0 43.4 30.4 13 68 13 Z", 0.5, [68, 81, 0.66]),
	shape("oval", "M68 0 C102 0 128 36 128 81 C128 126 102 162 68 162 C34 162 8 126 8 81 C8 36 34 0 68 0 Z", 0.5, [68, 81, 0.66]),
	shape("lozenge", "M68 2.2 L134.7 81 L68 159.8 L1.3 81 Z", 0.5, [68, 81, 0.5])
]);

const BY_KEY = new Map(SHIELD_SHAPES.map((each) => [each.key, each]));

/**
 * @param {unknown} key As kept on a Knight.
 * @returns {ShieldShape} The first shape for none, or for one there isn't.
 */
export const shapeOf = (key) => BY_KEY.get(key) ?? FIRST_SHAPE;

/**
 * A shape's whole shield, border and all, as a picture to mask it with. A mask
 * cuts out everything on the shield at once, so its edge is softened just once.
 * @param {ShieldShape} each
 * @returns {string} The picture's address, for a stylesheet.
 */
export function shieldMask({ outline }) {
	const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${OUTLINE_WIDTH} ${OUTLINE_HEIGHT}" preserveAspectRatio="none"><path d="${outline}"/></svg>`;
	return `url("data:image/svg+xml,${encodeURIComponent(picture)}")`;
}

/**
 * A division drawn to a shape: its lines run to the shape's own box, and those
 * through the fess point through the shape's own.
 * @param {typeof import("./heraldry.js").DIVISIONS[number]} division
 * @param {ShieldShape} on
 * @returns {typeof import("./heraldry.js").DIVISIONS[number]} Its corners are still shares of the whole painting.
 */
export function fitDivision(division, { box, fess }) {
	// The painting's margin is left round the shape's box, as it is round the first shape's.
	const across = (share) => (box.x + share * (box.width + PAINT_MARGIN * 2)) / PAINTING_WIDTH;
	const down = (share) => (box.y + (share === FESS_POINT ? fess : share) * (box.height + PAINT_MARGIN * 2)) / PAINTING_HEIGHT;
	return { ...division, parts: division.parts.map(({ group, points }) => ({ group, points: points.map(([x, y]) => [across(x), down(y)]) })) };
}
