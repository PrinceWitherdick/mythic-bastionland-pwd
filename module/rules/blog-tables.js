/**
 * Long tables from the blog of the game's author (bastionland.com, 2025), each
 * off until a world asks for it, and none of them the book's:
 *
 *   Between the Seasons   a d66 event for each Knight as a Season turns
 *   Between the Ages      a d66 event for each Knight as an Age turns
 *   How Did they Die?     a d66 for somebody who died of old age
 *   d72 Squires           a d6 and a d12 for something more about a new Squire
 *
 * Their entries are his own words, used at the Referee's wish, and live in the
 * language file under `bastionland.blogTables`. Here is only how each is
 * read, and what a few of a Squire's entries put on their sheet. Pure, so it
 * can be tested without Foundry.
 */

/** The d66 tables, by the key their words are kept under. */
export const D66_TABLES = Object.freeze(["betweenSeasons", "betweenAges", "howTheyDied"]);

/** Every result a d66 gives, in order: 11 to 16, 21 to 26, and so on to 66. */
export const D66_RESULTS = Object.freeze([1, 2, 3, 4, 5, 6].flatMap((tens) => [1, 2, 3, 4, 5, 6].map((ones) => tens * 10 + ones)));

/**
 * @param {number} tens The first d6.
 * @param {number} ones The second.
 * @returns {number} The d66 they read as, the first die the tens.
 */
export function d66(tens, ones) {
	for (const die of [tens, ones]) if (!Number.isInteger(die) || die < 1 || die > 6) throw new RangeError(`${die} isn't a d6 roll`);
	return tens * 10 + ones;
}

/** How many kinds of thing a Squire's d6 chooses between, and how many of each its d12 does. */
export const SQUIRE_DETAIL_SETS = 6;
export const SQUIRE_DETAIL_ENTRIES = 12;

const armour = (kind) => Object.freeze({ type: "armour", system: Object.freeze({ kind, armour: 1 }) });
const beast = (key, stats, attack) => Object.freeze({ key, stats: Object.freeze(stats), attack });
const remedy = (virtue) => Object.freeze({ type: "gear", system: Object.freeze({ remedy: virtue }) });

/**
 * What some of a Squire's entries put on their sheet beside the words, by
 * set and entry: a thing carried, a Virtue raised to a mark, a Feat they can
 * perform though a Squire, a pony that tramples, a hardship that never touches
 * them, a beast or some of their kin beside them, or a Scar. The rest are only told.
 */
const SQUIRE_GIVES = Object.freeze({
	1: Object.freeze({
		1: Object.freeze({ item: armour("helm") }),
		4: Object.freeze({ item: armour("shield") }),
		6: Object.freeze({ item: armour("coat") }),
		7: Object.freeze({ item: Object.freeze({ type: "weapon", system: Object.freeze({ damage: "2d8", slow: true, ranged: true }) }) }),
		8: Object.freeze({ item: armour("coat") }),
		10: Object.freeze({ item: remedy("vig") }),
		11: Object.freeze({ item: remedy("cla") }),
		12: Object.freeze({ item: remedy("spi") })
	}),
	3: Object.freeze({
		10: Object.freeze({ spares: "winter" }),
		11: Object.freeze({ spares: "night" })
	}),
	4: Object.freeze({
		1: Object.freeze({ beast: beast("hound", { vig: 5, cla: 7, spi: 6, guard: 4 }, "d6") }),
		3: Object.freeze({ kin: "parent" }),
		5: Object.freeze({ beast: beast("kestrel", { vig: 4, cla: 15, spi: 5, guard: 3 }, "d4") }),
		6: Object.freeze({ ponyTrample: "d6" }),
		7: Object.freeze({ kin: "sibling" })
	}),
	5: Object.freeze({
		2: Object.freeze({ virtue: Object.freeze({ key: "vig", to: 12 }) }),
		3: Object.freeze({ virtue: Object.freeze({ key: "cla", to: 12 }) }),
		4: Object.freeze({ virtue: Object.freeze({ key: "spi", to: 12 }) }),
		5: Object.freeze({ feat: "smite" }),
		6: Object.freeze({ feat: "focus" }),
		7: Object.freeze({ feat: "deny" }),
		12: Object.freeze({ scarDie: 12 })
	})
});

/**
 * @typedef {object} SquireDetail What a new Squire's d6 and d12 come to.
 * @property {number} set   The d6: which kind of thing.
 * @property {number} entry The d12: which of them.
 * @property {{type: string, system: object}|null} item Something they carry for it.
 * @property {{key: string, to: number}|null} virtue A Virtue raised to a mark, never lowered to it.
 * @property {string|null} feat A Feat they can perform though a Squire.
 * @property {string|null} ponyTrample The dice their pony tramples with.
 * @property {string|null} spares The one of HARDSHIPS that never costs them anything.
 * @property {{key: string, stats: object, attack: string}|null} beast A beast of their own, by the entry's numbers.
 * @property {"parent"|"sibling"|null} kin Family who came with them, rolled as a Squire is but carrying no weapon.
 * @property {number|null} scarDie The die for a Scar they have already.
 */

/**
 * Read a new Squire's d6 and d12.
 * @param {number} d6
 * @param {number} d12
 * @returns {SquireDetail}
 */
export function squireDetail(d6, d12) {
	if (!Number.isInteger(d6) || d6 < 1 || d6 > SQUIRE_DETAIL_SETS) throw new RangeError(`${d6} isn't a d6 roll`);
	if (!Number.isInteger(d12) || d12 < 1 || d12 > SQUIRE_DETAIL_ENTRIES) throw new RangeError(`${d12} isn't a d12 roll`);
	const gives = SQUIRE_GIVES[d6]?.[d12] ?? {};
	return {
		set: d6,
		entry: d12,
		item: gives.item ?? null,
		virtue: gives.virtue ?? null,
		feat: gives.feat ?? null,
		ponyTrample: gives.ponyTrample ?? null,
		spares: gives.spares ?? null,
		beast: gives.beast ?? null,
		kin: gives.kin ?? null,
		scarDie: gives.scarDie ?? null
	};
}

/** The actor flag naming the Feat a Squire can perform, where their entry gave one. */
export const SQUIRE_FEAT_FLAG = "squireFeat";

/** The actor flag naming the hardship a Squire's home hardened them to, theirs still once Knighted. */
export const SQUIRE_SPARES_FLAG = "squireSpares";
