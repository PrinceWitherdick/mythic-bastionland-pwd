import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BATTLEFIELD_ART_CREDITS, BATTLEFIELD_ART_CREDITS_FILE, BATTLEFIELD_ART_ROOT, BATTLEFIELD_FLAG, COUNT_MAX, PAGE, battleLines, battlefieldArtCredits, battlefieldOf, battlefieldSceneData, companyRows, foeSections, numbered, openingScale, readPicks, titleDrawing } from "../../module/rules/battlefield.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { fileFor, root } from "../repo-files.js";

afterEach(() => {
	delete globalThis.game;
});

/**
 * @param {string} file A WebP picture with nothing see-through, saved in the plain lossy layout.
 * @returns {{width: number, height: number}}
 */
function webpSize(file) {
	const bytes = readFileSync(file);
	expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
	expect(bytes.toString("ascii", 8, 16)).toBe("WEBPVP8 ");
	return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
}

describe("the Battlefield's page", () => {
	const folder = fileFor(BATTLEFIELD_ART_ROOT);

	it("ships the page at the size the Scene is made", () => {
		expect(existsSync(fileFor(PAGE.file))).toBe(true);
		expect(webpSize(fileFor(PAGE.file))).toEqual({ width: PAGE.width, height: PAGE.height });
		// Light enough to load as a fight begins.
		expect(readFileSync(fileFor(PAGE.file)).length).toBeLessThan(500_000);
	});

	it("credits the vine, with where it is from and what it may be used for", () => {
		expect(BATTLEFIELD_ART_CREDITS.flatMap(({ files }) => files)).toEqual([PAGE.file.split("/").at(-1)]);
		for (const { title, artist, byline, url, licence, licenceUrl, changes } of BATTLEFIELD_ART_CREDITS) {
			for (const said of [title, artist, changes]) expect(said.length).toBeGreaterThan(3);
			expect(byline).toContain(artist);
			expect(battlefieldArtCredits()).toContain(`${byline}, `);
			expect(url).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
			// Only what anyone may use and change without leave.
			expect(licence).toMatch(/^(CC0 1\.0|Public domain)$/);
			expect(licenceUrl).toMatch(/^https:\/\/creativecommons\.org\/publicdomain\//);
		}
	});

	it("ships the credits, and nothing that isn't listed", () => {
		expect(readFileSync(join(folder, BATTLEFIELD_ART_CREDITS_FILE), "utf8")).toBe(battlefieldArtCredits());
		const listed = new Set([BATTLEFIELD_ART_CREDITS_FILE, ...BATTLEFIELD_ART_CREDITS.flatMap(({ files }) => files)]);
		expect(readdirSync(folder).filter((name) => !listed.has(name))).toEqual([]);
	});

	it("names it in the README's credits", () => {
		const readme = readFileSync(join(root, "README.md"), "utf8");
		for (const { artist, url } of BATTLEFIELD_ART_CREDITS) {
			expect(readme).toContain(artist);
			expect(readme).toContain(url);
		}
		expect(readme).toContain("assets/battlefield/CREDITS.md");
	});

	it("keeps everybody between the line its name is written over and its foot, and between its borders", () => {
		expect(PAGE.top).toBeGreaterThan(PAGE.title.y + PAGE.title.height);
		expect(PAGE.bottom).toBeLessThan(PAGE.height);
		expect(PAGE.companyFront).toBeLessThan(PAGE.width / 2);
		expect(PAGE.foeFront).toBeGreaterThan(PAGE.width / 2);
		// Room between the two front ranks: a few Tokens' width of bare page.
		expect(PAGE.foeFront - PAGE.companyFront).toBeGreaterThanOrEqual(PAGE.grid * 5);
	});
});

describe("where everybody stands", () => {
	const middle = (PAGE.top + PAGE.bottom) / 2;

	it("stands the Company down the left and whoever they face down the right, each rank centred top to bottom", () => {
		const spots = battleLines([{ key: "a" }, { key: "b" }, { key: "c" }], [{ key: "x" }, { key: "y" }]);
		expect([...spots.keys()]).toEqual(["a", "b", "c", "x", "y"]);
		for (const key of ["a", "b", "c"]) expect(spots.get(key).x).toBe(PAGE.companyFront);
		for (const key of ["x", "y"]) expect(spots.get(key).x).toBe(PAGE.foeFront);
		expect(spots.get("a").y).toBe(middle - PAGE.step);
		expect(spots.get("b").y).toBe(middle);
		expect(spots.get("c").y).toBe(middle + PAGE.step);
		expect(spots.get("x").y).toBe(middle - PAGE.step / 2);
		expect(spots.get("y").y).toBe(middle + PAGE.step / 2);
	});

	it("stands a steed a step behind its rider, a Squire on the row under their Knight a step back, and the Squire's steed behind that", () => {
		const spots = battleLines([{
			key: "knight",
			steed: { key: "charger" },
			squires: [{ key: "squire", steed: { key: "pony" } }]
		}, { key: "other" }], []);
		const knight = spots.get("knight");
		expect(spots.get("charger")).toEqual({ x: knight.x - PAGE.step, y: knight.y });
		expect(spots.get("squire")).toEqual({ x: knight.x - PAGE.step, y: knight.y + PAGE.step });
		expect(spots.get("pony")).toEqual({ x: knight.x - PAGE.step * 2, y: knight.y + PAGE.step });
		// The next Knight stands clear of the Squire's row.
		expect(spots.get("other")).toEqual({ x: knight.x, y: knight.y + PAGE.step * 2 });
	});

	it("starts a second rank further from the middle once the first is full, the two about as long as each other", () => {
		const fit = Math.floor((PAGE.bottom - PAGE.top) / PAGE.step);
		const many = Array.from({ length: fit + 1 }, (_none, index) => ({ key: `f${index}` }));
		const spots = battleLines(many.map(({ key }) => ({ key: `k${key}`, steed: { key: `s${key}` } })), many);
		const foeRanks = new Set(many.map(({ key }) => spots.get(key).x));
		expect([...foeRanks]).toEqual([PAGE.foeFront, PAGE.foeFront + PAGE.grid + PAGE.gap]);
		expect(many.filter(({ key }) => spots.get(key).x === PAGE.foeFront)).toHaveLength(Math.ceil((fit + 1) / 2));
		// The Company's second rank stands clear of the first rank's steeds.
		const knightRanks = new Set(many.map(({ key }) => spots.get(`k${key}`).x));
		expect([...knightRanks]).toEqual([PAGE.companyFront, PAGE.companyFront - PAGE.step * 2]);
		// Nobody stands off the page's writing.
		for (const { y } of spots.values()) {
			expect(y).toBeGreaterThanOrEqual(PAGE.top);
			expect(y).toBeLessThanOrEqual(PAGE.bottom);
		}
	});

	it("gives a Token of several spaces as many rows, and its rank its width", () => {
		const spots = battleLines([], [{ key: "giant", width: 2, height: 2 }, { key: "wolf" }]);
		const giant = spots.get("giant");
		const wolf = spots.get("wolf");
		// The rank's near edge is the front line's, however broad the rank.
		expect(giant.x - PAGE.grid).toBe(PAGE.foeFront - PAGE.grid / 2);
		expect(wolf.x).toBe(giant.x);
		// Clear of each other: the giant's foot is above the wolf's head.
		expect(giant.y + PAGE.grid).toBeLessThanOrEqual(wolf.y - PAGE.grid / 2);
	});

	it("numbers several of one foe, and leaves one of them their name", () => {
		expect(numbered("Wolf", 1)).toEqual(["Wolf"]);
		expect(numbered("Wolf", 3)).toEqual(["Wolf 1", "Wolf 2", "Wolf 3"]);
		expect(numbered("Wolf", 0)).toEqual(["Wolf"]);
	});
});

describe("the window that makes a Battlefield", () => {
	it("lists each Squire a step in under their Knight", () => {
		expect(companyRows([
			{ rider: { id: "k1", name: "Alys" }, squires: [{ id: "s1", name: "Wat" }] },
			{ rider: { id: "k2", name: "Bors" }, squires: [] }
		])).toEqual([
			{ id: "k1", name: "Alys", step: 0 },
			{ id: "s1", name: "Wat", step: 1 },
			{ id: "k2", name: "Bors", step: 0 }
		]);
	});

	it("sorts each list by name, numbers every row across them, and leaves out a list with nobody in it", () => {
		const sections = foeSections([
			{ legend: "Cast", rows: [] },
			{ legend: "World", rows: [{ name: "Wolf", detail: "Beasts" }, { name: "Bandit" }] },
			{ legend: "NPCs", rows: [{ name: "The Wyvern", detail: "Myths \u203a One" }] }
		]);
		expect(sections.map(({ legend }) => legend)).toEqual(["World", "NPCs"]);
		expect(sections.flatMap(({ rows }) => rows.map(({ name, index }) => [name, index]))).toEqual([["Bandit", 0], ["Wolf", 1], ["The Wyvern", 2]]);
		// Found by its name and by where it is filed.
		expect(sections[0].rows[1].search).toContain("wolf");
		expect(sections[0].rows[1].search).toContain("beasts");
	});

	it("reads back who was ticked and how many, holding the number to what one tick may bring", () => {
		const rows = [{ index: 0, name: "Bandit" }, { index: 1, name: "Wolf" }, { index: 2, name: "Wyvern" }];
		const picks = readPicks({
			name: "  The Ford  ",
			"who-k1": true,
			"who-k2": false,
			"foe-1": true,
			"count-1": 3,
			"foe-2": true,
			"count-2": 99,
			"count-0": 5,
			unready: true,
			steeds: true,
			go: false
		}, ["k1", "k2"], rows, "Battlefield");
		expect(picks).toEqual({
			name: "The Ford",
			company: ["k1"],
			foes: [{ index: 1, name: "Wolf", count: 3 }, { index: 2, name: "Wyvern", count: COUNT_MAX }],
			unready: true,
			hidden: false,
			steeds: true,
			go: false
		});
		expect(readPicks({ name: " ", "foe-0": true }, [], rows, "Battlefield")).toMatchObject({ name: "Battlefield", foes: [{ name: "Bandit", count: 1 }] });
	});
});

describe("a Battlefield's Scene", () => {
	it("is the page with no grid, nothing hidden by sight or fog, and its name at its head", () => {
		const data = battlefieldSceneData({ name: "The Ford", folder: "f1", from: "realm", unready: true, scale: 0.7 });
		expect(data).toMatchObject({
			name: "The Ford",
			folder: "f1",
			navigation: true,
			// Left unsaid, Foundry would activate it where no other Scene is active.
			active: false,
			thumb: PAGE.file,
			width: PAGE.width,
			height: PAGE.height,
			padding: 0,
			tokenVision: false,
			grid: { type: 0, size: PAGE.grid },
			initial: { x: PAGE.width / 2, y: PAGE.height / 2, scale: 0.7 },
			flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: true } } }
		});
		expect(data.drawings).toEqual([titleDrawing("The Ford")]);
	});

	it("lays the page on the Scene's first Level on v14, and as the Scene's own background on v13", () => {
		const v14 = battlefieldSceneData({ name: "The Ford" });
		expect(v14.levels).toHaveLength(1);
		expect(v14.levels[0]).toMatchObject({ name: "The Ford", background: { color: PAGE.paper, src: PAGE.file } });
		expect(v14.levels[0]._id).toMatch(/^[A-Za-z0-9]{16}$/);
		expect(v14.initialLevel).toBe(v14.levels[0]._id);
		expect(v14.fog).toEqual({ mode: 0 });

		globalThis.game = { release: { generation: 13 } };
		const v13 = battlefieldSceneData({ name: "The Ford" });
		expect(v13).toMatchObject({ backgroundColor: PAGE.paper, background: { src: PAGE.file }, fog: { exploration: false } });
		expect(v13.levels).toBeUndefined();
	});

	it("writes the name as words alone, in the display face and rubric, over the line drawn for it", () => {
		const drawing = titleDrawing("The Ford");
		expect(drawing).toMatchObject({ text: "The Ford", strokeWidth: 0, fillType: 0, fontFamily: "Bastionland Display", textColor: "#9a3520", locked: true });
		expect(drawing.flags[SYSTEM_ID][BATTLEFIELD_FLAG]).toBe(true);
		// Within what Foundry allows a Drawing's words.
		expect(drawing.fontSize).toBeGreaterThanOrEqual(8);
		expect(drawing.fontSize).toBeLessThanOrEqual(256);
		expect(drawing.x + drawing.shape.width).toBeLessThanOrEqual(PAGE.width);
	});

	it("opens on the whole page, on a screen like the one it was made at", () => {
		expect(openingScale({ width: 1920, height: 1080 })).toBeCloseTo(0.66, 2);
		expect(openingScale({ width: 5000, height: 4000 })).toBe(1);
		expect(openingScale({ width: 300, height: 200 })).toBe(0.25);
		expect(openingScale({ width: 0, height: 0 })).toBe(0.5);
	});

	it("knows a Battlefield from any other Scene", () => {
		const flag = { from: "realm", unready: false };
		expect(battlefieldOf({ getFlag: (scope, key) => (scope === SYSTEM_ID && key === BATTLEFIELD_FLAG ? flag : undefined) })).toBe(flag);
		expect(battlefieldOf({ getFlag: () => undefined })).toBeNull();
		expect(battlefieldOf(null)).toBeNull();
	});
});
