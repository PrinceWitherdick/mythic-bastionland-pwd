/**
 * What the GM has made of each hex of a Realm. The book asks the Referee to
 * fill the blanks in a Hex with Spark Table prompts (p19, p22-25), and a Hex
 * the Company comes back to ought to hold what it held the first time, so each
 * roll is kept where it was made, beside whatever the GM wrote down about the
 * place. Pure, so it can be tested without Foundry.
 */
import { forgetFields, keptRecord } from "./hex-records.js";
import { MAX_HEX_PICTURES, normalisePicture, normalisePictures, picturesCaptioned, picturesWith, picturesWithout } from "./pictures.js";
import { hexKey, hexRecords } from "./realm-geometry.js";
import { REFEREE_TABLES } from "./referee-rolls.js";
import { SPARK_PAGES, SPARK_TABLES_PER_PAGE, sparkPrompt } from "./spark-tables.js";
import { compareCalendars } from "./time.js";
import { trimmedText } from "./text.js";

export const HEX_LORE_VERSION = 1;

/**
 * How many rolls one hex keeps. The whole Scene, flags and all, is sent to
 * every client each time any of it changes, so the list has an end: the oldest
 * roll drops off once a hex has this many.
 */
export const MAX_HEX_SPARKS = 24;

/**
 * What a GM's browser does when the Company comes to rest in a hex it wasn't
 * in a moment ago: open the Lay of the Land on it, or leave them to it.
 */
export const HEX_PROMPT_MODES = Object.freeze(["never", "open"]);

/**
 * Where the three stand on the Nature page (p22), which prints its nine tables
 * three to a row: the first of each row. No table name from the book ships with
 * the system, so they're found by their place on the page rather than by name,
 * and each roll keeps the name the GM's own import read there.
 */
const WILDERNESS_POSITIONS = Object.freeze([0, 3, 6]);

/**
 * The two of those rolled on their own the first time the Company rests in a
 * hex: its land and one feature of it, which stay as they were found. Its
 * weather is left out, since the day's own is rolled each Morning.
 */
const ARRIVAL_POSITIONS = Object.freeze([0, 6]);

/**
 * @typedef {object} HexSpark
 * @property {string} id       So one roll can be struck out without disturbing the rest.
 * @property {string} page     A SPARK_PAGES key, such as "nature".
 * @property {string} table    The table's name as the GM's own book gave it, such as "Land".
 * @property {number[]} rolls  One d12 for each column.
 * @property {string[]} entries What those rolls landed on.
 * @property {string} prompt   The entries joined, the way the chat card reads them.
 * @property {{age: number, season: string, day: number, phase: string}|null} when
 *   The world's calendar when it was rolled, so a hex says when it was last thought about.
 * @property {boolean} [person] A person rolled on every People table at once, rather than one table's roll.
 * @property {string} [batch] Shared by the rolls kept in one go, such as a wilderness hex's three, so the hex's list can fold them away together.
 * @property {string} [name]   What the GM calls them; only a person has one.
 * @property {number} [traitCount] How many of a person's entries are traits; the rest is what they've heard.
 */

/** How long a person's name in a hex may be. */
export const MAX_SPARK_NAME = 60;

/** @returns {string} A name as a hex keeps it: trimmed and cut to length. */
export const cleanSparkName = (name) => trimmedText(name).slice(0, MAX_SPARK_NAME).trim();

/**
 * @typedef {object} HexRecord
 * @property {string} note      What's in the hex, in the GM's own words: what Tell the players sends.
 * @property {string} [secret]  What the GM keeps to themselves about it, which is never told. Only a hex with some has it.
 * @property {HexSpark[]} sparks Oldest first.
 * @property {HexMood} [mood]   A Holding's Local Mood as last rolled (p18). Only a hex it was rolled for has it.
 * @property {import("./pictures.js").Picture[]} [pictures] The Referee's pictures of it, oldest first, shown to the players or not. Only a hex with some has it.
 */

/**
 * @typedef {object} HexMood
 * @property {string} result One of the Local Mood table's results.
 * @property {number} d6
 * @property {HexSpark["when"]} when The world's calendar when it was rolled.
 */

/**
 * @typedef {object} HexLore
 * @property {number} version
 * @property {Record<string, HexRecord>} hexes Keyed by `hexKey`, such as "5,7".
 */

/** @returns {HexLore} */
export const emptyLore = () => ({ version: HEX_LORE_VERSION, hexes: {} });

/** @returns {number[]} */
const wholeNumbers = (value) => (Array.isArray(value) ? value.filter((number) => Number.isInteger(number)) : []);

/**
 * A moment on the world's calendar as it was stored, or nothing if it doesn't read as one.
 * @param {unknown} raw
 * @returns {HexSpark["when"]}
 */
export function normaliseWhen(raw) {
	if (!raw || typeof raw !== "object") return null;
	const { age, year, season, day, phase } = raw;
	if (!Number.isInteger(age) || !Number.isInteger(day)) return null;
	if (typeof season !== "string" || typeof phase !== "string") return null;
	// The year is kept where it was counted, so one Spring's roll isn't taken for the next's.
	return Number.isInteger(year) ? { age, year, season, day, phase } : { age, season, day, phase };
}

/**
 * @param {unknown} raw
 * @param {number} index Stands in for an id that somehow went missing, unique within its hex.
 * @returns {HexSpark|null} Null for a roll with no table or nothing rolled, which says nothing.
 */
function normaliseSpark(raw, index) {
	if (!raw || typeof raw !== "object") return null;
	const table = trimmedText(raw.table);
	const entries = (Array.isArray(raw.entries) ? raw.entries : []).map(trimmedText).filter(Boolean);
	if (!table || !entries.length) return null;
	const spark = {
		id: trimmedText(raw.id) || String(index),
		page: trimmedText(raw.page),
		table,
		rolls: wholeNumbers(raw.rolls),
		entries,
		prompt: trimmedText(raw.prompt) || entries.join(" "),
		when: normaliseWhen(raw.when)
	};
	// Only a person carries these, so every other roll keeps the shape it always had.
	if (raw.person === true) spark.person = true;
	if (spark.person && Number.isInteger(raw.traitCount) && raw.traitCount >= 0) spark.traitCount = raw.traitCount;
	const name = cleanSparkName(raw.name);
	if (name) spark.name = name;
	const batch = trimmedText(raw.batch);
	if (batch) spark.batch = batch;
	return spark;
}

/**
 * @param {unknown} raw
 * @returns {HexRecord|null} Null for a hex with nothing written and nothing rolled.
 */
export function normaliseRecord(raw) {
	if (!raw || typeof raw !== "object") return null;
	const sparks = (Array.isArray(raw.sparks) ? raw.sparks : []).map(normaliseSpark).filter(Boolean);
	return worthKeeping({
		note: trimmedText(raw.note),
		secret: trimmedText(raw.secret),
		sparks,
		mood: normaliseMood(raw.mood),
		pictures: normalisePictures(raw.pictures)
	});
}

/** What the Local Mood table can give. */
const MOODS = REFEREE_TABLES.find(({ key }) => key === "mood").results;

/**
 * @param {unknown} raw
 * @returns {HexMood|null} Null for anything the Local Mood table doesn't give.
 */
function normaliseMood(raw) {
	if (!raw || typeof raw !== "object" || !MOODS.includes(raw.result)) return null;
	return { result: raw.result, d6: Number.isInteger(raw.d6) ? raw.d6 : 0, when: normaliseWhen(raw.when) };
}

/**
 * A store from whatever the Scene flag holds, however old or bad.
 * @param {unknown} raw
 * @returns {HexLore}
 */
export function normaliseHexLore(raw) {
	return { ...emptyLore(), hexes: hexRecords(raw, normaliseRecord) };
}

/**
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @returns {HexRecord|null}
 */
export function loreAt(lore, hex) {
	return lore?.hexes?.[hexKey(hex)] ?? null;
}

/** @returns {HexRecord} What a hex with nothing written or rolled reads as, with the fields every record has. */
const blankRecord = () => ({ note: "", sparks: [] });

/** @returns {HexRecord} What's kept for a hex, or a blank record to start one from. */
const recordAt = (lore, hex) => loreAt(lore, hex) ?? blankRecord();

/** @returns {HexRecord|null} A record as it's kept, or null once it says nothing. */
const worthKeeping = (record) => keptRecord(record, blankRecord());

/**
 * @param {Partial<HexRecord>} record
 * @returns {boolean} Whether anything is written or rolled for the hex, which a journal of it could tell. Pictures alone aren't.
 */
export const hasWords = (record) => Boolean(record?.note || record?.secret || record?.sparks?.length || record?.mood);

/**
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {HexRecord|null} record
 * @returns {HexLore}
 */
function withRecord(lore, hex, record) {
	const key = hexKey(hex);
	const hexes = { ...lore.hexes };
	if (record) hexes[key] = record;
	else delete hexes[key];
	return { version: HEX_LORE_VERSION, hexes };
}

/**
 * Keep a roll made for a hex, after the rolls already made there.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {HexSpark} spark
 * @returns {HexLore} Unchanged when the roll says nothing.
 */
export function recordSpark(lore, hex, spark) {
	const here = recordAt(lore, hex);
	const added = normaliseSpark(spark, here.sparks.length);
	if (!added) return lore;
	return withRecord(lore, hex, { ...here, sparks: [...here.sparks, added].slice(-MAX_HEX_SPARKS) });
}

/**
 * The rolls kept in a hex, gathered into the goes they were made in: those sharing a batch, or,
 * for rolls kept before batches were, those side by side made at the same moment on the calendar.
 * @param {HexSpark[]} sparks Oldest first, as a hex keeps them.
 * @returns {HexSpark[][]} Oldest first, each go in the order it was kept.
 */
export function sparkBatches(sparks) {
	const sameWhen = (a, b) => (a && b ? compareCalendars(a, b) === 0 : !a && !b);
	const together = (a, b) => (a.batch || b.batch ? a.batch === b.batch : sameWhen(a.when, b.when));
	return (sparks ?? []).reduce((batches, spark) => {
		const last = batches.at(-1);
		if (last && together(last.at(-1), spark)) last.push(spark);
		else batches.push([spark]);
		return batches;
	}, []);
}

/**
 * A roll on one Spark Table as a hex keeps it: only the columns that gave an entry.
 * @param {object} options
 * @param {{key: string}} options.page The page of Spark Tables the table stands on.
 * @param {{name: string}} options.table
 * @param {{roll: number, entry: string|null}[]} options.results One for each column.
 * @param {string} options.id
 * @param {HexSpark["when"]} [options.when]
 * @returns {HexSpark|null} Null when no column gave anything.
 */
export function sparkFromRoll({ page, table, results, id, when = null }) {
	const taken = (results ?? []).filter((result) => result.entry);
	if (!taken.length) return null;
	return {
		id,
		page: page.key,
		table: table.name,
		rolls: taken.map((result) => result.roll),
		entries: taken.map((result) => result.entry),
		prompt: taken.map((result) => result.entry).join(" "),
		when
	};
}

/**
 * What a table gave, as a chat card's line reads it: a sentence, with only its first letter a capital.
 * @param {string} prompt
 * @returns {string}
 */
export const promptAsSentence = (prompt) => prompt.charAt(0) + prompt.slice(1).toLocaleLowerCase();

/**
 * The hex a roll on the Spark Tables window is kept in: the one the Lay of the
 * Land is open on, or else the one the Company stands in.
 * @template T
 * @param {object} options
 * @param {T|null} [options.lore] Where the Lay of the Land is open.
 * @param {T|null} [options.company] Where the Company stands.
 * @returns {T|null} Null where neither says, and nothing is kept.
 */
export const sparkKeepTarget = ({ lore = null, company = null } = {}) => lore ?? company ?? null;

/**
 * Strike one roll out of a hex, leaving the rest as they were.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} id
 * @returns {HexLore} Unchanged when no roll there has that id.
 */
export const forgetSpark = (lore, hex, id) => changeSpark(lore, hex, id, () => null);

/**
 * A roll with a name, or with none where the name is empty.
 * @param {HexSpark} spark
 * @param {string} name
 * @returns {HexSpark} The one it was handed where it already has that name.
 */
export function namedSpark(spark, name) {
	const clean = cleanSparkName(name);
	if ((spark.name ?? "") === clean) return spark;
	const { name: _was, ...rest } = spark;
	return clean ? { ...rest, name: clean } : rest;
}

/**
 * Name one roll in a hex, such as a person met there. An empty name takes the name away.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} id
 * @param {string} name
 * @returns {HexLore} Unchanged when no roll there has that id, or it already has that name.
 */
export const renameSpark = (lore, hex, id, name) => changeSpark(lore, hex, id, (spark) => namedSpark(spark, name));

/** How long the words of one roll may run once the GM has rewritten them. */
export const MAX_SPARK_PROMPT = 500;

/**
 * Reword some rolls in a hex and strike others out, in one write. A roll's
 * words left empty go back to what was rolled.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {{prompts?: Record<string, string>, forget?: string[]}} [changes] The new words by roll id, and the ids to forget.
 * @returns {HexLore} Unchanged when nothing changes.
 */
export function editSparks(lore, hex, { prompts = {}, forget = [] } = {}) {
	const here = loreAt(lore, hex);
	if (!here) return lore;
	const gone = new Set(forget);
	let changed = false;
	const sparks = here.sparks.flatMap((spark) => {
		if (gone.has(spark.id)) {
			changed = true;
			return [];
		}
		if (!Object.hasOwn(prompts, spark.id)) return [spark];
		const prompt = trimmedText(prompts[spark.id]).slice(0, MAX_SPARK_PROMPT).trim() || spark.entries.join(" ");
		if (prompt === spark.prompt) return [spark];
		changed = true;
		return [{ ...spark, prompt }];
	});
	return changed ? withRecord(lore, hex, worthKeeping({ ...here, sparks })) : lore;
}

/**
 * Change one roll in a hex as `change` makes it over, such as a person edited, or strike it out.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} id
 * @param {(spark: HexSpark) => HexSpark|null} change Gives back the roll it was handed where
 *   nothing changes, and null to strike it out.
 * @returns {HexLore} Unchanged when no roll there has that id, or nothing changes.
 */
export function changeSpark(lore, hex, id, change) {
	const here = loreAt(lore, hex);
	const spark = here?.sparks.find((each) => each.id === id);
	if (!spark) return lore;
	const changed = change(spark);
	if (changed === spark) return lore;
	const sparks = changed ? here.sparks.map((each) => (each === spark ? changed : each)) : here.sparks.filter((each) => each !== spark);
	return withRecord(lore, hex, worthKeeping({ ...here, sparks }));
}

/**
 * Forget what's written and rolled for a hex: all of it, or the parts named.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {{note?: boolean, secret?: boolean, sparks?: boolean, mood?: boolean, pictures?: boolean}} [parts] Which go: each does unless it's false here.
 * @returns {HexLore} Unchanged when nothing was.
 */
export function forgetRecord(lore, hex, parts) {
	const here = recordAt(lore, hex);
	const left = forgetFields(here, blankRecord(), parts);
	return left === here ? lore : withRecord(lore, hex, left);
}

/**
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {(pictures: object[]) => object[]} change Gives back the list it was handed where nothing changes.
 * @returns {HexLore} Unchanged where the hex's pictures are.
 */
function changePictures(lore, hex, change) {
	const here = recordAt(lore, hex);
	const kept = here.pictures ?? [];
	const pictures = change(kept);
	return pictures === kept ? lore : withRecord(lore, hex, worthKeeping({ ...here, pictures }));
}

/**
 * Keep a picture with a hex, after those already kept there.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {Partial<import("./pictures.js").Picture>} picture
 * @returns {HexLore} Unchanged for no picture, one the hex keeps already, or a hex that keeps all it can.
 */
export const addPicture = (lore, hex, picture) => changePictures(lore, hex, (kept) => picturesWith(kept, normalisePicture(picture, kept.length), MAX_HEX_PICTURES));

/**
 * Take a picture away from a hex.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @returns {HexLore} Unchanged when the hex keeps no such picture.
 */
export const removePicture = (lore, hex, id) => changePictures(lore, hex, (kept) => picturesWithout(kept, id));

/**
 * Write the line under one of a hex's pictures. Rubbing it out takes it away.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @param {string} caption
 * @returns {HexLore} Unchanged when the hex keeps no such picture, or it reads so already.
 */
export const captionPicture = (lore, hex, id, caption) => changePictures(lore, hex, (kept) => picturesCaptioned(kept, id, caption));

/**
 * Keep how things stand at a Holding, as its Local Mood was just rolled (p18),
 * in place of the last.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {HexMood} mood
 * @returns {HexLore} Unchanged for a mood the table doesn't give.
 */
export function setMood(lore, hex, mood) {
	const read = normaliseMood(mood);
	if (!read) return lore;
	return withRecord(lore, hex, { ...recordAt(lore, hex), mood: read });
}

/**
 * Write what's in a hex. Rubbing out the last of the writing over a hex with no
 * rolls left forgets the hex, rather than leaving an empty record behind.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} note
 * @returns {HexLore}
 */
export function setNote(lore, hex, note) {
	return withRecord(lore, hex, worthKeeping({ ...recordAt(lore, hex), note: trimmedText(note) }));
}

/**
 * Write what the GM keeps to themselves about a hex, beside the note they may
 * tell. Rubbing it out takes it away, and the hex with it where nothing else is kept.
 * @param {HexLore} lore
 * @param {{col: number, row: number}} hex
 * @param {string} secret
 * @returns {HexLore}
 */
export function setSecret(lore, hex, secret) {
	return withRecord(lore, hex, worthKeeping({ ...recordAt(lore, hex), secret: trimmedText(secret) }));
}

/**
 * The tables standing at these places on a Spark Table page.
 * @param {{tables: object[]}|null|undefined} page A page of the art index's spark payload.
 * @param {readonly number[]} positions Where the tables stand on a page read whole.
 * @returns {{index: number, table: object}[]} Empty unless the page was read whole: the
 *   places only mean anything there, and other tables would be rolled under their names.
 *   A place the reading left empty is skipped.
 */
export function sparkSetAt(page, positions) {
	const tables = page?.tables ?? [];
	if (tables.length !== SPARK_TABLES_PER_PAGE) return [];
	return positions.filter((index) => tables[index]).map((index) => ({ index, table: tables[index] }));
}

/**
 * The tables to roll in one go for a wilderness hex, from the Nature page.
 * @param {{tables: object[]}|null|undefined} page
 * @returns {{index: number, table: object}[]}
 */
export const wildernessSparkSet = (page) => sparkSetAt(page, WILDERNESS_POSITIONS);

/**
 * The tables rolled for a hex the Company rests in for the first time, from the
 * Nature page. Nothing is rolled unasked from a page read in part, since its
 * tables can't be trusted to stand where the book prints them.
 * @param {{tables: object[]}|null|undefined} page
 * @returns {{index: number, table: object}[]}
 */
export const arrivalSparkSet = (page) => sparkSetAt(page, ARRIVAL_POSITIONS);

/**
 * Whether a hex is rolled as the Company first rests in it: a Wilderness hex
 * (p14) with nothing written or rolled there yet. A Holding isn't Wilderness,
 * and a hex the GM has already made something of is left as they made it.
 * @param {object} options
 * @param {HexRecord|null} options.record What's kept for the hex, as normaliseRecord reads it.
 * @param {object|null} options.holding The Holding standing in the hex, if any.
 * @returns {boolean}
 */
export const rollsOnArrival = ({ record, holding }) => !record && !holding;

/**
 * What a table comes to for the rows taken from it, by dice or by hand. A
 * column left untaken says nothing, so a table can be kept with one entry.
 * @param {{columns: string[], rows: string[][]}} table
 * @param {(number|null)[]} rows The row taken in each column, from 1, or null.
 * @returns {{column: string, roll: number, entry: string}[]} The taken columns alone, in order.
 */
export function takenEntries(table, rows) {
	return sparkPrompt(table, rows).filter((result) => Number.isInteger(result.roll) && result.entry);
}

/**
 * What a hex's wilderness was last rolled as. The book keeps no rule for a hex
 * the Company comes back to (p19 asks only that the blanks be filled), and its
 * weather at least won't hold from one visit to the next, so a hex rolled more
 * than once shows only the Nature rolls from the latest moment on the world's
 * calendar they were made at. A roll kept with no calendar counts as the
 * oldest, and a table rolled twice at that moment gives its later roll.
 * @param {HexRecord|null} record
 * @returns {HexSpark[]} In the order they were kept; empty with no Nature roll.
 */
export function latestWilderness(record) {
	const nature = (record?.sparks ?? []).filter((spark) => spark.page === SPARK_PAGES[0].key);
	const later = (a, b) => (!a ? false : !b ? true : compareCalendars(a, b) > 0);
	const latest = nature.reduce((when, spark) => (later(spark.when, when) ? spark.when : when), null);
	const then = nature.filter((spark) => (latest ? spark.when && compareCalendars(spark.when, latest) === 0 : !spark.when));
	return then.filter((spark, index) => !then.slice(index + 1).some((other) => other.table === spark.table));
}
