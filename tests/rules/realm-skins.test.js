import { describe, expect, it } from "vitest";
import { channels, contrast, mix, toHex } from "../../module/rules/colour.js";
import { BLOG_LANDMARK_TYPES, TERRAIN } from "../../module/rules/realm.js";
import {
	REALM_CUSTOM_DIR,
	REALM_PALETTES,
	REALM_PICTURES,
	REALM_SKINS,
	customPictureName,
	deepening,
	defaultRealmLook,
	lookForNewRealms,
	matchCustomFiles,
	normaliseRealmLook,
	offeredRealmPictures,
	OWN_SKIN_ROOT,
	ownSkinLook,
	ownSkinManifest,
	ownSkinOf,
	ownSkinSlug,
	paletteSwatches,
	readOwnSkin,
	refadedIcons,
	realmPalette,
	realmSetDir,
	sceneColours,
	skinFill,
	terrainTints,
	withOwnSkin,
	withoutOwnSkin
} from "../../module/rules/realm-skins.js";

describe("colour sets", () => {
	it("mixes colours", () => {
		expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
		expect(mix("#102030", "#102030", 0.7)).toBe("#102030");
	});

	it("gives each a tint for every terrain, and falls back to the Blank Realm's own", () => {
		for (const palette of REALM_PALETTES) {
			expect(palette.terrain).toHaveLength(TERRAIN.length);
			expect(palette.solid).toHaveLength(TERRAIN.length);
			expect(paletteSwatches(palette.key)).toHaveLength(6);
		}
		expect(realmPalette("nonsense").key).toBe("parchment");
		expect(sceneColours("parchment")).toEqual({ paper: "#efe8d8", grid: "#a89f90", barrier: "#8b1e1e" });
	});

	it.each(REALM_PALETTES.map((palette) => [palette.key, palette]))("%s keeps its ink readable on its paper and hexes", (_key, palette) => {
		expect(contrast(palette.ink, palette.paper)).toBeGreaterThan(7);
		for (const fill of palette.terrain) expect(contrast(palette.ink, fill)).toBeGreaterThan(4.5);
		expect(contrast(palette.accent, palette.paper)).toBeGreaterThan(3);
	});

	/** How far apart two colours are, as a straight line through their red, green and blue. */
	const apart = (a, b) => Math.hypot(...channels(a).map((value, index) => value - channels(b)[index]));

	it("tints a terrain no further from its paper than the bold sets do", () => {
		const { paper, terrain } = realmPalette("parchment");
		expect(Math.max(...terrain.map((fill) => apart(fill, paper)))).toBeLessThan(50);
	});

	it.each(["illuminated", "stainedglass"])("%s tells every terrain apart by its colour", (key) => {
		const { paper, accent, terrain, solid } = realmPalette(key);
		expect(realmPalette(key).key).toBe(key);
		// The Wax Seal skin and the players' chart are drawn in the same fills as the map.
		expect(solid).toEqual(terrain);
		for (const [index, fill] of terrain.entries()) {
			expect(apart(fill, paper), `${TERRAIN[index]} from the paper`).toBeGreaterThan(50);
			// Landmarks and Myths are inked in the accent, over the hex.
			expect(contrast(accent, fill), `the accent on ${TERRAIN[index]}`).toBeGreaterThan(3);
			for (const [other, theirs] of terrain.entries()) {
				if (other > index) expect(apart(fill, theirs), `${TERRAIN[index]} from ${TERRAIN[other]}`).toBeGreaterThan(40);
			}
		}
	});
});

describe("deepening a look's colours", () => {
	/** A colour seen through a tint: each of its channels multiplied by the tint's. */
	const through = (colour, tint) => toHex(channels(colour).map((value, index) => (value * channels(tint)[index]) / 255));
	const apart = (a, b) => Math.max(...channels(a).map((value, index) => Math.abs(value - channels(b)[index])));
	const looks = REALM_SKINS.flatMap((skin) => REALM_PALETTES.map(({ key }) => [skin, key]));

	it("reads how far as a share from none to all, in hundredths, and none where it's unreadable", () => {
		expect(defaultRealmLook().deepen).toBe(0);
		expect(normaliseRealmLook({ deepen: 0.333 }).deepen).toBe(0.33);
		expect(normaliseRealmLook({ deepen: 7 }).deepen).toBe(1);
		expect(normaliseRealmLook({ deepen: -1 }).deepen).toBe(0);
		expect(normaliseRealmLook({ deepen: "0.5" }).deepen).toBe(0);
	});

	it("leaves a look that deepens nothing as it's drawn", () => {
		for (const [skin, palette] of looks) expect(terrainTints({ skin, palette })).toEqual(TERRAIN.map(() => "#ffffff"));
	});

	it.each(looks.filter(([skin, palette]) => deepening(skin, palette) === "open"))("takes %s in %s from the fill it's drawn in to the set's strongest, evenly", (skin, palette) => {
		const p = realmPalette(palette);
		const [half, whole] = [terrainTints({ skin, palette, deepen: 0.5 }), terrainTints({ skin, palette, deepen: 1 })];
		for (const [index, key] of TERRAIN.entries()) {
			const drawn = skinFill(skin, p, index);
			// A tint only darkens: a strongest that's the lighter in some colour is reached in the others alone.
			const reached = toHex(channels(drawn).map((value, at) => Math.min(value, channels(p.solid[index])[at])));
			expect(apart(through(drawn, whole[index]), reached), key).toBeLessThanOrEqual(1);
			expect(apart(through(drawn, half[index]), mix(drawn, reached, 0.5)), key).toBeLessThanOrEqual(1);
			// The ink is seen through the tint too, and stays readable on the hex.
			expect(contrast(through(p.ink, whole[index]), through(drawn, whole[index])), key).toBeGreaterThan(4.5);
		}
	});

	it("can't deepen pale ink on a dark ground, which a tint would only dim", () => {
		for (const palette of ["midnight", "stainedglass"]) {
			for (const skin of REALM_SKINS) {
				expect(deepening(skin, palette)).toBe("dark");
				expect(terrainTints({ skin, palette, deepen: 1 })).toEqual(TERRAIN.map(() => "#ffffff"));
			}
		}
	});

	it("has no further to take a skin already drawn in the set's strongest", () => {
		for (const { key } of REALM_PALETTES.filter((palette) => !["midnight", "stainedglass"].includes(palette.key))) expect(deepening("seal", key)).toBe("full");
		expect(deepening("sheet", "illuminated")).toBe("full");
		expect(terrainTints({ skin: "sheet", palette: "illuminated", deepen: 1 })).toEqual(TERRAIN.map(() => "#ffffff"));
		for (const skin of ["sheet", "classic", "woodcut", "armorial"]) {
			for (const palette of ["parchment", "blank", "verdigris", "heraldic", "ochre", "ashen"]) expect(deepening(skin, palette)).toBe("open");
		}
	});
});

describe("realmSetDir", () => {
	it("serves each set from its own folder", () => {
		expect(REALM_SKINS[0]).toBe("sheet");
		expect(realmSetDir("woodcut", "ochre")).toBe("systems/mythic-bastionland-pwd/assets/realm/woodcut/ochre");
		expect(realmSetDir("nope", "nope")).toBe("systems/mythic-bastionland-pwd/assets/realm/sheet/parchment");
	});
});

describe("normaliseRealmLook", () => {
	it("fills in the default for anything missing or unknown", () => {
		expect(normaliseRealmLook(null)).toEqual(defaultRealmLook());
		expect(normaliseRealmLook({ skin: "chalk", palette: "neon", bookIcons: true, custom: { terrainFit: "stretch", files: { forest: "a.png", "terrain-forest": "", seat: "b.png" } } }))
			.toEqual({ skin: "sheet", palette: "parchment", custom: { folder: "", terrainFit: "hex", files: { seat: "b.png" } }, fade: { holding: 1, landmark: 1, myth: 1 }, arms: true, deepen: 0 });
	});

	it("reads pictures saved when terrain went by number under the terrain's name", () => {
		expect(normaliseRealmLook({ custom: { files: { "terrain-05": "old.png", "terrain-01": "marsh.png", "terrain-marsh": "new.png" } } }).custom.files)
			.toEqual({ "terrain-forest": "old.png", "terrain-marsh": "new.png" });
	});

	it("keeps a look that's already sound", () => {
		const look = {
			skin: "atlas",
			palette: "ashen",
			custom: { folder: `${REALM_CUSTOM_DIR}`, terrainFit: "icon", files: { "myth-2": "x.webp" } },
			fade: { holding: 0.25, landmark: 0, myth: 1 },
			arms: false,
			deepen: 0.35
		};
		expect(normaliseRealmLook(look)).toEqual(look);
	});

	it("shows rulers' arms on Holdings unless they're switched off", () => {
		expect(defaultRealmLook().arms).toBe(true);
		expect(normaliseRealmLook({ skin: "atlas" }).arms).toBe(true);
		expect(normaliseRealmLook({ arms: "no" }).arms).toBe(true);
		expect(normaliseRealmLook({ arms: false }).arms).toBe(false);
	});

	it("keeps each icon's fading between nothing and full, in hundredths, and full where it's unreadable", () => {
		expect(normaliseRealmLook({ fade: { holding: -2, landmark: 1.5, myth: 0.333, seat: 0, grid: 0 } }).fade).toEqual({ holding: 0, landmark: 1, myth: 0.33 });
		expect(normaliseRealmLook({ fade: { holding: "0", landmark: null, myth: Number.NaN } }).fade).toEqual({ holding: 1, landmark: 1, myth: 1 });
		expect(normaliseRealmLook({ fade: "faint" }).fade).toEqual({ holding: 1, landmark: 1, myth: 1 });
	});
});

describe("lookForNewRealms", () => {
	it("starts new Realms with every icon in full, whatever the Realm it was set on faded", () => {
		const look = { skin: "atlas", palette: "ashen", fade: { holding: 0, landmark: 0.5, myth: 0 } };
		expect(lookForNewRealms(look)).toEqual({ ...normaliseRealmLook(look), fade: { holding: 1, landmark: 1, myth: 1 } });
	});

	it("carries how far the colours are deepened over to new Realms, as part of their colours", () => {
		expect(lookForNewRealms({ deepen: 0.4, fade: { holding: 0 } })).toMatchObject({ deepen: 0.4, fade: { holding: 1 } });
	});

	it("carries rulers' arms switched off over to new Realms", () => {
		expect(lookForNewRealms({ arms: false }).arms).toBe(false);
	});
});

describe("refadedIcons", () => {
	it("names the icons two looks draw at different strengths", () => {
		expect(refadedIcons(defaultRealmLook(), { fade: { holding: 0, landmark: 1, myth: 0.5 } })).toEqual(["holding", "myth"]);
		expect(refadedIcons({ skin: "atlas" }, { skin: "seal" })).toEqual([]);
	});
});

describe("the GM's own pictures", () => {
	it.each([
		["terrain-forest.png", "terrain-forest"],
		["dir/Forest.WEBP", "terrain-forest"],
		["terrain_marsh.jpg", "terrain-marsh"],
		["terrain-01.png", "terrain-marsh"],
		["terrain-3.png", "terrain-crag"],
		["12-plains.png", "terrain-plains"],
		["terrain-10-lake.webp", "terrain-lake"],
		["holding_castle.png", "holding-castle"],
		["Tower.svg", "holding-tower"],
		["ruin.gif", "landmark-ruin"],
		["myth 3.png", "myth-3"],
		["myth4.png", "myth-4"],
		["Seat%20of%20Power.png", "seat"],
		["forest 100%.png", null],
		["Forest%.png", null],
		["river-bend.avif", "river-bend"],
		["forest.txt", null],
		["dragon.png", null],
		[".png", null]
	])("reads %s as %s", (path, name) => {
		expect(customPictureName(path)).toBe(name);
	});

	it("names terrain for its terrain, and reads every picture's own name", () => {
		expect(REALM_PICTURES.slice(0, TERRAIN.length)).toEqual(TERRAIN.map((key) => `terrain-${key}`));
		for (const name of REALM_PICTURES) expect(customPictureName(`${name}.png`)).toBe(name);
	});

	it("asks for the blog's Landmarks' pictures only where the world offers them, and still reads their files", () => {
		const blog = BLOG_LANDMARK_TYPES.map((type) => `landmark-${type}`);
		expect(blog.every((name) => REALM_PICTURES.includes(name))).toBe(true);
		expect(offeredRealmPictures(true)).toEqual(REALM_PICTURES);
		const off = offeredRealmPictures(false);
		expect(off).toEqual(REALM_PICTURES.filter((name) => !blog.includes(name)));
		// The Referee's own Landmark is offered either way.
		expect(off).toContain("landmark-other");
		// A skin serves every world on the server, so a file for one is still kept while it isn't asked for.
		expect(customPictureName("landmark-pond.png")).toBe("landmark-pond");
	});

	it("matches a folder's files, preferring the exact name", () => {
		expect(matchCustomFiles(["a/forest.png", "a/terrain-forest.webp", "a/notes.md", "a/castle.png", "a/holding-castle.jpg", "a/tower.png", "a/Tower.webp"])).toEqual({
			"terrain-forest": "a/terrain-forest.webp",
			"holding-castle": "a/holding-castle.jpg",
			"holding-tower": "a/tower.png"
		});
	});
});

describe("skins of the GM's own", () => {
	const folder = `${OWN_SKIN_ROOT}/inked`;

	it("names a skin's folder after it, apart from those taken", () => {
		expect(ownSkinSlug("My Ínked Realm!")).toBe("my-inked-realm");
		expect(ownSkinSlug("  ")).toBe("skin");
		expect(ownSkinSlug("Inked", ["inked", "inked-2"])).toBe("inked-3");
	});

	it("writes pictures by file name, and keeps only Realm pictures and known choices", () => {
		expect(ownSkinManifest({
			name: " Inked ",
			base: "nonsense",
			terrainFit: "icon",
			files: { "terrain-forest": `${folder}/terrain-forest.png`, "not-a-picture": "x.png", seat: "" }
		})).toEqual({ name: "Inked", base: REALM_SKINS[0], terrainFit: "icon", files: { "terrain-forest": "terrain-forest.png" } });
	});

	it("reads a skin back with paths in its folder, and skips removed or nameless ones", () => {
		const skin = readOwnSkin({ name: "Inked", base: "woodcut", terrainFit: "hex", files: { seat: "seat.webp" } }, folder);
		expect(skin).toEqual({ folder, name: "Inked", base: "woodcut", terrainFit: "hex", files: { seat: `${folder}/seat.webp` } });
		expect(readOwnSkin({ removed: true, name: "Inked" }, folder)).toBeNull();
		expect(readOwnSkin({ name: "" }, folder)).toBeNull();
		expect(readOwnSkin(null, folder)).toBeNull();
	});

	it("draws with its pictures over its base skin, and is known again in a look", () => {
		const skin = readOwnSkin({ name: "Inked", base: "woodcut", terrainFit: "icon", files: { seat: "seat.webp" } }, folder);
		const look = ownSkinLook(skin, { palette: "midnight" });
		expect(look).toEqual({ skin: "woodcut", palette: "midnight", custom: { folder, terrainFit: "icon", files: { seat: `${folder}/seat.webp` } }, fade: { holding: 1, landmark: 1, myth: 1 }, arms: true, deepen: 0 });
		expect(ownSkinOf(look, [skin])).toBe(skin);
		expect(ownSkinOf(defaultRealmLook(), [skin])).toBeNull();
		// The look it replaces keeps its fading.
		expect(ownSkinLook(skin, { palette: "midnight", fade: { holding: 0.5, landmark: 1, myth: 1 } }).fade.holding).toBe(0.5);
		// And whether it shows rulers' arms.
		expect(ownSkinLook(skin, { arms: false }).arms).toBe(false);
	});

	it("puts a saved skin in the list by name, in place of what it was, and takes a removed one out", () => {
		const skin = (name, dir = name.toLowerCase()) => readOwnSkin({ name, base: "woodcut", files: {} }, `${OWN_SKIN_ROOT}/${dir}`);
		const list = [skin("Atlas"), skin("Inked")];
		expect(withOwnSkin(list, skin("Bold")).map(({ name }) => name)).toEqual(["Atlas", "Bold", "Inked"]);
		expect(withOwnSkin(list, skin("Zebra", "atlas")).map(({ name }) => name)).toEqual(["Inked", "Zebra"]);
		expect(withoutOwnSkin(list, list[0])).toEqual([list[1]]);
	});
});
