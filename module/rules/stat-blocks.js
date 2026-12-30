/**
 * NPC stat blocks, as the book prints them for each Myth's Cast and each Seer:
 *
 *     Name, Epithet
 *     VIG 12, CLA 9, SPI 14, 5GD
 *     A2 (what the Armour is)
 *     Weapon (d8 hefty, anything else about it) or other weapon (d6 blast)
 *     Special rules, what they want, what they're like.
 *
 * Some give only GD, such as a thing that counts as a structure. Pure, so
 * Import PDF and a stat block pasted onto a sheet read the same way.
 */
import { FEATS, NPC_SCALES } from "../config.js";
import { structureKind } from "./structures.js";
import { capitalise, paragraphs, parentheticals, splitOutside } from "./text.js";
import { VIRTUES, clampVirtue, track } from "./virtues.js";
import { afflictionsFromText, immunityFromText, keepsOnFrom } from "./afflictions.js";

const STAT_LINE = /VIG\s*(\d+)\s*,\s*CLA\s*(\d+)\s*,\s*SPI\s*(\d+)\s*,\s*(\d+)\s*GD\b[\s,.;]*/i;
const GUARD_ONLY = /^(\d+)\s*GD\b[\s,.;]*/i;

/**
 * @typedef {object} Stats
 * @property {number|null} vig  Null when the stat block gives only GD.
 * @property {number|null} cla
 * @property {number|null} spi
 * @property {number} guard
 */

/**
 * Read "VIG 12, CLA 9, SPI 14, 5GD", or just "5GD", at the start of a line.
 * @param {string} text
 * @returns {{stats: Stats, rest: string}|null} `rest` is anything after the stats on the same line.
 */
export function parseStatLine(text) {
	const line = String(text ?? "").trim();
	const full = STAT_LINE.exec(line);
	if (full?.index === 0) {
		const [whole, vig, cla, spi, guard] = full;
		return {
			stats: { vig: clampVirtue(vig), cla: clampVirtue(cla), spi: clampVirtue(spi), guard: Number(guard) },
			rest: line.slice(whole.length).trim()
		};
	}
	const guardOnly = GUARD_ONLY.exec(line);
	if (!guardOnly) return null;
	return {
		stats: { vig: null, cla: null, spi: null, guard: Number(guardOnly[1]) },
		rest: line.slice(guardOnly[0].length).trim()
	};
}

/**
 * A stat line the way the book prints one, such as "VIG 12, CLA 9, SPI 14, 5GD".
 * @param {Stats|null} stats
 * @param {Record<string, string>} [labels] Each Virtue's abbreviation, and GD's as `guard`.
 * @returns {string|null}
 */
export function formatStatLine(stats, labels = { vig: "VIG", cla: "CLA", spi: "SPI", guard: "GD" }) {
	if (!stats) return null;
	const virtues = VIRTUES.filter((key) => Number.isInteger(stats[key])).map((key) => `${labels[key]} ${stats[key]}`);
	// Whatever has no GD of its own, such as a beast the book gives none, prints its Virtues alone.
	const guard = Number.isInteger(stats.guard) ? [`${stats.guard}${labels.guard}`] : [];
	return [...virtues, ...guard].join(", ");
}

/**
 * The scores an NPC was made with, which are its maximums, as a stat line reads them.
 * @param {object} system An NPC's system data.
 * @returns {Stats}
 */
export const maxStats = (system) => ({
	...Object.fromEntries(VIRTUES.map((key) => [key, system.virtues?.[key]?.max ?? null])),
	guard: system.guard?.max ?? null
});

/**
 * "The Heron, That Grey Stalker of the Reeds" is named "The Heron", with the
 * rest as their epithet.
 * @param {string} full
 * @returns {{name: string, epithet: string}}
 */
export function splitCastName(full) {
	const text = String(full ?? "").replace(/\s+/g, " ").trim();
	const comma = text.indexOf(",");
	if (comma < 0) return { name: text, epithet: "" };
	return { name: text.slice(0, comma).trim(), epithet: text.slice(comma + 1).trim() };
}

/**
 * @param {string} text
 * @returns {string[]} The text split at commas outside parentheses.
 */
const splitTopLevel = (text) => splitOutside(text, /^,/);

/** "A3", or the word in full with the most it can be, as "Armour 2-4". */
const ARMOUR = /^(?:or\s+)?A(?:rmour\s+)?(\d+)(\s*[-–]\s*\d+)?\b\s*(.*)$/i;

/**
 * Armour at the start of a line: "A3 (what it is)", or more than one value,
 * such as "A1 in water, A3 on land (why)" or "Armour 1-3 (why)".
 * @param {string} line
 * @returns {{armour: number, note: string, printed: string, rest: string}|null}
 *   The first value counts. `printed` is the Armour as the book sets it, such
 *   as "A2 (mail)". `rest` is what follows it on the line, such as an attack.
 */
export function parseArmour(line) {
	const parts = splitTopLevel(String(line ?? ""));
	if (!/^A(?:rmour\s+)?\d/.test(parts[0] ?? "")) return null;
	const end = parts.findIndex((part) => !ARMOUR.test(part));
	const armourParts = end < 0 ? parts : parts.slice(0, end);
	const rest = end < 0 ? [] : parts.slice(end);

	// Text after the Armour's parenthesis, or after a full stop, starts something
	// else, as in "A1 (mail). Can Focus." or "A3. Treat as a structure."
	const last = armourParts.at(-1);
	const group = parentheticals(last)[0];
	const endsAt = group ? group.close + 1 : last.search(/[.;]/);
	const after = endsAt > 0 ? last.slice(endsAt).replace(/^[\s.,;]+/, "") : "";
	if (after) {
		rest.unshift(after);
		armourParts[armourParts.length - 1] = last.slice(0, endsAt).trim();
	}

	const [, value, range, described] = ARMOUR.exec(armourParts[0]);
	// Armour that varies says how in its note, as more than one value does.
	const note = armourParts.length === 1 && !range ? (/^\((.*)\)$/.exec(described)?.[1] ?? described) : armourParts.join(", ");
	return { armour: Number(value), note: note.trim(), printed: armourParts.join(", "), rest: rest.join(", ") };
}

/** Weapon qualities an attack's parenthesis can name. */
const QUALITIES = Object.freeze({
	hefty: /^hefty$/i,
	long: /^long$/i,
	slow: /^slow$/i,
	ranged: /^ranged$/i,
	blast: /^blast$/i,
	ignoresArmour: /^ignor(?:e|es|ing) armou?r$/i,
	nonLethal: /^(?:causes?\s+)?non-?lethal(?:\s+damage)?$/i,
	// A steed's charge, as in "charger (d8 trample)".
	trample: /^trample$/i,
	// A lance, long, and hefty too when mounted (p12).
	heftyMounted: /^counts?\s+as\s+hefty\s+(?:if|when)\s+mounted$/i
});

/**
 * The book doesn't mark weapons as ranged, but these can only strike at a
 * distance. Kept here, where a stat block's weapons are read, and handed on by
 * arms-and-goods.js, which reads the book's own lists of arms through this file.
 */
export const RANGED_NAME = /bow\b|sling|thrower|launcher|catapult|trebuchet/i;

/**
 * Weapons the book names as thrown: javelins, darts, throwing axes.
 * They strike at a distance as their page prints them, with no quality added.
 */
export const THROWN_NAME = /javelin|\bdarts?\b|\bthrow(?:n|ing)\b/i;

/**
 * @param {string} text Such as a weapon's note.
 * @returns {boolean} Whether it says the weapon counts as Hefty when mounted, as a lance does.
 */
export const countsAsHeftyMounted = (text) => /\bcounts?\s+as\s+hefty\s+(?:if|when)\s+mounted\b/i.test(String(text ?? ""));

const qualityOf = (words) => Object.keys(QUALITIES).find((key) => QUALITIES[key].test(words.trim())) ?? null;

/**
 * Read the inside of an attack's parenthesis, such as "2d8 long, +d8 vs the
 * faithless". Returns null when it doesn't start with dice.
 * @param {string} inner
 */
function readAttackDetails(inner) {
	const [first, ...others] = splitTopLevel(inner);
	const dice = /^(\d*d\d+)\s*(.*)$/i.exec(first ?? "");
	if (!dice) return null;

	const details = { damage: dice[1].toLowerCase(), qualities: new Set(), notes: [] };
	let remainder = dice[2];
	// More dice and qualities only, as in "d6+d6" or "d12 slow". Anything
	// else, such as "+d10 vs the guilty", is a situation worth noting instead.
	if (/^(?:\s*\+\s*\d*d\d+|\s*(?:hefty|long|slow|ranged|blast|trample))*\s*$/i.test(remainder)) {
		for (const extra of remainder.matchAll(/\+\s*(\d*d\d+)/gi)) details.damage += `+${extra[1].toLowerCase()}`;
		remainder = remainder.replace(/\+\s*\d*d\d+/gi, "");
	}
	const words = remainder.trim().split(/\s+/).filter(Boolean);
	while (words.length && qualityOf(words[0])) details.qualities.add(qualityOf(words.shift()));
	if (words.length) details.notes.push(words.join(" "));

	for (const other of others) {
		const quality = qualityOf(other);
		if (quality) details.qualities.add(quality);
		else details.notes.push(other);
	}
	return details;
}

const LEADING_JOINER = /^[\s,;.]*(?:(?:or|and)\b)?[\s,;.]*/i;

/**
 * Where an attack's name starts in the text before its parenthesis. After a
 * comma a new name begins, unless it reads as one list, such as "Yapping,
 * biting, and scratching".
 * @param {string} before The text between the previous parenthesis and this one.
 * @returns {number}
 */
function nameStartIn(before) {
	const comma = before.lastIndexOf(",");
	const from = comma < 0 || /^\s*(?:and|or)\s/i.test(before.slice(comma + 1)) ? 0 : comma + 1;
	return from + before.slice(from).match(LEADING_JOINER)[0].length;
}

/**
 * @typedef {object} ParsedAttack
 * @property {string} name   As printed, or "" when the attack has no name.
 * @property {string} damage e.g. "2d10".
 * @property {string[]} qualities Keys of QUALITIES.
 * @property {string} note   Anything else in the parenthesis.
 * @property {string} printed The whole of it as printed, such as "Tail (d8 long)".
 * @property {true} [bare]  Dice a line starts with, with no parenthesis, as "2d10 trample".
 * @property {true} [or]     Printed after "or", so it's used instead of the attack before it, as the sweep in
 *                           "Stamp (2d10) or swipe (d10 blast)".
 */

/** Nothing but "or" between one attack and the next. */
const OR_BETWEEN = /^[\s,;]*or\s*$/i;

/**
 * Dice that count something rather than an attack, as in "Has a shifting
 * number of eyes (d6)".
 */
const SAID_OF = /\bnumber\s+of\s+\p{L}+$/iu;

/**
 * An attack a line starts with that is dice and what they do, with no name
 * nor parenthesis, as "2d10 trample, never tires".
 */
const BARE_ATTACK = /^\s*(\d*d\d+)((?:\s+(?:hefty|long|slow|ranged|blast|trample))+)\s*(?=[,.;]|$)/i;

/** What a sentence says one of a group has or fights with, after their name. */
const HAS = "(?:has|wields)";

/**
 * What a sentence says before it comes to the weapon, which is no part of the
 * weapon's name: when it's used and the scores had then, as "At dusk: VIG 17
 * and longspear"; what else can be done, as "can lift anything, including her
 * mallet"; and who has it, as "Brina has a lute".
 */
const SENTENCE_LEADS = Object.freeze([
	/^[^:]*:\s*(?:(?:VIG|CLA|SPI)\s+\d+\s*(?:,|and\b)\s*)*/i,
	/^.*\bincluding\s+(?:(?:his|her|its|their|an?|the)\s+)?/i,
	new RegExp(`^(?:\\p{L}[\\p{L}'’-]*\\s+)?${HAS}\\s+(?:an?\\s+)?`, "iu")
]);

/**
 * @param {string} name An attack's, as printed.
 * @returns {string} The weapon alone, without the sentence that leads to it.
 */
const weaponIn = (name) => SENTENCE_LEADS.reduce((left, lead) => left.replace(lead, "") || left, name);

/**
 * Find the attacks on a line: a name followed by a parenthesis that starts
 * with dice, such as "Stamp (2d10) or swipe (d10 blast)". A weapon named in
 * the middle of a sentence is called by its own name, and the sentence stays
 * whole in the line's other text. Dice a line starts with are an attack too,
 * named for its trample, or by nothing.
 * @param {string} line
 * @param {object} [options]
 * @param {boolean} [options.wholeNames] Name such a weapon by its sentence, as was done before.
 * @returns {{attacks: ParsedAttack[], rest: string}} `rest` is the line's other text.
 */
export function parseAttacks(line, { wholeNames = false } = {}) {
	const text = String(line ?? "");
	const attacks = [];
	const leftovers = [];
	let cursor = 0;
	let previousClose = 0;

	const bare = BARE_ATTACK.exec(text);
	if (bare) {
		const { damage, qualities } = readAttackDetails(bare[0].trim());
		attacks.push({ name: qualities.has("trample") ? "trample" : "", damage, qualities: [...qualities], note: "", printed: bare[0].trim(), bare: true });
		cursor = previousClose = bare[0].length;
	}
	for (const group of parentheticals(text)) {
		const details = readAttackDetails(group.inner);
		if (details) {
			const nameStart = previousClose + nameStartIn(text.slice(previousClose, group.open));
			const said = text.slice(nameStart, group.open).trim();
			if (SAID_OF.test(said)) {
				previousClose = group.close + 1;
				continue;
			}
			const between = text.slice(cursor, nameStart);
			const name = wholeNames ? said : weaponIn(said);
			leftovers.push(name === said ? between : text.slice(cursor, group.open));
			attacks.push({
				name,
				damage: details.damage,
				qualities: [...details.qualities],
				note: details.notes.join(", "),
				printed: text.slice(nameStart, group.close + 1).trim(),
				...(attacks.length && OR_BETWEEN.test(between) ? { or: true } : {})
			});
			cursor = group.close + 1;
		}
		previousClose = group.close + 1;
	}
	leftovers.push(text.slice(cursor));

	const rest = leftovers
		.map((piece) => piece.replace(LEADING_JOINER, "").replace(/[\s,;]+$/, "").trim())
		.filter((piece) => /\p{L}/u.test(piece))
		.join(", ");
	return { attacks, rest };
}

const FEAT_NAMES = FEATS.map(({ key }) => key).join("|");
const FEAT_NAME = new RegExp(FEAT_NAMES, "gi");
const FEAT_LIST = new RegExp(`\\bcan\\s+((?:${FEAT_NAMES})(?:\\s*(?:,|and|or)\\s*(?:${FEAT_NAMES}))*)\\b`, "i");

/** "Knows all Feats". */
const EVERY_FEAT = /\bknows?\s+all\s+(?:the\s+)?feats\b/i;

/**
 * @param {string} text
 * @returns {string[]} Feats a line says the character can perform, such as "Can Focus.", or all of them.
 */
export function featsNamed(text) {
	if (EVERY_FEAT.test(String(text ?? ""))) return FEATS.map(({ key }) => key);
	const list = FEAT_LIST.exec(String(text ?? ""))?.[1] ?? "";
	return [...list.matchAll(FEAT_NAME)].map((match) => match[0].toLowerCase());
}

/** "Count as a structure", "treat as structure", or Armour that is "(structure)". */
const STRUCTURE = /\b(?:counts?|treat(?:ed)?)\s+as\s+(?:a\s+)?structure\b|\(structure\)/i;

/** A swarm's rule as its stat block prints it, that one person's Attack on it is Impaired unless it's a Blast (p61). */
const SWARM = /\bindividual\s+attacks\s+are\s+impaired\b/i;

/**
 * @param {string|null} name As printed.
 * @param {string[]} lines What follows the stats.
 * @returns {string} One of NPC_SCALES: a Warband by its name, a swarm by its rule.
 */
function castScale(name, lines) {
	if (/\bwarband\b/i.test(name ?? "")) return "warband";
	return SWARM.test(lines.join(" ")) ? "swarm" : NPC_SCALES[0];
}

/** "led by Odrin", the epithet of a Cast entry with a leader of its own. */
const LED_BY = /^led\s+by\s+(\p{L}[\p{L}'’-]*)/iu;

/** One person rather than the whole group, from the start of a line or after a comma, as "Odrin has a crossbow (2d8)". */
const SOMEBODY_HAS = new RegExp(`(?:^|,)\\s*(\\p{L}[\\p{L}'’-]*)\\s+${HAS}\\b`, "gu");

/** A name of one word, as each of a group's in "Lanterns, Brina, Odo". */
const ONE_NAME = /^\p{Lu}[\p{L}'’-]*$/u;

/** @returns {string} A name's letters in order, so a name printed with two letters swapped still reads as the same. */
const lettersOf = (name) => [...name.toLowerCase()].sort().join("");

/**
 * @param {string|null} name As printed, such as "Lantern Militia, led by Odrin".
 * @returns {string|null} Who leads them, where the name says.
 */
export function leaderOf(name) {
	return LED_BY.exec(splitCastName(name).epithet)?.[1] ?? null;
}

/**
 * @param {string|null} name As printed.
 * @returns {string[]} Who in a group it names: its leader, or each of them, as in "Lanterns, Brina, Odo".
 */
function namedIn(name) {
	const leader = leaderOf(name);
	if (leader) return [leader];
	const names = splitCastName(name).epithet.split(",").map((each) => each.trim());
	return names.length > 1 && names.every((each) => ONE_NAME.test(each)) ? names : [];
}

/**
 * Part what a line says of the whole group from what it says of one of them,
 * as "Spears (d8), Odrin has a crossbow (2d8)". What follows such a name on
 * the line is taken as theirs too.
 * @param {string|null} name The stat block's, as printed.
 * @param {string} line
 * @returns {{own: string, theirs: string}} Either may be blank.
 */
function partLine(name, line) {
	const text = String(line ?? "").trim();
	const keys = new Set(namedIn(name).map(lettersOf));
	const match = keys.size ? [...text.matchAll(SOMEBODY_HAS)].find(([, who]) => keys.has(lettersOf(who))) : null;
	if (!match) return { own: line, theirs: "" };
	return { own: text.slice(0, match.index).trim(), theirs: text.slice(match.index).replace(/^[,\s]+/, "") };
}

/**
 * What a stat block's lines say one of a group has, as "Ordin has a crossbow
 * (2d8)" under "Lantern Militia, led by Odrin", or under a group whose name
 * lists everybody in it: a name may be printed with its letters swapped, as
 * the Misguided Militia's leader's is. Those are theirs, not the group's: a
 * leader adds their dice only when leading from the front (p11), so they're
 * kept as notes rather than read as the group's weapons or Armour.
 * @param {{name?: string|null, lines?: string[]}} block
 * @returns {string[]}
 */
export const leaderLines = ({ name = null, lines = [] }) => lines.map((line) => partLine(name, line).theirs).filter(Boolean);

/**
 * @param {{name?: string|null, lines?: string[]}} block
 * @returns {string[]} Its lines without what leaderLines finds.
 */
export const groupLines = ({ name = null, lines = [] }) => lines.map((line) => partLine(name, line).own).filter(Boolean);

/**
 * Actor data for an NPC from a stat block. Scores the stat block doesn't give
 * are left out, so a new NPC keeps its defaults and an existing one its own.
 * A Cast entry named as a Warband, such as "Ghostly Riders, Warband", is one,
 * and one whose foes' individual attacks are Impaired is a swarm.
 * @param {object} block
 * @param {string|null} block.name  As printed, such as "The Heron, That Grey Stalker of the Reeds".
 * @param {Stats|null} [block.stats]
 * @param {string[]} [block.lines] What follows the stats, one written line each.
 * @param {object} [options]
 * @param {string} [options.attackName] Names an attack printed without one.
 * @param {boolean} [options.wholeNames] As parseAttacks takes it.
 * @returns {{name: string, system: object, items: object[]}}
 */
export function npcFromStatBlock({ name, stats = null, lines = [] }, { attackName = "Attack", wholeNames = false } = {}) {
	const { name: shortName, epithet } = splitCastName(name);
	const system = {
		epithet,
		armour: 0,
		armourNote: "",
		scale: castScale(name, lines),
		structure: false,
		feats: Object.fromEntries(FEATS.map(({ key }) => [key, false])),
		notes: ""
	};
	const virtues = Object.fromEntries(VIRTUES.filter((key) => Number.isInteger(stats?.[key])).map((key) => [key, track(stats[key])]));
	if (Object.keys(virtues).length) system.virtues = virtues;
	if (Number.isInteger(stats?.guard)) system.guard = track(stats.guard);

	const items = [];
	const notes = [];
	let armourRead = false;
	const parts = lines.flatMap((line) => {
		const { own, theirs } = partLine(name, line);
		return [{ line: own, theirs: false }, { line: theirs, theirs: true }];
	});
	for (const { line, theirs } of parts) {
		if (!line) continue;
		if (theirs) {
			notes.push(line);
			continue;
		}
		if (STRUCTURE.test(line)) system.structure = true;

		let text = line;
		const armour = armourRead ? null : parseArmour(text);
		if (armour) {
			armourRead = true;
			system.armour = armour.armour;
			system.armourNote = armour.note;
			text = armour.rest;
		}
		if (!text) continue;

		const { attacks, rest } = parseAttacks(text, { wholeNames });
		for (const attack of attacks) {
			// A thing with no scores is its own weapon, where its line starts with dice alone.
			const weapon = weaponData(attack, attack.bare && !stats && shortName ? shortName : attackName);
			// Attacks printed with "or" between them are one or the other, never together.
			if (attack.or) {
				const before = items.at(-1);
				before.system.either ||= before.name;
				weapon.system.either = before.system.either;
			}
			items.push(weapon);
		}
		if (!rest) continue;
		notes.push(rest);
		for (const feat of featsNamed(rest)) system.feats[feat] = true;
	}

	system.notes = paragraphs(...notes);
	// Only said where the stat block says so, so data from before stays as it was.
	const immunity = notes.map(immunityFromText).find(Boolean);
	if (immunity) system.immunity = immunity;
	const inflicts = afflictionsFromText(notes.join(" "), shortName);
	if (inflicts.length) system.inflicts = inflicts.map((affliction, index) => ({ id: `inflicts${index}`, ...affliction }));
	return { name: shortName, system, items };
}

/**
 * Whether a stat block is a thing rather than a creature: only GD, and said to
 * count as a structure, as some Seers and Cast are. A creature with Virtues
 * that counts as a structure is still an NPC.
 * @param {{stats?: Stats|null, lines?: string[]}} block
 * @returns {boolean}
 */
export function isStructureBlock({ stats = null, lines = [] }) {
	return Number.isInteger(stats?.guard) && !Number.isInteger(stats?.vig) && lines.some((line) => STRUCTURE.test(line));
}

/**
 * Actor data for a Structure from a stat block, such as "The Siege Cart 4GD A1
 * (structure) d12 trample". Saying it's a structure is left out of its notes.
 * @param {object} block As npcFromStatBlock takes.
 * @param {object} [options]
 * @param {string} [options.attackName]
 * @returns {{name: string, system: object, items: object[]}}
 */
export function structureFromStatBlock(block, options) {
	const { name, system, items } = npcFromStatBlock(block, options);
	const notes = system.notes
		.replaceAll(/<p>(.*?)<\/p>/g, (_match, text) => {
			const rest = capitalise(text.replace(STRUCTURE, "").replace(/^[\s.,;]+|[\s,;]+$/g, "").trim());
			return /^[.]?$/.test(rest) ? "" : `<p>${rest}</p>`;
		});
	return {
		name,
		system: {
			kind: structureKind({ name }),
			epithet: system.epithet,
			guard: system.guard ?? { value: 0, max: 0 },
			armour: system.armour,
			// "A2 (structure)" says only what it counts as.
			armourNote: /^structure$/i.test(system.armourNote) ? "" : system.armourNote,
			notes
		},
		items
	};
}

/**
 * Actor data for whatever a stat block describes: a Structure for a thing with
 * only GD that counts as a structure, and otherwise an NPC.
 * @param {object} block As npcFromStatBlock takes.
 * @param {object} [options]
 * @param {string} [options.attackName]
 * @returns {{type: "npc"|"structure", name: string, system: object, items: object[]}}
 */
export function actorFromStatBlock(block, options) {
	if (isStructureBlock(block)) return { type: "structure", ...structureFromStatBlock(block, options) };
	return { type: "npc", ...npcFromStatBlock(block, options) };
}

/** How many are carried, leading an attack's name as in "3 firepots". */
const LEADING_COUNT = /^(\d+)\s+(?=\p{L})/u;

/** An attack used once a day, as "once per day each". */
const ONCE_A_DAY = /\bonce (?:per|a) day\b/i;

/** Another way to fight with the same thing, as the "or d12 blast" in "Crush (2d12 or d12 blast)". */
const OR_DICE = /^or\s+(\d*d\d+)\s*(.*)$/i;

/** Qualities an attack's other way to fight can have, as rules/attack.js lists them. */
const ALTERNATE_WORDS = Object.freeze(["hefty", "long", "slow", "ranged", "blast"]);

/**
 * An attack's other way to fight, from the part of its note that starts "or"
 * and dice, as "or d12 blast".
 * @param {string} part
 * @returns {object|null} The alternate field's data.
 */
function alternateFrom(part) {
	const match = OR_DICE.exec(part.trim());
	if (!match) return null;
	const words = match[2].toLowerCase().split(/\s+/).filter(Boolean);
	const alternate = { label: words.filter((word) => !ALTERNATE_WORDS.includes(word)).join(" ") || words.at(-1) || "or", damage: match[1].toLowerCase() };
	for (const word of words) if (ALTERNATE_WORDS.includes(word)) alternate[word] = true;
	return alternate;
}

/**
 * @param {ParsedAttack} attack
 * @param {string} fallbackName
 * @returns {object} Weapon item data. "3 firepots" are three Firepots, counted;
 *   "once per day" is one, restocked each day; "or d12 blast" is another way to fight.
 */
function weaponData(attack, fallbackName) {
	const system = { damage: attack.damage, equipped: true };
	for (const key of Object.keys(QUALITIES)) system[key] = attack.qualities.includes(key);
	// A bow or a javelin strikes at a distance though the book doesn't print it ranged, as on a Knight's Property.
	if (RANGED_NAME.test(attack.name) || THROWN_NAME.test(attack.name)) system.ranged = true;

	const parts = splitOutside(attack.note, /^,/);
	const alternateAt = parts.findIndex((part) => alternateFrom(part));
	if (alternateAt >= 0) system.alternate = alternateFrom(parts.splice(alternateAt, 1)[0]);

	const counted = LEADING_COUNT.exec(attack.name);
	const name = counted ? attack.name.slice(counted[0].length) : attack.name;
	const daily = ONCE_A_DAY.test(attack.note);
	const count = counted ? Number(counted[1]) : daily ? 1 : null;
	if (count !== null) system.quantity = { value: count, max: count };
	if (daily) system.restock = "day";
	// Each use of a daily attack, or each firepot thrown, is gone until restocked, as on a Knight's Property.
	if (daily || (counted && system.blast)) system.usedUp = true;
	// Acid that burns on each round until it's washed off (p173) leaves an affliction where it lands.
	const keepsOn = keepsOnFrom(attack.note);
	if (keepsOn) system.lingers = keepsOn;

	system.description = paragraphs(capitalise(parts.join(", ")));
	return { type: "weapon", name: capitalise(name) || fallbackName, system };
}
