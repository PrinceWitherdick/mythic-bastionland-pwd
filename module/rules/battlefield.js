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
 * in under them, and under each of those whoever follows them, a step further
 * in. A follower of nobody listed comes last.
 * @template {{id: string, name: string}} T
 * @template {{name: string, of?: string|null}} F
 * @param {{rider: T, squires: T[]}[]} groups
 * @param {F[]} [followers] Whoever else is on the Company's side, each with the id of the one they follow.
 * @returns {({id: string, name: string, step: number}|(F & {follower: true, step: number}))[]}
 */
export function companyRows(groups, followers = []) {
	const listed = new Set(groups.flatMap(({ rider, squires }) => [rider.id, ...squires.map(({ id }) => id)]));
	const one = ({ id, name }, step) => [
		{ id, name, step },
		...followers.filter((follower) => follower.of === id).map((follower) => ({ ...follower, follower: true, step: step + 1 }))
	];
	return [
		...groups.flatMap(({ rider, squires }) => [...one(rider, 0), ...squires.flatMap((squire) => one(squire, 1))]),
		...followers.filter((follower) => !listed.has(follower.of)).map((follower) => ({ ...follower, follower: true, step: 0 }))
	];
}

/**
 * A list's rows gathered under the Myth whose Cast each is of, a fold to a
 * Myth. First the Myths in play, in the order given, then any other with
 * somebody of its Cast in the world already, by name. Every other Myth is by
 * name under one fold after them, so the book's seventy-two stay a line.
 * @template {{name: string, cast: string, made?: boolean}} T
 * @param {T[]} rows Each with its Myth's key, and whether it is in the world already.
 * @param {object} options
 * @param {string[]} [options.inPlay] The keys of the Myths in play, in order.
 * @param {Map<string, string>} [options.names] What each Myth is called, by its key.
 * @param {string|null} [options.open] The Myth whose fold comes first and stands open.
 * @param {{others: string, every: string}} options.words What heads the fold of the Myths not in play: beside
 *   others listed above it, and alone.
 * @returns {{name: string, rows?: T[], folds?: {name: string, rows: T[]}[], open?: boolean}[]}
 */
export function byMyth(rows, { inPlay = [], names = new Map(), open = null, words }) {
	const casts = new Map();
	for (const row of rows) {
		if (!casts.has(row.cast)) casts.set(row.cast, []);
		casts.get(row.cast).push(row);
	}
	const nameOf = (key) => names.get(key) ?? key;
	const byName = (a, b) => nameOf(a).localeCompare(nameOf(b));
	const fold = (key) => ({ name: nameOf(key), rows: casts.get(key), ...(key === open ? { open: true } : {}) });
	const first = [...new Set([open, ...inPlay])].filter((key) => casts.has(key));
	const rest = [...casts.keys()].filter((key) => !first.includes(key));
	const made = rest.filter((key) => casts.get(key).some((row) => row.made)).sort(byName);
	const others = rest.filter((key) => !made.includes(key)).sort(byName);
	const heads = [...first, ...made].map(fold);
	return others.length ? [...heads, { name: heads.length ? words.others : words.every, folds: others.map(fold) }] : heads;
}

/**
 * A list's rows gathered under the folder each is filed in, as the sidebar
 * has them: a fold to a folder, in the sidebar's order, and whoever is in no
 * folder last. Where nobody is in a folder there is nothing to fold, and the
 * rows are given back as they came.
 * @template {{name: string, filed?: {key: string, name: string, place: number}|null}} T
 * @param {T[]} rows Each with the folder it is filed in: what tells it from the others, its name under those
 *   it is filed in, and where it stands in the sidebar.
 * @param {string} unfiled What heads those in no folder.
 * @returns {{rows: T[], folds: {name: string, rows: T[]}[]}}
 */
export function byFolder(rows, unfiled) {
	if (!rows.some(({ filed }) => filed)) return { rows, folds: [] };
	const folders = new Map();
	const loose = [];
	for (const row of rows) {
		if (!row.filed) loose.push(row);
		else if (folders.has(row.filed.key)) folders.get(row.filed.key).rows.push(row);
		else folders.set(row.filed.key, { ...row.filed, rows: [row] });
	}
	const folds = [...folders.values()].sort((a, b) => a.place - b.place || a.name.localeCompare(b.name)).map(({ name, rows: theirs }) => ({ name, rows: theirs }));
	return { rows: [], folds: loose.length ? [...folds, { name: unfiled, rows: loose }] : folds };
}

/**
 * The window's lists of whoever might be fought: each list's rows by name,
 * with the words a search finds them by and a number that tells one row from
 * every other across all the lists. A list may hold folds, each a heading
 * with rows of its own under it and, it may be, folds of its own; a row in one
 * is found by its fold's name too. Each fold says how many it holds, however
 * deep. A fold or a list with nobody in it is left out.
 * @template {{name: string}} T
 * @typedef {{name: string, rows?: T[], folds?: FoeFold<T>[], open?: boolean}} FoeFold
 * @param {{legend: string, rows?: T[], folds?: FoeFold<T>[]}[]} lists
 * @returns {{legend: string, rows: (T & {index: number, search: string})[], folds: (FoeFold<T & {index: number, search: string}> & {count: number})[]}[]}
 */
export function foeSections(lists) {
	let index = 0;
	const listed = (rows, heading = "") => [...rows].sort((a, b) => a.name.localeCompare(b.name)).map((row) => ({
		...row,
		index: index++,
		search: searchable([row.name, heading].filter(Boolean).join(" "))
	}));
	// Numbered as drawn: a fold's own rows, then each fold under it in turn.
	const folded = (folds) => folds.map(({ rows = [], folds: under = [], ...fold }) => {
		const mine = listed(rows, fold.name);
		const inner = folded(under);
		return { ...fold, rows: mine, folds: inner, count: mine.length + inner.reduce((sum, each) => sum + each.count, 0) };
	}).filter(({ count }) => count);
	return lists
		.map(({ legend, rows = [], folds = [] }) => ({ legend, rows: listed(rows), folds: folded(folds) }))
		.filter(({ rows, folds }) => rows.length || folds.length);
}

/**
 * @template T
 * @param {{rows: T[], folds?: object[]}} fold One of a list's folds.
 * @returns {T[]} Its rows and those of every fold under it, in the order they are drawn.
 */
const foldRows = ({ rows, folds = [] }) => [...rows, ...folds.flatMap(foldRows)];

/**
 * @template T
 * @param {{rows: T[], folds: {rows: T[]}[]}[]} sections As foeSections gives them.
 * @returns {T[]} Every row of the window's lists, in the order they are drawn.
 */
export const foeRows = (sections) => sections.flatMap(foldRows);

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
