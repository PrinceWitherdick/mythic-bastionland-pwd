import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHARGE_LICENCE, HERALDIC_ART, HERALDIC_ART_COPYRIGHT, HERALDIC_ART_ILLUSTRATOR } from "../module/rules/heraldry-charges.js";
import { BOOK_LANDMARK_TYPES, HOLDING_STYLES, LANDMARK_TYPES, OWN_LANDMARK, RIVER_SHAPES, TERRAIN } from "../module/rules/realm.js";
import {
	PICTURE_NAME,
	REALM_PALETTES,
	REALM_PICTURES,
	REALM_SKINS,
	realmPalette,
	skinFeatures,
	skinFill,
	skinPictures,
	terrainJoinedPictures,
	terrainVariantPictures
} from "../module/rules/realm-skins.js";
import { SHORE_SHAPES } from "../module/rules/realm-rivers.js";
import { checkChargeSvg } from "../scripts/lib/charge-svg.js";
import { DRAWN_SKINS, drawRealmSet } from "../scripts/lib/realm-drawings.js";
import { PUBLIC_DOMAIN } from "./public-domain-sources.js";

const HEX_H = 480;
const HEX_W = (2 * HEX_H) / Math.sqrt(3);
/** The square the skins draw everything but terrain and rivers in. */
const BADGE = 300;

/** What scripts/realm-sheet-art.py traced from the Blank Realm sheet. */
const SHEET_ART = JSON.parse(readFileSync(new URL("../scripts/data/realm-sheet-art.json", import.meta.url), "utf8"));

/** What scripts/realm-armorial-art.js took from the Book of Traceable Heraldic Art. */
const ARMORIAL_ART = JSON.parse(readFileSync(new URL("../scripts/data/realm-armorial-art.json", import.meta.url), "utf8"));
const ARMORIAL_ART_KEYS = Object.keys(ARMORIAL_ART);

/** Every x,y pair in a path, whatever its commands. */
function coordinates(d) {
	const numbers = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
	return Array.from({ length: numbers.length / 2 }, (_, index) => ({ x: numbers[2 * index], y: numbers[2 * index + 1] }));
}

/** A point turned about the hex's middle, clockwise by `sixths` of a turn. */
function turned({ x, y }, sixths) {
	const angle = (sixths * Math.PI) / 3;
	const [dx, dy] = [x - HEX_W / 2, y - HEX_H / 2];
	return { x: HEX_W / 2 + dx * Math.cos(angle) - dy * Math.sin(angle), y: HEX_H / 2 + dx * Math.sin(angle) + dy * Math.cos(angle) };
}

/**
 * How far along the south edge each point on any of the hex's edges falls,
 * from the edge's middle, once the edge it's on is turned to the south.
 */
function edgeCrossings(d) {
	const crossings = [];
	for (const point of coordinates(d)) {
		for (let sixths = 0; sixths < 6; sixths++) {
			const south = turned(point, sixths);
			if (Math.abs(south.y - HEX_H) < 0.3 && Math.abs(south.x - HEX_W / 2) < HEX_W / 4) crossings.push(Math.round(south.x - HEX_W / 2));
		}
	}
	return [...new Set(crossings)].sort((a, b) => a - b);
}

describe("drawRealmSet", () => {
	it("draws every skin the Realm Appearance window offers", () => {
		expect([...DRAWN_SKINS].sort()).toEqual([...REALM_SKINS].sort());
	});

	it.each(REALM_SKINS)("draws every picture for %s", (skin) => {
		const files = drawRealmSet(skin, "heraldic");
		expect(Object.keys(files).sort()).toEqual([...REALM_PICTURES, ...skinPictures(skin)].map((name) => `${name}.svg`).sort());
		for (const content of Object.values(files)) {
			expect(content).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>.*<\/svg>\n$/s);
			expect(content).not.toMatch(/undefined|NaN|Infinity/);
		}
	});

	it.each(REALM_SKINS.filter((skin) => !["sheet", "armorial"].includes(skin)))("draws %s's Holdings as game-icons.net icons, and credits them", (skin) => {
		const files = drawRealmSet(skin, "parchment");
		expect(files["holding-town.svg"]).toContain("<desc>Village icon by Delapouite");
		expect(files["holding-castle.svg"]).toContain("<desc>Castle icon by Delapouite");
		expect(files["holding-tower.svg"]).toContain("<desc>White Tower icon by Lorc");
		expect(files["holding-fortress.svg"]).toContain("<desc>Rempart icon by Delapouite");
		expect(files["seat.svg"]).toContain("Eastern Crown");
		expect(files["seat.svg"]).not.toContain("Crown icon by Lorc");
	});

	it.each(REALM_SKINS)("rings %s's crown, so the Seat of Power reads as a badge on the map", (skin) => {
		const seat = drawRealmSet(skin, "parchment")["seat.svg"];
		// Each skin rings it in its own hand, but always in gold and behind the crown, which its credit marks the start of.
		const ring = seat.slice(0, seat.indexOf("<desc>"));
		expect(ring).toMatch(/<circle|<path/);
		expect(ring).toContain("#c9a227");
		// The middle of the ring is left open, so the Holding the Seat is pinned above shows through it.
		expect(ring).not.toMatch(/fill="(?!none)/);
	});

	it("draws each colour set in its own colours", () => {
		expect(drawRealmSet("classic", "midnight")["myth-1.svg"]).toContain("#e8dcc0");
		expect(drawRealmSet("classic", "parchment")["myth-1.svg"]).not.toContain("#e8dcc0");
	});
});

describe("the fill each skin draws a hex in", () => {
	it.each(REALM_SKINS.flatMap((skin) => ["parchment", "heraldic", "illuminated", "midnight"].map((palette) => [skin, palette])))("is %s's in %s as the map's tints take it to be", (skin, palette) => {
		const p = realmPalette(palette);
		const drawn = drawRealmSet(skin, palette);
		for (const [index, key] of TERRAIN.entries()) expect(drawn[`terrain-${key}.svg`], key).toMatch(new RegExp(`<polygon points="[^"]+" fill="${skinFill(skin, p, index)}"`));
	});
});

describe("the Armorial skin", () => {
	const parchment = realmPalette("parchment");
	const drawn = drawRealmSet("armorial", "parchment");
	/** Its pictures drawn from the Book of Traceable Heraldic Art: all but the Valley, the Myths, the rivers and the Referee's own Landmark. */
	const heraldic = Object.keys(drawn).filter((name) => !/^(terrain-valley|myth-\d|river-[\w-]+|landmark-other)\.svg$/.test(name));

	it("draws the Referee's own Landmark with its drawn sign, credited to nobody", () => {
		expect(drawn[`landmark-${OWN_LANDMARK}.svg`]).not.toContain("<desc>");
		expect(drawn[`landmark-${OWN_LANDMARK}.svg`]).toContain(`stroke="${parchment.ink}"`);
	});

	it.each(ARMORIAL_ART_KEYS)("draws %s after a public-domain source", (key) => {
		const { sources, artists } = ARMORIAL_ART[key];
		expect(sources.length).toBeGreaterThan(0);
		for (const source of sources) expect(Object.keys(PUBLIC_DOMAIN)).toContain(source);
		for (const artist of artists) expect(sources.some((source) => PUBLIC_DOMAIN[source]?.includes(artist))).toBe(true);
	});

	it.each(ARMORIAL_ART_KEYS)("keeps %s a drawing that can be tinted safely", (key) => {
		expect(() => checkChargeSvg(ARMORIAL_ART[key].svg)).not.toThrow();
	});

	it.each(heraldic)("credits the heraldry drawing %s is made from, under its licence", (name) => {
		const credit = /<desc>([^<]*)<\/desc>/.exec(drawn[name])?.[1];
		expect(credit).toContain(`${HERALDIC_ART_ILLUSTRATOR} for the Book of Traceable Heraldic Art, ${HERALDIC_ART}`);
		expect(credit).toContain(HERALDIC_ART_COPYRIGHT);
		expect(credit).toContain(CHARGE_LICENCE.url);
		expect(credit).toMatch(/Source: .+\. Artist: .+\./);
	});

	it("uses every drawing it ships", () => {
		const used = new Set(heraldic.map((name) => /heraldicart\.org\/([^ ]+?)\. /.exec(drawn[name])[1]));
		expect(ARMORIAL_ART_KEYS.map((key) => ARMORIAL_ART[key].href).filter((href) => !used.has(href))).toEqual([]);
	});

	it("tints each drawing in the colour set, leaving none of the painter's own colours", () => {
		for (const name of heraldic) {
			expect(drawn[name]).not.toMatch(/="#f3f3f3"|="#000"/);
			expect(drawn[name]).toContain(`="${parchment.ink}"`);
		}
		expect(drawn["holding-castle.svg"]).toContain(`fill="${parchment.paper}"`);
		expect(drawn["terrain-forest.svg"]).toContain(`fill="${parchment.terrain[4]}"`);
		expect(drawRealmSet("armorial", "midnight")["holding-castle.svg"]).toContain(`="${realmPalette("midnight").ink}"`);
	});

	it.each(["peaks", "hills", "lake"])("draws the plain outlines of the %s heavier, at the size they were and clear of any clip", (terrain) => {
		const picture = drawn[`terrain-${terrain}.svg`];
		const widths = [...picture.matchAll(/<path[^>]* stroke-width="([\d.]+)"|<circle[^>]* stroke-width="([\d.]+)"/g)].map(([, path, circle]) => Number(path ?? circle));
		expect(widths.length).toBeGreaterThan(0);
		expect(Math.min(...widths)).toBeGreaterThanOrEqual(3);
		expect(picture).not.toContain("clip-path");
		// The drawing's box grew by the line's spread on every side, and the room it has with it: one unit is as long as before.
		const [, width, height, box] = /<svg x="[\d.-]+" y="[\d.-]+" width="([\d.]+)" height="([\d.]+)" viewBox="([^"]+)"/.exec(picture);
		const [, , across, down] = box.split(" ").map(Number);
		const forest = /<svg x="[\d.-]+" y="[\d.-]+" width="([\d.]+)" height="([\d.]+)" viewBox="([^"]+)"/.exec(drawn["terrain-forest.svg"]);
		expect(Number(width) / across).toBeCloseTo(Number(forest[1]) / (across - 4), 1);
		expect(Number(height) / down).toBeCloseTo(Number(forest[2]) / (down - 4), 1);
	});

	it("leaves an engraving's lines, and the Fountain's roundel in its badge, as fine as they were drawn", () => {
		for (const name of ["terrain-forest.svg", "terrain-meadow.svg", "landmark-fountain.svg"]) expect(drawn[name]).toContain("clip-path");
		expect(drawn["landmark-fountain.svg"]).toMatch(/<circle[^>]* stroke-width="2"/);
	});

	it("keeps the drawn mark for the Valley, which no heraldry drawing reads as", () => {
		expect(drawn["terrain-valley.svg"]).not.toContain("<desc>");
		expect(drawn["terrain-valley.svg"]).toMatch(/<path d="M12 30c20 10/);
	});

	it("numbers its Myths on shields, with no drawing that could give a Myth away", () => {
		for (let number = 1; number <= 6; number++) {
			expect(drawn[`myth-${number}.svg`]).not.toContain("<desc>");
			expect(drawn[`myth-${number}.svg`]).toContain(`>${number}</text>`);
		}
	});
});

describe("the Blank Realm skin", () => {
	const blank = drawRealmSet("sheet", "blank");
	const ochre = realmPalette("ochre");

	it("draws the sheet's own terrain, Holdings and Landmarks, and credits them", () => {
		for (const name of ["terrain-forest", "holding-castle", "landmark-ruin"]) {
			expect(blank[`${name}.svg`]).toMatch(/<desc>Traced from the map legend of the Mythic Bastionland Blank Realm sheet/);
		}
		expect(blank["myth-1.svg"]).not.toContain("<desc>");
	});

	it("crowns the Seat of Power with the heraldic Eastern Crown, and credits it", () => {
		expect(blank["seat.svg"]).toMatch(/<desc>[^<]*Eastern Crown/);
	});

	it("inks terrain and Holdings, and pens Landmarks and Myths in the colour set's red", () => {
		const drawn = drawRealmSet("sheet", "ochre");
		expect(drawn["terrain-crag.svg"]).toContain(`fill="${ochre.ink}"`);
		expect(drawn["holding-town.svg"]).toContain(`fill="${ochre.ink}"`);
		expect(drawn["holding-town.svg"]).toContain(`fill="${ochre.paper}"`);
		expect(drawn["landmark-dwelling.svg"]).toContain(`fill="${ochre.accent}"`);
		expect(drawn["myth-4.svg"]).toContain(`stroke="${ochre.accent}"`);
	});

	it("keeps each terrain's drawing inside its hex", () => {
		for (let number = 1; number <= 12; number++) {
			for (const name of [PICTURE_NAME.terrain(number), ...terrainVariantPictures("sheet", number), ...terrainJoinedPictures("sheet", number)]) {
				expect(blank[`${name}.svg`]).toMatch(/<clipPath id="hex">.*clip-path="url\(#hex\)"/s);
			}
		}
	});

	it("draws every other picture of a terrain traced from the example Realm, and credits the Realm Sheets", () => {
		const traced = JSON.parse(readFileSync(join(import.meta.dirname, "..", "scripts", "data", "realm-sheet-variants.json"), "utf8"));
		const variants = TERRAIN.flatMap((_, index) => [...terrainVariantPictures("sheet", index + 1), ...terrainJoinedPictures("sheet", index + 1)]);
		expect(variants.sort()).toEqual(Object.keys(traced).filter((name) => !name.startsWith("$")).sort());
		for (const name of variants) {
			expect(blank[`${name}.svg`]).toMatch(/<desc>Traced from the example Realm on the Mythic Bastionland Realm Sheets/);
			expect(blank[`${name}.svg`]).toContain(traced[name].ink);
		}
		// Each picture is known by where on the example map it was traced from, so neighbours there can be laid together.
		const { terrainPlaces, terrainGroups } = skinFeatures("sheet");
		for (const [index, key] of TERRAIN.entries()) {
			expect(terrainVariantPictures("sheet", index + 1).map((name) => traced[name].place)).toEqual(terrainPlaces[key] ?? []);
			expect(terrainJoinedPictures("sheet", index + 1).map((name) => traced[name].place)).toEqual((terrainGroups[key] ?? []).flat());
		}
	});

	it("fits a picture drawn on into its neighbours' to its hex exactly, with its rule kept inside it", () => {
		const svg = blank["terrain-crag-joined-1.svg"];
		// Across and down by the example map's hex, so strokes meet their neighbours' where the hexes do.
		expect(svg).toMatch(/scale\(2\.94\d* 3\.06\d*\)/);
		expect(svg).toMatch(/<g clip-path="url\(#hex\)"><polygon [^>]*fill="none" stroke=/);
	});

	const shadowed = [...HOLDING_STYLES.map(PICTURE_NAME.holding), ...BOOK_LANDMARK_TYPES.map(PICTURE_NAME.landmark)];
	const unsheeted = LANDMARK_TYPES.filter((type) => !BOOK_LANDMARK_TYPES.includes(type)).map(PICTURE_NAME.landmark);
	it.each(unsheeted)("inks %s, which the sheet doesn't draw, in its red pen on a paper halo, uncredited", (name) => {
		const svg = blank[`${name}.svg`];
		const palette = realmPalette("blank");
		expect(svg).not.toContain("<desc>");
		expect(svg).toContain(`stroke="${palette.accent}"`);
		expect(svg).toContain(`stroke="${palette.paper}"`);
	});
	it.each(shadowed)("stands %s on the middle of its badge, with the shadow it casts still inside it", (name) => {
		const art = SHEET_ART[name];
		const [, left, top, size] = /<g transform="translate\((-?[\d.]+) (-?[\d.]+)\) scale\(([\d.]+)\)"/.exec(blank[`${name}.svg`]).map(Number);
		// The picture itself sits in the middle, not the middle of the picture and its shadow together.
		expect(Math.abs(left + art.middle[0] * size - BADGE / 2)).toBeLessThan(1);
		expect(Math.abs(top + art.middle[1] * size - BADGE / 2)).toBeLessThan(1);
		// And the shadow reaching past it is drawn rather than cropped off the badge.
		expect(left).toBeGreaterThanOrEqual(0);
		expect(top).toBeGreaterThanOrEqual(0);
		expect(left + art.width * size).toBeLessThanOrEqual(BADGE);
		expect(top + art.height * size).toBeLessThanOrEqual(BADGE);
	});

	it.each(REALM_PALETTES.map(({ key }) => key))("lays every river piece's banks and water at the same places on the edges it crosses, in %s", (palette) => {
		const drawn = drawRealmSet("sheet", palette);
		const { ink, water: blue } = realmPalette(palette);
		const filled = (svg, colour) => [...svg.matchAll(new RegExp(`<path d="([^"]*)" fill="${colour}"/>`, "g"))].map((match) => match[1]).join("");
		// Every piece, forks too, and a river's mouth into a lake.
		const pieces = [...RIVER_SHAPES.map((shape) => `river-${shape}`), "river-mouth"];
		const banks = pieces.map((name) => edgeCrossings(filled(drawn[`${name}.svg`], ink)));
		const water = pieces.map((name) => edgeCrossings(filled(drawn[`${name}.svg`], blue)));
		// The water's edges and each bank's outer edge, the same for every piece, so pieces join however they're laid.
		for (const crossings of banks) expect(crossings).toEqual(banks[0]);
		for (const crossings of water) expect(crossings).toEqual([-29, 29]);
		expect(banks[0]).toEqual([-46, -29, 29, 46]);
	});
});

describe("the Blank Realm's lakes and Valleys", () => {
	const blank = drawRealmSet("sheet", "blank");
	const corner = (k) => ({ x: HEX_W / 2 + (HEX_W / 2) * Math.cos((Math.PI * k) / 3), y: HEX_H / 2 + (HEX_W / 2) * Math.sin((Math.PI * k) / 3) });
	/** Distance in from the hex's edges: negative outside it. */
	const inset = ({ x, y }) => Math.min(...[0, 1, 2, 3, 4, 5].map((k) => {
		const [a, b] = [corner(k), corner(k + 1)];
		return ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
	}));
	const land = (shape) => coordinates(blank[`lake-shore-${shape}.svg`].match(/<path d="([^"]+)"/)[1]);

	it.each(SHORE_SHAPES)("keeps the %s shore's land inside its hex, along the south edge", (shape) => {
		const points = land(shape);
		for (const point of points) expect(inset(point)).toBeGreaterThan(-0.5);
		expect(Math.max(...points.map(({ y }) => y))).toBeCloseTo(HEX_H, 0);
	});

	it("ends a shore beside another of the same lake on the line from the corner to the hex's middle, so the two meet", () => {
		const points = land("closed");
		// The land runs from the south-east corner to the shore's end, and from its other end to the south-west corner and back.
		const [east, west] = [points[1], points.at(-3)];
		const onBisector = (point, k) => {
			const c = corner(k);
			return Math.abs((point.x - c.x) * (HEX_H / 2 - c.y) - (point.y - c.y) * (HEX_W / 2 - c.x)) / Math.hypot(HEX_W / 2 - c.x, HEX_H / 2 - c.y);
		};
		expect(onBisector(east, 1)).toBeLessThan(0.5);
		expect(onBisector(west, 2)).toBeLessThan(0.5);
		expect(east.y).toBeCloseTo(west.y, 0);
	});

	it("crosses into the lake beside it at the same place from either side", () => {
		const east = land("ccw")[1];
		const west = land("cw").at(-3);
		// Each end lies on the edge beside the south one, as far from the south edge's corner.
		expect(inset(east)).toBeCloseTo(0, 0);
		expect(inset(west)).toBeCloseTo(0, 0);
		expect(Math.hypot(east.x - corner(1).x, east.y - corner(1).y)).toBeCloseTo(Math.hypot(west.x - corner(2).x, west.y - corner(2).y), 0);
	});

	it("hatches open water right across the hex, in rows that carry on into the lake hexes beside it", () => {
		const hatching = blank["lake-water.svg"];
		expect(hatching).toMatch(/<clipPath id="hex">.*clip-path="url\(#hex\)"/s);
		// Rows every 48 units: a hex's half height is five of them, so the rows of the next column line up.
		const [strokes] = hatching.match(/<g clip-path="url\(#hex\)"><path d="([^"]+)"/).slice(1);
		const rows = strokes.split("M").filter(Boolean).map((stroke) => {
			const ys = [...stroke.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map(([, y]) => Number(y));
			return (Math.min(...ys) + Math.max(...ys)) / 2;
		});
		expect(new Set(rows.map((y) => Math.round((y - 24) / 48)))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
		for (const y of rows) expect(Math.abs((y - 24) / 48 - Math.round((y - 24) / 48)) * 48).toBeLessThan(12);
	});
});
