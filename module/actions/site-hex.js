/**
 * The hex a Site is in, where the Referee has said: a Site is a place within
 * a Hex explored in more detail (p15), so its hex lists it in Places and the
 * Site names its hex. It's kept on the Site's Journal entry beside the Site
 * rather than in it, so the map's Undo never puts back a hex that has moved
 * since. Many Sites can share a hex, and a Site needn't have one.
 */
import { inputDialog } from "../apps/ui.js";
import { t } from "../chat/cards.js";
import { changesFlag, deletionUpdate } from "../compat.js";
import { hexKey, inRealm, parseHexKey } from "../rules/realm-geometry.js";
import { SYSTEM_ID } from "../system-id.js";
import { hexLabel } from "./hex-names.js";
import { isRealmScene, sceneGeometry } from "./realm.js";
import { SITE_FLAG, SITE_HEX_FLAG, isSiteEntry, siteHexValue } from "./sites.js";

/** Where the flag is written. */
const PATH = `flags.${SYSTEM_ID}.${SITE_HEX_FLAG}`;

/**
 * @typedef {{scene: Scene, hex: {col: number, row: number}}} SitePlace A hex of a Realm in the world.
 */

/**
 * @param {JournalEntry} entry
 * @returns {{scene: string, hex: string}|null} The Realm's id and the hex's key, as kept on the entry.
 */
export const siteHexFlag = (entry) => entry?.flags?.[SYSTEM_ID]?.[SITE_HEX_FLAG] ?? null;

/**
 * @param {JournalEntry} entry A Site's.
 * @returns {SitePlace|null} Null for a Site in no hex, or one whose Realm or hex is gone.
 */
export function siteHex(entry) {
	const flag = siteHexFlag(entry);
	const scene = flag?.scene ? game.scenes.get(flag.scene) : null;
	const hex = scene && isRealmScene(scene) ? parseHexKey(flag.hex) : null;
	return hex && inRealm(sceneGeometry(scene), hex) ? { scene, hex } : null;
}

/**
 * @param {SitePlace} place
 * @param {Scene|null} [shown] The Realm being looked at: a hex of any other is named with its Realm.
 * @returns {string} Such as "The Weeping Fen (Column 5, Row 7)".
 */
export function siteHexWords({ scene, hex }, shown = null) {
	const label = hexLabel(hex, scene);
	return shown?.id === scene.id ? label : t("siteHex.inRealm", { hex: label, realm: scene.name });
}

/**
 * @param {(entry: JournalEntry) => boolean} [keep] Which Sites.
 * @returns {JournalEntry[]} Every Site in the world, or only those, by name.
 */
export const everySite = (keep = () => true) => game.journal.filter((entry) => isSiteEntry(entry) && keep(entry))
	.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));

/** @returns {boolean} Whether the world has any Site. */
export const anySites = () => game.journal.some(isSiteEntry);

/**
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {JournalEntry[]} The Sites in one hex of a Realm, by name.
 */
export function sitesInHex(scene, hex) {
	const key = hexKey(hex);
	return everySite((entry) => {
		const flag = siteHexFlag(entry);
		return flag?.scene === scene.id && flag.hex === key;
	});
}

/**
 * The Sites in a hex this user can open: for a player, only those the Referee has shared.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {{uuid: string, name: string}[]}
 */
export const sitesOpenToMe = (scene, hex) => sitesInHex(scene, hex)
	.filter((entry) => entry.testUserPermission(game.user, "OBSERVER"))
	.map(({ uuid, name }) => ({ uuid, name }));

/**
 * Whether a change to a Site shows on a page open on one hex. Most don't: a
 * Site is written again for every point and line drawn on it, and its hex tells
 * only its name, who can open it and, to the Referee, how many of its points are found.
 * @param {JournalEntry} entry A Site's.
 * @param {object} changes From the update hook.
 * @param {string|null} realm The id of the Realm shown.
 * @param {string|null} hex The chosen hex's key.
 * @returns {boolean}
 */
export function siteChangeShows(entry, changes, realm, hex) {
	// Where it was before isn't said, so one put in a hex, moved or taken out may have left this one.
	if (changesFlag(changes, SITE_HEX_FLAG)) return true;
	const at = siteHexFlag(entry);
	if (!at || at.scene !== realm || at.hex !== hex) return false;
	return "name" in changes || "ownership" in changes
		|| (game.user.isGM && changes.flags?.[SYSTEM_ID]?.[SITE_FLAG]?.points !== undefined);
}

/**
 * Put a Site in a hex, or in none. GMs only.
 * @param {JournalEntry} entry A Site's.
 * @param {SitePlace|null} place
 * @returns {Promise<unknown>}
 */
export function setSiteHex(entry, place) {
	if (!game.user.isGM || !isSiteEntry(entry)) return Promise.resolve(null);
	return entry.update(place ? { [PATH]: siteHexValue(place.scene, place.hex) } : deletionUpdate(PATH));
}

/**
 * Ask which of the Sites already made are in a hex: those ticked are put
 * there, from whatever hex they were in, and those unticked are taken out of
 * it. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<boolean>} Whether any Site moved.
 */
export async function chooseSitesHere(scene, hex) {
	if (!game.user.isGM) return false;
	const here = new Set(sitesInHex(scene, hex).map(({ id }) => id));
	const sites = everySite().map((entry) => {
		const place = here.has(entry.id) ? null : siteHex(entry);
		return {
			id: entry.id,
			name: entry.name,
			checked: here.has(entry.id),
			detail: place ? t("siteHex.choose.at", { hex: siteHexWords(place, scene) }) : ""
		};
	});
	const data = await inputDialog({
		title: t("siteHex.choose.title", { hex: hexLabel(hex, scene) }),
		icon: "fa-solid fa-dungeon",
		template: "hex-sites",
		context: { sites },
		ok: { label: t("siteHex.choose.save") }
	});
	if (!data) return false;
	const updates = sites
		.filter(({ id, checked }) => game.journal.has(id) && Boolean(data[`site-${id}`]) !== checked)
		.map(({ id, checked }) => ({ _id: id, ...(checked ? deletionUpdate(PATH) : { [PATH]: siteHexValue(scene, hex) }) }));
	if (!updates.length) return false;
	await foundry.utils.getDocumentClass("JournalEntry").updateDocuments(updates);
	return true;
}
