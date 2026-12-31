import { isActiveGM } from "../active-gm.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { gmAsker } from "../gm-asker.js";
import { OWNERSHIP } from "../rules/hex-journal.js";
import { COMPANION_FLAG, armsBorne, stillServes } from "../rules/squires.js";
import { isKnight } from "../rules/knight-types.js";
import { SYSTEM_ID } from "../system-id.js";
import { playersOf } from "./knights.js";
import { registerQuery } from "../queries.js";

/**
 * Who belongs with a Knight or Domain, and the ownership that follows: a
 * Squire, steed, companion, follower, Domain or Warband is shared with
 * whoever plays the one it belongs with. The Referee shares it as they make
 * the link; a player who makes one asks the active GM to.
 */

export { COMPANION_FLAG };

/**
 * @param {Actor} knight
 * @returns {Actor[]} Whoever of the world follows them: what their Property made, and those who joined them.
 */
export const followersOf = (knight) => game.actors.filter((npc) => npc.getFlag(SYSTEM_ID, COMPANION_FLAG) === knight.id);

/** Marks a Warband as one a Domain has raised. Kept as its id, as companions are. */
export const MUSTERED_FLAG = "musteredBy";

/**
 * @param {string} [uuid] A link one actor keeps to another, such as a Squire's or a steed's.
 * @returns {Actor|null} The actor it names, if it still exists.
 */
export function linkedActor(uuid) {
	const actor = uuid ? fromUuidSync(uuid) : null;
	return actor?.documentName === "Actor" ? actor : null;
}

/**
 * @param {Actor} actor
 * @returns {Actor|null} The steed they ride, while it lives.
 */
export function livingSteedOf(actor) {
	const steed = linkedActor(actor.system?.steed);
	return steed && !steed.system?.slain ? steed : null;
}

/**
 * The arms a Knight's or Squire's shield shows, on their sheet and their
 * Token: their own, or, for a Squire who has painted none, those of the Knight
 * they serve (rules/squires.js armsBorne).
 * @param {Actor|null|undefined} actor
 * @returns {{src: string, shape: string, master: Actor|null}} The painting, or "" for none, the shape of its shield, and the Knight they're borrowed from, if they are.
 */
export function armsOf(actor) {
	const system = actor?.system;
	const master = system?.isSquire && !system.heraldry ? linkedActor(system.serves) : null;
	const { src, shape, inherited } = armsBorne(system, isKnight(master) ? master.system : null);
	return { src, shape, master: inherited ? master : null };
}

/**
 * Whether this client writes what follows from a change every client hears of,
 * so that one does and only one: the client of whoever made the change, where
 * they may change the actor too, else the active GM's.
 * @param {string} userId Whoever made the change.
 * @param {Actor} actor The actor to be written.
 * @returns {boolean}
 */
export function writesAfter(userId, actor) {
	const user = game.users.get(userId);
	const theirs = Boolean(user) && actor.canUserModify(user, "update");
	return Boolean(theirs ? user.isSelf : isActiveGM());
}

/**
 * The Squire a Knight's sheet names, while they still serve that Knight: not
 * Knighted since, nor taken by another Knight, nor, unless the dead are
 * wanted too, Slain.
 * @param {Actor} knight
 * @param {object} [options] As stillServes takes them.
 * @returns {Actor|null}
 */
export function servingSquire(knight, options) {
	const squire = linkedActor(knight?.system?.isSquire ? "" : knight?.system?.squire);
	return squire && stillServes(squire.system, knight.uuid, options) ? squire : null;
}

/**
 * As much of an ownership as whoever is making an actor may give it. A GM gives
 * all of it. A player gives only what everybody has, the default, which Foundry
 * lets an actor's maker set as it's made and never after: so what a player
 * makes for a Knight the whole table can look at (knights-seen.js) is looked
 * at too, with no Referee there to ask.
 * @param {Record<string, number>} [ownership]
 * @returns {Record<string, number>|null} Null where there's nothing to give.
 */
export function handedOn(ownership) {
	if (!ownership) return null;
	if (game.user.isGM) return foundry.utils.deepClone(ownership);
	return ownership.default > 0 ? { default: ownership.default } : null;
}

/**
 * The ownership a Squire, steed, follower or Warband is made with: whatever the
 * Knight or Domain it belongs with has, so those who see them see it. Only a GM
 * may hand ownership to others; a player who makes one gives it what everybody
 * has, and asks after for the rest (shareMade).
 * @param {Actor} from The Knight or Domain it belongs with.
 * @returns {{ownership?: object}} Part of the creation data.
 */
export function madeOwnership(from) {
	const ownership = handedOn(from.ownership);
	return ownership ? { ownership } : {};
}

/**
 * A steed or follower is one creature, so its Token is its sheet from the
 * start. One already in the world is linked as it's taken on (knight-token-link.js).
 * @param {object} [prototypeToken] What it's made from says of its Token.
 * @returns {{prototypeToken: object}} Part of the creation data.
 */
export const madeLinked = (prototypeToken) => ({ prototypeToken: { ...prototypeToken, actorLink: true } });

/**
 * The ownership a Knight's companion is given when the Referee links them:
 * what they had, raised to whatever the Knight's players have, so a player
 * can see and play the Squire, steed or follower their Knight was given, and
 * the rest of the table can look at them where it can look at the Knight.
 * @param {Actor} companion
 * @param {Actor} knight
 * @returns {object} An update, empty for a player, who can't hand ownership on.
 */
export function sharedOwnership(companion, knight) {
	if (!game.user.isGM) return {};
	const ownership = raisedOwnership(companion.ownership, knight.ownership, true);
	return ownership ? { ownership } : {};
}

/**
 * Whether any player who has the Knight has less of their companion, so
 * there's something for the Referee to share. A Referee sees everything, and
 * ownership still names users since deleted, so neither goes without.
 * @param {Actor} companion
 * @param {Actor} knight
 * @returns {boolean}
 */
export function isUnshared(companion, knight) {
	const isPlayer = (id) => game.users.get(id)?.isGM === false;
	const players = Object.entries(knight.ownership ?? {}).filter(([id]) => id === "default" || isPlayer(id));
	return raisedOwnership(companion.ownership, Object.fromEntries(players), true) !== null;
}

/**
 * Ownership raised so each user has at least what another gives them. Someone
 * already in the world has their default raised no further than a look: riding
 * with a Knight shows them to whoever can look at that Knight, and hands them
 * to nobody but the Knight's own players.
 * @param {Record<string, number>} [ownership]
 * @param {Record<string, number>} [to]
 * @param {boolean} [taken] They were already in the world, rather than just made, whose default madeOwnership gives whole.
 * @returns {Record<string, number>|null} The raised ownership, or null where nobody rises.
 */
function raisedOwnership(ownership = {}, to = {}, taken = false) {
	const raised = { ...ownership };
	let changed = false;
	for (const [user, given] of Object.entries(to ?? {})) {
		const level = user === "default" && taken ? Math.min(given, OWNERSHIP.OBSERVER) : given;
		if ((raised[user] ?? 0) >= level) continue;
		raised[user] = level;
		changed = true;
	}
	return changed ? raised : null;
}

/**
 * @param {Actor} domain
 * @returns {Actor[]} The Knights sitting in its Circle.
 */
const circleKnights = (domain) => (domain.system?.council?.circle ?? []).map((id) => game.actors.get(id)).filter(isKnight);

/**
 * The ownership a Domain is founded with: its ruler's, and a look for the
 * players of each Knight in its Circle, who sit alongside the ruler (p20).
 * What everybody has of the ruler is carried too, so a Domain is looked at by
 * whoever can look at the Knight who rules it (knights-seen.js).
 * @param {Actor} knight The ruler.
 * @param {Actor[]} circle
 * @returns {Record<string, number>}
 */
export function domainOwnership(knight, circle) {
	const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const ownership = foundry.utils.deepClone(knight.ownership ?? {});
	for (const user of circle.flatMap(playersOf)) ownership[user] = Math.max(ownership[user] ?? ownership.default ?? 0, OBSERVER);
	return ownership;
}

/**
 * Whether an actor belongs with a Knight or Domain, so the Referee may share
 * it as they do: a Squire serving the Knight, the steed they or their Squire
 * ride, a companion from their gear or a follower, theirs or their Squire's,
 * the Domain they rule, or a Warband the Domain mustered.
 * @param {Actor} actor
 * @param {Actor} from
 * @returns {boolean}
 */
export function belongsWith(actor, from) {
	if (from.type === "domain") return actor.getFlag?.(SYSTEM_ID, MUSTERED_FLAG) === from.id;
	if (!isKnight(from)) return false;
	if (actor.type === "domain") return from.system.domain === actor.uuid;
	if (actor.system?.isSquire) return actor.system.serves === from.uuid;
	const follows = actor.getFlag?.(SYSTEM_ID, COMPANION_FLAG);
	if (from.system.steed === actor.uuid || follows === from.id) return true;
	const squire = servingSquire(from, { living: false });
	return Boolean(squire) && (squire.system.steed === actor.uuid || follows === squire.id);
}

/**
 * @param {Actor} actor
 * @param {Actor} from The Knight or Domain it belongs with.
 * @param {boolean} [taken] Whether it was already in the world, rather than made for them.
 * @returns {Record<string, number>|null} The ownership the Referee would have given it, where that's more than it has.
 */
function ownershipFrom(actor, from, taken = false) {
	const to = actor.type === "domain" ? domainOwnership(from, circleKnights(actor)) : from.ownership;
	return raisedOwnership(actor.ownership, to, taken);
}

/** The query a player sends for what they've made, so it's shared as the Referee would have shared it. */
const SHARE_QUERY = `${SYSTEM_ID}.shareOwnership`;

/**
 * A player who makes a Squire, steed, companion, Warband or Domain owns it
 * alone, since only a GM may hand ownership on. Ask the active GM to share it
 * as they would have, so whoever else plays the Knight, or sits in the
 * Domain's Circle, sees it too. Nothing is asked where there's nothing more to share.
 * @param {(Actor|null)[]} actors Those made or taken, each belonging with `from`.
 * @param {Actor|null} from The Knight or Domain they belong with.
 * @param {object} [options]
 * @param {boolean} [options.taken] They were already in the world, so their default rises no further than a look.
 * @returns {Promise<boolean>} Whether all there was to share was shared.
 */
export async function shareMade(actors, from, { taken = false } = {}) {
	if (game.user.isGM || !from) return true;
	const shared = actors.filter((actor) => actor && ownershipFrom(actor, from, taken));
	if (!shared.length) return true;
	const asked = { fromId: from.id, actorIds: shared.map((actor) => actor.id), ...(taken ? { taken } : {}) };
	const notice = { absent: "share.needsReferee", data: { names: shared.map((actor) => actor.name).join(", ") } };
	return Boolean(await askActiveGMOrWarn(SHARE_QUERY, asked, `Couldn't share what belongs with ${from.name}`, notice));
}

/**
 * A player's Squire, steed, companion, Warband or Domain, shared by the GM who
 * was asked: only where the asker owns both it and the Knight or Domain it
 * belongs with, and only as far as the Referee would have shared it.
 * @param {{fromId?: string, actorIds?: string[], taken?: boolean}} data
 * @param {object} context
 * @returns {Promise<boolean>}
 */
export async function onShareQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker) return false;
	const from = game.actors.get(String(data?.fromId ?? ""));
	if (!from?.testUserPermission(asker, "OWNER")) return false;
	const actors = (Array.isArray(data?.actorIds) ? data.actorIds : []).map((id) => game.actors.get(String(id)));
	if (!actors.length || actors.some((actor) => !actor?.testUserPermission(asker, "OWNER") || !belongsWith(actor, from))) return false;
	const updates = actors.flatMap((actor) => {
		const ownership = ownershipFrom(actor, from, data?.taken === true);
		return ownership ? [{ _id: actor.id, ownership }] : [];
	});
	if (updates.length) await Actor.implementation.updateDocuments(updates);
	return true;
}

/** Answer players' sharing of what they've made. Called during init, with the other companion queries. */
export function registerShareQuery() {
	registerQuery(SHARE_QUERY, onShareQuery);
}
