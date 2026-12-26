/**
 * What a character's armour adds up to (Wearing Armour, p12). Pure, so it can
 * be tested without Foundry.
 */

/**
 * When a piece's Armour counts: always, on horseback (a rider's plate),
 * while Wounded (a brutal plate), only in some situation (cloaked mail "in
 * verdant environments only"), or in every situation but one (woven coat
 * armour with "no protection against fire").
 */
export const ARMOUR_CONDITIONS = Object.freeze(["", "mounted", "wounded", "only", "except"]);

/** The conditions whose situation is written in by hand, and ticked when it holds. */
export const SITUATION_CONDITIONS = Object.freeze(["only", "except"]);

/**
 * @typedef {object} ArmourPiece An armour item's system data.
 * @property {string} kind       One of ARMOUR_KINDS.
 * @property {number} armour
 * @property {boolean} equipped  Worn.
 * @property {boolean} [broken]
 * @property {string} [condition] One of ARMOUR_CONDITIONS.
 * @property {boolean} [holds]   Whether an "only" or "except" situation holds right now.
 */

/**
 * @typedef {object} Wearer
 * @property {boolean} [mounted]
 * @property {boolean} [wounded]
 * @property {import("./stances.js").Stance} [stance] What the stances they've taken up do (p40, p78, p82).
 */

/**
 * Whether a worn piece's Armour counts right now. A broken piece never does.
 * @param {ArmourPiece} piece
 * @param {Wearer} [wearer]
 * @returns {boolean}
 */
export function armourCounts(piece, { mounted = false, wounded = false } = {}) {
	if (!piece?.equipped || piece.broken) return false;
	switch (piece.condition) {
		case "mounted": return Boolean(mounted);
		case "wounded": return Boolean(wounded);
		case "only": return Boolean(piece.holds);
		case "except": return !piece.holds;
		default: return true;
	}
}

/**
 * The Armour a character has on right now. One of each type can be worn at
 * once (p12), so of two coats only the better one counts. A stance may add to
 * it (p82), or have them count as having some Armour at least, which doesn't
 * add to their own (p40).
 * @param {ArmourPiece[]} pieces
 * @param {Wearer} [wearer]
 * @returns {number}
 */
export function armourTotal(pieces, wearer = {}) {
	const worn = armourWorn(pieces.map((system) => ({ name: "", system })), wearer)
		.reduce((sum, piece) => sum + (piece.counts ? piece.armour : 0), 0);
	const { bonus = 0, floor = 0 } = wearer.stance ?? {};
	return Math.max(worn + bonus, floor);
}

/**
 * The pieces a character has on, as their Armour total's hover lists them:
 * each worn piece with its Armour, and whether it counts toward the total
 * right now. Of two pieces of one type, only the first of the better counts,
 * as in armourTotal. A shield doubled by a stance (p78) shows its doubled Armour.
 * @param {{name: string, system: ArmourPiece}[]} items Their armour items, in the order to list them.
 * @param {Wearer} [wearer]
 * @returns {{name: string, armour: number, counts: boolean}[]}
 */
export function armourWorn(items, wearer = {}) {
	const best = new Map();
	const worn = items.filter(({ system }) => system?.equipped).map(({ name, system }) => {
		const armour = Math.max(0, Math.trunc(Number(system.armour)) || 0);
		const entry = { name, armour, counts: armourCounts(system, wearer) };
		const rival = best.get(system.kind);
		if (entry.counts && (!rival || armour > rival.armour)) {
			if (rival) rival.counts = false;
			best.set(system.kind, entry);
		} else entry.counts = false;
		return entry;
	});
	const shield = best.get("shield");
	if (shield && wearer.stance?.doublesShield) shield.armour *= 2;
	return worn;
}

/**
 * The other pieces of the same type that come off when one is put on, since
 * only one of each type can be worn at once (p12).
 * @param {{id: string, type: string, system: ArmourPiece}[]} items A character's items.
 * @param {string} id The piece being put on.
 * @returns {string[]} Ids of the worn pieces to take off.
 */
export function displacedArmour(items, id) {
	const piece = items.find((item) => item.id === id);
	if (piece?.type !== "armour") return [];
	return items
		.filter((item) => item.type === "armour" && item.id !== id && item.system.equipped && item.system.kind === piece.system.kind)
		.map((item) => item.id);
}

/**
 * What a character brings to a shieldwall (p10): a shield, a buckler (which
 * doesn't make one), or nothing to say either way, as for a character with
 * no shield among their items.
 * @param {ArmourPiece[]} pieces
 * @returns {"shield"|"buckler"|null}
 */
export function shieldwallBearing(pieces) {
	const shields = pieces.filter((piece) => piece.kind === "shield" && piece.equipped && !piece.broken);
	if (!shields.length) return null;
	return shields.some((piece) => !piece.buckler) ? "shield" : "buckler";
}

/**
 * What an NPC brings to a shieldwall, read off its Armour note ("mail,
 * shield" or "leather, buckler"), since its Armour is one number.
 * @param {string} note
 * @returns {"shield"|"buckler"|null}
 */
export function noteBearing(note) {
	if (noteNamesShield(note)) return "shield";
	return /buckler/i.test(String(note ?? "")) ? "buckler" : null;
}

/**
 * @typedef {object} WallStander Somebody on the map, as a shieldwall weighs them.
 * @property {string} name
 * @property {"shield"|"buckler"|null} bearing From shieldwallBearing or noteBearing.
 * @property {boolean} [spear] Whether they bear a spear or similar, for a spearwall.
 * @property {{x: number, y: number, w: number, h: number}} box Where their Token stands, in pixels.
 */

/** How many allies it takes to form a wall (p10). */
export const SPEARWALL_ALLIES = 3;

/**
 * What the book sets against a charge: spears, "or similar" (p10). Read off
 * the name, so any shafted weapon with a point or blade to brace counts, as
 * the book's own polearms, pikes, billhooks and halberds do. A javelin is
 * thrown, and a long axe or staff has no point to set.
 */
const SPEAR_LIKE = /spear|(?<![a-z])pikes?\b|polearm|\blances?\b|poleaxe|bill-?hook|halberd|glaive|guisarme|partisan|trident/i;

/**
 * Whether any of somebody's weapons is a spear or similar, to stand in a spearwall with (p10).
 * @param {{name: string}[]} weapons What they hold.
 * @returns {boolean}
 */
export const bearsSpear = (weapons) => weapons.some(({ name }) => SPEAR_LIKE.test(String(name ?? "")));

/**
 * Whether two Tokens stand side by side: their boxes touch, or all but touch,
 * across less than half a grid space, corners included.
 * @param {WallStander["box"]} a
 * @param {WallStander["box"]} b
 * @param {number} size One grid space, in pixels.
 * @returns {boolean}
 */
export function standTogether(a, b, size) {
	const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
	const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
	return gapX < size / 2 && gapY < size / 2;
}

/**
 * A Token's box on the map, as standing side by side is measured.
 * @param {Token} placed
 * @returns {WallStander["box"]}
 */
export const tokenBox = (placed) => ({ x: placed.document.x, y: placed.document.y, w: placed.w, h: placed.h });

/**
 * A Token's box from its document alone, for a Scene nobody is viewing.
 * @param {{x: number, y: number, width: number, height: number}} token A TokenDocument.
 * @param {number} size One grid space on its Scene, in pixels.
 * @returns {WallStander["box"]}
 */
export const tokenDocBox = (token, size) => ({ x: token.x, y: token.y, w: (Number(token.width) || 1) * size, h: (Number(token.height) || 1) * size });

/**
 * Whether one stands within arm's reach of another, on the same side, as Deny
 * asks of an ally (p10).
 * @param {{box: WallStander["box"], side: number}} a
 * @param {{box: WallStander["box"], side: number}} b
 * @param {number} size One grid space, in pixels.
 * @returns {boolean}
 */
export const withinArmsReach = (a, b, size) => a.side === b.side && standTogether(a.box, b.box, size);

/**
 * Those standing together with somebody: them, each ally beside them, each
 * ally beside one of those, and so on.
 * @param {WallStander} first
 * @param {WallStander[]} allies
 * @param {number} size One grid space, in pixels.
 * @returns {WallStander[]}
 */
function standingWith(first, allies, size) {
	const group = [first];
	const left = [...allies];
	for (let i = 0; i < group.length; i++) {
		for (let j = left.length - 1; j >= 0; j--) {
			if (standTogether(group[i].box, left[j].box, size)) group.push(...left.splice(j, 1));
		}
	}
	return group;
}

/**
 * The wall formation somebody struck stands in (p10). 3 or more allies make a
 * wall, which gains a point of Armour when every one has a shield, bucklers
 * aside. A shield-bearer's wall is the shield-bearers standing together with
 * them, so an archer beside it is no part of it and takes nothing from it.
 * @param {WallStander} struck
 * @param {WallStander[]} allies Everybody else on their side.
 * @param {number} size One grid space, in pixels.
 * @returns {{count: number, formed: boolean, unshielded: string[]}} `count` includes whoever
 *   was struck. Struck without a shield, `unshielded` names those beside them with no shield,
 *   or only a buckler, themselves among them.
 */
export function shieldwallAround(struck, allies, size) {
	if (struck.bearing !== "shield") {
		const group = standingWith(struck, allies, size);
		return { count: group.length, formed: false, unshielded: group.filter((each) => each.bearing !== "shield").map((each) => each.name) };
	}
	const wall = standingWith(struck, allies.filter((each) => each.bearing === "shield"), size);
	return { count: wall.length, formed: wall.length >= 3, unshielded: [] };
}

/**
 * The spearwall somebody stands in (p10): 3 or more allies side by side who all
 * bear spears or similar, which no enemy can Attack on the turn they charge it.
 * As with shields, an archer beside the wall is no part of it.
 * @param {WallStander} struck
 * @param {WallStander[]} allies Everybody else on their side.
 * @param {number} size One grid space, in pixels.
 * @returns {{count: number, formed: boolean}} `count` includes whoever was struck.
 */
export function spearwallAround(struck, allies, size) {
	if (!struck.spear) return { count: 0, formed: false };
	const { length } = standingWith(struck, allies.filter((each) => each.spear), size);
	return { count: length, formed: length >= SPEARWALL_ALLIES };
}

/**
 * The Armour a character keeps while a Trap Gambit holds their shield (p10):
 * what their other pieces add up to.
 * @param {ArmourPiece[]} pieces
 * @param {Wearer} [wearer]
 * @returns {number}
 */
export function armourUnshielded(pieces, wearer = {}) {
	return armourTotal(pieces.filter((piece) => piece.kind !== "shield"), wearer);
}

/**
 * Whether an NPC's Armour note names a shield, as "mail, helm, shield" or
 * "ringmail, redshield" do.
 * @param {string} note
 * @returns {boolean}
 */
export function noteNamesShield(note) {
	return /shield/i.test(String(note ?? ""));
}

/**
 * The Armour an NPC keeps while a Trap Gambit holds its shield (p10). Its
 * Armour is one number, and a shield is a point of it (p12).
 * @param {number} armour
 * @param {string} note What the Armour is made of.
 * @returns {number}
 */
export function npcArmourUnshielded(armour, note) {
	return npcArmourWithout(armour, note, "shield").armour;
}

/**
 * An NPC's Armour without the helm or shield its note names, taken off by a
 * Trap or a Greater effect (p10): a point of its Armour (p12), and a word of
 * its note.
 * @param {number} armour
 * @param {string} note What the Armour is made of.
 * @param {"helm"|"shield"} word
 * @returns {{armour: number, armourNote: string}} Unchanged when the note doesn't name it.
 */
function npcArmourWithout(armour, note, word) {
	const value = Math.max(0, Math.trunc(Number(armour)) || 0);
	const armourNote = noteWithout(note, word);
	return { armour: armourNote === String(note ?? "") ? value : Math.max(0, value - 1), armourNote };
}

/** How an NPC's Armour note lists its parts: "mail, helm, shield" or "plate and helm". */
const NOTE_PARTS = /\s*(?:,|;|&|\+|\band\b)\s*/i;

/**
 * An NPC's Armour note with the first part naming a word taken out, as
 * "mail, helm, shield" loses "helm" when a Greater effect knocks it off (p10).
 * @param {string} note
 * @param {"helm"|"shield"} word
 * @returns {string} The note unchanged when no part names the word.
 */
export function noteWithout(note, word) {
	const parts = String(note ?? "").split(NOTE_PARTS).filter(Boolean);
	const index = parts.findIndex((part) => part.toLowerCase().includes(word));
	return index < 0 ? String(note ?? "") : parts.toSpliced(index, 1).join(", ");
}

/**
 * @typedef {object} GreaterEffect
 * @property {"disarm"|"unhelm"|"break"} effect
 * @property {string} name     What it's done to: the item's name, or the note's word.
 * @property {string|null} id  The item's id, or null for a part of an NPC's Armour note.
 */

/**
 * What a Strong Gambit's Greater effect could do to somebody (p10): disarm a
 * weapon or shield they hold, take off their helm, or break a wooden shield
 * or weapon. A steed's trample isn't held, so it can't be disarmed. An NPC's
 * Armour is one number with a note, so a helm or shield named there is
 * offered as a point of it.
 * @param {{id: string, name: string, type: string, system: object}[]} items
 * @param {object} [npc] Left out for a Knight, whose armour is all items.
 * @param {number} [npc.armour]
 * @param {string} [npc.armourNote]
 * @returns {GreaterEffect[]}
 */
export function greaterEffects(items, npc = null) {
	const effects = [];
	for (const { id, name, type, system } of items) {
		const shield = type === "armour" && system.kind === "shield";
		if (system.broken) continue;
		// An NPC's armour items don't count toward its Armour, so taking one off would change nothing.
		const worn = system.equipped && !(type === "armour" && npc);
		if (worn && ((type === "weapon" && !system.trample) || shield)) effects.push({ effect: "disarm", name, id });
		if (worn && type === "armour" && system.kind === "helm") effects.push({ effect: "unhelm", name, id });
		if (system.wooden && (type === "weapon" || shield)) effects.push({ effect: "break", name, id });
	}
	if (npc && Number(npc.armour) > 0) {
		const note = String(npc.armourNote ?? "");
		const helm = note.split(NOTE_PARTS).find((part) => /helm/i.test(part));
		const shield = note.split(NOTE_PARTS).find((part) => /shield/i.test(part));
		if (shield) effects.push({ effect: "disarm", name: shield, id: null });
		if (helm) effects.push({ effect: "unhelm", name: helm, id: null });
	}
	return effects;
}

/** What a Strong Gambit's Greater effect may take with a blade, where an Ability says so (p114). */
export const SEVER_EFFECTS = Object.freeze(["limb", "head"]);

/**
 * The cuts an Ability lets a Greater effect make (p114): a limb, and a head
 * only of somebody at 0 GD. None without the Ability or a bladed weapon.
 * @param {object} args
 * @param {boolean} args.severs Whoever paid for the Gambit has the Ability.
 * @param {boolean} args.bladed They struck with a bladed weapon.
 * @param {number|null} [args.guard] The foe's GD, or null for one with none.
 * @returns {("limb"|"head")[]}
 */
export function severEffects({ severs, bladed, guard = null }) {
	if (!severs || !bladed) return [];
	return guard === 0 ? ["limb", "head"] : ["limb"];
}

/**
 * @typedef {object} GreaterUpdate What carrying out a Greater effect writes, one of:
 * @property {string} [item]      The item to update, by id, with `update`.
 * @property {object} [update]    The item's update: broken, or no longer equipped.
 * @property {object} [actor]     An NPC's update: its Armour and note without the helm or shield.
 * @property {number} [from]      The NPC's Armour before.
 * @property {number} [to]        Its Armour after.
 * @property {boolean} [slay]     A head taken: whether it Slays, as it does only at 0 GD.
 */

/**
 * What carrying out a Greater effect (p10) writes to the foe's sheet. A
 * disarmed weapon or shield, or a helm knocked off, is unticked until it's
 * back; a broken one is marked so until it's mended. An NPC's helm or shield
 * is a point of its Armour and a word of its note, both taken away. A head
 * taken Slays, if they're still at 0 GD (p114); a limb taken is the table's
 * to describe, and writes nothing.
 * @param {"disarm"|"unhelm"|"break"|"limb"|"head"} effect
 * @param {object} [foe]
 * @param {string|null} [foe.id]         The item's id, or null for a part of an NPC's Armour note.
 * @param {number} [foe.armour]          An NPC's Armour.
 * @param {string} [foe.armourNote]      What it's made of.
 * @param {number|null} [foe.guard]      Their GD, for a head; none counts as 0.
 * @returns {GreaterUpdate|null} Null when nothing is written.
 */
export function greaterEffectUpdate(effect, { id = null, armour = 0, armourNote = "", guard = null } = {}) {
	if (effect === "limb") return null;
	if (effect === "head") return { slay: (guard ?? 0) === 0 };
	if (id) return { item: id, update: effect === "break" ? { "system.broken": true } : { "system.equipped": false } };
	const from = Number(armour) || 0;
	const { armour: to, armourNote: note } = npcArmourWithout(from, armourNote, effect === "unhelm" ? "helm" : "shield");
	return { actor: { "system.armour": to, "system.armourNote": note }, from, to };
}

/** Words that say a weapon is made of wood, and could be broken by a Strong Gambit (p10). */
const WOODEN_WEAPON = /\b(?:wood(?:en)?|oak\w*|branch\w*|root\w*|staff|longstaff|club|cudgel|stick|bow|longbow|shortbow|curvebow|crossbow)\b/i;
/** Metal a shield might be made of, rather than wood. */
const METAL = /\b(?:iron|steel|bronze|brass|copper|gauntlet|metal|gilded|gold|silver)\b|shield-gauntlet/i;

/**
 * Whether a piece is likely made of wood, which a Strong Gambit's Greater
 * effect can break (p10). Round, kite and heater shields are, unless their
 * name says they're metal or they're a buckler; a weapon only when its name says so.
 * @param {string} name
 * @param {{type: string, kind?: string}} what
 * @returns {boolean}
 */
export function looksWooden(name, { type, kind } = {}) {
	const text = String(name ?? "");
	// A buckler is a small fist of metal more often than not.
	if (type === "armour") return kind === "shield" && !METAL.test(text) && !/buckler/i.test(text);
	if (type === "weapon") return WOODEN_WEAPON.test(text) && !METAL.test(text);
	return false;
}
