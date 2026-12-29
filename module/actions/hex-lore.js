import { isActiveGM } from "../active-gm.js";
import { hexTarget } from "../chat/hex-target.js";
import { loadArtIndex, mythEntry, seerEntry, sparkPageOf, withPage } from "../book-art/art-index.js";
import { postCard, t, warn } from "../chat/cards.js";
import {
	HEX_LORE_VERSION,
	HEX_PROMPT_MODES,
	addPicture,
	arrivalSparkSet,
	changeSpark,
	editSparks,
	forgetSpark,
	normaliseHexLore,
	normaliseRecord,
	promptAsSentence,
	recordSpark,
	renameSpark,
	rollsOnArrival,
	setMood,
	setNote,
	setSecret,
	sparkFromRoll,
	takenEntries,
	wildernessSparkSet
} from "../rules/hex-lore.js";
import { editedPerson, hexesWithPeople, personLayout, personView } from "../rules/people.js";
import { armsLabels } from "../rules/person-arms.js";
import { OMEN_COUNT, barriersAround, featureAt, hexSummary, holdingName } from "../rules/realm.js";
import { hexKey } from "../rules/realm-geometry.js";
import { liftRealmFog } from "./realm-fog.js";
import { SPARK_PAGES } from "../rules/spark-tables.js";
import { played } from "../played.js";
import { SYSTEM_ID } from "../system-id.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { hexFlagEditor } from "./hex-flags.js";
import { recordToldHex } from "./hex-shared.js";
import { getRealm, hexHiddenByHand, isRealmScene, sceneGeometry } from "./realm.js";
import { rollSpark } from "./referee-rolls.js";
import { landmarkName } from "../rules/landmarks.js";

/** The Scene flag holding what the GM has written about each hex of its Realm. */
export const HEX_LORE_FLAG = "hexLore";

/**
 * @param {{when?: object|null}} spark One kept in a hex.
 * @returns {string|null} When in the game it was rolled, as the hex's windows show it.
 */
export const sparkWhen = (spark) => (spark.when ? t("hexLore.when", { when: calendarLabel(spark.when) }) : null);

/**
 * A roll kept in a hex, as the hex’s lists show it: a person is read back into their name and traits,
 * and when it was rolled is the bare date, on a line under its table.
 * @param {import("../rules/hex-lore.js").HexSpark} spark
 * @returns {{id: string, table: string, prompt: string, when: string|null, person: (ReturnType<typeof personView> & ReturnType<typeof personLayout>)|null}}
 *   A person with their traits laid out as well, for reading at the table.
 * @param {object[]} [tables] The People page's tables, as the art index holds them, which tell a person's words apart.
 */
export function sparkView(spark, tables = []) {
	const person = personView(spark);
	return {
		id: spark.id,
		table: spark.table,
		prompt: spark.prompt,
		when: spark.when ? calendarLabel(spark.when) : null,
		person: person && { ...person, ...personLayout(person.traits, armsLabels(t), tables) }
	};
}

/**
 * What the Realm says stands in a hex, for GMs: its Holding, Myth, Landmark
 * and the Barriers on its sides, those the players haven't found marked so.
 * Each line says what it tells of, so a list can leave out what the players'
 * view already shows.
 * @param {Scene} scene
 * @param {object} realm The Realm as this GM may know it.
 * @param {object} g The Realm's geometry.
 * @param {{col: number, row: number}} hex
 * @param {object|null} index The art index, for the Myth's and Seer's names.
 * @param {{full?: boolean}} [options] Full also names a Seat and the Myth's number, and marks a Holding, Myth or Landmark the players haven't found.
 * @returns {{kind: "holding"|"myth"|"landmark"|"barrier", direction?: string, seat?: boolean, text: string}[]}
 */
export function hexFeatures(scene, realm, g, hex, index, { full = false } = {}) {
	const { holding, myth, landmark } = featureAt(realm, hex);
	const hand = full ? (hexHiddenByHand(scene, hex) ?? {}) : {};
	const hidden = (text, isHidden) => (full && isHidden ? t("realm.readout.hidden", { name: text }) : text);
	const lines = [];
	if (holding) {
		const name = holdingName(holding, t);
		lines.push({ kind: "holding", seat: Boolean(holding.seat), text: hidden(full && holding.seat ? t("realm.readout.seat", { name }) : name, hand.holding || hand.seat) });
	}
	if (myth) {
		const { name, page } = mythEntry(index, myth);
		const seen = t("realm.panel.omensSeen", { omen: myth.omen ?? 0, count: OMEN_COUNT });
		// A Myth the Referee wrote has no page.
		const text = `${withPage(name, page)} — ${seen}`;
		lines.push({ kind: "myth", text: hidden(full ? `${t("realm.readout.myth", { number: myth.number })}: ${text}` : text, !myth.revealed) });
	}
	if (landmark) {
		const named = landmarkName(landmark, t);
		const seer = landmark.seer && seerEntry(index, landmark.seer);
		lines.push({ kind: "landmark", text: hidden(seer ? `${named} — ${withPage(seer.name, seer.page)}` : named, !landmark.revealed) });
	}
	for (const barrier of barriersAround(realm, g, hex, { showHidden: true })) {
		const words = t("realm.readout.barrier", { direction: t(`realm.directions.${barrier.direction}`) });
		lines.push({ kind: "barrier", direction: barrier.direction, text: barrier.revealed ? words : t("realm.readout.hidden", { name: words }) });
	}
	return lines;
}

/** Whether the Lay of the Land opens on a hex the Company has just reached. */
const PROMPT_SETTING = "hexLorePrompt";

/** Whether a hex's land and one feature of it are rolled the first time the Company rests there. */
const FIRST_ARRIVAL_SETTING = "hexLoreFirstArrival";

/** Register what a hex the Company reaches opens for the GM, and what's rolled there. Called during init. */
export function registerHexLoreSettings() {
	game.settings.register(SYSTEM_ID, FIRST_ARRIVAL_SETTING, {
		name: "bastionland.hexLore.settings.firstArrival.name",
		hint: "bastionland.hexLore.settings.firstArrival.hint",
		// The world's, not each browser's: it writes to the hex, and one GM rolls.
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(SYSTEM_ID, PROMPT_SETTING, {
		name: "bastionland.hexLore.settings.prompt.name",
		hint: "bastionland.hexLore.settings.prompt.hint",
		scope: "client",
		config: true,
		type: String,
		default: "open",
		// Settings are registered before the language files are ready, so these are keys for Foundry to localize.
		choices: Object.fromEntries(HEX_PROMPT_MODES.map((mode) => [mode, `bastionland.hexLore.settings.prompt.modes.${mode}`]))
	});
}

/** @returns {"never"|"open"} */
export function hexLorePromptMode() {
	const mode = game.settings.get(SYSTEM_ID, PROMPT_SETTING);
	return HEX_PROMPT_MODES.includes(mode) ? mode : "open";
}

/**
 * What the GM has written about a Realm's hexes.
 * @param {Scene|null} scene
 * @returns {import("../rules/hex-lore.js").HexLore} An empty store for a Scene that isn't a Realm.
 */
export function getHexLore(scene) {
	return normaliseHexLore(isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, HEX_LORE_FLAG) : null);
}

/**
 * What's written about one hex. Reads that hex's record alone, since the panel
 * asks for it on every draw and a fully explored Realm holds 144 of them.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}} hex
 * @returns {import("../rules/hex-lore.js").HexRecord|null}
 */
export function getHexRecord(scene, hex) {
	if (!isRealmScene(scene)) return null;
	return normaliseRecord(scene.getFlag(SYSTEM_ID, HEX_LORE_FLAG)?.hexes?.[hexKey(hex)]);
}

/**
 * The hexes of a Realm someone has been rolled up in. Reads the flag as it's
 * kept, not tidied, since Places asks on every draw.
 * @param {Scene|null} scene
 * @returns {Set<string>} Their keys.
 */
export const hexesWithPeopleIn = (scene) => hexesWithPeople(isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, HEX_LORE_FLAG) : null);

/** Change what's recorded for hexes, in one write. GMs only. */
export const editHexLore = hexFlagEditor({ flag: HEX_LORE_FLAG, version: HEX_LORE_VERSION, read: getHexLore });

/** Write what's in a hex, in the GM's own words, to tell the players. @returns {Promise<boolean>} */
export const writeHexNote = (scene, hex, note) => editHexLore(scene, (lore) => setNote(lore, hex, note));

/** Write what the GM keeps to themselves about a hex, which Tell the players never sends. @returns {Promise<boolean>} */
export const writeHexSecret = (scene, hex, secret) => editHexLore(scene, (lore) => setSecret(lore, hex, secret));

/** Keep a Holding's Local Mood as it was just rolled, dated now, in place of the last. @returns {Promise<boolean>} */
export const keepHexMood = (scene, hex, { result, d6 }) => editHexLore(scene, (lore) => setMood(lore, hex, { result, d6, when: { ...getCalendar() } }));

/**
 * Write the GM's notes for several hexes in one write.
 * @param {Scene} scene
 * @param {[{col: number, row: number}, string][]} notes Each hex with its note.
 * @returns {Promise<boolean>}
 */
export const writeHexNotes = (scene, notes) => editHexLore(scene, (lore) => notes.reduce((each, [hex, note]) => setNote(each, hex, note), lore));

/** Strike one roll out of a hex. @returns {Promise<boolean>} */
export const forgetHexSpark = (scene, hex, id) => editHexLore(scene, (lore) => forgetSpark(lore, hex, id));

/** Name one roll in a hex, such as a person met there. @returns {Promise<boolean>} */
export const renameHexSpark = (scene, hex, id, name) => editHexLore(scene, (lore) => renameSpark(lore, hex, id, name));

/** Reword some rolls in a hex and forget others, in one write. @returns {Promise<boolean>} */
export const editHexSparks = (scene, hex, changes) => editHexLore(scene, (lore) => editSparks(lore, hex, changes));

/** Change a person kept in a hex: their name, traits and what they've heard (editedPerson). @returns {Promise<boolean>} */
export const editHexPerson = (scene, hex, id, changes) => editHexLore(scene, (lore) => changeSpark(lore, hex, id, (spark) => editedPerson(spark, changes)));

/** Keep a picture with a hex, the Referee's own until it's shown (actions/hex-pictures.js). @returns {Promise<boolean>} */
export const keepHexPicture = (scene, hex, picture) => editHexLore(scene, (lore) => addPicture(lore, hex, picture));

/**
 * Keep rolls in a hex in one write, however many there are. They share a batch, so the hex's list
 * shows them as one go and folds them away together once another is made.
 * @returns {Promise<boolean>}
 */
export function keepHexSparkRecords(scene, hex, sparks) {
	const batch = foundry.utils.randomID();
	return editHexLore(scene, (lore) => sparks.reduce((next, spark) => recordSpark(next, hex, { ...spark, batch }), lore));
}

/** @returns {object|null} A roll on a table, ready to keep, dated now. */
const sparkNow = ({ page, table, results }) => sparkFromRoll({ page, table, results, id: foundry.utils.randomID(), when: getCalendar() });

/** @returns {Promise<object|null>} One page of Spark Tables the GM's own import read. */
const sparkPage = async (key) => sparkPageOf(await loadArtIndex(), key);

/**
 * Keep what was taken from each table in the hex, and whisper the GMs one card
 * for the lot.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {object} page The Nature page, which every table stands on.
 * @param {{table: object, results: {column: string, roll: number, entry: string|null}[]}[]} made
 * @param {Roll[]} [rolls] The dice behind them, for the card to carry.
 * @returns {Promise<object[]>} What was kept.
 */
async function keepSparks(scene, hex, page, made, rolls = []) {
	const sparks = made.map(({ table, results }) => sparkNow({ page, table, results })).filter(Boolean);
	if (!sparks.length) return [];
	await keepHexSparkRecords(scene, hex, sparks);
	await postCard(null, "hex-sparks", {
		hex: hexTarget(hex, scene),
		lines: sparks.map(({ table, prompt }) => ({ table, prompt: promptAsSentence(prompt) })),
		reference: t("spark.tagline", { page: page.name, number: page.page })
	}, { rolls, mode: "gm" });
	return sparks;
}

/**
 * Roll each table given, keep every roll in the hex, and whisper the GMs one
 * card for the lot.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {object} page The Nature page.
 * @param {object[]} tables Those of its tables to roll.
 * @returns {Promise<object[]>} What was rolled.
 */
async function rollInto(scene, hex, page, tables) {
	const rolls = [];
	const made = [];
	// The dice are thrown one table at a time, so they land in the order the card reads.
	for (const table of tables) {
		const { roll, results } = await rollSpark(table);
		rolls.push(roll);
		made.push({ table, results });
	}
	return keepSparks(scene, hex, page, made, rolls);
}

/**
 * Keep a roll already made on one Spark Table in a hex, with no card: the
 * Spark Tables window posts its own. GMs only.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @param {object} options.page The page of Spark Tables, as the art index holds it.
 * @param {object} options.table
 * @param {{roll: number, entry: string|null}[]} options.results
 * @returns {Promise<boolean>} Whether anything was kept.
 */
export async function keepTableRoll({ scene, hex, page, table, results }) {
	if (!game.user.isGM || !isRealmScene(scene)) return false;
	const spark = sparkNow({ page, table, results });
	return spark ? keepHexSparkRecords(scene, hex, [spark]) : false;
}

/**
 * The tables a wilderness hex is rolled on: the first of each row of the
 * Nature page (p22), for the lay of the land, its weather, and one feature of it.
 * @returns {Promise<{page: object, set: {index: number, table: object}[]}|null>}
 *   Null, with a word to the GM, where Import PDF hasn't read them.
 */
export async function wildernessHexTables() {
	const page = await sparkPage(SPARK_PAGES[0].key);
	const set = wildernessSparkSet(page);
	if (set.length) return { page, set };
	warn("hexLore.setMissing");
	return null;
}

/**
 * Roll a wilderness hex in one go, keeping every roll. GMs only.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @returns {Promise<object[]>}
 */
export async function rollHexSparkSet({ scene, hex }) {
	if (!game.user.isGM || !isRealmScene(scene)) return [];
	const tables = await wildernessHexTables();
	if (!tables) return [];
	return rollInto(scene, hex, tables.page, tables.set.map(({ table }) => table));
}

/** Whether a missing Nature page has been mentioned yet, so the word is said once and not at every hex. */
let warnedArrivalSet = false;

/** @returns {boolean} Whether this browser rolls a hex the Company first rests in. */
export const rollsFirstArrivals = () =>
	Boolean(game.user.isGM && isActiveGM() && game.settings.get(SYSTEM_ID, FIRST_ARRIVAL_SETTING));

/**
 * Roll the land of a hex and one feature of it the first time the Company rests
 * there, and keep them, so the GM has the blanks filled as the Company arrives
 * (p19) and finds them unchanged when it comes back. Only the active GM rolls,
 * and only a Wilderness hex with nothing kept in it yet.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @returns {Promise<object[]>} What was rolled, or nothing.
 */
export async function rollFirstArrival({ scene, hex }) {
	if (!rollsFirstArrivals() || !isRealmScene(scene)) return [];
	const holding = featureAt(getRealm(scene).realm, hex).holding;
	if (!rollsOnArrival({ record: getHexRecord(scene, hex), holding })) return [];
	const page = await sparkPage(SPARK_PAGES[0].key);
	const set = arrivalSparkSet(page);
	if (!set.length) {
		if (!warnedArrivalSet) warn("hexLore.setMissing");
		warnedArrivalSet = true;
		return [];
	}
	// Looked at again now the page is in, in case another arrival filled the hex meanwhile.
	if (getHexRecord(scene, hex)) return [];
	return rollInto(scene, hex, page, set.map(({ table }) => table));
}

/**
 * Keep the entries the GM took from the wilderness tables, by dice or by hand. GMs only.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @param {object} options.page The Nature page, as wildernessHexTables gave it.
 * @param {{table: object, rows: (number|null)[]}[]} options.taken The row taken in each column, from 1.
 * @returns {Promise<object[]>} What was kept.
 */
export async function keepHexSparks({ scene, hex, page, taken }) {
	if (!game.user.isGM || !isRealmScene(scene)) return [];
	return keepSparks(scene, hex, page, taken.map(({ table, rows }) => ({ table, results: takenEntries(table, rows) })));
}

/**
 * Throw a d12 for each column asked for where only the GMs see them, with no
 * card: what they land on is only a suggestion until it's kept.
 * @param {number} count
 * @returns {Promise<number[]>} One d12 for each column.
 */
export async function throwSparkDice(count) {
	const roll = await throwForGms(Array.from({ length: count }, () => "1d12").join(" + "));
	return roll.dice.map((die) => die.total);
}

/**
 * Roll a formula where only the GMs see the dice, with no card.
 * @param {string} formula
 * @returns {Promise<Roll>}
 */
export async function throwForGms(formula) {
	const roll = await new Roll(formula).evaluate();
	const gms = game.users.filter((user) => user.isGM).map((user) => user.id);
	// Dice So Nice throws them on the GMs' screens; without it, the rattle alone.
	if (game.dice3d) game.dice3d.showForRoll(roll, game.user, true, gms);
	else foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice, autoplay: true, loop: false }, false);
	return roll;
}

/**
 * Tell the players what's in a hex. The card carries what the GM wrote to be
 * told, never their secrets there, and nothing else of the Realm's: a Myth or
 * Landmark still hidden can't ride out in it, because the rest is built from
 * what a player would see there anyway.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @param {string} [options.note] What's in the note box now, saved first: a click
 *   straight from typing lands before the box's own change is written.
 * @param {boolean} [options.quiet] Tell without the "told" notification, for a caller telling many at once.
 * @param {boolean} [options.liftFog] Lift the Realm's Fog of War from the hex as well, once it's told.
 * @returns {Promise<ChatMessage|null>}
 */
export async function tellPlayersAboutHex({ scene, hex, note, quiet = false, liftFog = false }) {
	if (!game.user.isGM || !isRealmScene(scene)) return null;
	if (typeof note === "string" && note.trim() !== (getHexRecord(scene, hex)?.note ?? "")) {
		await writeHexNote(scene, hex, note);
	}
	const record = getHexRecord(scene, hex);
	if (!record?.note) {
		warn("hexLore.nothingToTell");
		return null;
	}
	const { realm } = getRealm(scene);
	const seen = hexSummary(realm, sceneGeometry(scene), hex, { showHidden: false, hiddenByHand: hexHiddenByHand(scene, hex) });
	const named = [
		seen.holding && holdingName(seen.holding, t),
		seen.landmark && landmarkName(seen.landmark, t)
	].filter(Boolean);
	const target = hexTarget(hex, scene);
	const where = target.label;
	const message = await postCard(null, "hex-lore", {
		hex: target,
		terrain: seen.terrain ? t(`realm.terrain.${seen.terrain}`) : null,
		features: named.length ? named.join(", ") : null,
		note: record.note
	}, { mode: "public" });
	if (message) {
		// The players keep what they were told, as it was told, beside their own record of the hex.
		try {
			await recordToldHex(scene, hex, { note: record.note, messageId: message.id });
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't keep what the players were told of ${where}`, error);
		}
		if (!quiet) ui.notifications.info(t("hexLore.told", { hex: where }));
		// The Referee may lift the Fog of War from it as they tell of it, so the players see what they've heard of.
		if (liftFog) await liftRealmFog(scene, [hex], "told");
		played("told", { scene });
	}
	return message;
}
