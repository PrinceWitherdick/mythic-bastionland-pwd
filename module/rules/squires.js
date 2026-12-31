/**
 * Squires (Knighthood, p7). In a small Company each Knight may have a Squire,
 * an apprentice who isn't a Knight yet and so has no Glory and no Feats.
 * Pure, so the rolls and what they make can be tested without Foundry.
 */
import { DERIVED_CONDITIONS, MARKED_CONDITIONS } from "../config.js";
import { SYSTEM_PATH } from "../system-id.js";
import { knightChoice, portraitUpdate } from "./creation.js";
import { isNpcKnight } from "./knight-types.js";
import { SCORES, VIRTUES, clampVirtue, track, virtueTracks } from "./virtues.js";

/** A new Squire's portrait: somebody on one knee, waiting to be made a Knight. */
export const SQUIRE_IMAGE = `${SYSTEM_PATH}/assets/icons/squire.svg`;

/** The most Knights a Company can have and still keep a Squire for each. */
const SQUIRE_COMPANY_LIMIT = 2;

/** The flag on an NPC made from a Knight's or Squire's gear, or taken on as their follower: the id of whoever they follow. */
export const COMPANION_FLAG = "companionOf";

/** Each Virtue is rolled on 2d6, and a Squire has 1GD. */
export const SQUIRE_VIRTUE_ROLL = "2d6";
export const SQUIRE_GUARD = 1;

/** They ride a pony. */
const SQUIRE_PONY = Object.freeze({ vig: 7, cla: 7, spi: 2, guard: 2 });

/** Every Squire carries a dagger, as every Knight does. */
const SQUIRE_DAGGER = Object.freeze({ key: "dagger", type: "weapon", system: Object.freeze({ damage: "d6" }) });

/**
 * A d6 for their extra equipment, in table order. Names live under
 * `bastionland.squire.equipment`. The shortbow is purely ranged, as bows are.
 * p7 prints the hatchet and javelins as plain d6, but the weapon list (p12)
 * makes both hefty, so they are here too. The javelins are counted, three of
 * them, as a Knight's "3 javelins" are. The cudgel, shortbow and shield are
 * wooden, so a Strong Gambit can break them (p10); set here rather than read
 * off the name, which is translated.
 */
export const SQUIRE_EQUIPMENT = Object.freeze([
	Object.freeze({ key: "cudgel", type: "weapon", system: Object.freeze({ damage: "d8", hefty: true, wooden: true }) }),
	Object.freeze({ key: "axe", type: "weapon", system: Object.freeze({ damage: "d8", hefty: true }) }),
	Object.freeze({ key: "hatchet", type: "weapon", system: Object.freeze({ damage: "d6", hefty: true }) }),
	Object.freeze({ key: "shortbow", type: "weapon", system: Object.freeze({ damage: "d6", long: true, ranged: true, wooden: true }) }),
	Object.freeze({ key: "shield", type: "armour", system: Object.freeze({ kind: "shield", armour: 1, damage: "d4", wooden: true }) }),
	Object.freeze({ key: "javelins", type: "weapon", system: Object.freeze({ damage: "d6", hefty: true, quantity: Object.freeze({ value: 3, max: 3 }) }) })
]);

/**
 * The pages a Squire's sheet shows: their own, then whatever of the Knight's
 * still suits them. Taken from the pages the reader is shown rather than a list
 * of its own, so a page that comes and goes with the reader, such as Settings,
 * still does, and a page added to the rail is a Squire's unless it says
 * otherwise with `squire: false`.
 * @param {{id: string, squire?: boolean}[]} tabs The Knight sheet's pages, as this reader sees them.
 * @param {{id: string}} squirePage  The Squire's own page, which leads.
 * @returns {{id: string}[]}
 */
export const squireTabs = (tabs, squirePage) => [squirePage, ...tabs].filter((tab) => tab.squire !== false);

/** On being Knighted, each Virtue rises by this. */
export const KNIGHTING_GAIN_ROLL = "1d6";

/**
 * How many Knights the Company has: one for each player with a Knight. A
 * fallen Knight left in the Actors directory and the heir who follows them
 * share a player, so they count once, and Squires don't count at all.
 * @param {{isSquire: boolean, players: string[]}[]} knights Every Knight in the
 *   world, with the ids of the players who own them (never the GM's).
 * @returns {number}
 */
export const companySize = (knights) => new Set(knights.filter((knight) => !knight.isSquire).flatMap((knight) => knight.players)).size;

/**
 * @param {number} knights Knights in the Company, not counting Squires.
 * @returns {boolean} Whether the Company is small enough for Squires.
 */
export const mayTakeSquires = (knights) => knights <= SQUIRE_COMPANY_LIMIT;

/**
 * Whether the Company's size keeps a Knight from taking a Squire. The Referee's
 * own Knights aren't of the Company, so its size doesn't hold them.
 * @param {{type: string}} knight
 * @param {number} knights Knights in the Company, not counting Squires.
 * @returns {boolean}
 */
export const companyBarsSquire = (knight, knights) => !isNpcKnight(knight) && !mayTakeSquires(knights);

/**
 * Whether somebody a Knight's sheet names as their Squire still is one: not
 * Knighted since, not serving another Knight, and, unless the dead count too,
 * not Slain. A link only one side could write, such as a player Knighting a
 * Squire whose old Knight they don't own, is left behind; this reads past it.
 * @param {{isSquire?: boolean, slain?: boolean, serves?: string}|null|undefined} squire An actor's system data, or
 *   one actor as rules/fallen.js reads them.
 * @param {string} knightUuid The Knight whose Squire they're named.
 * @param {object} [options]
 * @param {boolean} [options.living=true] Whether a Slain Squire is left out.
 * @returns {boolean}
 */
export function stillServes(squire, knightUuid, { living = true } = {}) {
	if (!squire?.isSquire || (living && squire.slain)) return false;
	return !squire.serves || squire.serves === knightUuid;
}

/**
 * Whether a Squire serves a Knight, by either one's sheet, since a player may
 * have been able to write only their own.
 * @param {{uuid: string, system: object}} squire
 * @param {{uuid: string, system: object}} knight
 * @returns {boolean}
 */
export const servesKnight = (squire, knight) => !knight.system.isSquire && stillServes(squire.system, knight.uuid)
	&& (squire.system.serves === knight.uuid || knight.system.squire === squire.uuid);

/**
 * @template {{uuid: string, system: object}} T
 * @param {T} actor
 * @param {T[]} others
 * @returns {T|null} The Knight among them this actor serves as Squire.
 */
const knightServed = (actor, others) => others.find((knight) => servesKnight(actor, knight)) ?? null;

/**
 * The order a Gallop or a Morning is told in: each Knight as they came, with
 * the Squires who serve them beneath. A Squire whose Knight isn't among them
 * stands alone.
 * @template {{actor: Actor}} T
 * @param {T[]} riders
 * @returns {{rider: T, squires: T[]}[]}
 */
export function squiresUnderKnights(riders) {
	const actors = riders.map(({ actor }) => actor);
	const served = new Map(actors.map((actor) => [actor, knightServed(actor, actors)]));
	return riders.filter(({ actor }) => !served.get(actor)).map((rider) => ({
		rider,
		squires: riders.filter((other) => served.get(other.actor) === rider.actor)
	}));
}

/**
 * @param {number} before Knights in the Company before a change.
 * @param {number} after  Knights in the Company after it.
 * @returns {boolean} Whether the change took the Company past the size that may keep Squires.
 */
export const outgrewSquires = (before, after) => mayTakeSquires(before) && !mayTakeSquires(after);

/**
 * @param {number} d6
 * @returns {object|null} The extra equipment rolled, from SQUIRE_EQUIPMENT.
 */
export const squireEquipment = (d6) => SQUIRE_EQUIPMENT[d6 - 1] ?? null;

/**
 * Item data a new Squire carries: the dagger and their extra equipment.
 * @param {number} d6 The equipment roll.
 * @param {Record<string, string>} names By key, for the dagger and each piece of equipment.
 * @returns {object[]}
 */
export function squireItems(d6, names) {
	return [SQUIRE_DAGGER, squireEquipment(d6)].filter(Boolean).map(({ key, type, system }) => ({
		type,
		name: names[key],
		// A deep copy: Foundry cleans item data in place, and the javelins' quantity is frozen.
		system: { ...structuredClone(system), equipped: true }
	}));
}

/**
 * The actor data for a Squire's rolled scores, current and maximum alike.
 * @param {Record<string, number>} virtues
 * @returns {object}
 */
export function squireSystem(virtues) {
	return {
		isSquire: true,
		virtues: Object.fromEntries(VIRTUES.map((key) => [key, track(clampVirtue(virtues[key]))])),
		guard: track(SQUIRE_GUARD),
		glory: 0
	};
}

/**
 * The pony a Squire rides, as NPC system data.
 * @returns {object}
 */
export function ponySystem() {
	return {
		virtues: virtueTracks(SQUIRE_PONY),
		guard: track(SQUIRE_PONY.guard)
	};
}

/**
 * What a glance at somebody tells, as a Knight's page shows their Squire and
 * the steed that Squire rides: each score as it stands and its
 * full; their Armour; and the conditions on them, in the
 * order their own sheet lists them.
 * @param {object|null|undefined} system A Knight's, Squire's or NPC's system data.
 * @returns {{scores: {key: string, value: number, max: number}[], armour: number, conditions: string[]}}
 */
export function glance(system) {
	const scores = SCORES.map((key) => {
		const { value = 0, max = 0 } = (key === "guard" ? system?.guard : system?.virtues?.[key]) ?? {};
		return { key, value, max };
	});
	return {
		scores,
		armour: system?.armour ?? 0,
		conditions: [...MARKED_CONDITIONS, ...DERIVED_CONDITIONS].filter((key) => system?.conditions?.[key])
	};
}

/** Where an actor keeps what a glance shows: the conditions that follow from a Virtue come of the Virtues. */
const GLANCED = Object.freeze(["virtues", "guard", "armour", "steed", ...MARKED_CONDITIONS]);

/**
 * @param {object} changes From `updateActor`.
 * @returns {boolean} Whether it changed what a glance at them shows, or which steed they ride.
 */
export const changesGlance = (changes) => GLANCED.some((key) => key in (changes?.system ?? {}));

/**
 * @param {object} changes From `updateActor`.
 * @returns {boolean} Whether it changed what's shown wherever somebody is only named: their name, their picture,
 *   and who may open or change them.
 */
export const changesNaming = (changes) => ["name", "img", "ownership"].some((key) => key in changes);

/** Where a Knight's own arms are kept: the painting, and the shape of the shield it's on. */
export const ARMS_PATHS = Object.freeze(["system.heraldry", "system.heraldryShape"]);

/**
 * The arms someone's shield shows. Their own, once painted; till then a Squire
 * shows the arms of the Knight they serve, as a retainer wore their lord's
 * livery, and follows them as that Knight repaints. A Knighted Squire shows
 * only their own, so one who never painted any goes blank, as their kneeling
 * portrait does.
 * @param {{isSquire?: boolean, heraldry?: string, heraldryShape?: string}|null|undefined} system Their system data.
 * @param {{heraldry?: string, heraldryShape?: string}|null|undefined} master The system data of the Knight they serve, if any.
 * @returns {{src: string, shape: string, inherited: boolean}} The painting, or "" for none, the shape of the shield
 *   it's on (rules/shield-shapes.js), and whether they're the Knight's.
 */
export function armsBorne(system, master) {
	const own = system?.heraldry || "";
	if (own || !system?.isSquire || !master?.heraldry) return { src: own, shape: system?.heraldryShape || "", inherited: false };
	return { src: master.heraldry, shape: master.heraldryShape || "", inherited: true };
}

/**
 * Kneeling doesn't suit a Knight, so a Squire Knighted while still wearing
 * their Squire's portrait goes back to Foundry's blank one until their player
 * picks another. A portrait or Token picture chosen since is kept.
 * @param {{img: string, prototypeToken: {texture: {src: string}}}} squire
 * @param {string} blank Foundry's default portrait.
 * @returns {object} Update data, empty when there's nothing to change.
 */
export function knightedLooks(squire, blank) {
	const update = {};
	if (squire.img === SQUIRE_IMAGE) update.img = blank;
	if (squire.prototypeToken?.texture?.src === SQUIRE_IMAGE) update["prototypeToken.texture.src"] = blank;
	return update;
}

/**
 * A Squire's Virtues once Knighted: each rises by its d6, current and maximum
 * alike, and never past 19.
 * @param {Record<string, {value: number, max: number}>} virtues
 * @param {Record<string, number>} gains The d6 rolled for each Virtue.
 * @returns {Record<string, {value: number, max: number}>}
 */
export function knightedVirtues(virtues, gains) {
	return Object.fromEntries(VIRTUES.map((key) => {
		const gain = Math.max(0, Math.trunc(gains[key]) || 0);
		return [key, { value: clampVirtue(virtues[key].value + gain), max: clampVirtue(virtues[key].max + gain) }];
	}));
}

/**
 * The flag on a Squire just Knighted who is still to choose which Knight they
 * became. While it stands, the chooser adds that Knight to them rather than
 * making them over.
 */
export const CHOOSING_FLAG = "choosingKnight";

/**
 * @param {string} name
 * @param {string} template A name with one blank in it, such as "Squire to {knight}".
 * @param {string} blank    The blank, as the template writes it.
 * @returns {string|null} What fills the blank in the name, or null where the name isn't the template's. The space
 *   beside the blank is the template's too: "Squire Tobias" is no "Squire to {knight}".
 */
function filledBlank(name, template, blank) {
	const [before, after = ""] = String(template ?? "").trim().split(blank);
	const given = String(name ?? "").trim();
	const plain = given.toLowerCase();
	if ((!before && !after) || given.length <= before.length + after.length) return null;
	if (!plain.startsWith(before.toLowerCase()) || !plain.endsWith(after.toLowerCase())) return null;
	return given.slice(before.length, given.length - after.length).trim() || null;
}

/**
 * @param {string} name
 * @param {string} template The name a Squire is given, as "Squire to {knight}".
 * @returns {boolean} Whether the name is still the one they were given as a Squire.
 */
export const isSquireName = (name, template) => filledBlank(name, template, "{knight}") !== null;

/**
 * The Knight a Squire's name says they serve, where that name is still the one
 * they were given as "Squire to {knight}".
 * @param {string} name
 * @param {string} template The name a Squire was given, as "Squire to {knight}".
 * @returns {string} The Knight's name as the Squire's has it, or "" for a Squire with a name of their own.
 */
export const knightInSquireName = (name, template) => filledBlank(name, template, "{knight}") ?? "";

/**
 * Whether a steed's name says only that it's somebody's pony, whoever that is
 * and whoever said it.
 * @param {string} name
 * @param {string} template The name a pony is given, as "{name}’s Pony".
 * @returns {boolean}
 */
export const isPonyName = (name, template) => filledBlank(name, template, "{name}") !== null;

/** The flag on a Squire's pony that keeps the name the system last gave it, so a name somebody gave it is told apart. */
export const PONY_NAME_FLAG = "ponyName";

/**
 * Whether a Squire's pony still goes by a name the system gave it, which says
 * only whose it is, and whose it was when given: the Squire may have been named
 * since. A pony somebody called "Old Tom’s Pony" has a name of its own. One
 * from before the name given was kept is known by its Squire's name now, or by
 * the "Squire to Eve" every Squire was then made as.
 * @param {string} name The pony's name.
 * @param {string|undefined} given The name the system gave it, as its flag keeps it.
 * @param {string[]} riders What its Squire is called now, by name and as their Knight's Squire.
 * @param {{pony: string, squire: string}} templates The names given, as "{name}’s Pony" and "Squire to {knight}".
 * @returns {boolean}
 */
export function isPonyUnnamed(name, given, riders, { pony, squire }) {
	if (given) return name === given;
	const whose = filledBlank(name, pony, "{name}");
	return whose !== null && (riders.includes(whose) || isSquireName(whose, squire));
}

/**
 * A Knighted Squire becoming the Knight chosen for them (p7: "Roll or choose a
 * Knight"). They're named that Knight, and the Seer on the Knight's page is the
 * one who knighted them. The Knight's portrait, with any frame, and Token
 * picture are taken only where theirs are still a stand-in. Their Virtues, GD, Age and Glory stay.
 * @param {{img: string, tokenImg: string}} squire Their portrait and Token picture.
 * @param {object|null} knight A Knight from the art index; none before Import PDF, which names nothing.
 * @param {object|null} seer    Their Seer from the art index.
 * @param {string} blank        Foundry's default portrait.
 * @returns {object} An Actor update.
 */
export function knightedChoice({ img, tokenImg }, knight, seer, blank) {
	if (!knight) return {};
	const update = knightChoice(knight, seer);
	const standIn = (src) => !src || src === blank || src === SQUIRE_IMAGE;
	if (knight.path && standIn(img)) Object.assign(update, portraitUpdate(knight));
	if (knight.token && standIn(tokenImg)) update["prototypeToken.texture.src"] = knight.token;
	return update;
}

/**
 * The items a Knighted Squire gains from the Knight they became: all of that
 * Knight's, less any piece of the kit every Knight carries (p7) that they
 * carry already, such as the dagger every Squire has.
 * @param {{type: string, name: string}[]} items The Knight's items, from knightItems.
 * @param {{type: string, name: string}[]} carried What the Squire carries.
 * @param {string[]} kitNames The kit's names.
 * @returns {{type: string, name: string}[]}
 */
export function itemsGained(items, carried, kitNames) {
	const key = (item) => `${item.type}:${String(item.name ?? "").trim().toLowerCase()}`;
	const kit = new Set(kitNames.map((name) => String(name).trim().toLowerCase()));
	const have = new Set(carried.map(key));
	return items.filter((item) => !(kit.has(String(item.name ?? "").trim().toLowerCase()) && have.has(key(item))));
}
