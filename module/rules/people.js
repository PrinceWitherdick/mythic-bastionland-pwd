/**
 * Rolling up people and the Holdings they live in from the Spark Tables. The
 * Referee in the examples of play makes a ruler or a stranger by rolling the
 * People tables (p24) in one go and reading the results together (p200,
 * p202), and takes a short break to roll a Holding, a few of its people, and
 * the Myths each of them has heard of (p181). Pure, so it can be tested
 * without Foundry.
 */
import { namedSpark, sparkSetAt } from "./hex-lore.js";
import { GUARD_TYPE } from "./person-arms.js";
import { SPARK_PAGES, sparkPrompt } from "./spark-tables.js";
import { trimmedText } from "./text.js";

/** The Spark Table page a person is rolled from. */
export const PEOPLE_PAGE = SPARK_PAGES[2].key;

/** The Spark Table page a Holding is rolled from. */
export const CIVILISATION_PAGE = SPARK_PAGES[1].key;

/** "A few characters there" (p181): two or three people at a Holding. */
export const HOLDING_PEOPLE = "1d2 + 1";

/**
 * Where the tables that describe the Holding itself stand on the Civilisation
 * page (p23), which prints its nine three to a row: the whole first row, for
 * the place from outside, its grounds and its hall, and the last table of the
 * page, for what the talk is there. As with the wilderness set, no table name
 * from the book ships, so they're found by their place on the page.
 */
const HOLDING_POSITIONS = Object.freeze([0, 1, 2, 8]);

/**
 * The tables to roll in one go for a Holding, from the Civilisation page.
 * @param {{tables: object[]}|null|undefined} page A page of the art index's spark payload.
 * @returns {{index: number, table: object}[]} Empty unless the page was read whole,
 *   since the places above only mean anything there.
 */
export const holdingSparkSet = (page) => sparkSetAt(page, HOLDING_POSITIONS);

/**
 * How many d12s rolling these tables takes: one for each column of each.
 * @param {{columns: string[]}[]} tables
 * @returns {number}
 */
export const sparkDiceCount = (tables) => tables.reduce((sum, table) => sum + table.columns.length, 0);

/**
 * Deal out d12s thrown together to the tables they were thrown for, a die to
 * each column in turn, and read each table's entries.
 * @param {{columns: string[], rows: string[][]}[]} tables
 * @param {number[]} dice At least one for each column of each table, in order.
 * @returns {{table: object, results: {column: string, roll: number, entry: string|null}[], prompt: string}[]}
 */
export function dealSparkDice(tables, dice) {
	let used = 0;
	return tables.map((table) => {
		const rolls = dice.slice(used, used + table.columns.length);
		used += table.columns.length;
		const results = sparkPrompt(table, rolls);
		return { table, results, prompt: results.map(({ entry }) => entry).filter(Boolean).join(" ") };
	});
}

/**
 * A person as the People tables made them: a trait for each table that gave
 * one, named by the table, such as "Voice: Soothing Blunt".
 * @param {ReturnType<typeof dealSparkDice>} rolled The People page's tables, rolled.
 * @returns {{name: string, prompt: string, rolls: number[], results: object[]}[]}
 */
export function personTraits(rolled) {
	return rolled
		.filter(({ prompt }) => prompt)
		.map(({ table, results, prompt }) => ({ name: table.name, prompt, rolls: results.map((result) => result.roll), results }));
}

/**
 * A person as chosen from the People tables by hand or by dice, a row for
 * each column: a trait for each table with anything taken from it.
 * @param {{columns: string[], rows: string[][]}[]} tables The People page's tables.
 * @param {(number|null)[][]} taken The row taken in each column of each table, from 1, or null.
 * @returns {ReturnType<typeof personTraits>}
 */
export function takenTraits(tables, taken) {
	return personTraits(tables.map((table, index) => {
		const results = sparkPrompt(table, taken[index] ?? []).filter((result) => Number.isInteger(result.roll) && result.entry);
		return { table, results, prompt: results.map(({ entry }) => entry).join(" ") };
	}));
}

/**
 * A person in one line, as a hex's list of rolls shows it.
 * @param {ReturnType<typeof personTraits>} traits
 * @param {string|null} [heard] What they know of the Realm's Myths, in words, as its own last part.
 * @returns {string}
 */
export const personLine = (traits, heard = null) => [...traits.map(({ name, prompt }) => `${name}: ${prompt}`), heard].filter(Boolean).join(" · ");

/**
 * A person as a hex keeps them: one entry in its list of rolls, in the same
 * shape as a Spark Table roll, so they're listed, searched and struck out
 * wherever the hex's rolls are.
 * @param {ReturnType<typeof personTraits>} traits
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.table What the hex's lists show beside them, such as "A person".
 * @param {string|null} [options.heard] The Myth they've heard of, in words.
 * @param {object|null} [options.when] The world's calendar when they were rolled.
 * @param {string|null} [options.name] What they're called.
 * @returns {import("./hex-lore.js").HexSpark}
 */
export function personSpark(traits, { id, table, heard = null, when = null, name = null }) {
	const spark = {
		id,
		page: PEOPLE_PAGE,
		person: true,
		table,
		rolls: traits.flatMap((trait) => trait.rolls),
		entries: [...traits.map(({ name: trait, prompt }) => `${trait}: ${prompt}`), heard].filter(Boolean),
		prompt: personLine(traits, heard),
		traitCount: traits.length,
		when
	};
	if (name) spark.name = name;
	return spark;
}

/** A trait as a person's entry holds it, "Voice: Soothing Blunt": the table, then what it gave. */
const TRAIT_ENTRY = /^([^:]+):\s+(.+)$/;

/**
 * A person's entries split into their traits, in order, and the rest: what they've heard.
 * A person who says how many traits they have is split by that count, so what
 * they've heard may hold a colon of its own; one kept before that is split by
 * what each entry looks like.
 * @param {string[]} entries
 * @param {number} [traitCount]
 * @returns {{traits: {label: string, text: string, entry: string}[], others: string[]}}
 */
function splitEntries(entries, traitCount) {
	const counted = Number.isInteger(traitCount);
	const traits = [];
	const others = [];
	entries.forEach((entry, index) => {
		const match = !counted || index < traitCount ? TRAIT_ENTRY.exec(entry) : null;
		if (match) traits.push({ label: match[1].trim(), text: match[2].trim(), entry });
		else others.push(entry);
	});
	return { traits, others };
}

/**
 * Whether a roll kept in a hex is a person. People kept before they were
 * marked as such are known by their entries, a trait to each; a roll on one
 * People table on its own isn't a person.
 * @param {import("./hex-lore.js").HexSpark} spark
 * @returns {boolean}
 */
export const isPerson = (spark) => spark?.person === true
	|| (spark?.page === PEOPLE_PAGE && (spark.entries ?? []).filter((entry) => TRAIT_ENTRY.test(entry)).length >= 2);

/**
 * A person kept in a hex as the Referee edits them: their name, the words of
 * each trait in turn, and what they've heard. A trait or what they've heard
 * left empty keeps what it said; an empty name leaves them unnamed.
 * @param {import("./hex-lore.js").HexSpark} spark
 * @param {{name?: string, traits?: string[], heard?: string}} changes The traits in the order personView lists them.
 * @returns {import("./hex-lore.js").HexSpark} The one it was handed where nothing changes.
 */
export function editedPerson(spark, { name = spark.name ?? "", traits = [], heard = "" } = {}) {
	const parts = splitEntries(spark.entries, spark.traitCount);
	const kept = parts.traits.map(({ label, entry }, index) => {
		const text = trimmedText(traits[index]);
		return text ? `${label}: ${text}` : entry;
	});
	const heardText = trimmedText(heard);
	const entries = [...kept, ...(heardText ? [heardText] : parts.others)];
	const same = entries.length === spark.entries.length && entries.every((entry, index) => entry === spark.entries[index]);
	return namedSpark(same ? spark : { ...spark, person: true, entries, prompt: entries.join(" · "), traitCount: kept.length }, name);
}

/**
 * A person kept in a hex, read back into their parts for a tidy list: their
 * name, a row for each trait, and what they've heard of the Realm's Myths.
 * @param {import("./hex-lore.js").HexSpark} spark
 * @returns {{name: string, traits: {label: string, text: string}[], heard: string|null}|null}
 *   Null for anything but a person.
 */
export function personView(spark) {
	if (!isPerson(spark)) return null;
	const { traits, others } = splitEntries(spark.entries ?? [], spark.traitCount);
	return { name: spark.name ?? "", traits: traits.map(({ label, text }) => ({ label, text })), heard: others.join(" ") || null };
}

/**
 * What each People table tells of somebody, the most use at the table first:
 * how they look and sound lead, and where they come from and what they bear
 * come last of their kind. Each is known by its table's name as the Referee's own book gives
 * it, and stands under a mark in place of that name.
 *
 * A table marked `phrase` has columns that read on as one thing whichever
 * entries are rolled, one describing the other or one done to the other, so
 * its words stay together. The words of the others say two things, and read as
 * one they'd say a third the table never did, so those are told apart.
 */
const TRAIT_KINDS = Object.freeze([
	Object.freeze({ key: "appearance", icon: "fa-solid fa-eye" }),
	Object.freeze({ key: "voice", icon: "fa-solid fa-comment" }),
	Object.freeze({ key: "personality", icon: "fa-solid fa-masks-theater" }),
	Object.freeze({ key: "relationship", icon: "fa-solid fa-user-group", phrase: true }),
	Object.freeze({ key: "desire", icon: "fa-solid fa-heart" }),
	Object.freeze({ key: "task", icon: "fa-solid fa-list-check", phrase: true }),
	Object.freeze({ key: "ailment", icon: "fa-solid fa-kit-medical", phrase: true }),
	Object.freeze({ key: "background", icon: "fa-solid fa-scroll", minor: true }),
	Object.freeze({ key: "heraldry", icon: "fa-solid fa-shield-halved", minor: true, phrase: true })
]);

/** What parts the figures and arms of a person's one line of them: its dot holds to what it follows, so no line starts with one. */
const STAT_SEPARATOR = "\u00a0· ";

/**
 * @typedef {object} TraitPart
 * @property {string} key  The column's heading, as the Referee's own book gives it.
 * @property {string} text What that column gave.
 */

/**
 * @typedef {object} PersonTrait
 * @property {string} label The table's name, or what the Referee's book calls it.
 * @property {string} text  What it gave, every column's words together.
 * @property {TraitPart[]|null} parts Those words apart, each under its column's heading, since two words read
 *   as one say something the table never did; null for a table whose words read on as one, and where they can't
 *   be told apart, such as words the Referee wrote.
 * @property {string|null} icon The mark that stands for the table; null for a table not known, which keeps its name.
 * @property {boolean} minor Whether it's one of the last looked for.
 */

/** Kept, since a person's traits are looked for among every entry of the tables, and one made for each would be slow. */
const WORDS = new Intl.Collator(undefined, { sensitivity: "accent" });

/** @returns {boolean} Whether two entries are the same word, however each is cased. */
const sameWords = (a, b) => WORDS.compare(a, b) === 0;

/**
 * A trait's words told apart by the table they came from: each column's entry
 * under that column's heading, in the table's order. A person keeps only the
 * words run together, so they're found again among the table's entries; a
 * column nothing was taken from is passed over.
 * @param {{columns: string[], rows: string[][]}|null|undefined} table
 * @param {string} text Such as two entries with a space between.
 * @param {number} [from] The first column to look in.
 * @returns {TraitPart[]|null} Null unless every word is accounted for.
 */
export function traitParts(table, text, from = 0) {
	const words = trimmedText(text);
	if (!words) return null;
	for (let column = from; column < (table?.columns?.length ?? 0); column++) {
		const entries = [...new Set((table.rows ?? []).map((row) => trimmedText(row?.[column])).filter(Boolean))];
		for (const entry of entries) {
			const head = words.slice(0, entry.length);
			if (!sameWords(head, entry)) continue;
			if (words.length === entry.length) return [{ key: table.columns[column], text: head }];
			if (!/\s/.test(words[entry.length])) continue;
			const rest = traitParts(table, words.slice(entry.length), column + 1);
			if (rest) return [{ key: table.columns[column], text: head }, ...rest];
		}
	}
	return null;
}

/**
 * A person's traits laid out for reading at the table rather than in the
 * book's order, in two lots so that what stands after a heading is never
 * beside what stands without one. First the tables whose words are told
 * apart, each word after its column's heading: how they look and sound, then
 * the rest by how much use they are, a table not known after those that are
 * and before the last. Then the tables whose words read on as one, in the
 * same order of use. What they were rolled with, Virtues, Guard and arms,
 * comes out of the traits into one line of its own; only the Guard, a bare
 * number, keeps its name.
 * @param {{label: string, text: string, parts?: TraitPart[]|null}[]} traits In any order. One that comes with its
 *   words already apart, as a roll just made does, keeps them so.
 * @param {Record<string, string>} [arms] What each of WITH_TYPES is kept under, as armsLabels gives it.
 * @param {{name: string, columns: string[], rows: string[][]}[]} [tables] The People page's tables, to tell apart
 *   the words of a trait that comes with them run together.
 * @returns {{keyed: PersonTrait[], phrases: PersonTrait[], stats: string|null}}
 */
export function personLayout(traits, arms = {}, tables = []) {
	const kinds = new Map(TRAIT_KINDS.map((kind, order) => [kind.key, { ...kind, order }]));
	const types = new Map(Object.entries(arms).map(([type, label], order) => [label, { type, order }]));
	const named = (label) => (Array.isArray(tables) ? tables : []).find((table) => sameWords(trimmedText(table?.name), label.trim()));
	const stats = [];
	const known = [];
	const unknown = [];
	for (const { label, text, parts: given } of traits) {
		const stat = types.get(label);
		if (stat) {
			stats.push({ ...stat, text: stat.type === GUARD_TYPE ? `${label} ${text}` : text });
			continue;
		}
		const kind = kinds.get(label.trim().toLowerCase());
		const apart = () => (given?.length ? given : traitParts(named(label), text));
		const parts = kind?.phrase ? null : apart();
		if (kind) known.push({ label, text, parts, phrase: kind.phrase === true, icon: kind.icon, minor: kind.minor === true, order: kind.order });
		else unknown.push({ label, text, parts, icon: null, minor: false });
	}
	known.sort((a, b) => a.order - b.order);
	const shown = ({ label, text, parts, icon, minor }) => ({ label, text, parts, icon, minor });
	const apart = known.filter(({ phrase }) => !phrase);
	return {
		keyed: [...apart.filter(({ minor }) => !minor), ...unknown, ...apart.filter(({ minor }) => minor)].map(shown),
		phrases: known.filter(({ phrase }) => phrase).map(shown),
		stats: stats.sort((a, b) => a.order - b.order).map(({ text }) => text).join(STAT_SEPARATOR) || null
	};
}

/**
 * The hexes someone has been rolled up in and kept.
 * @param {import("./hex-lore.js").HexLore} lore
 * @returns {Set<string>} Their keys.
 */
export const hexesWithPeople = (lore) => new Set(Object.entries(lore?.hexes ?? {})
	.filter(([, record]) => Array.isArray(record?.sparks) && record.sparks.some(isPerson))
	.map(([key]) => key));

/**
 * The Myth somebody living at a Holding has heard of: a Vassal knows the Myth
 * nearest their home (p19), so of several as near, a die as big as how many
 * there are says which.
 * @param {object[]} nearest The Myths nearest the Holding, as nearestMyths gives them.
 * @param {number} [roll] From 1. Left out where only one is nearest.
 * @returns {object|null} Null where there's no Myth to hear of.
 */
export const heardOfMyth = (nearest, roll = 1) => nearest[roll - 1] ?? nearest[0] ?? null;
