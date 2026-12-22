/**
 * Every Myth's Cast and the City Quest's, as Actor data for a compendium, read
 * from the text Import PDF stored in the art index. Each Myth gets a folder of
 * its own inside a folder per d6, in roll order as the Myths table lists them
 * (p27). A stat block that counts as a structure is one. Pure, so it can be
 * tested without Foundry.
 */
import { SYSTEM_ID } from "../system-id.js";
import { spreads } from "./book-art.js";
import { fingerprint } from "./book-text.js";
import { CITY_QUEST_PAGES } from "./city-quest.js";
import { CAST_FLAG, CITY_CAST } from "./myth-cast.js";
import { actorFromStatBlock, leaderLines, npcFromStatBlock, parseArmour, parseAttacks, splitCastName } from "./stat-blocks.js";
import { escapeHTML, midSentence, paragraphs } from "./text.js";

/**
 * Cast the Omens only ever send out as warbands, though their stat block's
 * name doesn't say Warband: one each in the Catacomb, the Mist, the Tree and
 * the Rock. By Myth roll, a fingerprint of each one's name before the comma,
 * so no words of the book are kept here.
 */
export const WARBAND_CAST = Object.freeze({
	"5-04": Object.freeze([[11, "szvryo21movh"]]),
	"6-01": Object.freeze([[16, "nbdcbowbd1cj"]]),
	"6-06": Object.freeze([[14, "kvoyw7f7krgd"]]),
	"6-12": Object.freeze([[17, "2d7jlbw5s49k"]])
});

/**
 * Cast whose stat block says they fight on through a Mortal Wound: the
 * Rotting Corpse. By Myth roll, a fingerprint of each one's name before the
 * comma, as WARBAND_CAST keeps them.
 */
export const FIGHTS_ON_CAST = Object.freeze({
	"1-10": Object.freeze([[14, "1hb5azn54ak1"]])
});

/**
 * Cast the book prints with no attack, whose author has since said which they
 * should have (the Seers' guidance on bastionland.com): the Hound in Flesh,
 * who bites as the Hounds before it do. By Myth roll, a fingerprint of the
 * name before the comma of the one left without, and of the one in the same
 * Cast whose attacks they share, as WARBAND_CAST keeps them.
 */
export const BORROWED_ATTACKS = Object.freeze({
	"5-05": Object.freeze([Object.freeze({ lacks: [15, "afkwt2mootwu"], from: [16, "gthp190te81b"] })])
});

/**
 * @param {string} line One of a stat block's.
 * @returns {string} What follows its Armour, or all of it where it prints none.
 */
const pastArmour = (line) => parseArmour(String(line ?? ""))?.rest ?? String(line ?? "");

/**
 * @param {string[]} lines A stat block's.
 * @returns {string} Its attacks alone as they're printed, such as "Bite (2d8)", without what else their lines say.
 */
function printedAttacks(lines) {
	return lines.flatMap((line) => parseAttacks(pastArmour(line)).attacks)
		.reduce((said, { printed, or }) => (said ? `${said}${or ? " or " : ", "}${printed}` : printed), "");
}

/** @returns {boolean} Whether any of a stat block's lines prints an attack. */
const printsAttack = (lines) => lines.some((line) => parseAttacks(pastArmour(line)).attacks.length > 0);

/**
 * One Cast with the attacks its author has since given: whoever the list has
 * left without one gets a line of the attacks of the one they share them
 * with, set after their Armour as the book sets an attack, and after it a few
 * words saying the book left it out. The line is kept under `borrowed` too,
 * so it can be told from what's printed. One who prints an attack is left
 * alone, so a book that mends this itself, and a Cast mended already, stay
 * as they are.
 * @param {import("./book-art.js").CastEntry[]|null|undefined} cast
 * @param {{lacks: [number, string], from: [number, string]}[]|undefined} pairs From BORROWED_ATTACKS.
 * @param {{borrowed?: (names: {name: string, from: string}) => string}} [words] Says the book left it out.
 * @returns {import("./book-art.js").CastEntry[]|null|undefined} The same array where nothing is owed.
 */
function castWithBorrowed(cast, pairs, words = {}) {
	if (!Array.isArray(cast) || !pairs?.length) return cast;
	const named = (print) => cast.find((entry) => {
		const [length, hash] = fingerprint(splitCastName(entry?.name).name);
		return length === print[0] && hash === print[1];
	});
	let mended = cast;
	for (const { lacks, from } of pairs) {
		const [without, lender] = [named(lacks), named(from)];
		const lines = without?.lines ?? [];
		const attacks = without && lender && !printsAttack(lines) ? printedAttacks(lender.lines ?? []) : "";
		if (!attacks) continue;
		const note = words.borrowed?.({ name: splitCastName(without.name).name, from: midSentence(splitCastName(lender.name).name) }) ?? "";
		const line = note ? `${attacks}. ${note}` : attacks;
		const at = lines.findIndex((each) => parseArmour(String(each ?? ""))) + 1;
		const entry = { ...without, lines: [...lines.slice(0, at), line, ...lines.slice(at)], borrowed: [line] };
		mended = mended.map((each) => (each === without ? entry : each));
	}
	return mended;
}

/**
 * The art index with the attacks BORROWED_ATTACKS says a Cast is owed, so
 * everything that reads a Cast finds them: its stat block on the Referee
 * Toolkit, the NPCs compendium, and whoever is made from either.
 * @param {object|null} index The art index, which is never changed in place.
 * @param {{borrowed?: (names: {name: string, from: string}) => string}} [words]
 * @param {Record<string, {lacks: [number, string], from: [number, string]}[]>} [list]
 * @returns {object|null} The same index where nothing is owed.
 */
export function withBorrowedAttacks(index, words = {}, list = BORROWED_ATTACKS) {
	if (!Array.isArray(index?.myths)) return index;
	const myths = index.myths.map((myth) => {
		const cast = castWithBorrowed(myth?.cast, list[myth?.roll], words);
		return cast === myth?.cast ? myth : { ...myth, cast };
	});
	return myths.some((myth, at) => myth !== index.myths[at]) ? { ...index, myths } : index;
}

/**
 * What one of a Cast brought into the world before their author's attack was
 * lent them is owed: the weapons of the borrowed line, and its words in their
 * notes. One the Referee has armed already keeps what they were given.
 * @param {{type: string, system: {notes?: string}, items: {type: string}[]}} actor
 * @param {{borrowed?: string[]}|null} entry Its stat block, as withBorrowedAttacks leaves it.
 * @param {{attackName?: string}} [options] As the stat block was read with.
 * @returns {{create: object[], update: object|null}|null} Items to make and an actor update, or null when nothing is owed.
 */
export function borrowedUpdates(actor, entry, options = {}) {
	if (actor.type !== "npc" || !entry?.borrowed?.length || actor.items.some((item) => item.type === "weapon")) return null;
	const lent = npcFromStatBlock({ name: null, lines: entry.borrowed }, options);
	const create = lent.items.filter((item) => item.type === "weapon");
	if (!create.length) return null;
	const notes = String(actor.system.notes ?? "");
	const update = lent.system.notes && !notes.includes(lent.system.notes) ? { "system.notes": notes + lent.system.notes } : null;
	return { create, update };
}

/**
 * @param {string} key Which Cast: the Myth's roll, or `CITY_CAST`.
 * @param {string} name Their name before the comma, as castActor names them.
 * @param {Record<string, [number, string][]>} [list]
 * @returns {boolean} Whether the book fields them only as a Warband.
 */
export function fieldedAsWarband(key, name, list = WARBAND_CAST) {
	return printedIn(list, key, name);
}

/**
 * @param {string} key Which Cast: the Myth's roll, or `CITY_CAST`.
 * @param {string} name Their name before the comma, as castActor names them.
 * @param {Record<string, [number, string][]>} [list]
 * @returns {boolean} Whether the book has them fight on through a Mortal Wound.
 */
export function fightsOnByBook(key, name, list = FIGHTS_ON_CAST) {
	return printedIn(list, key, name);
}

/**
 * @param {Record<string, [number, string][]>} list Fingerprints of names, by Cast.
 * @param {string} key Which Cast.
 * @param {string} name
 * @returns {boolean} Whether the name is one of that Cast's in the list.
 */
function printedIn(list, key, name) {
	const prints = list[key];
	if (!prints?.length) return false;
	const [length, hash] = fingerprint(name);
	return prints.some(([each, eachHash]) => each === length && eachHash === hash);
}

/**
 * One of a Cast's stat blocks read as an actor, with what the book says of
 * them away from the block itself: fielded only as a Warband, or fighting on
 * through a Mortal Wound. Whatever makes one of a Cast reads it here, so the
 * NPCs compendium and the Referee Toolkit make the same actor.
 * @param {{name: string|null, stats?: object|null, lines?: string[]}} block As actorFromStatBlock takes.
 * @param {string} key Which Cast: the Myth's roll, or `CITY_CAST`. A Myth of the Referee's own has no marks.
 * @param {{attackName?: string}} [options] As actorFromStatBlock takes.
 * @param {{warbands?: object, fightsOn?: object}} [lists] The book's marks, as WARBAND_CAST and FIGHTS_ON_CAST keep them.
 * @returns {{type: "npc"|"structure", name: string, system: object, items: object[]}}
 */
export function castBlockData(block, key, options, { warbands = WARBAND_CAST, fightsOn = FIGHTS_ON_CAST } = {}) {
	const data = actorFromStatBlock(block, options);
	if (data.type === "npc" && fieldedAsWarband(key, data.name, warbands)) data.system.scale = "warband";
	if (data.type === "npc" && fightsOnByBook(key, data.name, fightsOn)) data.system.fightsOn = true;
	return data;
}

/**
 * @typedef {object} CastNpcWords
 * @property {(d6: number) => string} folder Names the folder of Myths rolled with that d6.
 * @property {(roll: string) => string} unnamedMyth Names a Myth whose name wasn't read.
 * @property {string} cityQuest Names the City Quest, in a note on its Cast.
 * @property {(myth: string, page: number) => string} castOf A note on the Cast they're in, and its page.
 * @property {string} attackName Names an attack printed without one.
 */

/**
 * Actor data for one of a Cast: an NPC, or a Structure for a stat block with
 * only GD that counts as one, wearing the Myth's picture. It's marked as that
 * Myth's, so dragged into the world it joins the Cast on the GM Toolkit.
 * @param {import("./book-art.js").CastEntry} entry As the book prints it.
 * @param {object} cast
 * @param {string} cast.key Which Cast: the Myth's roll, or `CITY_CAST`.
 * @param {string} cast.name The Myth's name, or the City Quest's.
 * @param {number} cast.page Where the Cast is printed.
 * @param {string|null} [cast.img] The Myth's picture.
 * @param {string|null} [cast.note] What the book says about the whole Cast, which each of them carries.
 * @param {number} sort
 * @param {CastNpcWords} words
 * @returns {{name: string, type: string, img?: string, prototypeToken?: object, system: object, items: object[], flags: object, sort: number}}
 */
export function castActor(entry, { key, name: castName, page, img = null, note = null }, sort, words) {
	const printed = String(entry.name ?? "");
	const block = { name: printed, stats: entry.stats ?? null, lines: entry.lines ?? [] };
	const { type, name, system, items } = castBlockData(block, key, { attackName: words.attackName });
	return {
		name: name || printed,
		type,
		...(img ? { img, prototypeToken: { texture: { src: img } } } : {}),
		system: { ...system, notes: system.notes + paragraphs(words.castOf(midSentence(castName), page), note) },
		items,
		flags: { [SYSTEM_ID]: { [CAST_FLAG]: { myth: key, from: printed } } },
		sort
	};
}

/**
 * @param {import("./book-art.js").CastEntry[]|null|undefined} cast
 * @param {object} of Which Cast, as castActor takes it.
 * @param {CastNpcWords} words
 * @returns {object[]} Actor data for each entry with a name, in the order printed.
 */
const castDocuments = (cast, of, words) => (cast ?? [])
	.filter((entry) => String(entry?.name ?? "").trim())
	.map((entry, index) => castActor(entry, of, (index + 1) * 100, words));

/**
 * The Myths' Casts: a folder per d6 that has a Myth with a Cast, each holding
 * a folder per Myth.
 * @param {object|null} index The art index.
 * @param {CastNpcWords} words
 * @returns {{name: string, documents: object[], folders: object[]}[]}
 */
export function mythCastFolders(index, words) {
	const groups = new Map();
	for (const { d6, d12, roll, mythPage } of spreads()) {
		const myth = (index?.myths ?? []).find((entry) => entry?.roll === roll);
		const name = myth?.name || words.unnamedMyth(roll);
		const documents = castDocuments(myth?.cast, { key: roll, name, page: mythPage, img: myth?.path ?? null, note: myth?.castNote ?? null }, words);
		if (!documents.length) continue;
		if (!groups.has(d6)) groups.set(d6, { name: words.folder(d6), documents: [], folders: [] });
		groups.get(d6).folders.push({ name, documents, sort: d12 * 100 });
	}
	return [...groups.values()];
}

/**
 * @param {object|null} index The art index.
 * @param {CastNpcWords} words
 * @returns {object[]} The City Quest's Cast, in the order printed.
 */
export const cityCastActors = (index, words) => castDocuments(index?.cityQuest?.cast, { key: CITY_CAST, name: words.cityQuest, page: CITY_QUEST_PAGES.cast, note: index?.cityQuest?.castNote ?? null }, words);

/**
 * What the book says about the whole Cast, keyed as a Cast actor's flag names
 * its Cast: the Myth's roll, or `CITY_CAST`.
 * @param {object|null} index The art index.
 * @returns {Map<string, string>} Only the Casts with a note.
 */
export function castNotes(index) {
	const notes = [...(index?.myths ?? []).map((myth) => [myth?.roll, myth?.castNote]), [CITY_CAST, index?.cityQuest?.castNote]];
	return new Map(notes.filter(([key, note]) => key && String(note ?? "").trim()));
}

/**
 * @param {{documents: object[], folders?: object[]}[]} folders
 * @returns {number} How many actors they hold, however deep.
 */
export const countDocuments = (folders) => folders.reduce((total, folder) => total + folder.documents.length + countDocuments(folder.folders ?? []), 0);

/**
 * @param {{documents: object[], folders?: object[]}[]} folders
 * @returns {object[]} Every actor they hold, however deep.
 */
export const documentsIn = (folders) => folders.flatMap((folder) => [...folder.documents, ...documentsIn(folder.folders ?? [])]);

/**
 * Marks for a Cast member brought into the world before attacks printed with
 * "or" were read as one or the other, as "Stamp (2d10) or swipe (d10 blast)":
 * each of its weapons named as one of those, and not marked yet.
 * @param {{id: string, type: string, name: string, system: {either?: string}}[]} items The actor's.
 * @param {{type: string, name: string, system: {either?: string}}[]} printed Its items as its stat block gives them.
 * @returns {{_id: string, "system.either": string}[]} Item updates.
 */
export function eitherUpdates(items, printed) {
	return printed
		.filter((weapon) => weapon.type === "weapon" && weapon.system.either)
		.flatMap((weapon) => {
			const item = items.find((each) => each.type === "weapon" && each.name === weapon.name && !each.system.either);
			return item ? [{ _id: item.id, "system.either": weapon.system.either }] : [];
		});
}

/**
 * What a Cast member brought into the world before the book's word on it was
 * kept is still owed: a swarm's or a Warband's scale, fighting on through a
 * Mortal Wound, and the note on the whole Cast at the foot of their notes. A
 * scale or a note the GM has set already stays.
 * @param {{type: string, system: {scale?: string, notes?: string, fightsOn?: boolean}}} actor
 * @param {{system?: {scale?: string, fightsOn?: boolean}}} printed As its stat block gives it.
 * @param {string|null} [note] What the book says about the whole Cast.
 * @returns {object|null} An actor update, or null when nothing is owed.
 */
export function castDetailUpdates(actor, printed, note = null) {
	const update = {};
	const scale = printed.system?.scale;
	if (actor.type === "npc" && actor.system.scale === "individual" && (scale === "swarm" || scale === "warband")) update["system.scale"] = scale;
	if (actor.type === "npc" && printed.system?.fightsOn && !actor.system.fightsOn) update["system.fightsOn"] = true;
	const notes = String(actor.system.notes ?? "");
	if (note?.trim() && !notes.includes(escapeHTML(note))) update["system.notes"] = notes + paragraphs(note);
	return Object.keys(update).length ? update : null;
}

/**
 * The stat block a Cast member in the world was made from, as the art index
 * holds it, found by the Cast and printed name its flag keeps.
 * @param {object|null} index The art index.
 * @param {{myth?: string, from?: string}|null|undefined} flag The actor's Cast flag.
 * @returns {import("./book-art.js").CastEntry|null}
 */
export function castEntryFor(index, flag) {
	if (!flag?.myth || !flag.from) return null;
	const cast = flag.myth === CITY_CAST ? index?.cityQuest?.cast : (index?.myths ?? []).find((myth) => myth?.roll === flag.myth)?.cast;
	return (cast ?? []).find((entry) => entry?.name === flag.from) ?? null;
}

/**
 * Marks for a Cast member brought into the world before a bow or a sling was
 * read as ranged: each of its weapons the stat block now gives as ranged that
 * isn't marked yet.
 * @param {{id: string, type: string, name: string, system: {ranged?: boolean}}[]} items The actor's.
 * @param {{type: string, name: string, system: {ranged?: boolean}}[]} printed Its items as its stat block gives them.
 * @returns {{_id: string, "system.ranged": true}[]} Item updates.
 */
export function rangedUpdates(items, printed) {
	const ranged = new Set(printed.filter((weapon) => weapon.type === "weapon" && weapon.system.ranged).map((weapon) => weapon.name));
	return items
		.filter((item) => item.type === "weapon" && ranged.has(item.name) && !item.system.ranged)
		.map((item) => ({ _id: item.id, "system.ranged": true }));
}

/**
 * What a Cast member brought into the world before its leader's lines were the
 * leader's still has wrong: the weapon such a line was read as, which the group
 * never wields, and the line itself, kept whole in its notes in place of what
 * was left of it. A weapon the Referee has changed the dice of stays.
 * @param {{type: string, system: {notes?: string}, items: {id: string, type: string, name: string, system: {damage?: string}}[]}} actor
 * @param {{name?: string|null, lines?: string[]}|null} entry Its stat block, as the art index holds it.
 * @param {object} printed Its actor data, as its stat block gives it now.
 * @param {{attackName?: string}} [options] As the stat block was read with.
 * @returns {{remove: string[], update: object|null}|null} Item ids to delete and an actor update, or null when nothing is owed.
 */
export function leaderLineUpdates(actor, entry, printed, options = {}) {
	if (actor.type !== "npc" || !entry) return null;
	const lines = leaderLines(entry);
	if (!lines.length) return null;
	const kept = new Set((printed.items ?? []).map((item) => item.name));
	let notes = String(actor.system.notes ?? "");
	const remove = [];
	for (const line of lines) {
		// Read as it was before, a line alone with no leader named.
		const before = npcFromStatBlock({ name: null, lines: [line] }, options);
		for (const weapon of before.items) {
			const item = actor.items.find((each) => each.type === "weapon" && each.name === weapon.name && each.system.damage === weapon.system.damage && !kept.has(each.name));
			if (item && !remove.includes(item.id)) remove.push(item.id);
		}
		const whole = paragraphs(line.trim());
		if (notes.includes(whole)) continue;
		const left = before.system.notes;
		notes = left && notes.includes(left) ? notes.replace(left, whole) : notes + whole;
	}
	const update = notes === String(actor.system.notes ?? "") ? null : { "system.notes": notes };
	return remove.length || update ? { remove, update } : null;
}
