/**
 * A Knight is one person, so each of their Tokens is that person: Damage, a
 * Scar or a rest on the Token is on the sheet their player reads, and the other
 * way round. Foundry's default is the opposite, a Token that takes a copy of
 * its Actor and goes its own way, which suits a band of sentries and would
 * leave a Knight Slain on the map and unharmed on their sheet. NPC Knights are
 * people of their own too, so they are linked the same, and so are the steed a
 * Knight or Squire rides and the followers who ride with them. Every other NPC
 * keeps Foundry's default.
 */

import { t } from "../chat/cards.js";
import { isKnight } from "../rules/knight-types.js";
import { SYSTEM_ID } from "../system-id.js";
import { COMPANION_FLAG, linkedActor, writesAfter } from "./belonging.js";
import { worldKnights } from "./knights.js";

/** One-time world setup step linking the Knights made before this. */
export const KNIGHT_TOKEN_LINK_STEP = "knightTokenLink";

/** One-time world setup step linking the steeds ridden before this. */
export const STEED_TOKEN_LINK_STEP = "steedTokenLink";

/** One-time world setup step linking the followers taken on before this. */
export const FOLLOWER_TOKEN_LINK_STEP = "followerTokenLink";

/**
 * New Knights of either kind, Squires among them, get Tokens linked to their
 * sheet. A duplicate, a compendium entry or an imported file always says
 * actorLink, false by Foundry's default, so what the create data says is no
 * sign of a choice: every new Knight is linked, and one the Referee wants
 * unlinked is unlinked afterwards.
 */
export function registerKnightTokenLink() {
	Hooks.on("preCreateActor", (actor, data) => {
		if (!isKnight(actor) || foundry.utils.getProperty(data, "prototypeToken.actorLink") === true) return;
		actor.updateSource({ "prototypeToken.actorLink": true });
	});
}

/**
 * Whether an unlinked Token's copy of its Actor has gone its own way: marks,
 * scores or possessions changed on the Token alone.
 * @param {TokenDocument} token
 * @returns {boolean}
 */
function wentItsOwnWay(token) {
	const delta = token.delta?.toObject?.() ?? token.delta ?? {};
	return Object.keys(delta.system ?? {}).length > 0 || (delta.items?.length ?? 0) > 0;
}

/**
 * Knights already in the world: their prototype Tokens and the Tokens already
 * on a Scene are linked to their sheet. The sheet is the one that's kept. Where
 * a Token's own copy had come to differ, the Referee is told whose, since what
 * was marked on that Token alone no longer shows.
 * @returns {Promise<string[]>} The names of the Knights whose Token differed.
 */
export function linkExistingKnightTokens() {
	return linkTokensOf(
		game.actors.filter(isKnight),
		(scene) => scene.tokens.filter((token) => isKnight(game.actors.get(token.actorId))),
		(names) => t("knightTokenLink.differed", { names })
	);
}

/**
 * @param {Actor|null} companion
 * @returns {boolean} Whether it's an actor of the world's own, whose Tokens can be linked to it.
 */
const inWorld = (companion) => Boolean(companion) && !companion.pack && !companion.isToken;

/**
 * Link steeds and followers to their Tokens. Several unlinked Tokens of one
 * actor on a Scene are a herd or a band placed from it, with no telling which
 * of them rides with the Knight, so those are left as they are.
 * @param {Actor[]} companions
 * @returns {Promise<string[]>} The names of those whose Token differed.
 */
function linkCompanionTokens(companions) {
	const ids = new Set(companions.map((companion) => companion.id));
	return linkTokensOf(companions, (scene) => {
		const loose = scene.tokens.filter((token) => !token.actorLink && ids.has(token.actorId));
		return loose.filter((token) => loose.filter((other) => other.actorId === token.actorId).length === 1);
	}, (names) => t("companionTokenLink.differed", { names }));
}

/**
 * Link one steed or follower just taken. Every client hears of it, and one writes.
 * @param {Actor|null} companion
 * @param {string} userId Whoever made the change.
 */
function linkTaken(companion, userId) {
	if (!inWorld(companion) || companion.prototypeToken?.actorLink || !writesAfter(userId, companion)) return;
	linkCompanionTokens([companion]).catch((error) => console.error(`${SYSTEM_ID} | Couldn't link ${companion.uuid} to its Token`, error));
}

/**
 * Link the Token of a steed or follower to its sheet as a Knight or Squire
 * takes it on, as when it's dropped on their sheet. One made for them is linked
 * as it's made (madeLinked). A steed is named on its rider, a
 * follower carries its Knight's id. One let go stays linked. Called during init.
 */
export function registerCompanionTokenLink() {
	const link = (actor, changes, userId) => {
		const steed = changes.system?.steed;
		if (steed && isKnight(actor) && !actor.pack) linkTaken(linkedActor(steed), userId);
		if (changes.flags?.[SYSTEM_ID]?.[COMPANION_FLAG]) linkTaken(actor, userId);
	};
	Hooks.on("createActor", (actor, _options, userId) => link(actor, actor, userId));
	Hooks.on("updateActor", (actor, changes, _options, userId) => link(actor, changes, userId));
}

/**
 * A world setup step: every steed somebody rides already, linked as one newly taken is.
 * @returns {Promise<string[]>} The names of those whose Token differed.
 */
export function linkExistingSteedTokens() {
	const steeds = worldKnights().map((rider) => linkedActor(rider.system.steed)).filter(inWorld);
	return linkCompanionTokens([...new Set(steeds)]);
}

/**
 * A world setup step: every follower of a Knight still in the world, linked as one newly taken is.
 * @returns {Promise<string[]>} The names of those whose Token differed.
 */
export function linkExistingFollowerTokens() {
	return linkCompanionTokens(game.actors.filter((actor) => isKnight(game.actors.get(actor.getFlag?.(SYSTEM_ID, COMPANION_FLAG)))));
}

/**
 * Link actors' prototype Tokens, and their Tokens already on Scenes, to their
 * sheet, and tell whoever is at this client whose Token had marks of its own.
 * @param {Actor[]} actors
 * @param {(scene: Scene) => TokenDocument[]} tokensOn Their Tokens on a Scene; those linked already are left.
 * @param {(names: string) => string} differedWords What's said of those whose Token had come to differ.
 * @returns {Promise<string[]>} Their names.
 */
async function linkTokensOf(actors, tokensOn, differedWords) {
	const actorUpdates = actors
		.filter((actor) => !actor.prototypeToken.actorLink)
		.map((actor) => ({ _id: actor.id, "prototypeToken.actorLink": true }));
	if (actorUpdates.length) await Actor.implementation.updateDocuments(actorUpdates);

	const differed = new Set();
	const sceneUpdates = game.scenes
		.map((scene) => [scene, tokensOn(scene).filter((token) => !token.actorLink)])
		.filter(([, tokens]) => tokens.length);
	for (const [, tokens] of sceneUpdates) for (const token of tokens.filter(wentItsOwnWay)) differed.add(token.name);
	await Promise.all(sceneUpdates.map(([scene, tokens]) => scene.updateEmbeddedDocuments("Token", tokens.map((token) => ({ _id: token.id, actorLink: true })))));
	const names = [...differed];
	if (names.length) ui.notifications.warn(differedWords(names.join(", ")), { permanent: true });
	return names;
}
