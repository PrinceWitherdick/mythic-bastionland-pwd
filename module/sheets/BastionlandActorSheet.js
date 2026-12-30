import { attack } from "../actions/attack.js";
import { strangeFeatRows, strangeKnight, strangeOath } from "../actions/strange-knights.js";
import { takeDamage } from "../actions/damage.js";
import { challengeToDuel } from "../actions/duel.js";
import { addFromBook } from "../actions/add-from-book.js";
import { armourConditionText, itemTags, postItem, quantityText } from "../actions/items.js";
import { armourCounts, armourWorn, displacedArmour, SITUATION_CONDITIONS } from "../rules/armour.js";
import { countAfter, isAtHand, isCounted, isUsedUp } from "../rules/restock.js";
import { comparePropertyPlace, samePropertyPlace } from "../rules/property-tab.js";
import { PICK_BLANK } from "../rules/pick-list.js";
import { splitName } from "../rules/text.js";
import { indulgePassion, restTogether, restoreFromSheet, useRemedy } from "../actions/recovery.js";
import { addAbilityDie, combatantOf, dropLastingDie, lastingDiceOf, lastingDieLabel } from "../actions/lasting-dice.js";
import { rollSave } from "../actions/saves.js";
import { ArtPreviewMixin } from "../apps/art-preview.js";
import { hangHeaderButtons, renderWhenIdle } from "../apps/ui.js";
import { dismissGambitMark } from "../chat/attack-card.js";
import { t } from "../chat/cards.js";
import { marksOn } from "../chat/gambit-marks.js";
import { DERIVED_CONDITIONS, FEATS, MARKED_CONDITIONS } from "../config.js";
import { VIRTUES } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { BastionlandItemSheet } from "./BastionlandItemSheet.js";
import { HeaderMenuMixin } from "./header-menu.js";
import { ViewableMixin } from "./viewable.js";
import { WritingMixin } from "./writing.js";
import { afflictionLabel, cureAffliction, sufferAffliction } from "../actions/afflictions.js";
import { etchRune, rollChance, sufferLoss, throwToChance } from "../actions/abilities.js";
import { etchedNumber } from "../rules/ability-uses.js";
import { blowHorn, stanceRowLabel, toggleStance } from "../actions/stances.js";
import { breakBond, breakThrough, mendInCocoon, riseFromDeath, sealArms } from "../actions/knight-powers.js";
import { effectRowLabel, useEffect } from "../actions/possession-effects.js";
import { inEffect } from "../rules/stances.js";
import { isMoraleBreak } from "../rules/morale.js";
import { clearMoraleBreak } from "../chat/morale-card.js";
import { canBrowseFiles } from "../book-art/files.js";
import { handOver, isHandOver, ownPowerDropped } from "../actions/hand-over.js";
import { keepClearOfCompany } from "../apps/clear-of-company.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * What an Ability's rune button says: the number it's etched for tonight and
 * the turns left, or that none is etched yet (p100).
 * @param {object} system The Ability's system data.
 * @returns {string}
 */
function sigilRowLabel(system) {
	const number = etchedNumber(system);
	if (number !== null) return t("sigil.rowEtched", { number, left: system.quantity.value });
	return t(Number.isInteger(system.sigilNumber) ? "sigil.rowSpent" : "sigil.rowNone", { number: system.sigilNumber });
}

/**
 * The buttons an item's row may carry, in the order they stand, each with what
 * its tooltip says, or null where the item has no such button, and what it does.
 * @type {{key: string, icon: string, label: (item: Item, actor: Actor, row: {fighting: boolean}) => string|null,
 *   run: (actor: Actor, item: Item) => unknown, fadesUnusable?: boolean}[]}
 */
const ITEM_ROW_ACTIONS = Object.freeze([
	{
		key: "useRemedy",
		icon: "fa-flask",
		label: ({ system }) => (system.remedy && isAtHand(system) ? t("remedy.use", { virtue: t(`virtues.${system.remedy}.abbr`) }) : null),
		run: useRemedy
	},
	{
		key: "addAbilityDie",
		icon: "fa-dice-d6",
		// An Ability's die for the fight is offered only while there's a fight, and not where each
		// Wound gives it to a weapon by itself (p98).
		label: ({ type, system }, actor, { fighting }) => (type === "ability" && system.lastingDie && !system.tempers && fighting ? t("ability.addLasting", { die: system.lastingDie }) : null),
		run: addAbilityDie,
		fadesUnusable: true
	},
	// A coin flipped for a life (p120), and a rune etched at sunset (p100).
	{ key: "throwToChance", icon: "fa-coins", label: ({ type, system }) => (type === "ability" && system.coinFlip ? t("coinFlip.use") : null), run: throwToChance },
	{ key: "etchRune", icon: "fa-star", label: ({ type, system }) => (type === "ability" && system.sigil ? sigilRowLabel(system) : null), run: etchRune },
	// A stance taken up and ended: a shield doubled (p78), deep water (p82), a quest sworn (p94).
	{ key: "toggleStance", icon: "fa-shield-halved", label: stanceRowLabel, run: toggleStance },
	// A horn that doubles the VIG lost to Damage, blown only in a fight (p72).
	{ key: "blowHorn", icon: "fa-bullhorn", label: ({ type, system }, actor, { fighting }) => (type === "ability" && system.wildHorn && fighting ? t("wildHorn.blow") : null), run: blowHorn },
	// A seal put on somebody else's arms (p70), a wall broken through (p84), a day in a cocoon (p156),
	// and a return from death, offered only to the dead (p158).
	{ key: "sealArms", icon: "fa-stamp", label: ({ type, system }) => (type === "ability" && system.seals ? t("seal.use") : null), run: sealArms },
	{ key: "breakThrough", icon: "fa-person-running", label: ({ type, system }) => (type === "ability" && system.breaksThrough ? t("breaksThrough.use") : null), run: breakThrough },
	// A chain or lock shattered, and the weapon with it (p146).
	{ key: "breakBond", icon: "fa-link-slash", label: ({ type, system }) => (type === "ability" && system.breaksBonds ? t("breaksBonds.use") : null), run: breakBond },
	{ key: "mendInCocoon", icon: "fa-egg", label: ({ type, system }, actor) => (type === "ability" && system.mendsByDay && !actor.system.slain ? t("mendsByDay.use") : null), run: mendInCocoon },
	{ key: "riseFromDeath", icon: "fa-hand-sparkles", label: ({ type, system }, actor) => (type === "ability" && system.rises && actor.system.slain ? t("rises.use") : null), run: (actor) => riseFromDeath(actor) },
	{
		key: "sufferLoss",
		icon: "fa-heart-crack",
		// A Virtue lost should something befall it, as a banner falling (p62).
		label: ({ name, system }, actor) => (system.loss?.dice && system.loss.virtue && actor.system.virtues
			? t("loss.button", { dice: system.loss.dice, virtue: t(`virtues.${system.loss.virtue}.abbr`), when: system.loss.when || t("loss.befalls", { item: splitName(name).nameHead }) })
			: null),
		run: sufferLoss
	},
	{
		key: "rollChance",
		icon: "fa-dice",
		// Odds a possession holds what's wanted, as a bag of tomes that holds it 1 time in 2 (p88).
		label: ({ system }) => (Number.isInteger(system.chance?.of) && Number.isInteger(system.chance?.in) ? t("chance.roll", { in: system.chance.in, of: system.chance.of }) : null),
		run: rollChance
	},
	// What a possession does when used: eases a Mortal Wound, takes an affliction, restores, makes a Save, or costs somebody else.
	{ key: "useEffect", icon: "fa-hand-holding-medical", label: (item, actor) => effectRowLabel(item, actor), run: useEffect },
	// A Passion restores SPI when indulged (p7).
	{ key: "indulgePassion", icon: "fa-wine-glass", label: ({ type }, actor) => (type === "passion" && actor.system.virtues?.spi ? t("passion.indulge") : null), run: indulgePassion }
]);

/** Marks the labelled buttons a sheet hangs in its window header. */
const HEADER_BUTTON = "bastionland-header-button";

/** How many enriched texts are kept, for every sheet. */
const ENRICHED_KEPT = 500;

/** @type {Map<string, Promise<string>>} Text enriched before, by whether secrets showed and the text, longest unasked for first. */
const enrichedTexts = new Map();

/**
 * @param {string} html
 * @returns {boolean} Whether any enricher registered beside Foundry's own finds something in it.
 */
function othersEnrich(html) {
	return (globalThis.CONFIG?.TextEditor?.enrichers ?? []).some(({ pattern }) => {
		if (!(pattern instanceof RegExp)) return true;
		pattern.lastIndex = 0;
		const found = pattern.test(html);
		pattern.lastIndex = 0;
		return found;
	});
}

/**
 * @typedef {object} HeaderButton
 * @property {string} action    One of the sheet's actions.
 * @property {string} icon      Font Awesome classes.
 * @property {string} label
 * @property {string} [tooltip]
 * @property {boolean} [muted]  Drawn faded, for something not set up yet.
 */

/**
 * What the Knight, NPC and Structure sheets share: Saves, Feats, Attacks, Damage and
 * recovery, conditions, notes, the items a character carries, and a larger
 * copy of the actor's picture on hover. Controls marked `data-viewable` stay
 * live for someone who can only view the sheet.
 */
export class BastionlandActorSheet extends ViewableMixin(ArtPreviewMixin(HandlebarsApplicationMixin(WritingMixin(HeaderMenuMixin(ActorSheetV2))))) {
	/** Whether the sheet lists owned things in their Property place rather than their own order. */
	static PROPERTY_ORDER = false;

	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "bastionland", "bastionland-sheet"],
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			rollSave: BastionlandActorSheet.#onRollSave,
			attack: BastionlandActorSheet.#onAttack,
			duel: BastionlandActorSheet.#onDuel,
			takeDamage: BastionlandActorSheet.#onTakeDamage,
			rest: BastionlandActorSheet.#onRest,
			restore: BastionlandActorSheet.#onRestore,
			toggleCondition: BastionlandActorSheet.#onToggleCondition,
			clearMark: BastionlandActorSheet.#onClearMark,
			sufferAffliction: BastionlandActorSheet.#onSufferAffliction,
			cureAffliction: BastionlandActorSheet.#onCureAffliction,
			createItem: BastionlandActorSheet.#onCreateItem,
			postItem: BastionlandActorSheet.#onPostItem,
			editItem: BastionlandActorSheet.#onEditItem,
			toggleEquipped: BastionlandActorSheet.#onToggleEquipped,
			toggleHolds: BastionlandActorSheet.#onToggleHolds,
			adjustCount: BastionlandActorSheet.#onAdjustCount,
			itemAction: BastionlandActorSheet.#onItemAction,
			dropLastingDie: BastionlandActorSheet.#onDropLastingDie,
			clearMoraleBreak: BastionlandActorSheet.#onClearMoraleBreak,
			endStance: BastionlandActorSheet.#onEndStance,
			useStrangeFeat: BastionlandActorSheet.#onUseStrangeFeat
		}
	};

	/** @type {Combatant|null|undefined} The actor's place in a Combat, looked for once each time the sheet is drawn. */
	#combatant;

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		this.#combatant = combatantOf(actor);
		const strangeRows = strangeFeatRows(actor);

		return Object.assign(context, {
			actor,
			system,
			systemFields: system.schema.fields,
			// A Structure has none.
			virtues: (system.virtues ? VIRTUES : []).map((key) => ({
				key,
				abbr: t(`virtues.${key}.abbr`),
				tail: t(`virtues.${key}.tail`),
				label: t(`virtues.${key}.label`),
				hint: t(`virtues.${key}.hint`),
				value: system.virtues[key].value,
				max: system.virtues[key].max,
				recovery: t(`recovery.${key}`),
				rollLabel: t("sheet.rollSave", { virtue: t(`virtues.${key}.label`) }),
				restoreLabel: t("recovery.restore", { virtue: t(`virtues.${key}.label`) })
			})),
			conditions: [
				...MARKED_CONDITIONS.map((key) => ({ key, toggle: true })),
				...DERIVED_CONDITIONS.map((key) => ({ key, toggle: false }))
			].map((condition) => ({
				...condition,
				active: system.conditions[condition.key],
				label: t(`conditions.${condition.key}.label`),
				hint: t(`conditions.${condition.key}.hint`)
			})).concat(marksOn(actor).map((mark) => ({
				key: mark.key,
				// A Curse or a Roar is cleared only by whoever may write its card; anybody else just sees it.
				dismiss: !mark.fixed,
				active: true,
				label: mark.label,
				hint: mark.hint,
				messageId: mark.messageId,
				index: mark.index
			}))).concat((system.afflictions ?? []).map((affliction) => ({
				key: affliction.id,
				affliction: true,
				label: afflictionLabel(affliction),
				// Damage, as acid burns (p173), can Wound; Virtue Loss can't (p9).
				hint: t(affliction.damage ? "afflictions.damageHint" : "afflictions.hint"),
				cureHint: t(affliction.damage ? "afflictions.washOff" : "afflictions.cure")
			}))).concat(lastingDiceOf(actor, this.#combatant).map((die, index) => ({
				key: `lasting-${index}`,
				lasting: true,
				index,
				label: lastingDieLabel(die),
				hint: t("attack.lastingDrop")
			}))).concat(actor.items.filter(inEffect).map((item) => ({
				// A stance taken up, ended with its ×.
				key: `stance-${item.id}`,
				stance: true,
				itemId: item.id,
				label: item.name,
				hint: t(item.system.oath ? "stance.fulfil" : "stance.end")
			}))),
			// A Strange Knight's realm gives them three Feats of its own in place of the book's (actions/strange-knights.js).
			feats: strangeRows ?? FEATS.filter(({ key }) => system.knowsFeat(key)).map(({ key, virtue }) => ({
				name: t(`feats.${key}.name`),
				summary: t(`feats.${key}.summary`),
				cost: t("feats.saveOrFatigue", { virtue: t(`virtues.${virtue}.abbr`) })
			})),
			// Those aren't all performed in an Attack, so the sheet has a way to use one.
			canUseStrangeFeat: Boolean(strangeRows) && this.isEditable,
			strangeOath: strangeOath(actor),
			// Fled or surrendered after a failed Morale Save (p10), until the × clears it.
			moraleBroken: isMoraleBreak(system.moraleBroken)
				? { label: t(`morale.broke.${system.moraleBroken}.label`), hint: t("morale.broke.clear") }
				: null,
			armourTip: this.#armourTip(),
			// Foundry's placeholder has nothing worth enlarging, so it gets no data-name and no preview.
			hasArt: Boolean(actor.img) && actor.img !== Actor.implementation.DEFAULT_ICON,
			// A picture can be chosen only by whoever may edit the sheet and browse files for one.
			canPickImage: this.isEditable && canBrowseFiles(),
			enrichedNotes: await this._enrich(system.notes)
		});
	}

	/** The hooks listened on while the window is open, by the name each was put on. */
	#watched = [];

	/**
	 * Listen on some of Foundry's hooks for as long as this window is open, and
	 * no longer. A hook rather than a document's `apps`, since deleting a
	 * document closes every window in its `apps`; taken off again in `_onClose`,
	 * so a sheet opened and shut over and over leaves nothing behind.
	 * @param {string[]} names Hooks to listen on.
	 * @param {Function} handler Called for each of them.
	 */
	_watchHooks(names, handler) {
		for (const name of names) this.#watched.push([name, Hooks.on(name, handler)]);
	}

	/**
	 * Follow the fights this actor is in: their dice for the fight show among
	 * their conditions, and an Ability's die is offered only during one. A
	 * sheet opening over the Company's Token moves aside from it.
	 * @override
	 */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		keepClearOfCompany(this, options);
		const theirs = (combatant) => combatant.actor?.uuid === this.actor.uuid;
		this._watchHooks(["createCombatant", "deleteCombatant"], (combatant) => {
			if (theirs(combatant)) renderWhenIdle(this);
		});
		// Their dice for the fight are kept in the combatant's flags; an initiative rolled shows nowhere here.
		this._watchHooks(["updateCombatant"], (combatant, changes) => {
			if (theirs(combatant) && ("flags" in changes || "defeated" in changes)) renderWhenIdle(this);
		});
		this._watchHooks(["deleteCombat"], (combat) => {
			if (combat.combatants.some(theirs)) renderWhenIdle(this);
		});
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		for (const [name, id] of this.#watched) Hooks.off(name, id);
		this.#watched = [];
	}

	/**
	 * Labelled buttons for the window header, left of Foundry's own controls,
	 * for what's done to the sheet itself rather than in play, such as filling
	 * it in from the book.
	 * @returns {HeaderButton[]}
	 */
	_headerButtons() {
		return [];
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.refreshHeaderButtons();
	}

	/**
	 * Hang the header buttons afresh, since which are offered, and what they
	 * read, follows the actor, and on a Knight's sheet whether their page of the book was saved.
	 */
	refreshHeaderButtons() {
		hangHeaderButtons(this.element, HEADER_BUTTON, this._headerButtons());
	}

	/**
	 * @param {string} html
	 * @returns {Promise<string>}
	 */
	_enrich(html) {
		const secrets = this.actor.isOwner;
		// Every item's description is enriched at each redraw, and most never change, so what came of
		// one is kept. Not with a link, whose label follows what it names, nor a roll, rolled each time.
		// Neither of which is the text left, so it's the same whichever actor it's enriched for.
		// Nor one another module's enricher picks out, which may read what it likes.
		// Only a text that passed is ever kept, so one found kept is looked up before it's weighed again.
		const key = `${secrets}|${html}`;
		if (enrichedTexts.has(key)) {
			// Kept as the latest asked for, so the texts every redraw shows outlast those shown once.
			const enriched = enrichedTexts.get(key);
			enrichedTexts.delete(key);
			enrichedTexts.set(key, enriched);
			return enriched;
		}
		const keep = typeof html === "string" && !/@|\[\[/.test(html) && !othersEnrich(html);
		const enriched = foundry.applications.ux.TextEditor.implementation.enrichHTML(html, { secrets, relativeTo: this.actor });
		if (keep) {
			// The longest unasked for goes first; a draw already waiting on it shares it.
			if (enrichedTexts.size >= ENRICHED_KEPT) enrichedTexts.delete(enrichedTexts.keys().next().value);
			enrichedTexts.set(key, enriched);
			enriched.catch(() => enrichedTexts.delete(key));
		}
		return enriched;
	}

	/**
	 * Owned items flattened into what a sheet row needs, in sort order.
	 * @param {...string} types Item types to include. None includes every item.
	 */
	_prepareItems(...types) {
		return this.#prepareItemRows(this.#itemsOf(types).sort((a, b) => a.sort - b.sort));
	}

	/**
	 * Owned items as _prepareItems gives them, in Property order: weapons lead,
	 * biggest die first, then shields, then armour from the head outward, then the rest.
	 * @param {...string} types Item types to include. None includes every item.
	 */
	_preparePropertyItems(...types) {
		return this.#prepareItemRows(this.#itemsOf(types).sort(comparePropertyPlace));
	}

	/**
	 * Property keeps its place (see _preparePropertyItems), so a row dropped among
	 * things of another place would only jump back: it stays put, and says why.
	 * Among things of its own place it sorts where it's dropped.
	 * @override
	 */
	_onSortItem(event, item) {
		const target = this.actor.items.get(event.target.closest("[data-item-id]")?.dataset.itemId);
		const source = this.actor.items.get(item.id);
		if (this.constructor.PROPERTY_ORDER && source && target && !samePropertyPlace(source, target)) {
			ui.notifications.info(t("property.keepsPlace", { name: source.name }));
			return;
		}
		return super._onSortItem(event, item);
	}

	/**
	 * Anybody who can see a sheet may drop a possession on it, to hand it over;
	 * anything else dropped still needs a sheet they can change.
	 * @override
	 */
	_canDragDrop(selector) {
		return super._canDragDrop(selector) || this.actor.testUserPermission(game.user, "LIMITED");
	}

	/**
	 * A possession dropped from another character's sheet is handed over: it
	 * leaves them, rather than being copied, and a weapon another's Ability
	 * gives them stays theirs (see actions/hand-over.js).
	 * @override
	 */
	async _onDropDocument(event, document) {
		if (document?.documentName === "Item" && ownPowerDropped(document, this.actor)) return null;
		if (document?.documentName === "Item" && isHandOver(document, this.actor)) return handOver(document, this.actor);
		if (!this.isEditable) return null;
		return super._onDropDocument(event, document);
	}

	/**
	 * @param {string[]} types
	 * @returns {Item[]}
	 */
	#itemsOf(types) {
		return this.actor.items.contents.filter((item) => !types.length || types.includes(item.type));
	}

	/**
	 * What the Armour total's hover says: each piece worn, in Property order,
	 * with its Armour, or that it doesn't count right now.
	 * @returns {string}
	 */
	#armourTip() {
		const stance = this.actor.system.stance;
		const pieces = armourWorn(this.#itemsOf(["armour"]).sort(comparePropertyPlace), { ...this.actor.system.conditions, stance });
		// A stance taken up adds to it, or sets what it counts as at least (p40, p82).
		const lines = (stance?.lines ?? []).filter(({ kind }) => kind !== "doublesShield")
			.map(({ name, kind, value }) => t(kind === "floor" ? "sheet.armourStanceFloor" : "sheet.armourStanceBonus", { name, armour: value }));
		if (!pieces.length && !lines.length) return t("sheet.armourNone");
		return t("sheet.armourTip", {
			pieces: [...pieces.map(({ name, armour, counts }) => t(counts ? "sheet.armourPiece" : "sheet.armourPieceIdle", { name, armour })), ...lines].join(", ")
		});
	}

	/**
	 * @param {Item[]} items
	 * @returns {Promise<object[]>}
	 */
	#prepareItemRows(items) {
		const wearer = this.actor.system.conditions ?? {};
		const fighting = Boolean(this.#combatant === undefined ? combatantOf(this.actor) : this.#combatant);
		return Promise.all(items.map(async (item) => {
			const { system } = item;
			const armour = item.type === "armour";
			// Worn, but its Armour doesn't count right now: off its horse, say, or broken.
			const idle = armour && system.equipped && !armourCounts(system, wearer);
			const situational = armour && SITUATION_CONDITIONS.includes(system.condition);
			const counted = isCounted(system);
			return {
				id: item.id,
				name: item.name,
				...splitName(item.name),
				img: item.img,
				type: item.type,
				// The row shows the count with its own buttons.
				tags: itemTags(item, { counted: false }),
				equippable: typeof system.equipped === "boolean",
				equipped: system.equipped,
				// Broken, or all used: faded until mended or restocked. An Ability fades once its uses are spent.
				unusable: !isAtHand(system),
				idle,
				// Armour's toggle is a shield, as the Armour total is: on when the piece counts toward it right now.
				equipIcon: armour ? "fa-shield-halved" : "fa-hand-fist",
				equipLabel: armour ? t(idle ? "sheet.armourIdle" : system.equipped ? "sheet.armourOn" : "sheet.armourOff") : t("sheet.equip"),
				holds: situational ? {
					active: system.holds,
					label: t(system.holds ? "sheet.holdsOn" : "sheet.holdsOff", {
						counts: t(armourCounts({ ...system, equipped: true, broken: false }, wearer) ? "sheet.armourCounts" : "sheet.armourDoesNotCount")
					}),
					text: armourConditionText(system)
				} : null,
				count: counted ? {
					text: quantityText(system),
					cannotUse: isUsedUp(system),
					cannotAdd: Number.isInteger(system.quantity.max) && system.quantity.value >= system.quantity.max
				} : null,
				actions: ITEM_ROW_ACTIONS.flatMap(({ key, icon, label, fadesUnusable }) => {
					const text = label(item, this.actor, { fighting });
					return text ? [{ key, icon, label: text, disabled: Boolean(fadesUnusable) && !isAtHand(system) }] : [];
				}),
				description: await this._enrich(system.description)
			};
		}));
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {Item|undefined}
	 */
	#itemFrom(target) {
		return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/** @this {BastionlandActorSheet} */
	static #onRollSave(_event, target) {
		return rollSave(this.actor, target.dataset.virtue);
	}

	/** @this {BastionlandActorSheet} */
	static #onUseStrangeFeat() {
		return strangeKnight(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onAttack() {
		return attack(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onDuel() {
		return challengeToDuel(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onTakeDamage() {
		return takeDamage(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onRest() {
		return restTogether(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onRestore(_event, target) {
		return restoreFromSheet(this.actor, target.dataset.virtue);
	}

	/** @this {BastionlandActorSheet} */
	static #onToggleCondition(_event, target) {
		const key = target.dataset.condition;
		if (!MARKED_CONDITIONS.includes(key)) return;
		// The pill flips what it shows, not the mark beneath: Wounded lapses once VIG is whole, and
		// CLA 0 Exposes whatever is marked, so a click there mustn't leave a hidden mark for later.
		const on = this.actor.system.conditions[key];
		return this.actor.update({ [`system.${key}`]: !on });
	}

	/**
	 * Take an affliction's toll now, when the Referee says it's due.
	 * @this {BastionlandActorSheet}
	 */
	static #onSufferAffliction(_event, target) {
		return sufferAffliction(this.actor, target.dataset.affliction);
	}

	/**
	 * Cure an affliction, which takes no more.
	 * @this {BastionlandActorSheet}
	 */
	static #onCureAffliction(_event, target) {
		return cureAffliction(this.actor, target.dataset.affliction);
	}

	/**
	 * Clear a landed Gambit's mark once it has run its course, for a fight that
	 * was never a Combat and so has no turn order to lapse it.
	 * @this {BastionlandActorSheet}
	 */
	static #onClearMark(_event, target) {
		const { message, gambit } = target.dataset;
		return dismissGambitMark(this.actor, message, Number(gambit));
	}

	/**
	 * Add one of the book's weapons, armour or gear, or write one of their own.
	 * @this {BastionlandActorSheet}
	 */
	static async #onCreateItem(_event, target) {
		const { type } = target.dataset;
		if (await addFromBook(this.actor, type) === PICK_BLANK) BastionlandItemSheet.openNew(this.actor, type);
	}

	/** @this {BastionlandActorSheet} */
	static #onPostItem(_event, target) {
		return postItem(this.actor, this.#itemFrom(target));
	}

	/** @this {BastionlandActorSheet} */
	static #onEditItem(_event, target) {
		this.#itemFrom(target)?.sheet.render({ force: true });
	}

	/**
	 * Put a piece on or take it off. Only one of each armour type can be worn at
	 * once (p12), so putting on a second coat takes the first off.
	 * @this {BastionlandActorSheet}
	 */
	static async #onToggleEquipped(_event, target) {
		const item = this.#itemFrom(target);
		if (!item) return;
		const putOn = !item.system.equipped;
		const displaced = putOn ? displacedArmour(this.actor.items.contents, item.id) : [];
		await this.actor.updateEmbeddedDocuments("Item", [
			{ _id: item.id, "system.equipped": putOn },
			...displaced.map((id) => ({ _id: id, "system.equipped": false }))
		]);
		for (const id of displaced) {
			ui.notifications.info(t("item.displaced", { name: this.actor.items.get(id)?.name, kind: t(`item.kinds.${item.system.kind}`).toLowerCase() }));
		}
	}

	/**
	 * Say whether the situation a piece of armour counts in, or doesn't, holds right now.
	 * @this {BastionlandActorSheet}
	 */
	static #onToggleHolds(_event, target) {
		const item = this.#itemFrom(target);
		return item?.update({ "system.holds": !item.system.holds });
	}

	/**
	 * Use one of something counted, or add one back.
	 * @this {BastionlandActorSheet}
	 */
	static #onAdjustCount(_event, target) {
		const item = this.#itemFrom(target);
		if (!item || !isCounted(item.system)) return;
		return item.update({ "system.quantity.value": countAfter(item.system.quantity, Number(target.dataset.by) || 0) });
	}

	/**
	 * One of ITEM_ROW_ACTIONS, as its button names it.
	 * @this {BastionlandActorSheet}
	 */
	static #onItemAction(_event, target) {
		const action = ITEM_ROW_ACTIONS.find(({ key }) => key === target.dataset.itemAction);
		return action?.run(this.actor, this.#itemFrom(target));
	}

	/** @this {BastionlandActorSheet} */
	static #onDropLastingDie(_event, target) {
		return dropLastingDie(this.actor, Number(target.dataset.index));
	}

	/** @this {BastionlandActorSheet} */
	static #onClearMoraleBreak() {
		return clearMoraleBreak(this.actor);
	}

	/** @this {BastionlandActorSheet} */
	static #onEndStance(_event, target) {
		return toggleStance(this.actor, this.actor.items.get(target.dataset.item));
	}
}
