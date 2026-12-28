import { hexLabel } from "../actions/hex-names.js";
import { namesForHex, peopleTables, saveHexPerson } from "../actions/people.js";
import { armsLimit, bookArms, bookHolds, carries, rollPersonVirtues, setArmsLimit, setCarries } from "../actions/person-arms.js";
import { t } from "../chat/cards.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { RARITIES } from "../rules/arms-and-goods.js";
import { noPicks, pickRow, pickTablesView } from "../rules/gm-toolkit.js";
import { MAX_SPARK_NAME } from "../rules/hex-lore.js";
import { ARMS_TYPES, GUARD_TYPE, MAX_ARMS_TEXT, VIRTUES_TYPE, WITH_TYPES, armsPool, armsTraitKey, rollArms, rollGuard } from "../rules/person-arms.js";
import { sameHex } from "../rules/realm-geometry.js";
import { animates, rollPicks, wireAnimateBox } from "./SparkTables.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @type {RollPerson|null} The window, once opened. */
let window_ = null;

/** @returns {Record<string, string>} Nothing written in any box. */
const noArms = () => Object.fromEntries(WITH_TYPES.map((type) => [type, ""]));

/**
 * Roll a Person, from a hex's Lay of the Land: the People Spark Tables (p24)
 * alone, every one rolled as the window opens, as the Referee rolls a ruler or
 * a stranger (p200, p202). Any table or column can be rolled again or an entry
 * chosen by hand. They come with a medieval name, to keep, roll again or write
 * over, and Save keeps the person in the hex under it. Ticked, they come with
 * Virtues, on the dice the book gives the people of a Holding (p13), with the
 * Guard of one of those people, and with a weapon or armour, rolled from the
 * book's Arms & Goods (p12).
 */
export class RollPerson extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "bastionland", "bastionland-spark-window"],
		position: { width: 780, height: 720 },
		window: { title: "bastionland.people.roll", icon: "fa-solid fa-user", resizable: true },
		actions: {
			rollPick: RollPerson.#onRollPick,
			pickRow: RollPerson.#onPickRow,
			rollName: RollPerson.#onRollName,
			rollArms: RollPerson.#onRollArms,
			save: RollPerson.#onSave
		}
	};

	static PARTS = {
		person: {
			template: templatePath("apps/roll-person.hbs"),
			scrollable: [".bastionland-wilderness-hex"]
		}
	};

	/** @type {{scene: Scene, hex: {col: number, row: number}}|null} The hex the person is met in. */
	target = null;

	/** @type {object|null|undefined} The People page: undefined until read, null if Import PDF hasn't read it. */
	#page;

	/** @type {(number|null)[][]|null} The row taken in each column of each table, from 1, or null. */
	#taken = null;

	/** What they're called, as the box at the top has it. */
	#name = "";

	/** @type {Awaited<ReturnType<typeof bookHolds>>|undefined} What the book's compendiums have for them, once looked for. */
	#held;

	/** @type {Record<string, {text: string, rarity: string}[]>} The book's weapons and armour, each read as one is first rolled. */
	#goods = {};

	/** The key of the book's hireling whose Guard is in the box, or none once it's written over. */
	#like = "";

	/** @type {Record<string, string>} What they're rolled with, as the box for each of WITH_TYPES has it. */
	#arms = noArms();

	/** Whether they've yet to be handed what's ticked. */
	#unarmed = true;

	/** A roll's highlight is still running. */
	#spinning = false;

	/** @returns {boolean} Whether a roll is under way. */
	get spinning() {
		return this.#spinning;
	}

	/**
	 * Meet someone in another hex: whatever was taken for the last one goes, their name with it.
	 * @param {{scene: Scene, hex: {col: number, row: number}}} target
	 */
	meet(target) {
		this.target = target;
		this.#taken = null;
		[this.#name] = namesForHex(target.scene, target.hex, 1);
		this.#arms = noArms();
		this.#like = "";
		this.#unarmed = true;
		// The page is looked for again, should Import PDF have read it since, and the book's arms with it.
		if (this.#page === null) this.#page = undefined;
		this.#held = undefined;
		this.#goods = {};
	}

	/** @returns {boolean} Whether this is the hex the window is open for. */
	isFor({ scene, hex }) {
		const at = this.target;
		return Boolean(this.rendered && at && at.scene.id === scene.id && sameHex(at.hex, hex));
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		if (this.#page === undefined) this.#page = await peopleTables();
		const page = this.#page;
		if (!page) return Object.assign(context, { missing: true });
		this.#taken ??= noPicks(page.tables);
		this.#held ??= await bookHolds();
		if (this.#unarmed) {
			this.#unarmed = false;
			for (const type of WITH_TYPES) if (carries(type) && this.#offers(type)) this.#arms[type] = await this.#draw(type);
		}
		const arms = WITH_TYPES.filter((type) => this.#offers(type)).map((type) => ({
			type,
			on: carries(type),
			text: this.#arms[type],
			label: t(`people.window.arms.${type}.with`),
			roll: t(`people.window.arms.${type}.roll`),
			hint: t(ARMS_TYPES.includes(type) ? "people.window.arms.hint" : `people.window.arms.${type}.hint`),
			placeholder: t(type === GUARD_TYPE ? "people.window.arms.guard.placeholder" : "people.window.arms.placeholder"),
			// A Guard is a number, and comes with the book's hirelings to take it from.
			short: type === GUARD_TYPE,
			examples: type === GUARD_TYPE
				? this.#held.guards.map(({ key, name, guard }) => ({ key, label: t("people.window.arms.guard.example", { name, guard }), selected: key === this.#like }))
				: null
		}));
		const limit = armsLimit();
		return Object.assign(context, {
			animate: animates(),
			name: this.#name,
			maxName: MAX_SPARK_NAME,
			arms,
			// How rare is asked only of what they carry.
			armed: arms.some(({ type, on }) => on && ARMS_TYPES.includes(type)),
			maxArms: MAX_ARMS_TEXT,
			rarities: RARITIES.map((key) => ({ key, label: t(`goods.rarities.${key}`), selected: key === limit })),
			hint: t("people.window.hint", { hex: this.target ? hexLabel(this.target.hex, this.target.scene) : "" }),
			reference: t("hexLore.wildHex.reference", { page: page.page }),
			...pickTablesView(page.tables, this.#taken, {
				table: (name) => t("people.window.rollTable", { name }),
				column: (column) => t("people.window.rollColumn", { column })
			})
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		wireAnimateBox(this.element);
		// Kept at each keystroke, so a roll that draws the window again doesn't lose what's written.
		this.element.querySelector("input[name=personName]")?.addEventListener("input", (event) => {
			this.#name = event.currentTarget.value;
		});
		for (const box of this.element.querySelectorAll("input[data-arms-text]")) {
			box.addEventListener("input", (event) => {
				this.#arms[box.dataset.armsText] = event.currentTarget.value;
				// A Guard written by hand is nobody's of the book's.
				if (box.dataset.armsText !== GUARD_TYPE) return;
				this.#like = "";
				this.#showArms(GUARD_TYPE);
			});
		}
		this.element.querySelector("select[name=guardLike]")?.addEventListener("change", (event) => this.#takeGuard(event.currentTarget.value));
		for (const tick of this.element.querySelectorAll("input[data-arms-carries]")) {
			tick.addEventListener("change", (event) => this.carry(tick.dataset.armsCarries, event.currentTarget.checked));
		}
		// The dice roll from it the next time they're thrown; what's showing stays.
		this.element.querySelector("select[name=armsLimit]")?.addEventListener("change", (event) => setArmsLimit(event.currentTarget.value));
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#taken = null;
	}

	/**
	 * Roll every table, one table's columns, or one column (rollPicks).
	 * @param {{table?: string, column?: string}} [which] Neither for every table.
	 * @returns {Promise<RollPerson|undefined>}
	 */
	async roll(which = {}) {
		if (this.#spinning || !this.#page || !this.#taken) return;
		this.#spinning = true;
		try {
			// Closed while the dice were still rolling: nothing's left to spin.
			if (!(await rollPicks(this.#page.tables, this.#taken, which, () => (this.rendered ? this.element : null)))) return;
		} finally {
			this.#spinning = false;
		}
		return this.render();
	}

	/**
	 * Show what a box holds, without drawing the window again, and for a Guard, whose of the book's hirelings it is.
	 * @param {string} type One of WITH_TYPES.
	 */
	#showArms(type) {
		const input = this.element.querySelector(`input[data-arms-text="${type}"]`);
		if (input) input.value = this.#arms[type];
		const list = type === GUARD_TYPE ? this.element.querySelector("select[name=guardLike]") : null;
		if (list) list.value = this.#like;
	}

	/**
	 * Put the Guard of one of the book's hirelings in the box, as picked from the list of them.
	 * @param {string} key The hireling's, or none for the list's heading, which changes nothing.
	 */
	#takeGuard(key) {
		const example = this.#held?.guards.find((one) => one.key === key);
		if (!example) return;
		this.#like = example.key;
		this.#arms[GUARD_TYPE] = String(example.guard);
		this.#showArms(GUARD_TYPE);
	}

	/**
	 * Whether a box is there to tick. Virtues always are; a Guard, a weapon or armour only once the book's
	 * compendiums hold some, so before Import PDF has filled them none of those is offered.
	 * @param {string} type One of WITH_TYPES.
	 * @returns {boolean}
	 */
	#offers(type) {
		return type === VIRTUES_TYPE || Boolean(this.#held?.types.includes(type));
	}

	/**
	 * Roll their Virtues, take the Guard of one of the book's hirelings, or roll one of the book's
	 * weapons or armour no rarer than the list says.
	 * @param {string} type One of WITH_TYPES.
	 * @returns {Promise<string>} Its words, or none where the book has nothing that common.
	 */
	async #draw(type) {
		if (type === VIRTUES_TYPE) return rollPersonVirtues();
		if (type === GUARD_TYPE) {
			const example = rollGuard(this.#held?.guards ?? [], this.#like);
			this.#like = example?.key ?? "";
			return example ? String(example.guard) : "";
		}
		const goods = (this.#goods[type] ??= await bookArms(type));
		return rollArms(armsPool(goods, armsLimit()), this.#arms[type]);
	}

	/**
	 * Tick or clear a box: ticked, it's rolled unless something is written there already.
	 * The box stays as it's left for the next person.
	 * @param {string} type One of WITH_TYPES.
	 * @param {boolean} on
	 * @returns {Promise<RollPerson|undefined>}
	 */
	async carry(type, on) {
		if (!WITH_TYPES.includes(type)) return;
		await setCarries(type, on);
		if (on && !this.#arms[type].trim()) this.#arms[type] = await this.#draw(type);
		return this.render();
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/** @this {RollPerson} */
	static #onRollPick(_event, target) {
		return this.roll(target.dataset);
	}

	/**
	 * Take an entry by hand, or let it go if it's already the one taken.
	 * @this {RollPerson}
	 */
	static #onPickRow(_event, target) {
		if (!this.#spinning && pickRow(this.#taken, target.dataset)) return this.render();
	}

	/**
	 * Put a medieval name in the box: never the one already there, nor that of anybody kept in the hex, while any is left.
	 * @this {RollPerson}
	 */
	static #onRollName() {
		if (!this.target) return;
		[this.#name] = namesForHex(this.target.scene, this.target.hex, 1, [this.#name]);
		const input = this.element.querySelector("input[name=personName]");
		if (input) input.value = this.#name;
	}

	/**
	 * Roll what's in a box again: their Virtues, or another of the book's weapons or other armour,
	 * never the one already there while any is left.
	 * @this {RollPerson}
	 */
	static async #onRollArms(_event, target) {
		const { type } = target.dataset;
		if (!WITH_TYPES.includes(type)) return;
		const drawn = await this.#draw(type);
		if (!drawn || !this.rendered) return;
		this.#arms[type] = drawn;
		this.#showArms(type);
	}

	/**
	 * Keep the person in the hex, with what's ticked beside them, whisper the GMs their card, and close.
	 * @this {RollPerson}
	 */
	static async #onSave() {
		if (this.#spinning || !this.#page || !this.#taken || !this.target) return;
		const arms = WITH_TYPES.filter((type) => carries(type) && this.#offers(type))
			.map((type) => ({ label: t(armsTraitKey(type)), text: this.#arms[type] }));
		const saved = await saveHexPerson({ ...this.target, page: this.#page, taken: this.#taken, name: this.#name, arms });
		if (saved) return this.close();
	}
}

/**
 * Open Roll a Person for a hex and roll every table. Already open for that hex,
 * it's brought forward as it stands.
 * @param {{scene: Scene, hex: {col: number, row: number}}} target
 * @returns {Promise<RollPerson>}
 */
export async function openRollPerson(target) {
	window_ ??= new RollPerson();
	if (window_.isFor(target) || window_.spinning) {
		window_.bringToFront();
		return window_;
	}
	window_.meet(target);
	await window_.render({ force: true });
	await window_.roll();
	return window_;
}
