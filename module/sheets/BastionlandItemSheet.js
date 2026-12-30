import { wireDialogRail } from "../apps/dialog-rail.js";
import { t } from "../chat/cards.js";
import { ARMOUR_KINDS, PROPERTY_TYPES } from "../config.js";
import { RARITIES } from "../rules/arms-and-goods.js";
import { ARMOUR_CONDITIONS } from "../rules/armour.js";
import { itemPages } from "../rules/item-pages.js";
import { POSSESSION_EFFECTS } from "../rules/possession-effects.js";
import { ALTERNATE_FLAGS, DIE_SIZES, SPECIALIST_DICE, insteadOfChanges, insteadOfOptions } from "../rules/attack.js";
import { scarForRoll } from "../rules/scars.js";
import { ABILITY_NEEDS, ABILITY_POWERS, ATTACK_GRANTS, usesFrom } from "../rules/ability-uses.js";
import { PASSION_TRIGGERS } from "../rules/passions.js";
import { AFFLICTION_TIMES } from "../rules/afflictions.js";
import { ABILITY_CADENCES, RESTOCK_CADENCES } from "../rules/restock.js";
import { STANCE_LAPSES } from "../rules/stances.js";
import { VIRTUES } from "../rules/virtues.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { isKnight } from "../rules/knight-types.js";
import { KIT_FLAG } from "../rules/ability-kits.js";
import { HeaderMenuMixin } from "./header-menu.js";
import { ViewableMixin } from "./viewable.js";
import { WritingMixin } from "./writing.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/** A window with a rail: wide enough for the rail beside its fields, and no taller than its pages want. An Ability's are the longer. */
const railedWindow = (type) => ({ width: 640, height: type === "ability" ? 640 : 624 });

/**
 * One sheet for every item type; the template shows the fields each type has.
 * Opened by `openNew`, it writes an item the actor doesn't have yet and only
 * adds it when the player saves.
 */
export class BastionlandItemSheet extends ViewableMixin(HandlebarsApplicationMixin(WritingMixin(HeaderMenuMixin(ItemSheetV2)))) {
	static DEFAULT_OPTIONS = {
		// Not "bastionland-item": that is the class on an item's row in a sheet's
		// list, and its padding and rule would be painted around this window.
		classes: [SYSTEM_ID, "bastionland", "bastionland-item-window"],
		position: { width: 480, height: 640 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			deleteItem: BastionlandItemSheet.#onDeleteItem,
			readUses: BastionlandItemSheet.#onReadUses,
			saveAndClose: BastionlandItemSheet.#onSaveAndClose
		}
	};

	static PARTS = {
		sheet: {
			template: templatePath("item/item-sheet.hbs"),
			// A page scrolls beside its rail; a Passion's or a Scar's window scrolls whole.
			scrollable: ["", ".bastionland-rail-dialog__main"]
		}
	};

	/**
	 * Open a sheet for an item an actor doesn't carry yet. The item is written in
	 * one go and only added when the player saves, so a + button pressed by
	 * mistake leaves the actor as it was.
	 * @param {Actor} actor The actor the item would belong to.
	 * @param {string} type The item type to write.
	 * @returns {BastionlandItemSheet} The sheet, already rendering.
	 */
	static openNew(actor, type) {
		const name = Item.implementation.defaultName({ type, parent: actor });
		// Unsaved and without an id, which is how Foundry tells a sheet that its
		// submission creates the document rather than updating one.
		const draft = new Item.implementation({ type, name }, { parent: actor });
		const sheet = new this({
			document: draft,
			canCreate: true,
			form: { submitOnChange: false, closeOnSubmit: true }
		});
		sheet.render({ force: true });
		return sheet;
	}

	/** Updates to the actor's other weapons, made once this one's change is written. */
	#partnerUpdates = [];

	/** @type {string|null} The page on the rail last chosen, kept as each change draws the window again. */
	#page = null;

	/** @override */
	_initializeApplicationOptions(options) {
		const applied = super._initializeApplicationOptions(options);
		const { type } = options.document;
		if (itemPages(type).length) applied.position = { ...applied.position, ...railedWindow(type), ...options.position };
		return applied;
	}

	/** @returns {boolean} Whether this sheet is writing an item that hasn't been added yet. */
	get isNew() {
		return !this.item.id;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const item = this.item;
		const pages = itemPages(item.type, this.#page).map((page) => ({ ...page, label: t(`item.pages.${page.key}`) }));

		return Object.assign(context, {
			item,
			system: item.system,
			systemFields: item.system.schema.fields,
			typeLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
			isNew: this.isNew,
			// The pages on the rail; none for a Passion or a Scar.
			pages,
			shown: Object.fromEntries(pages.map(({ key, active }) => [key, active])),
			// An Ability, Passion or Scar is nothing you could hold, so it has no picture.
			hasPicture: !["ability", "passion", "scar"].includes(item.type),
			isWeapon: item.type === "weapon",
			isArmour: item.type === "armour",
			isScar: item.type === "scar",
			isPassion: item.type === "passion",
			// The moment a Passion is offered on, for one the system can see (p66, p92).
			triggerOptions: Object.fromEntries(PASSION_TRIGGERS.map((key) => [key, t(`passion.triggers.${key || "none"}`)])),
			// A Humiliation settles on revenge, so it names whoever it's owed on (p9).
			byRevenge: item.type === "scar" && Boolean(scarForRoll(item.system.roll)?.byRevenge),
			isGear: item.type === "gear",
			// An Ability may be limited: so many uses, coming back at some time.
			isAbility: item.type === "ability",
			abilityCadenceOptions: Object.fromEntries(ABILITY_CADENCES.map((key) => [key, t(`ability.per.${key || "none"}`)])),
			lastingDieOptions: { "": t("ability.noLastingDie"), ...Object.fromEntries(DIE_SIZES.map((faces) => [`d${faces}`, `d${faces}`])) },
			abilityGrants: item.type === "ability"
				? ATTACK_GRANTS.map((key) => ({ key, label: t(`attack.grant.${key}`), hint: t(`attack.grant.${key}Hint`), checked: item.system.grants[key] }))
				: [],
			// What else it can do: roll a joint Attack again, ward an ally, flip a coin, etch a rune.
			abilityPowers: item.type === "ability"
				? ABILITY_POWERS.map((key) => ({ key, label: t(`ability.powers.${key}`), hint: t(`ability.powers.${key}Hint`), checked: item.system[key] }))
				: [],
			// The weapon it gave, an Attack with which spends a use of it (p112).
			abilityWeaponOptions: item.type === "ability" ? this.#kitWeaponOptions() : null,
			// When a stance it's taken up in ends on its own (p40, p78).
			lapsesOptions: Object.fromEntries(STANCE_LAPSES.map((key) => [key, t(`ability.stance.lapses.${key || "never"}`)])),
			// The only kind of Attack an Ability is used in (p68, p92).
			needsOptions: Object.fromEntries(ABILITY_NEEDS.map((key) => [key, t(`ability.needs.${key || "any"}`)])),
			// The Virtue a possession costs should something befall it (p62).
			lossVirtueOptions: { "": t("item.lossNone"), ...Object.fromEntries(VIRTUES.map((key) => [key, t(`virtues.${key}.abbr`)])) },
			// What a possession does when used (rules/possession-effects.js).
			effectOptions: Object.fromEntries(POSSESSION_EFFECTS.map((key) => [key, t(`possessionEffects.kinds.${key || "none"}`)])),
			// A weapon's Damage that burns on each round, or each day (p173).
			lingersOptions: { "": t("item.lingersNever"), ...Object.fromEntries(AFFLICTION_TIMES.map((key) => [key, t(`afflictions.when.${key}`)])) },
			// Weapons, armour and gear can be rare, counted, restocked and broken.
			isPossession: PROPERTY_TYPES.includes(item.type),
			insteadOf: this.#insteadOf(),
			// A weapon fought two ways, or a shield that can also be thrown or struck with.
			alternateQualities: item.type === "weapon" || (item.type === "armour" && item.system.kind === "shield")
				? ALTERNATE_FLAGS.map((key) => ({ key, label: t(`item.${key}`), hint: t(`item.${key}Hint`), checked: item.system.alternate?.[key] }))
				: [],
			conditionOptions: Object.fromEntries(ARMOUR_CONDITIONS.map((key) => [key, t(`item.conditions.${key || "always"}`)])),
			rarityOptions: { "": t("item.noRarity"), ...Object.fromEntries(RARITIES.map((key) => [key, t(`goods.rarities.${key}`)])) },
			restockOptions: Object.fromEntries(RESTOCK_CADENCES.map((key) => [key, t(`item.restocks.${key || "never"}`)])),
			kindOptions: Object.fromEntries(ARMOUR_KINDS.map((key) => [key, game.i18n.localize(`bastionland.item.kinds.${key}`)])),
			specialistOptions: { "": t("item.notSpecialist"), ...Object.fromEntries(SPECIALIST_DICE.map((die) => [die, `+${die}`])) },
			remedyOptions: { "": t("item.notRemedy"), ...Object.fromEntries(VIRTUES.map((key) => [key, t(`virtues.${key}.label`)])) },
			enrichedDescription: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
				secrets: item.isOwner,
				relativeTo: item
			})
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		wireDialogRail(this.element, {
			onShow: (key) => {
				if (key !== this.#page) this._finishWriting();
				this.#page = key;
			}
		});
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		// Opened again, it opens on its first page.
		this.#page = null;
	}

	/**
	 * The actor's other weapons, as the "Instead of" choice weighs them.
	 * @returns {import("../rules/attack.js").EitherWeapon[]}
	 */
	#otherWeapons() {
		return (this.item.actor?.items ?? [])
			.filter((each) => each.type === "weapon" && each.id !== this.item.id)
			.map((each) => ({ id: each.id, name: each.name, either: each.system.either }));
	}

	/**
	 * The weapons an Ability gave its owner, any of which it can be tied to,
	 * so an Attack with it spends one of its uses (p112).
	 * @returns {Record<string, string>|null} By kit key, or null where there are none and none is tied.
	 */
	#kitWeaponOptions() {
		const tied = this.item.system.weapon;
		const given = (this.item.parent?.items?.contents ?? []).filter((item) => item.type === "weapon" && item.flags?.[SYSTEM_ID]?.[KIT_FLAG]);
		if (!given.length && !tied) return null;
		const options = { "": t("ability.weaponNone"), ...Object.fromEntries(given.map((item) => [item.flags[SYSTEM_ID][KIT_FLAG], item.name])) };
		if (tied && !(tied in options)) options[tied] = tied;
		return options;
	}

	/**
	 * Which of an NPC's other attacks this one is used instead of, as the book
	 * prints "Pound (2d12) or sweep (d12 blast)", so an Attack uses only one of
	 * them. A Knight's weapons have their second way to fight instead.
	 * @returns {{options: Record<string, string>, selected: string}|null} Null where there's nothing to choose.
	 */
	#insteadOf() {
		if (this.item.type !== "weapon" || !this.item.actor || isKnight(this.item.actor)) return null;
		const others = this.#otherWeapons();
		if (!others.length) return null;
		const { options, selected } = insteadOfOptions({ id: this.item.id, either: this.item.system.either }, others);
		return { options: { "": t("item.insteadOfNone"), ...Object.fromEntries(options.map(({ key, label }) => [key, label])) }, selected };
	}

	/**
	 * Fill in an Ability's uses from its own words: "twice per day". They're read
	 * as they stand in the window, and the fields filled in there: what's typed on
	 * an Ability not yet added is nowhere else, and drawing it again would lose it.
	 * @this {BastionlandItemSheet}
	 */
	static async #onReadUses() {
		const field = (name) => this.form.querySelector(`[name="${name}"]`);
		const { quantity, restock } = usesFrom(field("system.description").value);
		if (!restock) {
			ui.notifications.info(t("ability.noUsesRead", { name: field("name").value || this.item.name }));
			return;
		}
		field("system.quantity.value").value = quantity.value;
		field("system.quantity.max").value = quantity.max;
		field("system.restock").value = restock;
		// One not yet added is written when the window is saved.
		if (!this.isNew) await this.submit();
	}

	/**
	 * Delete the item, once its owner has confirmed. Foundry shuts the window
	 * itself when the document goes.
	 * @this {BastionlandItemSheet}
	 */
	static #onDeleteItem() {
		return this.item.deleteDialog();
	}

	/**
	 * Save and shut the window. An item the actor already carries writes every
	 * change as it's made, so this only catches whatever is still in the form.
	 * @this {BastionlandItemSheet}
	 */
	static async #onSaveAndClose() {
		await this.submit();
		return this.close();
	}

	/**
	 * The "Instead of" choice becomes this weapon's mark, and whatever the
	 * attack picked or the one left behind needs changing to match.
	 * @inheritDoc
	 */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		if (!("insteadOf" in data)) return data;
		const pick = String(data.insteadOf ?? "");
		delete data.insteadOf;
		const { either, others } = insteadOfChanges({ id: this.item.id, either: this.item.system.either }, this.#otherWeapons(), pick);
		data.system = { ...data.system, either };
		this.#partnerUpdates = others;
		return data;
	}

	/** @inheritDoc */
	async _processSubmitData(event, form, submitData, options) {
		await super._processSubmitData(event, form, submitData, options);
		const updates = this.#partnerUpdates;
		this.#partnerUpdates = [];
		if (updates.length && this.item.actor) await this.item.actor.updateEmbeddedDocuments("Item", updates);
	}

	/** @inheritDoc */
	_prepareSubmitData(event, form, formData, updateData) {
		const submitData = super._prepareSubmitData(event, form, formData, updateData);
		// The form has no field for the type, and creating the item needs one.
		if (this.isNew) submitData.type = this.item.type;
		return submitData;
	}
}
