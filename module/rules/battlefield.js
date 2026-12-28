/**
 * A Battlefield: a page of parchment a fight is set out on, the Company down
 * its left and whoever they face down its right, with no map under them. This
 * is the page's picture and measures, where each of them stands, and what the
 * window that makes one offers and reads back. Pure but for the Scene's data,
 * which asks compat.js how this Foundry keeps a Scene's paper.
 */
import { noFogSceneData, paperSceneData } from "../compat.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";
import { artCredits } from "./art-credits.js";
import { searchable } from "./text.js";

/** Marks a Battlefield's Scene, under the system's scope: `{from, unready}`. Its Drawings carry it too, as `true`. */
export const BATTLEFIELD_FLAG = "battlefield";

/** Marks the Scenes folder Battlefields are kept in. */
export const BATTLEFIELD_FOLDER_FLAG = "battlefields";

/** Where the page's picture is served from. */
export const BATTLEFIELD_ART_ROOT = `${SYSTEM_PATH}/assets/battlefield`;

/** The credits file saved beside the picture. */
export const BATTLEFIELD_ART_CREDITS_FILE = "CREDITS.md";

/** The Level a Battlefield's paper is laid on, where a Scene has Levels. */
const LEVEL_ID = "battlefieldLevel";

/** The most of one foe a single tick brings. */
export const COUNT_MAX = 12;

/**
 * The page, in pixels. `top` and `bottom` bound where anybody stands, under
 * the line its name is written over; `companyFront` and `foeFront` are the
 * middles of the two front ranks, and `step` is from one Token's middle to the
 * next, down a rank or back from it.
 */
export const PAGE = Object.freeze({
	file: `${BATTLEFIELD_ART_ROOT}/page.webp`,
	width: 2400,
	height: 1500,
	grid: 100,
	paper: "#efe8d8",
	top: 250,
	bottom: 1420,
	companyFront: 900,
	foeFront: 1500,
	step: 130,
	gap: 30,
	title: Object.freeze({ x: 300, y: 56, width: 1800, height: 150, size: 96, face: "Bastionland Display", colour: "#9a3520" })
});

/** Who made the picture, for the credits beside it and the test that holds the two together. */
export const BATTLEFIELD_ART_CREDITS = Object.freeze([
	Object.freeze({
		files: Object.freeze(["page.webp"]),
		title: "The Works of Geoffrey Chaucer (the Kelmscott Chaucer)",
		artist: "William Morris",
		byline: "a vine border drawn by William Morris for the book he printed at the Kelmscott Press",
		date: "1896",
		source: "By way of the Google Art Project and Wikimedia Commons",
		url: "https://commons.wikimedia.org/wiki/File:William_Morris_-_The_Works_of_Geoffrey_Chaucer_(The_Kelmscott_Chaucer)_-_Google_Art_Project.jpg",
		licence: "Public domain",
		licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
		changes: "A strip of the title page's left border, its vine alone in sage, set down each margin of a parchment page the system drew, with a line ruled round each."
	})
]);

/** @returns {string} The credits file, an entry for each picture. */
export const battlefieldArtCredits = () => artCredits(
	"The Battlefield's page",
	"The page a Battlefield is set out on. Its parchment is this system's own; the vine down its margins is not, and is free of copyright, so it asks for no credit. It is credited here all the same, with what was changed.",
	BATTLEFIELD_ART_CREDITS
);

/* -------------------------------------------- */
/*  Where everybody stands                      */
/* -------------------------------------------- */

/**
 * @typedef {object} Piece Somebody to stand on the page.
 * @property {string} key What to call them in the answer.
 * @property {number} [width] Their Token's, in grid spaces. One unless given.
 * @property {number} [height]
 */

/**
 * @typedef {Piece & {steed?: Piece|null, squires?: (Piece & {steed?: Piece|null})[]}} Rider One of the
 *   Company's side, with whoever rides with them: their steed, and their Squires with theirs.
 */

/**
 * Share rows out among as few ranks as hold them, each about as long as the
 * others, without parting anybody from their own.
 * @template {{rows: number}} T
 * @param {T[]} blocks In order.
 * @param {number} fit How many rows a rank holds.
 * @returns {T[][]}
 */
function ranksOf(blocks, fit) {
	const total = blocks.reduce((sum, { rows }) => sum + rows, 0);
	const even = Math.ceil(total / Math.max(1, Math.ceil(total / fit)));
	const ranks = [];
	let used = 0;
	for (const block of blocks) {
		if (!ranks.length || used + block.rows > Math.max(even, 1)) {
			ranks.push([]);
			used = 0;
		}
		ranks.at(-1).push(block);
		used += block.rows;
	}
	return ranks;
}

/** @param {number|undefined} size A Token's width or height. @returns {number} In grid spaces, one at the least. */
const spaces = (size) => (size > 0 ? size : 1);

/**
 * Where everybody stands: the Company down the left of the page, whoever they
 * face down the right, each rank centred top to bottom, with a second rank
 * further from the middle once the first is full. A Knight's steed stands a
 * step behind them; their Squire on the row under them, a step back, with the
 * Squire's own steed behind that. A Token of several spaces takes as many rows.
 * @param {Rider[]} company
 * @param {Piece[]} foes
 * @returns {Map<string, {x: number, y: number}>} Each one's middle, by key.
 */
export function battleLines(company, foes) {
	const { grid, step, gap, top, bottom, companyFront, foeFront } = PAGE;
	const fit = Math.max(1, Math.floor((bottom - top) / step));
	const middle = (top + bottom) / 2;
	const spots = new Map();
	const put = (key, x, y) => spots.set(key, { x: Math.round(x), y: Math.round(y) });

	// How far back a rank of the Company reaches: a Knight, whoever is a step behind them, and a Squire's steed.
	const depthOf = ({ steed, squires = [] }) => (squires.some((squire) => squire.steed) ? 3 : squires.length || steed ? 2 : 1);
	const riders = company.map((rider) => ({ rider, rows: 1 + (rider.squires?.length ?? 0) }));
	let front = companyFront;
	for (const rank of ranksOf(riders, fit)) {
		let row = 0;
		const start = middle - (rank.reduce((sum, { rows }) => sum + rows, 0) * step) / 2;
		const at = (down) => start + (down + 0.5) * step;
		for (const { rider, rows } of rank) {
			put(rider.key, front, at(row));
			if (rider.steed) put(rider.steed.key, front - step, at(row));
			(rider.squires ?? []).forEach((squire, index) => {
				put(squire.key, front - step, at(row + 1 + index));
				if (squire.steed) put(squire.steed.key, front - step * 2, at(row + 1 + index));
			});
			row += rows;
		}
		front -= Math.max(...rank.map(({ rider }) => depthOf(rider))) * step;
	}

	const standing = foes.map((foe) => ({ foe, rows: Math.max(1, Math.ceil((spaces(foe.height) * grid) / step)) }));
	let edge = foeFront - grid / 2;
	for (const rank of ranksOf(standing, fit)) {
		let row = 0;
		const broad = Math.max(...rank.map(({ foe }) => spaces(foe.width))) * grid;
		const start = middle - (rank.reduce((sum, { rows }) => sum + rows, 0) * step) / 2;
		for (const { foe, rows } of rank) {
			put(foe.key, edge + broad / 2, start + (row + rows / 2) * step);
			row += rows;
		}
		edge += broad + gap;
	}
	return spots;
}

/**
 * What several of one foe are called, so each has a name of its own in the tracker.
 * @param {string} name
 * @param {number} count
 * @returns {string[]} The name alone for one of them; "Wolf 1", "Wolf 2" for more.
 */
export function numbered(name, count) {
	const many = Math.max(1, Math.floor(count) || 1);
	return many === 1 ? [name] : Array.from({ length: many }, (_none, index) => `${name} ${index + 1}`);
}

/* -------------------------------------------- */
/*  The window                                  */
/* -------------------------------------------- */

/**
 * The Company as the window lists it: each Knight, with their Squires a step
 * in under them.
 * @template {{id: string, name: string}} T
 * @param {{rider: T, squires: T[]}[]} groups
 * @returns {{id: string, name: string, step: number}[]}
 */
export function companyRows(groups) {
	return groups.flatMap(({ rider, squires }) => [
		{ id: rider.id, name: rider.name, step: 0 },
		...squires.map((squire) => ({ id: squire.id, name: squire.name, step: 1 }))
	]);
}

/**
 * The window's lists of whoever might be fought: each list's rows by name,
 * with the words a search finds them by and a number that tells one row from
 * every other across all the lists. A list with nobody in it is left out.
 * @template {{name: string, detail?: string}} T
 * @param {{legend: string, rows: T[]}[]} lists
 * @returns {{legend: string, rows: (T & {index: number, search: string})[]}[]}
 */
export function foeSections(lists) {
	let index = 0;
	return lists.filter(({ rows }) => rows.length).map(({ legend, rows }) => ({
		legend,
		rows: [...rows].sort((a, b) => a.name.localeCompare(b.name)).map((row) => ({
			...row,
			index: index++,
			search: searchable([row.name, row.detail].filter(Boolean).join(" "))
		}))
	}));
}

/**
 * What the window was sent with.
 * @template {{index: number}} T
 * @param {Record<string, unknown>} data The form, as DialogV2 reads it.
 * @param {string[]} companyIds Whoever of the Company it listed.
 * @param {T[]} rows Every row of its lists.
 * @param {string} fallback What to call the Battlefield where the name was left empty.
 * @returns {{name: string, company: string[], foes: (T & {count: number})[], unready: boolean, hidden: boolean, steeds: boolean, go: boolean}}
 */
export function readPicks(data, companyIds, rows, fallback) {
	const count = (value) => Math.min(COUNT_MAX, Math.max(1, Math.floor(Number(value)) || 1));
	return {
		name: String(data.name ?? "").trim() || fallback,
		company: companyIds.filter((id) => data[`who-${id}`]),
		foes: rows.filter(({ index }) => data[`foe-${index}`]).map((row) => ({ ...row, count: count(data[`count-${row.index}`]) })),
		unready: Boolean(data.unready),
		hidden: Boolean(data.hidden),
		steeds: Boolean(data.steeds),
		go: Boolean(data.go)
	};
}

/* -------------------------------------------- */
/*  The Scene                                   */
/* -------------------------------------------- */

/**
 * @param {Scene|null|undefined} scene
 * @returns {{from: string|null, unready: boolean}|null} What a Battlefield keeps, or null for any other Scene.
 */
export const battlefieldOf = (scene) => scene?.getFlag?.(SYSTEM_ID, BATTLEFIELD_FLAG) ?? null;

/**
 * How far in to stand so the whole page shows, on a screen like the one it is made at.
 * @param {{width: number, height: number}} screen
 * @returns {number}
 */
export function openingScale({ width, height }) {
	const whole = Math.min(width / PAGE.width, height / PAGE.height) * 0.92;
	return Math.round(Math.min(1, Math.max(0.25, whole || 0.5)) * 100) / 100;
}

/**
 * The page's name, written at its head: a Drawing of words alone, which the
 * Referee can change as any other.
 * @param {string} name
 * @returns {object} A Drawing's data.
 */
export function titleDrawing(name) {
	const { title } = PAGE;
	return {
		shape: { type: "r", width: title.width, height: title.height },
		x: title.x,
		y: title.y,
		strokeWidth: 0,
		fillType: 0,
		text: name,
		fontFamily: title.face,
		fontSize: title.size,
		textColor: title.colour,
		textAlpha: 1,
		locked: true,
		flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: true } }
	};
}

/**
 * The whole Scene to make for a Battlefield: the page as its background, no
 * grid, nothing hidden by sight or fog, and its name at its head.
 * @param {object} options
 * @param {string} options.name
 * @param {string|null} [options.folder] The Scenes folder to file it in.
 * @param {string|null} [options.from] The Scene the Referee was on, to go back to.
 * @param {boolean} [options.unready] Whether the Company is caught unready as its first fight begins.
 * @param {number} [options.scale] How far in everybody starts.
 * @returns {object} Data for `Scene.create`.
 */
export function battlefieldSceneData({ name, folder = null, from = null, unready = false, scale = 0.6 }) {
	return {
		name,
		folder,
		navigation: true,
		// Said outright: Foundry activates a new Scene that doesn't say, where no other is active.
		active: false,
		// The page itself, so the Scenes list shows it without the Scene ever being drawn for a thumbnail.
		thumb: PAGE.file,
		width: PAGE.width,
		height: PAGE.height,
		padding: 0,
		tokenVision: false,
		...noFogSceneData(),
		// Gridless (CONST.GRID_TYPES.GRIDLESS): a Token still measures by the size.
		grid: { type: 0, size: PAGE.grid },
		...paperSceneData(LEVEL_ID, name, PAGE.paper, PAGE.file),
		initial: { x: Math.round(PAGE.width / 2), y: Math.round(PAGE.height / 2), scale },
		drawings: [titleDrawing(name)],
		flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from, unready: Boolean(unready) } } }
	};
}
