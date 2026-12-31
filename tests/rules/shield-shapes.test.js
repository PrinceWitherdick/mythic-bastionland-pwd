import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	DIVISIONS,
	FESS_POINT,
	IMAGE_SCALE,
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
	divisionGroupAt,
	placementBox
} from "../../module/rules/heraldry.js";
import { chargePlacement, reshapePlacement } from "../../module/rules/heraldry-charges.js";
import { FIRST_SHAPE, SHIELD_SHAPES, fitDivision, flattenPath, outlineRound, shapeOf, shieldMask } from "../../module/rules/shield-shapes.js";

const PAINTING = { width: PAINTING_WIDTH * 3, height: PAINTING_HEIGHT * 3 };
const others = SHIELD_SHAPES.filter((shape) => shape !== FIRST_SHAPE);
const each = others.map((shape) => [shape.key, shape]);

/** A shape's border as it lies round the field, from the outline it's drawn with. */
const outlineOf = ({ outline }) => flattenPath(outline).map(([x, y]) => [x - SHIELD_BORDER, y - SHIELD_BORDER]);

const sides = (points) => points.map((point, index) => [point, points[(index + 1) % points.length]]);

function distanceTo(points, [x, y]) {
	return Math.min(...sides(points).map(([[ax, ay], [bx, by]]) => {
		const [dx, dy] = [bx - ax, by - ay];
		const share = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
		return Math.hypot(x - ax - share * dx, y - ay - share * dy);
	}));
}

function contains(points, [x, y]) {
	let inside = false;
	for (const [[ax, ay], [bx, by]] of sides(points)) {
		if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
	}
	return inside;
}

function crossings(points) {
	const lines = sides(points);
	const side = ([ax, ay], [bx, by], [x, y]) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
	let count = 0;
	for (let one = 0; one < lines.length; one++) {
		for (let two = one + 2; two < lines.length; two++) {
			if (one === 0 && two === lines.length - 1) continue;
			const [[a, b], [c, d]] = [lines[one], lines[two]];
			if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) count++;
		}
	}
	return count;
}

describe("SHIELD_SHAPES", () => {
	it("keeps the first shield as it always was, for every Knight who hasn't chosen", () => {
		expect(SHIELD_SHAPES[0]).toBe(FIRST_SHAPE);
		expect(FIRST_SHAPE).toMatchObject({ key: "", path: SHIELD_PATH, outline: SHIELD_OUTLINE_PATH, fess: FESS_POINT });
	});

	it("names each shape once", () => {
		expect(new Set(SHIELD_SHAPES.map(({ key }) => key)).size).toBe(SHIELD_SHAPES.length);
		for (const { key, name } of others) expect(name).toBe(key);
	});

	it("falls back to the first shape for none, or one there isn't", () => {
		for (const key of ["", undefined, null, "teapot"]) expect(shapeOf(key)).toBe(FIRST_SHAPE);
		expect(shapeOf("kite").key).toBe("kite");
	});

	it.each(each)("keeps the %s and its border inside the shield's box, so no point is cut flat", (_key, shape) => {
		for (const [x, y] of outlineOf(shape)) {
			expect(x).toBeGreaterThanOrEqual(-SHIELD_BORDER - 0.01);
			expect(y).toBeGreaterThanOrEqual(-SHIELD_BORDER - 0.01);
			expect(x).toBeLessThanOrEqual(SHIELD_WIDTH + SHIELD_BORDER + 0.01);
			expect(y).toBeLessThanOrEqual(SHIELD_HEIGHT + SHIELD_BORDER + 0.01);
		}
	});

	it.each(each)("fills the box with the %s one way or the other", (_key, { box }) => {
		expect(Math.max(box.width / SHIELD_WIDTH, box.height / SHIELD_HEIGHT)).toBeGreaterThan(0.95);
	});

	it.each(each)("borders the %s evenly, with no thin places and no loops", (_key, shape) => {
		const field = flattenPath(shape.path);
		const outline = outlineOf(shape);
		for (const point of outline) {
			const distance = distanceTo(field, point);
			expect(contains(field, point)).toBe(false);
			expect(distance).toBeGreaterThan(SHIELD_BORDER - 0.03);
			// Only a corner's point stands further off.
			expect(distance).toBeLessThan(SHIELD_BORDER * 2.6);
		}
		for (const point of field) expect(contains(outline, point)).toBe(true);
		expect(crossings(outline)).toBe(0);
	});

	it.each(each)("draws the %s in lines too short to show as corners", (_key, shape) => {
		const field = flattenPath(shape.path);
		const smooth = sides(sides(field).map(([[ax, ay], [bx, by]]) => [Math.atan2(by - ay, bx - ax), Math.hypot(bx - ax, by - ay)]))
			.map(([[from], [to]]) => Math.abs(Math.atan2(Math.sin(to - from), Math.cos(to - from))));
		// Each turn is either a real corner or part of a curve too fine to see.
		expect(smooth.filter((turn) => turn > 0.2).length).toBeLessThanOrEqual(12);
	});

	it.each(each)("puts a charge on the %s wholly on its field", (_key, shape) => {
		const box = placementBox({ width: 100, height: 100 }, PAINTING, chargePlacement(PAINTING, shape));
		const field = flattenPath(shape.path);
		const at = (across, down) => [(box.x + box.width * across) / 3 - PAINT_MARGIN, (box.y + box.height * down) / 3 - PAINT_MARGIN];
		// A charge seldom fills its corners, so its sides are what must stay on.
		for (const [across, down] of [[0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]]) expect(contains(field, at(across, down))).toBe(true);
	});
});

describe("outlineRound", () => {
	it("draws a square's corners out to points", () => {
		const outline = outlineRound([[0, 0], [10, 0], [10, 10], [0, 10]], 2).map((point) => point.map((value) => Math.round(value * 1e6) / 1e6));
		expect(outline).toHaveLength(4);
		expect(outline).toEqual(expect.arrayContaining([[-2, -2], [12, -2], [12, 12], [-2, 12]]));
	});

	it("goes round the same whichever way the shape is drawn", () => {
		const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
		expect(distanceTo(outlineRound([...square].reverse(), 2), [-2, 5])).toBeCloseTo(0);
	});

	it("trims the corner of a hollow", () => {
		const outline = outlineRound([[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]], 2);
		expect(crossings(outline)).toBe(0);
		expect(outline.some(([x, y]) => Math.hypot(x - 12, y - 12) < 1e-6)).toBe(true);
	});
});

describe("a shield cut out", () => {
	it("gives every shape an outline just past its edge, and a ring from the field, a border's width in, past the box's edges", () => {
		for (const shape of SHIELD_SHAPES) {
			// The mask draws the shield's edge, so neither clip may touch it.
			const [clip, edge] = [flattenPath(shape.clip), flattenPath(shape.outline)];
			for (const point of edge) {
				expect(contains(clip, point)).toBe(true);
				expect(distanceTo(clip, point)).toBeGreaterThan(1.5);
			}
			const box = `M-2 -2 H${OUTLINE_WIDTH + 2} V${OUTLINE_HEIGHT + 2} H-2 Z `;
			expect(shape.ring.startsWith(box)).toBe(true);
			const inner = flattenPath(shape.ring.slice(box.length));
			flattenPath(shape.path).forEach(([x, y], index) => {
				expect(inner[index][0]).toBeCloseTo(x + SHIELD_BORDER, 2);
				expect(inner[index][1]).toBeCloseTo(y + SHIELD_BORDER, 2);
			});
		}
	});

	it("clips the sheet's and the painter's shields with one rule", () => {
		const css = readFileSync(join(import.meta.dirname, "../../styles/mythic-bastionland.css"), "utf8");
		expect(css.split("clip-path: var(--bastionland-shield-outline);")).toHaveLength(2);
		expect(css.split("clip-path: var(--bastionland-shield-ring);")).toHaveLength(2);
		expect(css).not.toContain("clip-path: path(");
	});

	it("cuts both out with a mask of the shape's own edge, softened once", () => {
		const css = readFileSync(join(import.meta.dirname, "../../styles/mythic-bastionland.css"), "utf8");
		expect(css.split("mask: var(--bastionland-shield-mask) 0 0 / 100% 100% no-repeat;")).toHaveLength(2);
		for (const shape of SHIELD_SHAPES) {
			const picture = decodeURIComponent(shieldMask(shape).slice(`url("data:image/svg+xml,`.length, -2));
			expect(picture).toContain(`viewBox="0 0 ${OUTLINE_WIDTH} ${OUTLINE_HEIGHT}"`);
			expect(picture).toContain(`d="${shape.outline}"`);
		}
	});
});

describe("fitDivision", () => {
	it("leaves the first shape's divisions where they always were", () => {
		for (const division of DIVISIONS) {
			fitDivision(division, FIRST_SHAPE).parts.forEach(({ group, points }, index) => {
				expect(group).toBe(division.parts[index].group);
				points.forEach(([x, y], at) => {
					expect(x).toBeCloseTo(division.parts[index].points[at][0], 10);
					expect(y).toBeCloseTo(division.parts[index].points[at][1], 10);
				});
			});
		}
	});

	it("covers every shape with every division, leaving no part of the field bare", () => {
		for (const shape of SHIELD_SHAPES) {
			const field = flattenPath(shape.path);
			for (const division of DIVISIONS) {
				const fitted = fitDivision(division, shape);
				for (const [x, y] of field) {
					expect(divisionGroupAt(fitted, (x + PAINT_MARGIN) / PAINTING_WIDTH, (y + PAINT_MARGIN) / PAINTING_HEIGHT)).not.toBeNull();
				}
			}
		}
	});

	it("quarters a round shield through its middle", () => {
		const round = shapeOf("round");
		const quarters = fitDivision(DIVISIONS.find(({ key }) => key === "quarterly"), round).parts;
		const [x, y] = quarters[0].points[2];
		expect(x * PAINTING_WIDTH - PAINT_MARGIN).toBeCloseTo(68);
		expect(y * PAINTING_HEIGHT - PAINT_MARGIN).toBeCloseTo(81);
	});
});

describe("reshapePlacement", () => {
	it("keeps a charge left where it arrived in the middle of the next shape", () => {
		for (const shape of others) {
			const moved = reshapePlacement(chargePlacement(PAINTING, FIRST_SHAPE), PAINTING, FIRST_SHAPE, shape);
			const arrives = chargePlacement(PAINTING, shape);
			for (const part of ["x", "y", "scale"]) expect(moved[part]).toBeCloseTo(arrives[part]);
		}
	});

	it("puts a charge moved by hand back where it was when the shape is changed back", () => {
		const placement = { x: 90, y: 120, scale: 0.3 };
		const kite = shapeOf("kite");
		const there = reshapePlacement(placement, PAINTING, FIRST_SHAPE, kite);
		const back = reshapePlacement(there, PAINTING, kite, FIRST_SHAPE);
		expect(there.x).toBeGreaterThan(placement.x);
		for (const part of ["x", "y", "scale"]) expect(back[part]).toBeCloseTo(placement[part]);
	});

	it("keeps a charge within the sizes the painter allows", () => {
		const { x, y } = chargePlacement(PAINTING, FIRST_SHAPE);
		const small = reshapePlacement({ x, y, scale: IMAGE_SCALE.min }, PAINTING, FIRST_SHAPE, shapeOf("battersea"));
		expect(small.scale).toBe(IMAGE_SCALE.min);
		const large = { x, y, scale: IMAGE_SCALE.max };
		expect(reshapePlacement(large, PAINTING, shapeOf("battersea"), shapeOf("square")).scale).toBe(IMAGE_SCALE.max);
		// A long, thin charge may grow further.
		expect(reshapePlacement(large, PAINTING, shapeOf("battersea"), shapeOf("square"), { min: 0.1, max: 9 }).scale).toBeCloseTo(6.4);
	});
});
