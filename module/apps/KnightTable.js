import { rollKnightTable, setKnightTableRows } from "../actions/knight-tables.js";
import { t } from "../chat/cards.js";
import { AS_NAMED_CLASS } from "../rulebook/keyword-tips.js";
import { askedColumns, tableView } from "../rules/gm-toolkit.js";
import { hasTable, knightRenewal, resultsReplaced } from "../rules/knight-tables.js";
import { headingText } from "../rules/text.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { spinTable } from "./roll-spin.js";
import { confirmDialog } from "./ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Before a Knight loses what their table gave when they were made, say what
 * would go and that it's rolled only once. A player is told to check with the
 * Referee first; a Referee is only asked, in case of a stray click.
 * @param {Actor} knight
 * @param {number[]} columns By index.
 * @param {"roll"|"take"|"clear"} how
 * @param {string} [entry] The entry taken instead, for "take".
 * @returns {Promise<boolean>} Whether to go on; true without asking when nothing would be lost.
 */
async function mayReplace(knight, columns, how, entry = "") {
	const stored = knight.system.bookTable;
	const lost = resultsReplaced(stored, columns, knightRenewal(knight));
	if (!lost.length) return true;
	const { escapeHTML } = foundry.utils;
	const named = (text) => `<span class="${AS_NAMED_CLASS}">${escapeHTML(text)}</span>`;
	const lines = lost.map((result) => `<li>${named(headingText(result.column))}: <strong>${escapeHTML(result.entry)}</strong></li>`);
	const sure = await confirmDialog({
		title: t("knightTable.replace.title"),
		icon: "fa-solid fa-triangle-exclamation",
		message: [
			t("knightTable.replace.has", { name: named(knight.name), table: named(stored.name) }),
			`<ul>${lines.join("")}</ul>`,
			t(`knightTable.replace.${how}`, { entry: escapeHTML(entry) }),
			...(game.user.isGM ? [] : [t("knightTable.replace.askReferee")])
		],
		yes: { label: t(`knightTable.replace.yes.${how}`) },
		no: { label: t("knightTable.replace.no") }
	});
	return sure === true;
}

/**
 * The d6 table on a Knight's page, laid out as the book prints it, for them to
 * roll on and keep what it gives. The die rolls every column, a heading rolls
 * its own, and a click on an entry takes it by hand. Losing a result asks first.
 * Anyone who can see the Knight can read it; only their owners roll.
 */
export class KnightTable extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "bastionland", "bastionland-knight-table-window"],
		position: { width: 480, height: "auto" },
		window: { icon: "fa-solid fa-dice-d6", resizable: true },
		actions: {
			rollTable: KnightTable.#onRollTable,
			pickRow: KnightTable.#onPickRow
		}
	};

	static PARTS = {
		table: { template: templatePath("apps/knight-table.hbs") }
	};

	/** @param {Actor} knight */
	constructor(knight, options = {}) {
		super({ ...options, id: `bastionland-knight-table-${knight.id}` });
		this.knight = knight;
	}

	/** Whether a click is still being asked about, rolled or written, so a second one does nothing meanwhile. */
	#busy = false;

	/** @override */
	get title() {
		const stored = this.knight.system.bookTable;
		return hasTable(stored) ? `${this.knight.name}: ${stored.name}` : this.knight.name;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const stored = this.knight.system.bookTable;
		if (!hasTable(stored)) return Object.assign(context, { missing: true });
		return Object.assign(context, {
			editable: this.knight.isOwner,
			reference: stored.page ? t("knightTable.reference", { page: stored.page }) : "",
			...tableView(stored, stored.rolls, (column) => t("knightTable.rollColumn", { column }))
		});
	}

	/** @override */
	_onFirstRender(context, options) {
		super._onFirstRender(context, options);
		// Drawn again whenever the Knight changes, as their sheet is.
		this.knight.apps[this.id] = this;
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		delete this.knight.apps[this.id];
	}

	/**
	 * Roll every column, or the one whose heading was clicked. The card goes out
	 * as the highlight starts down the table, and the rolls are kept once it lands.
	 * @this {KnightTable}
	 */
	static async #onRollTable(_event, target) {
		if (this.#busy) return;
		const columns = askedColumns(this.knight.system.bookTable, Number(target.dataset.column));
		this.#busy = true;
		try {
			if (!(await mayReplace(this.knight, columns, "roll"))) return;
			const rolled = await rollKnightTable(this.knight, columns);
			if (!rolled) return;
			await Promise.all([rolled.card, spinTable(this.element, columns, rolled.results)]);
			await rolled.save();
		} finally {
			this.#busy = false;
		}
	}

	/**
	 * Take an entry by hand, or let it go if it's already the one taken.
	 * @this {KnightTable}
	 */
	static async #onPickRow(_event, target) {
		if (this.#busy) return;
		const column = Number(target.dataset.column);
		const row = Number(target.dataset.row);
		const { rolls, rows } = this.knight.system.bookTable;
		const taken = rolls?.[column] === row;
		this.#busy = true;
		try {
			if (!(await mayReplace(this.knight, [column], taken ? "clear" : "take", rows[row - 1]?.[column]))) return;
			await setKnightTableRows(this.knight, [column], [taken ? 0 : row]);
		} finally {
			this.#busy = false;
		}
	}
}

/**
 * Show a Knight's table, bringing it forward if it's already open.
 * @param {Actor} knight
 * @returns {KnightTable}
 */
export function openKnightTable(knight) {
	const open = foundry.applications.instances.get(`bastionland-knight-table-${knight.id}`);
	const app = open ?? new KnightTable(knight);
	app.render({ force: true });
	if (open) app.bringToFront();
	return app;
}
