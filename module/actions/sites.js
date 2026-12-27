import { addDirectoryButton } from "../apps/ui.js";
import { t } from "../chat/cards.js";
import { hexKey } from "../rules/realm-geometry.js";
import { emptySite, markedPoints, normaliseSite, siteChanges } from "../rules/sites.js";
import { SYSTEM_ID } from "../system-id.js";
import { JOURNAL_FOLDER_COLOR, flaggedFolder } from "./folders.js";

/** The flag a Site's Journal entry keeps the Site under. */
export const SITE_FLAG = "site";

/** The flag beside it saying which hex of which Realm the Site is in, `{scene, hex}` (actions/site-hex.js). */
export const SITE_HEX_FLAG = "siteHex";

/**
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}} hex
 * @returns {{scene: string, hex: string}} What that flag holds for a Site there.
 */
export const siteHexValue = (scene, hex) => ({ scene: scene.id, hex: hexKey(hex) });

/**
 * The sheet a Site's Journal entry opens with, named the way Foundry names a
 * registered sheet: the scope, then the class's name. Renaming the class would
 * quietly leave every Site opening as a blank Journal entry, so the boot test
 * holds the two together.
 */
export const SITE_SHEET_CLASS = `${SYSTEM_ID}.SiteSheet`;

/** Marks the Journal folder Sites are filed in, so it's found again whatever it's renamed to. */
const FOLDER_FLAG = "sitesFolder";

/**
 * @param {JournalEntry} entry
 * @returns {boolean} Whether the entry holds a Site.
 */
export const isSiteEntry = (entry) => Boolean(entry?.flags?.[SYSTEM_ID]?.[SITE_FLAG]);

/**
 * @param {JournalEntry} entry
 * @returns {import("../rules/sites.js").Site}
 */
export const readSite = (entry) => normaliseSite(entry?.flags?.[SYSTEM_ID]?.[SITE_FLAG]);

/**
 * @param {import("../rules/sites.js").Site} site
 * @returns {string} How many of its points the players have found, for the Referee alone: such as "2 of 6 points found".
 */
export function siteFoundWords(site) {
	const points = markedPoints(site).map((key) => site.points[key]);
	return points.length
		? t("gmToolkit.places.siteFound", { found: points.filter((point) => point.found).length, total: points.length })
		: t("gmToolkit.places.siteEmpty");
}

/** When the GM put a Site on the GM Toolkit's Tracking list, kept beside the Site rather than in it. */
const TRACKED_FLAG = "siteTracked";

/**
 * @param {JournalEntry} entry
 * @returns {number|null} When the GM chose to track the Site, or null when it isn't tracked.
 */
export const siteTrackedAt = (entry) => entry?.flags?.[SYSTEM_ID]?.[TRACKED_FLAG] ?? null;

/**
 * Put a Site on the GM Toolkit's Tracking list, or take it off.
 * @param {JournalEntry} entry
 * @param {boolean} tracked
 */
export const setSiteTracked = (entry, tracked) => tracked
	? entry.setFlag(SYSTEM_ID, TRACKED_FLAG, Date.now())
	: entry.unsetFlag(SYSTEM_ID, TRACKED_FLAG);

/**
 * @param {import("../rules/sites.js").Site} before
 * @param {import("../rules/sites.js").Site} after
 * @returns {Record<string, unknown>} An update for the Site's Journal entry that writes only what changed.
 */
export const siteUpdate = (before, after) => Object.fromEntries(Object.entries(siteChanges(before, after))
	.map(([path, value]) => [`flags.${SYSTEM_ID}.${SITE_FLAG}.${path}`, value]));

/**
 * The Journal folder Sites are filed in, made the first time it's wanted.
 * @returns {Promise<Folder|null>} Null when it couldn't be made, so the Site goes at the top level instead.
 */
const sitesFolder = () => flaggedFolder("JournalEntry", FOLDER_FLAG, true, { name: t("sites.folder"), color: JOURNAL_FOLDER_COLOR });

/**
 * Make a Journal entry for a new, empty Site and open it on the map. GMs only.
 * If it's closed with nothing drawn or written, the entry is deleted again.
 * @param {object} [at] The hex it's in, where it's made from one.
 * @param {Scene} [at.scene]
 * @param {{col: number, row: number}} [at.hex]
 * @returns {Promise<JournalEntry|null>}
 */
export async function newSite({ scene, hex } = {}) {
	if (!game.user.isGM) return null;
	const folder = await sitesFolder();
	const entry = await foundry.utils.getDocumentClass("JournalEntry").create({
		name: t("sites.defaultName"),
		folder: folder?.id ?? null,
		flags: {
			core: { sheetClass: SITE_SHEET_CLASS },
			[SYSTEM_ID]: {
				[SITE_FLAG]: emptySite(),
				...(scene && hex ? { [SITE_HEX_FLAG]: siteHexValue(scene, hex) } : {})
			}
		}
	});
	if (!entry) return null;
	entry.sheet.discardIfBlank = true;
	await entry.sheet.render({ force: true });
	return entry;
}

/**
 * Put New Site in the Journal directory's header, for GMs.
 * @param {HTMLElement} element The directory.
 */
export function addNewSiteButton(element) {
	if (!game.user.isGM) return;
	addDirectoryButton(element, {
		className: "bastionland-new-site",
		icon: "fa-solid fa-dungeon",
		label: t("sites.newSite"),
		onClick: () => newSite()
	});
}
