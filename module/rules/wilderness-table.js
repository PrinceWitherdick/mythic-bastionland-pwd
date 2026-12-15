/**
 * The tables the Wilderness Roll is read on. The book's is a d6 (p18): a random
 * Myth's Omen on a 1, the nearest Myth's on 2-3, the hex's Landmark on 4-6 unless
 * the Company camps. A Referee can put their own in its place, and more beside it
 * for some terrains or Seasons, each with its own die and rolled once or twice.
 * Pure, so it can be tested without Foundry.
 */
import { TERRAIN } from "./realm.js";
import { SEASONS } from "./time.js";

/** The dice a table can be rolled on. */
export const WILDERNESS_DICE = Object.freeze([4, 6, 8, 10, 12, 20, 100]);

/**
 * How a table's die is rolled: once, twice with both results counting, twice
 * for the higher or the lower, or twice added together. Wording lives under
 * `bastionland.realm.wilderness.table.rolls`.
 */
export const WILDERNESS_ROLLS = Object.freeze(["once", "both", "high", "low", "sum"]);

/** What a row brings. Wording lives under `bastionland.realm.wilderness.table.brings`. */
export const WILDERNESS_BRINGS = Object.freeze(["randomOmen", "nearestOmen", "landmark", "allClear", "words", "twice"]);

/** When a row counts. Wording lives under `bastionland.realm.wilderness.table.when`. */
export const WILDERNESS_ROW_MODES = Object.freeze(["any", "travel", "camp"]);

/** The most rows a table may have. */
export const MOST_ROWS = 100;

/** The most tables beside the main one. */
export const MOST_TABLES = 40;

/**
 * @typedef {object} WildernessRow
 * @property {number} from
 * @property {number} to
 * @property {string} brings One of WILDERNESS_BRINGS.
 * @property {string} when   One of WILDERNESS_ROW_MODES: how the Company must have spent the Phase.
 * @property {string} text   The Referee's own words, for a row that brings `words`.
 * @property {string} draw   The uuid of a Roll Table such a row draws from, or "".
 */

/**
 * @typedef {object} WildernessTable
 * @property {number} die         One of WILDERNESS_DICE.
 * @property {string} rolls       One of WILDERNESS_ROLLS.
 * @property {string[]} terrain   The terrains it's for, or none for any. Always none for the main table.
 * @property {string[]} seasons   The Seasons it's for, or none for any. Likewise.
 * @property {WildernessRow[]} rows
 */

const bookRow = (from, to, brings, when = "any") => Object.freeze({ from, to, brings, when, text: "", draw: "" });

/** @type {WildernessTable} The book's own table (p18). */
export const BOOK_TABLE = Object.freeze({
	die: 6,
	rolls: "once",
	terrain: Object.freeze([]),
	seasons: Object.freeze([]),
	rows: Object.freeze([bookRow(1, 1, "randomOmen"), bookRow(2, 3, "nearestOmen"), bookRow(4, 6, "landmark", "travel")])
});

const oneOf = (list, value, fallback) => (list.includes(value) ? value : fallback);
const wholeNumber = (value, fallback) => {
	const number = Math.round(Number(value));
	return Number.isFinite(number) ? Math.min(999, Math.max(1, number)) : fallback;
};
const someOf = (list, values) => list.filter((key) => Array.isArray(values) && values.includes(key));

/**
 * @param {Partial<WildernessRow>} raw
 * @returns {WildernessRow} With its range the right way round.
 */
function normaliseRow(raw) {
	const from = wholeNumber(raw?.from, 1);
	const to = wholeNumber(raw?.to, from);
	const brings = oneOf(WILDERNESS_BRINGS, raw?.brings, "allClear");
	return {
		from: Math.min(from, to),
		to: Math.max(from, to),
		brings,
		when: oneOf(WILDERNESS_ROW_MODES, raw?.when, "any"),
		text: typeof raw?.text === "string" ? raw.text : "",
		draw: typeof raw?.draw === "string" ? raw.draw : ""
	};
}

/**
 * @param {Partial<WildernessTable>} raw
 * @returns {WildernessTable}
 */
function normaliseTable(raw) {
	return {
		die: oneOf(WILDERNESS_DICE, Number(raw?.die), BOOK_TABLE.die),
		rolls: oneOf(WILDERNESS_ROLLS, raw?.rolls, "once"),
		terrain: someOf(TERRAIN, raw?.terrain),
		seasons: someOf(SEASONS, raw?.seasons),
		rows: (Array.isArray(raw?.rows) ? raw.rows : []).slice(0, MOST_ROWS).map(normaliseRow)
	};
}

/**
 * The world's tables, made whole from whatever was stored.
 * @param {unknown} raw
 * @returns {{main: WildernessTable, others: WildernessTable[]}} The book's alone where nothing was.
 */
export function normaliseWildernessTables(raw) {
	const main = normaliseTable(raw?.main?.rows ? raw.main : BOOK_TABLE);
	return {
		// The main table is for wherever no other fits, so it asks for nothing.
		main: { ...main, terrain: [], seasons: [] },
		others: (Array.isArray(raw?.others) ? raw.others : []).slice(0, MOST_TABLES).map(normaliseTable)
	};
}

/** The book's table as it's kept, to compare others with. */
const BOOK_JSON = JSON.stringify(normaliseTable(BOOK_TABLE));

/**
 * @param {ReturnType<typeof normaliseWildernessTables>} tables
 * @returns {boolean} Whether they're the book's, so the book's own words speak for them.
 */
export const isBookTables = ({ main, others }) => !others.length && JSON.stringify(main) === BOOK_JSON;

/** @returns {boolean} Whether a table beside the main one says where or when it's for, without which it's never rolled on. */
export const hasPlace = (table) => table.terrain.length > 0 || table.seasons.length > 0;

/**
 * The table a Wilderness Roll is made on: one for both the hex's terrain and
 * the Season before one for either, and the first listed of those that fit as
 * well as each other. The main table where none fits.
 * @param {ReturnType<typeof normaliseWildernessTables>} tables
 * @param {{terrain?: string|null, season?: string|null}} [where]
 * @returns {WildernessTable}
 */
export function wildernessTableFor({ main, others }, { terrain = null, season = null } = {}) {
	const asks = (table) => Number(table.terrain.length > 0) + Number(table.seasons.length > 0);
	const fits = others.filter((table) => hasPlace(table)
		&& (!table.terrain.length || table.terrain.includes(terrain))
		&& (!table.seasons.length || table.seasons.includes(season)));
	// Sorting keeps the order of those that ask for as much as each other.
	return fits.sort((a, b) => asks(b) - asks(a))[0] ?? main;
}

/** @returns {string} The formula one of a table's results is rolled with. */
export function wildernessFormula({ die, rolls }) {
	if (rolls === "high") return `2d${die}kh`;
	if (rolls === "low") return `2d${die}kl`;
	return rolls === "sum" ? `2d${die}` : `1d${die}`;
}

/** @returns {number} How many results a roll on the table starts with. */
export const wildernessResults = ({ rolls }) => (rolls === "both" ? 2 : 1);

/** @returns {number} The lowest a result can come to. */
export const lowestOn = ({ rolls }) => (rolls === "sum" ? 2 : 1);

/** @returns {number} The highest a result can come to. */
export const highestOn = ({ die, rolls }) => (rolls === "sum" ? die * 2 : die);

/**
 * @param {WildernessRow} row
 * @param {number} number
 * @param {"travel"|"camp"} [mode] How the Company spent the Phase; left out, a row counts however it was spent.
 * @returns {boolean} Whether the row is read for that result.
 */
const covers = (row, number, mode) => number >= row.from && number <= row.to && (!mode || row.when === "any" || row.when === mode);

/**
 * @param {WildernessTable} table
 * @param {number} rolled
 * @param {"travel"|"camp"} mode How the Company spent the Phase.
 * @returns {WildernessRow|null} The first row that counts, or null where none does: all clear.
 */
export const wildernessRow = (table, rolled, mode) => table.rows.find((row) => covers(row, rolled, mode)) ?? null;

/**
 * @param {WildernessTable} table
 * @param {"travel"|"camp"} mode
 * @returns {boolean} Whether the dice can come to anything but "roll twice more", without which a result
 *   rolled over each time it says so would be rolled for ever.
 */
export function settlesWithoutTwice(table, mode) {
	for (let number = lowestOn(table); number <= highestOn(table); number++) {
		if (wildernessRow(table, number, mode)?.brings !== "twice") return true;
	}
	return false;
}

/**
 * The result a Pond is found on. The blog has it on a 6, the top of the book's
 * 4-6 that brings the Landmark, so on the Referee's own table it's the top of
 * whatever brings the Landmark, however the Phase was spent.
 * @param {WildernessTable} table
 * @param {"travel"|"camp"} mode
 * @returns {number|null} Null where nothing on the table brings the Landmark.
 */
export function landmarkTop(table, mode) {
	for (let number = highestOn(table); number >= lowestOn(table); number--) {
		if (wildernessRow(table, number, mode)?.brings === "landmark") return number;
	}
	return null;
}

/**
 * @param {number} from
 * @param {number} to
 * @returns {string} As the book prints a band of results.
 */
export const wildernessBand = (from, to) => (from === to ? String(from) : `${from}–${to}`);

/**
 * @param {number[]} numbers In order.
 * @returns {string[]} Runs of them as bands.
 */
function bandsOf(numbers) {
	const runs = [];
	for (const number of numbers) {
		const last = runs.at(-1);
		if (last && last[1] === number - 1) last[1] = number;
		else runs.push([number, number]);
	}
	return runs.map(([from, to]) => wildernessBand(from, to));
}

/**
 * Each row with the results it's read for, as a roll reads them: where rows
 * overlap, the first in the list takes the numbers they share, however the
 * Phase was spent. A row the dice never reach, or one wholly taken by those
 * above it, isn't there at all.
 * @param {WildernessTable} table
 * @returns {{row: WildernessRow, bands: string[]}[]} In order of their lowest result, then the list's.
 */
export function wildernessRowsAsRead(table) {
	const read = table.rows.map((row) => {
		const modes = row.when === "any" ? ["travel", "camp"] : [row.when];
		const numbers = [];
		for (let number = Math.max(row.from, lowestOn(table)); number <= Math.min(row.to, highestOn(table)); number++) {
			if (modes.some((mode) => wildernessRow(table, number, mode) === row)) numbers.push(number);
		}
		return { row, numbers };
	});
	return read
		.filter(({ numbers }) => numbers.length)
		.sort((a, b) => a.numbers[0] - b.numbers[0])
		.map(({ row, numbers }) => ({ row, bands: bandsOf(numbers) }));
}

/**
 * What a Referee would want to know of a table as it stands.
 * @param {WildernessTable} table
 * @returns {{clear: string[], doubled: string[], beyond: string[]}} The results no row covers, so all is
 *   clear; those on two rows that count for the same Phase, where the first is taken; and the numbers
 *   rows name that the dice never come to, such as 5-6 of a 4-6 on a d4. Each as bands.
 */
export function wildernessTableNotes(table) {
	const low = lowestOn(table);
	const high = highestOn(table);
	const covering = (number, mode) => table.rows.filter((row) => covers(row, number, mode)).length;
	const clear = [];
	const doubled = [];
	for (let number = low; number <= high; number++) {
		const [travel, camp] = [covering(number, "travel"), covering(number, "camp")];
		if (!travel && !camp) clear.push(number);
		if (travel > 1 || camp > 1) doubled.push(number);
	}
	const beyond = new Set();
	for (const row of table.rows) {
		for (let number = row.from; number <= row.to; number++) if (!inReach(table, number)) beyond.add(number);
	}
	return { clear: bandsOf(clear), doubled: bandsOf(doubled), beyond: bandsOf([...beyond].sort((a, b) => a - b)) };
}

/**
 * @param {WildernessTable} table
 * @param {number} number
 * @returns {boolean} Whether the table's dice can come to it.
 */
export const inReach = (table, number) => number >= lowestOn(table) && number <= highestOn(table);

/**
 * @param {WildernessTable} table
 * @returns {WildernessRow} The row to add next: on the first result nothing covers, or the last.
 */
export function nextWildernessRow(table) {
	const high = highestOn(table);
	let at = lowestOn(table);
	while (at < high && table.rows.some((row) => covers(row, at))) at++;
	return { from: at, to: at, brings: "words", when: "any", text: "", draw: "" };
}
