/**
 * The buttons on the card of Between the Seasons or Between the Ages
 * (rules/between-events.js), which carry out what an entry leaves behind. The
 * roll itself takes nothing off anybody: each waits for a press, once the
 * entry has been talked over, by whoever plays the Knight or by the Referee.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { findByRoll, loadArtIndex, seerEntry, sparkTablesOf } from "../book-art/art-index.js";
import { pickHex } from "../canvas/hex-pick.js";
import { postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { ARMOUR_KINDS } from "../config.js";
import { rollLabel } from "../rules/book-art.js";
import {
	AGED_FROM_FLAG,
	BEAST_SCAR_DIE,
	betweenActs,
	canStayMature,
	cruelVigour,
	goodVirtue,
	harrowedGuard,
	tourneyGuard
} from "../rules/between-events.js";
import { changeGlory } from "../rules/glory.js";
import { isSteed, propertyGear, propertyItems } from "../rules/property.js";
import { BOOK_LANDMARK_TYPES, featureAt, holdingName } from "../rules/realm.js";
import { allHexes } from "../rules/realm-geometry.js";
import { placeFeature } from "../rules/realm-edits.js";
import { SPARK_PAGES, sparkPrompt } from "../rules/spark-tables.js";
import { VIRTUES } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { getCalendar } from "./calendar.js";
import { adjustGlory, gloryLines } from "./glory.js";
import { hexLabel } from "./hex-names.js";
import { causedBy } from "./ledger.js";
import { knightIndex } from "./knight-index.js";
import { knightOwner, makeCompanions } from "./property.js";
import { editRealmByHand, getRealm, sceneGeometry } from "./realm.js";
import { rollLabelledSave } from "./saves.js";
import { rollScar } from "./scars.js";
import { steedOf, takeSteed } from "./steeds.js";
import { rollAging } from "./time.js";
import { companyRealm } from "./wilderness.js";

const CAUSE = () => causedBy("betweenEvents");
const words = (key, data) => t(`blogTables.between.${key}`, data);

/** Each act's icon. */
const ACT_ICONS = Object.freeze({
	gift: "fa-solid fa-hand-holding",
	stolen: "fa-solid fa-mask",
	steedDies: "fa-solid fa-horse",
	ailment: "fa-solid fa-dice",
	bard: "fa-solid fa-dice-d20",
	save: "fa-solid fa-dice-d20",
	beastScar: "fa-solid fa-bone-break",
	newLandmark: "fa-solid fa-map-location-dot",
	place: "fa-solid fa-map-location-dot",
	randomSeer: "fa-solid fa-dice",
	randomHolding: "fa-solid fa-dice",
	radiantArmour: "fa-solid fa-shield-halved",
	visitorsSteed: "fa-solid fa-horse",
	knightType: "fa-solid fa-dice",
	cruelTime: "fa-solid fa-hourglass-end",
	goodTime: "fa-solid fa-hourglass-start",
	tourneys: "fa-solid fa-trophy",
	harrowed: "fa-solid fa-dice"
});

/** What a press is told by: "betweenAges.24.1" is the second act of that table's 24. */
const actRef = (table, d66, index) => `${table}.${d66}.${index}`;

/** @returns {object|null} The act a button's reference names. */
function actOf(ref) {
	const [table, d66, index] = String(ref ?? "").split(".");
	return betweenActs(table, d66)[Number(index)] ?? null;
}

/**
 * The buttons an entry's card gives one Knight.
 * @param {Actor} actor
 * @param {string} table
 * @param {number} d66
 * @returns {{data: string, act: string, actor: string, icon: string, label: string}[]}
 */
export function betweenButtons(actor, table, d66) {
	return betweenActs(table, d66).map((act, index) => ({
		data: act.referee ? "between-referee" : "between-act",
		act: actRef(table, d66, index),
		actor: actor.uuid,
		icon: ACT_ICONS[act.key],
		label: words(`acts.${act.gift ?? (act.key === "save" ? act.virtue : act.key)}`)
	}));
}

/** Tell the table what a press came to, on a card of the Knight's own. */
const tell = (actor, icon, text, rolls = []) => postCard(actor, "note", { icon, text }, { rolls });

/** Give them something, which a Remedy too many isn't. */
async function give(actor, item, name) {
	const made = await actor.createEmbeddedDocuments("Item", [{ type: item.type, name, system: { ...structuredClone(item.system), ...(item.type === "gear" ? {} : { equipped: true }) } }], CAUSE());
	if (!made?.length) return null;
	return tell(actor, ACT_ICONS.gift, words("done.given", { item: name }));
}

/** @returns {Promise<{scene: Scene, realm: object}|null>} The Realm the Company is in, or null with a word to the Referee. */
function realmNow() {
	const scene = companyRealm();
	if (!scene) {
		warn("blogTables.between.noRealm");
		return null;
	}
	return { scene, realm: getRealm(scene).realm };
}

/** Pick one of several at random, on a die the table can see. */
async function drawOne(list) {
	const roll = await new Roll(`1d${list.length}`).evaluate();
	return { roll, picked: list[roll.total - 1] };
}

/** Each kind of act, given the Knight and what the entry says. Each returns something truthy once it's done. */
const ACTS = {
	gift: (actor, { gift, item }) => give(actor, item, words(`items.${gift}`)),

	async stolen(actor) {
		const things = [...actor.items].filter((item) => ["weapon", "armour"].includes(item.type));
		if (!things.length) {
			warn("blogTables.between.nothingToSteal", { name: actor.name });
			return null;
		}
		const taken = await chooseOne(things.map((item) => ({ name: item.name, item })), {
			title: words("acts.stolen"),
			icon: ACT_ICONS.stolen,
			message: words("ask.stolen", { name: actor.name }),
			unchosen: true
		});
		if (!taken) return null;
		await taken.item.delete(CAUSE());
		return tell(actor, ACT_ICONS.stolen, words("done.stolen", { item: taken.name }));
	},

	async steedDies(actor) {
		const steed = steedOf(actor);
		if (!steed || steed.system.slain) {
			warn("blogTables.between.noSteed", { name: actor.name });
			return null;
		}
		await steed.update({ "system.slain": true });
		return tell(actor, ACT_ICONS.steedDies, words("done.steedDied", { steed: steed.name }));
	},

	/** The Ailment Spark Table is among the book's own, so its words come from the Referee's import. */
	async ailment(actor) {
		const index = await loadArtIndex();
		const table = SPARK_PAGES.flatMap(({ key }) => sparkTablesOf(index, key)?.tables ?? []).find(({ name }) => /^ailment$/i.test(name));
		if (!table) {
			warn("blogTables.between.noAilments");
			return null;
		}
		const rolls = await Promise.all(table.columns.map(() => new Roll("1d12").evaluate()));
		const spark = sparkPrompt(table, rolls.map(({ total }) => total));
		return tell(actor, ACT_ICONS.ailment, words("done.ailment", { ailment: spark.map(({ entry }) => entry).join(" ") }), rolls);
	},

	async bard(actor) {
		const gained = ({ passed }) => (actor.system.gainsGlory ? gloryLines(changeGlory(actor.system.glory, passed ? 1 : -1)).join(" ") : t("glory.squire"));
		const save = await rollLabelledSave(actor, "spi", {
			label: words("saves.bard.label"),
			outcome: (result) => `${words(`saves.bard.${result.passed ? "passed" : "failed"}`)} ${gained(result)}`
		});
		await adjustGlory(actor, save.passed ? 1 : -1);
		return save;
	},

	save: (actor, { save, virtue }) => rollLabelledSave(actor, virtue, {
		label: words(`saves.${save}.label`),
		outcome: ({ passed }) => words(`saves.${save}.${passed ? "passed" : "failed"}`)
	}),

	beastScar: (actor) => rollScar(actor, { faces: BEAST_SCAR_DIE, known: true }),

	async newLandmark(actor) {
		const here = realmNow();
		if (!here) return null;
		const free = allHexes(sceneGeometry(here.scene)).filter((hex) => Object.values(featureAt(here.realm, hex)).every((feature) => !feature));
		if (!free.length) {
			warn("blogTables.between.noFreeHex");
			return null;
		}
		const kind = await drawOne(BOOK_LANDMARK_TYPES);
		const spot = await drawOne(free);
		return placeLandmark(actor, here.scene, spot.picked, kind.picked, [kind.roll, spot.roll]);
	},

	async place(actor, { types }) {
		const here = realmNow();
		if (!here) return null;
		const kinds = types.map((type) => ({ type, name: t(`realm.landmarks.${type}`) }));
		const kind = kinds.length === 1 ? kinds[0] : await chooseOne(kinds, { title: words("acts.place"), icon: ACT_ICONS.place, message: words("ask.place"), full: true });
		if (!kind) return null;
		if (canvas?.scene?.id !== here.scene.id) {
			warn("blogTables.between.viewRealm", { realm: here.scene.name });
			return null;
		}
		const hex = await pickHex(here.scene, { message: words("ask.where", { landmark: kind.name }), label: () => kind.name });
		return hex ? placeLandmark(actor, here.scene, hex, kind.type) : null;
	},

	async randomSeer() {
		const here = realmNow();
		if (!here) return null;
		const index = await knightIndex();
		return tellReferee(here.realm.landmarks.filter(({ type, seer }) => type === "sanctum" && seer), "Seer", (sanctum) => words("done.seer", {
			seer: seerEntry(index, sanctum.seer).name,
			hex: hexLabel(sanctum.hex, here.scene)
		}));
	},

	async randomHolding() {
		const here = realmNow();
		if (!here) return null;
		return tellReferee(here.realm.holdings, "Holding", (holding) => words("done.holding", { holding: holdingName(holding, t), hex: hexLabel(holding.hex, here.scene) }));
	},

	async radiantArmour(actor) {
		const kind = await chooseOne(ARMOUR_KINDS.map((each) => ({ kind: each, name: t(`item.kinds.${each}`) })), {
			title: words("acts.radiantArmour"),
			icon: ACT_ICONS.radiantArmour,
			message: words("ask.armour"),
			full: true
		});
		if (!kind) return null;
		const system = { kind: kind.kind, armour: 1, ...(kind.kind === "shield" ? { damage: "d4" } : {}) };
		return give(actor, { type: "armour", system }, words("items.radiant", { piece: kind.name }));
	},

	/** A random Knight of the book who rides one. Without an import there's no page to read it from, so one is picked by hand. */
	async visitorsSteed(actor) {
		const index = await knightIndex();
		const riders = (index?.knights ?? []).filter((knight) => propertyItems(knight.property).companions.some(({ name }) => isSteed(name)));
		const riding = steedOf(actor);
		const onFoot = !riding || riding.system.slain;
		if (!riders.length) {
			if (onFoot) return takeSteed(actor);
			warn("blogTables.between.noVisitors");
			return null;
		}
		const { roll, picked } = await drawOne(riders);
		const { made, steed } = await makeCompanions(propertyGear(picked.property), knightOwner(actor), { steedOnly: true });
		if (!made.length) return null;
		// Somebody already mounted keeps the one they ride, and leads this one beside them.
		if (onFoot && steed) await actor.update({ "system.steed": steed }, CAUSE());
		return tell(actor, ACT_ICONS.visitorsSteed, words(onFoot ? "done.steed" : "done.steedLed", { knight: picked.name, steed: made[0].name }), [roll]);
	},

	async knightType(actor) {
		const index = await knightIndex();
		const rolls = [await new Roll("1d6").evaluate(), await new Roll("1d12").evaluate()];
		const roll = rollLabel(rolls[0].total, rolls[1].total);
		const knight = findByRoll(index?.knights, roll)?.name ?? t("chooser.unnamed", { roll });
		return tell(actor, ACT_ICONS.knightType, words("done.knightType", { roll, knight }), rolls);
	},

	async cruelTime(actor) {
		if (actor.system.age === "mature") return rollAging(actor, "old");
		if (actor.system.age !== "old") return tell(actor, ACT_ICONS.cruelTime, words("done.tooYoung", { name: actor.name }));
		const roll = await new Roll("1d6").evaluate();
		const from = actor.system.virtues.vig.value;
		const to = cruelVigour(from, roll.total);
		await actor.update({ "system.virtues.vig.value": to }, CAUSE());
		return tell(actor, ACT_ICONS.cruelTime, words("done.score", { score: t("virtues.vig.abbr"), from, to }), [roll]);
	},

	/** Old since this Age turned, they are Mature again as they were; growing Mature, one Virtue rises instead. */
	async goodTime(actor) {
		const agedFrom = actor.getFlag(SYSTEM_ID, AGED_FROM_FLAG);
		if (canStayMature(agedFrom, actor.system, getCalendar())) {
			const scores = Object.fromEntries(VIRTUES.map((key) => [`system.virtues.${key}`, agedFrom.virtues[key]]));
			await actor.update({ "system.age": "mature", ...scores }, CAUSE());
			return tell(actor, ACT_ICONS.goodTime, words("done.stayedMature", { name: actor.name }));
		}
		if (actor.system.age === "old") {
			warn("blogTables.between.notJustOld", { name: actor.name });
			return null;
		}
		const chosen = await chooseOne(VIRTUES.map((key) => ({ key, name: t(`virtues.${key}.label`), detail: String(actor.system.virtues[key].max) })), {
			title: words("acts.goodTime"),
			icon: ACT_ICONS.goodTime,
			message: words("ask.virtue"),
			full: true
		});
		if (!chosen) return null;
		const roll = await new Roll("1d6").evaluate();
		const before = actor.system.virtues[chosen.key];
		const after = goodVirtue(before, roll.total);
		await actor.update({ [`system.virtues.${chosen.key}.max`]: after.max, [`system.virtues.${chosen.key}.value`]: after.value }, CAUSE());
		return tell(actor, ACT_ICONS.goodTime, words("done.maxScore", { score: t(`virtues.${chosen.key}.abbr`), from: before.max, to: after.max }), [roll]);
	},

	tourneys: (actor) => changeMaxGuard(actor, ACT_ICONS.tourneys, tourneyGuard),
	harrowed: (actor) => changeMaxGuard(actor, ACT_ICONS.harrowed, harrowedGuard)
};

/** Roll a d6 on their max GD, and tell what it came to. */
async function changeMaxGuard(actor, icon, changed) {
	const roll = await new Roll("1d6").evaluate();
	const { max: from, value } = actor.system.guard;
	const to = changed(from, roll.total);
	await actor.update({ "system.guard.max": to, ...(value > to ? { "system.guard.value": to } : {}) }, CAUSE());
	return tell(actor, icon, words("done.maxScore", { score: t("guard.abbr"), from, to }), [roll]);
}

/** Place a Landmark they know of, so the players see it too, unless something stands there already. */
async function placeLandmark(actor, scene, hex, type, rolls = []) {
	if (Object.values(featureAt(getRealm(scene).realm, hex)).some(Boolean)) {
		warn("blogTables.between.hexTaken");
		return null;
	}
	await editRealmByHand(scene, (realm, g, byHand) => placeFeature(realm, g, hex, { kind: "landmark", type, name: "", revealed: true }, byHand));
	return tell(actor, ACT_ICONS.place, words("done.landmark", { landmark: t(`realm.landmarks.${type}`), hex: hexLabel(hex, scene) }), rolls);
}

/** Draw one of the Realm's for the Referee's eyes, since the Company may not have found it yet. */
async function tellReferee(list, kind, said) {
	if (!list.length) {
		warn(`blogTables.between.no${kind}`);
		return null;
	}
	const { roll, picked } = await drawOne(list);
	return postCard(null, "note", { icon: ACT_ICONS[`random${kind}`], text: said(picked) }, { rolls: [roll], mode: "gm" });
}

/** The buttons whoever plays the Knight presses, and the Referee's own. */
const ACT_SELECTOR = "[data-between-act]";
const REFEREE_SELECTOR = "[data-between-referee]";

/**
 * Carry out what a button says of its Knight.
 * @param {HTMLElement} button
 * @returns {Promise<unknown>} Falsy while it's still to do.
 */
export async function runBetweenAct(button) {
	const act = actOf(button.dataset.betweenAct ?? button.dataset.betweenReferee);
	const actor = fromUuidSync(button.dataset.actActor);
	if (!act || !actor) return null;
	return ACTS[act.key](actor, act);
}

/** Wire the card's buttons. Called during init. */
export function registerBetweenEvents() {
	registerCardButtons({
		selector: ACT_SELECTOR,
		once: true,
		mayPress: (_message, user, button) => Boolean(fromUuidSync(button?.dataset.actActor)?.testUserPermission(user, "OWNER")),
		handler: runBetweenAct
	});
	registerCardButtons({ selector: REFEREE_SELECTOR, once: true, gmOnly: true, handler: runBetweenAct });
}
