import { WILDERNESS_TABLES_HOOK, getWildernessTables, setWildernessTables, wildernessTableHeadings } from "../actions/wilderness-table.js";
import { t } from "../chat/cards.js";
import { TERRAIN } from "../rules/realm.js";
import { SEASONS } from "../rules/time.js";
import {
	BOOK_TABLE,
	MOST_ROWS,
	MOST_TABLES,
	WILDERNESS_BRINGS,
	WILDERNESS_DICE,
	WILDERNESS_ROLLS,
	WILDERNESS_ROW_MODES,
	hasPlace,
	inReach,
	isBookTables,
	nextWildernessRow,
	normaliseWildernessTables,
	wildernessTableNotes
} from "../rules/wilderness-table.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { confirmDialog, renderWhenIdle, singletonOpener } from "./ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @returns {HTMLElement} The table a control is in. */
const tableOf = (control) => control.closest("[data-table]");

/** The two ends of a result's range. */
const RANGE_FIELDS = ["from", "to"];

/**
 * @param {HTMLInputElement} input
 * @returns {boolean} Whether a range box holds a number a die can roll. An empty one reads as 0, which would
 *   carry both ends of its range to 1 and keep that.
 */
const hasNumber = (input) => Number(input.value) >= 1;

/** @returns {{value: string|number, label: string, selected: boolean}[]} A list's entries, worded from under `realm.wilderness.table`. */
const options = (keys, path, chosen) => keys.map((key) => ({ value: key, label: t(`realm.wilderness.table.${path}.${key}`), selected: key === chosen }));

/**
 * The Roll Tables a result can draw from: the world's, then each compendium's, each by name.
 * @returns {{label: string, tables: {uuid: string, name: string}[]}[]}
 */
function rollTablesByGroup() {
	const listed = (tables) => [...tables].map(({ uuid, name }) => ({ uuid, name })).sort((a, b) => a.name.localeCompare(b.name));
	return [
		{ label: t("realm.wilderness.table.draw.world"), tables: listed(game.tables ?? []) },
		...[...(game.packs ?? [])]
			.filter((pack) => pack.metadata.type === "RollTable" && pack.visible)
			.map((pack) => ({ label: pack.title, tables: listed(pack.index) }))
	].filter(({ tables }) => tables.length);
}

/**
 * The Roll Tables a result can draw from, with its own marked. One chosen
 * before that's gone since is still listed, so it isn't quietly let go.
 * @param {string} chosen Its uuid, or "".
 * @param {ReturnType<typeof rollTablesByGroup>} [all] As rollTablesByGroup gives them, read once for every row.
 * @returns {{label: string, tables: {uuid: string, name: string, selected: boolean}[]}[]}
 */
export function rollTableGroups(chosen, all = rollTablesByGroup()) {
	const groups = all.map(({ label, tables }) => ({ label, tables: tables.map((table) => ({ ...table, selected: table.uuid === chosen })) }));
	if (chosen && !groups.some(({ tables }) => tables.some(({ selected }) => selected))) {
		groups.push({ label: t("realm.wilderness.table.draw.gone"), tables: [{ uuid: chosen, name: t("realm.wilderness.table.draw.goneName"), selected: true }] });
	}
	return groups;
}

/**
 * What's worth saying under a table: which results no row covers, and so on.
 * Numbers the die can't roll are a mistake to put right, so they're a warning.
 * @param {import("../rules/wilderness-table.js").WildernessTable} table
 * @param {boolean} main Whether it's the table for wherever no other fits.
 * @returns {{text: string, warning: boolean}[]}
 */
export function wildernessTableWarnings(table, main) {
	const { clear, doubled, beyond } = wildernessTableNotes(table);
	const note = (key, bands, warning = false) => (bands.length ? { text: t(`realm.wilderness.table.notes.${key}`, { numbers: bands.join(", "), die: `d${table.die}` }), warning } : null);
	return [
		main || hasPlace(table) ? null : { text: t("realm.wilderness.table.notes.nowhere"), warning: false },
		note("beyond", beyond, true),
		note("clear", clear),
		note("doubled", doubled),
		// The Add button is off, so it says why.
		table.rows.length >= MOST_ROWS ? { text: t("realm.wilderness.table.notes.fullRows", { count: MOST_ROWS }), warning: false } : null
	].filter(Boolean);
}

/**
 * The window's tables as its template draws them.
 * @param {ReturnType<typeof normaliseWildernessTables>} tables
 * @returns {object[]}
 */
export function wildernessTablesView({ main, others }) {
	const headings = wildernessTableHeadings({ main, others });
	const rollTables = rollTablesByGroup();
	return [main, ...others].map((table, index) => ({
		index,
		main: index === 0,
		name: headings[index],
		// The main table says when it's rolled, which turns on whether there are others.
		usedWhen: index === 0 ? t(`realm.wilderness.table.${others.length ? "mainElse" : "mainAlone"}`) : null,
		dice: WILDERNESS_DICE.map((die) => ({ value: die, label: `d${die}`, selected: die === table.die })),
		rolls: options(WILDERNESS_ROLLS, "rolls", table.rolls),
		// Terrains and Seasons apart, each under its own name, so either is found at a glance.
		places: [["terrain", TERRAIN, "realm.terrain", "terrainName"], ["seasons", SEASONS, "time.seasons", "seasonName"]].map(([field, keys, path, name]) => ({
			field,
			name: t(`realm.wilderness.table.${name}`),
			options: keys.map((key) => ({ key, label: t(`${path}.${key}`), checked: table[field].includes(key) }))
		})),
		rows: table.rows.map((row, at) => ({
			...row,
			at,
			// A number the die can't roll is drawn in red.
			fromBeyond: !inReach(table, row.from),
			toBeyond: !inReach(table, row.to),
			brings: options(WILDERNESS_BRINGS, "brings", row.brings),
			when: options(WILDERNESS_ROW_MODES, "when", row.when),
			words: row.brings === "words",
			draws: rollTableGroups(row.draw, rollTables)
		})),
		full: table.rows.length >= MOST_ROWS,
		notes: wildernessTableWarnings(table, index === 0)
	}));
}

/**
 * The tables as the window's controls have them.
 * @param {HTMLElement} page
 * @returns {ReturnType<typeof normaliseWildernessTables>}
 */
export function readWildernessTables(page) {
	const [main, ...others] = [...page.querySelectorAll("[data-table]")].map((table) => {
		const field = (holder, name) => {
			const control = holder.querySelector(`[data-field="${name}"]`);
			if (!control || !RANGE_FIELDS.includes(name) || hasNumber(control)) return control?.value;
			// A range box emptied on the way to a new number still holds the one it had.
			return control.defaultValue;
		};
		const ticked = (name) => [...table.querySelectorAll(`input[data-field="${name}"]:checked`)].map((box) => box.value);
		return {
			die: field(table, "die"),
			rolls: field(table, "rolls"),
			terrain: ticked("terrain"),
			seasons: ticked("seasons"),
			rows: [...table.querySelectorAll("[data-row]")].map((row) =>
				Object.fromEntries(["from", "to", "brings", "when", "text", "draw"].map((name) => [name, field(row, name)])))
		};
	});
	return normaliseWildernessTables({ main, others });
}

/**
 * Where a table, or a result of one, is now, where the tables may have changed
 * while the Referee was asked whether to remove it. It's known by what it says:
 * where it stood if that still says the same, or else wherever does. The main
 * table is always the first, and never taken for one of the others.
 * @typedef {import("../rules/wilderness-table.js").WildernessTable} WildernessTable
 * @param {WildernessTable[]} was The main table, then the others, as they stood when asked.
 * @param {WildernessTable[]} now As they stand once answered.
 * @param {{index: number, at?: number}} place Which table, and which of its results where it's one of those.
 * @returns {{index: number, at?: number}|null} Null where it's gone, or says something else now.
 */
export function foundAgain(was, now, { index, at }) {
	const find = (before, after, where, first = 0) => {
		const asked = JSON.stringify(before[where]);
		if (JSON.stringify(after[where]) === asked) return where;
		return after.findIndex((each, position) => position >= first && JSON.stringify(each) === asked);
	};
	if (at === undefined) {
		const table = find(was, now, index, 1);
		return table < 0 ? null : { index: table };
	}
	// A result's table is known by when it's rolled, as its other results may have changed.
	const headings = (tables) => tables.map(({ die, rolls, terrain, seasons }) => ({ die, rolls, terrain, seasons }));
	const table = index === 0 ? 0 : find(headings(was), headings(now), index, 1);
	const row = table < 0 ? -1 : find(was[index].rows, now[table].rows, at);
	return row < 0 ? null : { index: table, at: row };
}

/**
 * The Referee's window for the Wilderness Roll: the book's d6 (p18), or a table
 * of their own in its place, with others beside it for some terrains or Seasons.
 * Every change is written as it's made.
 */
export class WildernessTables extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		id: "bastionland-wilderness-tables",
		classes: [SYSTEM_ID, "bastionland", "bastionland-dialog", "bastionland-wilderness-tables-window"],
		position: { width: 720, height: "auto" },
		window: { title: "bastionland.realm.wilderness.title", icon: "fa-solid fa-tree", resizable: true },
		actions: {
			addRow: WildernessTables.#onAddRow,
			removeRow: WildernessTables.#onRemoveRow,
			addTable: WildernessTables.#onAddTable,
			removeTable: WildernessTables.#onRemoveTable,
			byTheBook: WildernessTables.#onByTheBook
		}
	};

	static PARTS = {
		tables: { template: templatePath("apps/wilderness-tables.hbs"), scrollable: [".dialog-content"] }
	};

	/** @type {number|null} */
	#hook = null;

	/** The tables as last drawn or written here, so this window's own writes don't draw it again. */
	#kept = "";

	/** @returns {HTMLElement|null} */
	get #page() {
		return this.element?.querySelector(".bastionland-wilderness-tables") ?? null;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const tables = getWildernessTables();
		this.#kept = JSON.stringify(tables);
		const full = tables.others.length >= MOST_TABLES;
		return Object.assign(context, {
			tables: wildernessTablesView(tables),
			byTheBook: isBookTables(tables),
			full,
			fullTables: full ? t("realm.wilderness.table.fullTables", { count: MOST_TABLES }) : null
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Another Referee's change, or a world put back as it was.
		this.#hook = Hooks.on(WILDERNESS_TABLES_HOOK, () => {
			if (JSON.stringify(getWildernessTables()) !== this.#kept) renderWhenIdle(this);
		});
	}

	/** @override */
	_onRender(context, options) {
		super._onRender(context, options);
		this.#page?.addEventListener("change", (event) => this.#onChange(event.target));
	}

	/** @override */
	async _preClose(options) {
		await super._preClose(options);
		// A field still being typed in hasn't said it changed.
		if (this.#page) await this.#keep(readWildernessTables(this.#page));
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		if (this.#hook !== null) Hooks.off(WILDERNESS_TABLES_HOOK, this.#hook);
		this.#hook = null;
	}

	/**
	 * Write the tables, where they're not as they were.
	 * @param {ReturnType<typeof normaliseWildernessTables>} tables
	 * @returns {Promise<unknown>}
	 */
	async #keep(tables) {
		const now = JSON.stringify(tables);
		if (now === this.#kept) return;
		this.#kept = now;
		await setWildernessTables(tables);
	}

	/**
	 * Keep a control's change, and put right whatever else it changes in the
	 * window without drawing it again, which would shut a list just opened.
	 * @param {HTMLElement} control
	 */
	#onChange(control) {
		const page = this.#page;
		const row = control.closest("[data-row]");
		if (row) {
			const field = (name) => row.querySelector(`[data-field="${name}"]`);
			// A range moved past its other end takes that end with it, so 4 to 6 becomes 7 to 7, not 6 to 7. An
			// end left empty is put back below, never carried across.
			if (hasNumber(field("from")) && hasNumber(field("to")) && Number(field("from").value) > Number(field("to").value)) {
				if (control === field("to")) field("from").value = control.value;
				else field("to").value = field("from").value;
			}
			row.querySelector("[data-words]").hidden = field("brings").value !== "words";
		}
		const tables = readWildernessTables(page);
		const headings = wildernessTableHeadings(tables);
		[tables.main, ...tables.others].forEach((table, index) => {
			const element = page.querySelector(`[data-table="${index}"]`);
			element.querySelector("[data-table-name]").textContent = headings[index];
			table.rows.forEach(({ from, to }, at) => {
				const fields = element.querySelector(`[data-row="${at}"]`);
				for (const [name, value] of [["from", from], ["to", to]]) {
					const input = fields.querySelector(`[data-field="${name}"]`);
					// The number kept is the one an emptied box goes back to.
					input.value = input.defaultValue = String(value);
					input.classList.toggle("is-beyond", !inReach(table, value));
				}
			});
			element.querySelector("[data-notes]").replaceChildren(...wildernessTableWarnings(table, index === 0).map(({ text, warning }) => {
				const line = document.createElement("li");
				line.textContent = text;
				line.classList.toggle("is-warning", warning);
				return line;
			}));
		});
		page.querySelector('[data-action="byTheBook"]').disabled = isBookTables(tables);
		return this.#keep(tables);
	}

	/**
	 * Change the tables as they stand in the window, then draw it again.
	 * @param {(all: import("../rules/wilderness-table.js").WildernessTable[]) => void} change Given the main table, then the others.
	 */
	async #change(change) {
		const all = this.#all();
		change(all);
		await this.#keep(normaliseWildernessTables({ main: all[0], others: all.slice(1) }));
		return this.render();
	}

	/** @returns {WildernessTable[]} The main table, then the others, as they stand in the window. */
	#all() {
		const { main, others } = readWildernessTables(this.#page);
		return [main, ...others];
	}

	/**
	 * Ask, then take a table or a result away. The window can be used, drawn
	 * again or closed while the question is open, so what's removed is what was
	 * asked about, wherever it is by then, or nothing.
	 * @param {HTMLElement} target The button pressed.
	 * @param {{index: number, at?: number}} place Where it stands now, as foundAgain takes it.
	 * @param {{title: string, message: string}} question
	 * @param {(all: WildernessTable[], place: {index: number, at?: number}) => void} remove
	 */
	async #removeAsked(target, place, question, remove) {
		const was = this.#all();
		const confirmed = await confirmDialog({ icon: "fa-solid fa-trash", ...question });
		if (!confirmed) return;
		// Still the same button, so the tables haven't been drawn again and it's where it was, whatever has been typed.
		const found = !this.#page ? null : this.#page.contains(target) ? place : foundAgain(was, this.#all(), place);
		if (!found) return ui.notifications.warn(t("realm.wilderness.table.changedMeanwhile"));
		return this.#change((all) => remove(all, found));
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/** @this {WildernessTables} */
	static #onAddRow(_event, target) {
		const index = Number(tableOf(target).dataset.table);
		return this.#change((all) => all[index].rows.push(nextWildernessRow(all[index])));
	}

	/** @this {WildernessTables} */
	static async #onRemoveRow(_event, target) {
		const index = Number(tableOf(target).dataset.table);
		const row = target.closest("[data-row]");
		const at = Number(row.dataset.row);
		// The numbers it's read for, as they stand in its boxes: "4–6", or "1" alone.
		const ends = RANGE_FIELDS.map((field) => row.querySelector(`[data-field="${field}"]`).value).filter(Boolean);
		await this.#removeAsked(target, { index, at }, {
			title: t("realm.wilderness.table.removeRowTitle"),
			message: foundry.utils.escapeHTML(t("realm.wilderness.table.removeRowConfirm", { numbers: [...new Set(ends)].join("–") }))
		}, (all, place) => all[place.index].rows.splice(place.at, 1));
	}

	/**
	 * A new table starts as a copy of the main one, for its terrain or Season to be chosen.
	 * @this {WildernessTables}
	 */
	static async #onAddTable() {
		await this.#change((all) => all.push(foundry.utils.deepClone(all[0])));
		this.element.querySelector("[data-table]:last-of-type")?.scrollIntoView({ block: "start" });
	}

	/** @this {WildernessTables} */
	static async #onRemoveTable(_event, target) {
		const index = Number(tableOf(target).dataset.table);
		const name = tableOf(target).querySelector("[data-table-name]").textContent;
		await this.#removeAsked(target, { index }, {
			title: t("realm.wilderness.table.remove.title"),
			message: t("realm.wilderness.table.remove.confirm", { name: foundry.utils.escapeHTML(name) })
		}, (all, place) => all.splice(place.index, 1));
	}

	/** @this {WildernessTables} */
	static async #onByTheBook() {
		const confirmed = await confirmDialog({
			title: t("realm.wilderness.table.book.button"),
			icon: "fa-solid fa-book",
			message: t("realm.wilderness.table.book.confirm")
		});
		if (!confirmed) return;
		if (!this.#page) return ui.notifications.warn(t("realm.wilderness.table.changedMeanwhile"));
		await this.#change((all) => all.splice(0, all.length, BOOK_TABLE));
	}
}

const openTables = singletonOpener(WildernessTables);

/** @returns {WildernessTables|null} */
export const openWildernessTables = () => (game.user.isGM ? openTables() : null);

/** Put the Wilderness Roll among the system's settings, for GMs. Called during init. */
export function registerWildernessTablesMenu() {
	game.settings.registerMenu(SYSTEM_ID, "wildernessTables", {
		name: "bastionland.realm.wilderness.title",
		label: "bastionland.realm.wilderness.table.open",
		hint: "bastionland.realm.wilderness.table.hint",
		icon: "fa-solid fa-tree",
		type: WildernessTables,
		restricted: true
	});
}
