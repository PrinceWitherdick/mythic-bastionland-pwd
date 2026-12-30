import { t } from "../chat/cards.js";
import { renderOpenWindows } from "../apps/ui.js";
import { read } from "../client-settings.js";
import { changesFlag } from "../compat.js";
import { knightTypeFromName, knightTypeKey, knightTypeTakenBy } from "../rules/creation.js";
import { isCompanyKnight, isKnight, isNpcKnight } from "../rules/knight-types.js";
import { COMPANION_FLAG } from "../rules/squires.js";
import { FRIENDLY_ROLES, isPractice, practiceOf } from "../rules/tutorial.js";
import { SYSTEM_ID } from "../system-id.js";
import { isSolo } from "./solo.js";

/**
 * @param {Actor} actor
 * @returns {string[]} The players who own them, never a GM.
 */
export const playersOf = (actor) => Object.entries(actor.ownership ?? {})
	.filter(([user, level]) => user !== "default" && level >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER && !game.users.get(user)?.isGM)
	.map(([user]) => user);

/**
 * The Actor flag that says outright whether a Knight rides with the Company.
 * True is the Referee's word that they do, whoever owns them, given by
 * dragging them onto the Toolkit's Company page (company-knights.js).
 * Unset, their owner says: a player's does, and in solo play so does any other.
 * False is from before NPC Knights, when a solo Referee cleared it on a Knight
 * of their own, such as a Holding's ruler. Such Knights are NPC Knights now:
 * the world setup step made those in the world so, and a Knight brought in from
 * an older compendium still carrying it is made one as it comes
 * (convertImportedNpcKnights). A Squire keeps it.
 */
export const COMPANY_KNIGHT_FLAG = "companyKnight";

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether the Referee added them to the Company by hand, whoever owns them.
 */
export const addedToCompany = (actor) => actor?.getFlag?.(SYSTEM_ID, COMPANY_KNIGHT_FLAG) === true;

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether only the Referee's word puts them in the Company: added by hand, and no player's.
 */
export const ridesByHand = (actor) => addedToCompany(actor) && !actor.hasPlayerOwner;

/**
 * Whether this is a Squire serving an NPC Knight: the Referee's to play, as
 * their Knight is, never one of the Company. One a player owns is that
 * player's to play whoever they serve, so stays the Company's.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function servesNpcKnight(actor) {
	const uuid = actor?.system?.isSquire && !actor.hasPlayerOwner ? actor.system.serves : null;
	return Boolean(uuid) && isNpcKnight(globalThis.fromUuidSync?.(uuid));
}

/**
 * Whether this is a Knight or Squire of the Company's kind, whoever owns them:
 * not an NPC Knight, nor the Squire of one, unless a player owns the Squire.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const ofCompanyKind = (actor) => isCompanyKnight(actor) && !servesNpcKnight(actor);

/**
 * Whether a Knight rides with the Company: one a player owns, one the Referee
 * added by hand, or, in solo play, where the Referee owns them all, any Knight
 * not marked as one of theirs. A Squire rides where their living Knight does,
 * whoever plays them, unless marked otherwise.
 * Never an NPC Knight's Squire whom no player owns, nor a Knight of the Tutorial's
 * practice ground, who is nobody's in the campaign.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const inCompany = (actor) => ofCompanyKind(actor) && !isPractice(actor)
	&& (Boolean(actor.hasPlayerOwner) || addedToCompany(actor)
		|| (actor.getFlag?.(SYSTEM_ID, COMPANY_KNIGHT_FLAG) !== false && (isSolo() || ridesWithTheirKnight(actor))));

/** @returns {Actor[]} Whoever lives and rides with the Company. */
export const livingCompany = () => game.actors.filter((actor) => inCompany(actor) && !actor.system.slain);

/**
 * @param {Actor} actor
 * @returns {boolean} Whether this is a Squire whose Knight lives and rides with the Company.
 */
function ridesWithTheirKnight(actor) {
	const uuid = actor.system?.isSquire ? actor.system.serves : null;
	const knight = uuid ? globalThis.fromUuidSync?.(uuid) : null;
	// A Squire serves a Knight, never another Squire, so this asks no further than the one.
	return Boolean(knight?.system) && !knight.system.isSquire && !knight.system.slain && inCompany(knight);
}

/** What an actor's `system` holds that says whether they, or a Squire of theirs, ride with the Company. */
const RIDING_SYSTEM = Object.freeze(["isSquire", "serves", "slain"]);

/**
 * @param {object} changes From an update hook, for a Knight or Squire.
 * @returns {boolean} Whether they, or a Squire of theirs, could have joined or left the Company by it: everything of
 *   theirs that inCompany reads.
 */
export const changesRiding = (changes) => "ownership" in changes || "type" in changes || changesFlag(changes, COMPANY_KNIGHT_FLAG)
	|| RIDING_SYSTEM.some((key) => key in (changes.system ?? {}));

/**
 * Whether a character is on the Company's side: anything a player owns, or a
 * Knight riding with the Company, as in solo play or where the Referee added them.
 * On the practice ground each learner owns both their Knight and the foe, so
 * there the Knight, with any steed or Squire made for them and the Warband and
 * siege engine that fight beside them, is the players' side and the foe is not.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const sidesWithCompany = (actor) => (isPractice(actor)
	? FRIENDLY_ROLES.includes(practiceOf(actor).role)
	: Boolean(actor?.hasPlayerOwner) || inCompany(actor));

/**
 * Whether a character stands with the Company in a fight: anybody on its side,
 * and whoever follows one of its living Knights or Squires, as a hound does,
 * whether or not a player owns them. Asked of fights alone: a follower's Token
 * left about the map is no part of where the Company travels.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export function fightsWithCompany(actor) {
	if (sidesWithCompany(actor)) return true;
	const leads = isPractice(actor) ? null : actor?.getFlag?.(SYSTEM_ID, COMPANION_FLAG);
	const leader = leads ? game.actors.get(leads) : null;
	return Boolean(leader) && !leader.system?.slain && inCompany(leader);
}

/**
 * Whether a character is one of the players' own, whom Morale doesn't touch
 * (p10): a Knight who rides with the Company, and a Squire whoever owns them,
 * unless they're the Referee's and serve an NPC Knight. The Referee's other
 * Knights, such as a Holding's ruler, and their Squires are NPCs, and waver as
 * NPCs do. A practice Knight is played as a player's own.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const playerCharacter = (actor) => ofCompanyKind(actor) && (Boolean(actor.system?.isSquire) || inCompany(actor) || isPractice(actor));

/**
 * The world's Knights of both kinds, NPC Knights and Squires among them, as
 * the Actors directory holds them: not a Token's own copy, nor the practice
 * Knights of the Tutorial, who are on no roster and take no Knight of the book.
 * @param {(knight: Actor) => boolean} [keep] Only those this says yes to.
 * @returns {Actor[]}
 */
export const worldKnights = (keep = () => true) => (game.actors?.contents ?? Array.from(game.actors ?? []))
	.filter((actor) => isKnight(actor) && !isPractice(actor) && keep(actor));

/** @returns {Actor[]} The world's Knights this user can write, which a world setup step changes. */
export const writableKnights = () => worldKnights((knight) => knight.canUserModify(game.user, "update"));

/**
 * For a list of Knights to choose from: only those whoever chooses can see,
 * and any already chosen, so seeing fewer never unseats one.
 * @param {(knight: Actor) => boolean} chosen
 * @returns {(knight: Actor) => boolean}
 */
export const seenOrChosen = (chosen) => (knight) => Boolean(knight.visible) || Boolean(chosen(knight));

/** @returns {Actor[]} The world's Company Knights, Squires among them: not NPC Knights, nor their Squires. */
export const companyKnights = () => worldKnights(ofCompanyKind);

/**
 * The world's Knights as rules/creation.js weighs who's taken which of the
 * book's Knights.
 * @param {(knight: Actor) => boolean} [keep]
 * @returns {import("../rules/creation.js").KnightRow[]}
 */
export const knightRows = (keep) => worldKnights(keep).map((actor) => ({
	id: actor.id,
	name: actor.name,
	knightType: actor.system.knightType,
	slain: Boolean(actor.system.slain),
	isSquire: Boolean(actor.system.isSquire)
}));

/** The world setting that lets more than one character be the same Knight from the book. */
export const DUPLICATE_KNIGHTS_SETTING = "duplicateKnights";

/**
 * @param {Actor|null} [actor] Who would be one.
 * @returns {boolean} Whether they may be a Knight someone else already is: where the Referee lets two characters be
 *   the same one, and always for a practice Knight.
 */
export const allowsDuplicateKnights = (actor = null) => isPractice(actor) || read(DUPLICATE_KNIGHTS_SETTING, false) === true;

/** Register the setting. Called during init. */
export function registerDuplicateKnights() {
	game.settings.register(SYSTEM_ID, DUPLICATE_KNIGHTS_SETTING, {
		name: "bastionland.duplicateKnights.setting.name",
		hint: "bastionland.duplicateKnights.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		// An open Knight chooser shows which Knights are taken, or that none is.
		onChange: () => renderOpenWindows("bastionland-knight-chooser")
	});
}

/** @returns {void} The warning that a Knight is already someone else's. */
const warnTaken = (name, knightType) => ui.notifications?.warn(t("sheet.knightTypeTaken", { name, type: knightTypeFromName(knightType) }));

/**
 * Hold every way a Knight is written to the rule the sheet and the Knight
 * chooser keep, so a macro, a Ledger revert or a duplicated Actor can't make a
 * living character a Knight another one already is, unless the Referee allows
 * it. What else the change does still happens. Called during init.
 */
export function registerDuplicateKnightGuard() {
	const getProperty = (object, key) => foundry.utils.getProperty(object, key);
	Hooks.on("preCreateActor", (actor, _data, _options, userId) => {
		if (userId !== game.user?.id || !isKnight(actor) || allowsDuplicateKnights(actor)) return;
		const { knightType, slain, isSquire } = actor.system;
		if (slain || isSquire) return;
		const takenBy = knightTypeTakenBy(knightRows(), knightType);
		if (!takenBy) return;
		warnTaken(takenBy, knightType);
		actor.updateSource({ "system.knightType": "" });
	});
	Hooks.on("preUpdateActor", (actor, changes, _options, userId) => {
		if (userId !== game.user?.id || !isKnight(actor) || allowsDuplicateKnights(actor)) return;
		const typed = getProperty(changes, "system.knightType");
		if (typed === undefined || knightTypeKey(typed) === knightTypeKey(actor.system.knightType)) return;
		if (getProperty(changes, "system.slain") ?? actor.system.slain) return;
		if (getProperty(changes, "system.isSquire") ?? actor.system.isSquire) return;
		const takenBy = knightTypeTakenBy(knightRows(), typed, actor.id);
		if (!takenBy) return;
		warnTaken(takenBy, typed);
		delete changes["system.knightType"];
		if (changes.system) delete changes.system.knightType;
	});
}
