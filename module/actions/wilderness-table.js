/**
 * The world's Wilderness Roll tables: the book's, until a Referee writes their
 * own in the Wilderness Roll window (apps/WildernessTables.js).
 */
import { registerCardButtons, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { TERRAIN } from "../rules/realm.js";
import {
	hasPlace,
	isBookTables,
	normaliseWildernessTables,
	wildernessRowsAsRead,
	wildernessTableFor
} from "../rules/wilderness-table.js";
import { SYSTEM_ID } from "../system-id.js";

const WILDERNESS_TABLES_SETTING = "wildernessTables";

/** Called on every client as the tables change. */
export const WILDERNESS_TABLES_HOOK = `${SYSTEM_ID}.wildernessTablesChanged`;

/** Register the setting. Called during init. */
export function registerWildernessTables() {
	game.settings.register(SYSTEM_ID, WILDERNESS_TABLES_SETTING, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: () => Hooks.callAll(WILDERNESS_TABLES_HOOK)
	});
}

/** @returns {ReturnType<typeof normaliseWildernessTables>} */
export const getWildernessTables = () => normaliseWildernessTables(read(WILDERNESS_TABLES_SETTING, null));

/**
 * Keep the Referee's tables. The book's own are kept as nothing at all. GMs only.
 * @param {object|null} tables Null for the book's.
 * @returns {Promise<unknown>}
 */
export function setWildernessTables(tables) {
	const whole = normaliseWildernessTables(tables);
	return game.settings.set(SYSTEM_ID, WILDERNESS_TABLES_SETTING, isBookTables(whole) ? {} : whole);
}

/** @returns {boolean} Whether the Wilderness Roll is the book's own. */
export const wildernessByTheBook = () => isBookTables(getWildernessTables());

/**
 * The table a roll in a hex is made on now.
 * @param {number} terrain As terrainAt gives it: 1 to 12, or 0 for none.
 * @param {string} season
 * @returns {import("../rules/wilderness-table.js").WildernessTable}
 */
export const wildernessTableAt = (terrain, season) => wildernessTableFor(getWildernessTables(), { terrain: TERRAIN[terrain - 1] ?? null, season });

/**
 * @param {import("../rules/wilderness-table.js").WildernessTable} table
 * @returns {string} Where and when a table beside the main one is for, such as "Marsh, Bog (Winter)". "" for one that says neither.
 */
function wildernessTablePlace({ terrain, seasons }) {
	const lands = terrain.map((key) => t(`realm.terrain.${key}`)).join(", ");
	const times = seasons.map((key) => t(`time.seasons.${key}`)).join(", ");
	if (lands && times) return t("realm.wilderness.table.both", { lands, times });
	return lands || times;
}

/**
 * Each table's heading: the main one's first, rolled wherever no other fits.
 * @param {ReturnType<typeof normaliseWildernessTables>} tables
 * @returns {string[]}
 */
export const wildernessTableHeadings = ({ others }) => [
	t("realm.wilderness.table.main"),
	...others.map((table) => wildernessTablePlace(table) || t("realm.wilderness.table.nowhereYet"))
];

/** @returns {string} How a table is rolled, such as "d12, rolled twice, the higher kept". */
export const wildernessTableDice = ({ die, rolls }) => t(`realm.wilderness.table.dice.${rolls}`, { die: `d${die}` });

/**
 * @param {import("../rules/wilderness-table.js").WildernessTable} table
 * @returns {string|null} What a Wilderness card says of the Referee's own table it was rolled on, or null for the book's d6.
 */
export function wildernessTableLine(table) {
	if (wildernessByTheBook()) return null;
	const place = wildernessTablePlace(table);
	const dice = wildernessTableDice(table);
	return place ? t("realm.wilderness.table.rolledFor", { place, dice }) : t("realm.wilderness.table.rolledOn", { dice });
}

/**
 * The Referee's tables as the rules beside the map show them, or null where
 * the book's own stand there. What the Referee wrote for a result is for them
 * alone: anybody else is told only that there's something else.
 * @param {{isGM?: boolean}} [reader]
 * @returns {{name: string, dice: string, rows: {band: string, text: string}[]}[]|null}
 */
export function wildernessTablesShown({ isGM = false } = {}) {
	const tables = getWildernessTables();
	if (isBookTables(tables)) return null;
	// One beside the main that says neither where nor when is never rolled on.
	const used = [
		{ table: tables.main, name: t("realm.wilderness.table.main") },
		...tables.others.filter(hasPlace).map((table) => ({ table, name: wildernessTablePlace(table) }))
	];
	return used.map(({ table, name }) => ({
		name,
		dice: wildernessTableDice(table),
		// Each row by the numbers a roll reads it for, so one overlapped by a row above it shows only what's left.
		rows: wildernessRowsAsRead(table).map(({ row, bands }) => {
			const words = row.brings === "words" && isGM ? row.text.trim() || rollTableName(row.draw) : "";
			const text = words || t(`realm.wilderness.table.brings.${row.brings}`);
			return {
				band: bands.join(", "),
				text: row.when === "any" ? text : t(`realm.wilderness.table.only.${row.when}`, { text })
			};
		})
	}));
}

/**
 * @param {string} uuid
 * @returns {string} A Roll Table's name, or "" for none or one that's gone.
 */
function rollTableName(uuid) {
	if (!uuid) return "";
	return fromUuidSync(uuid, { strict: false })?.name ?? "";
}

/**
 * @param {RollTable} table
 * @returns {boolean} Whether every result has been drawn from a table that doesn't put them back, which
 *   only a reset lets it be drawn from again. Never one in a compendium, which keeps no such marks.
 */
const usedUp = (table) => !table.pack && !table.replacement && (table.results?.size ?? 0) > 0 && !table.results.some((result) => !result.drawn);

/**
 * Draw from the Roll Table a result points to, without a card of its own.
 * @param {string} uuid
 * @returns {Promise<{uuid: string, name: string|null, html: string[], roll: Roll|null, missing: boolean, usedUp: boolean, failed: boolean}>}
 *   `missing` where the table has been deleted, or its compendium turned off. No `html` where it had nothing
 *   left to draw, and `usedUp` where that's because every result had been drawn. `failed` where Foundry
 *   couldn't draw from it at all (a formula that no longer reads, tables nested too deep): the rest of the
 *   Wilderness Roll has already happened by then, so its card must still be posted.
 */
export async function drawWildernessTable(uuid) {
	const table = await fromUuid(uuid).catch(() => null);
	const none = { uuid, name: table?.name ?? null, html: [], roll: null, missing: false, usedUp: false, failed: false };
	if (table?.documentName !== "RollTable") return { ...none, name: null, missing: true };
	try {
		const { roll, results } = await table.draw({ displayChat: false });
		const html = await Promise.all(results.map((result) => result.getHTML()));
		return { ...none, html, roll: results.length ? roll ?? null : null, usedUp: !results.length && usedUp(table) };
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't draw from the Roll Table ${uuid} for a Wilderness Roll.`, error);
		return { ...none, failed: true };
	}
}

/**
 * Put back every result drawn from a Roll Table a Wilderness card found used up. GMs only.
 * @param {string} uuid
 * @returns {Promise<boolean>} Whether it was reset.
 */
export async function resetWildernessTable(uuid) {
	if (!game.user.isGM) return false;
	const table = await fromUuid(uuid).catch(() => null);
	if (table?.documentName !== "RollTable") {
		ui.notifications.warn(t("realm.wilderness.table.drawGone"));
		return false;
	}
	await table.resetResults();
	ui.notifications.info(t("realm.wilderness.table.reset.done", { name: table.name }));
	return true;
}

/** The button a Wilderness card carries for a Roll Table it found used up. Called during init. */
export function registerWildernessTableCards() {
	registerCardButtons({
		selector: "[data-wilderness-reset]",
		gmOnly: true,
		once: true,
		handler: (button) => resetWildernessTable(button.dataset.wildernessReset)
	});
}
