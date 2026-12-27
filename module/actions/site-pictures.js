import { t } from "../chat/cards.js";
import { findSitePicture, shownSitePictures } from "../rules/sites.js";
import { sendPicture } from "./send-picture.js";
import { readSite } from "./sites.js";

/**
 * The pictures a Referee keeps with a Site and with its points, such as a gate
 * for the Site or a hoard for its treasure. Each is the Referee's own, in the
 * Site's key, until they show it: then it opens on the players' screens and is
 * kept under their map of the Site, for them to open again.
 *
 * The pictures themselves are part of the Site (rules/sites.js) and are
 * written by its sheet, one change after another with the rest, so Undo takes
 * them in. This is what goes on around those writes.
 */

/**
 * @param {JournalEntry} entry A Site's.
 * @returns {boolean} Whether every player can open the Site, and so look again at what they're shown of it.
 */
export const playersCanOpenSite = (entry) => game.users.filter((user) => !user.isGM).every((user) => entry.testUserPermission(user, "OBSERVER"));

/**
 * Open a picture of a Site on the screen of everyone signed in, and tell the
 * Referee what became of it. It's titled by the Site only where the players
 * can open the Site: its name is the Referee's own until they share it.
 * @param {JournalEntry} entry The Site's.
 * @param {{src: string, caption?: string}} picture One the players hold already.
 */
export function announceSitePicture(entry, picture) {
	const shared = playersCanOpenSite(entry);
	const sent = sendPicture({ src: picture.src, title: shared ? entry.name : t("sitePictures.untitled"), caption: picture.caption });
	const shown = shared ? "sitePictures.shown" : "sitePictures.shownNotShared";
	const waits = shared ? "sitePictures.keptForLater" : "sitePictures.keptNotShared";
	ui.notifications.info(t(sent ? shown : waits, { site: entry.name }));
}

/**
 * Open a picture of a Site larger. Whoever may change the Site opens any of
 * its pictures, with Show Players in the title bar for a Referee; a player
 * opens only what they were shown.
 * @param {JournalEntry} entry The Site's.
 * @param {string} id The picture's.
 * @param {object} [options]
 * @param {(() => unknown)|null} [options.share] What Show Players does, for a Referee.
 * @returns {Promise<Application|null>} Null where this user has no such picture.
 */
export async function openSitePicture(entry, id, { share = null } = {}) {
	const site = readSite(entry);
	const referee = Boolean(entry.isOwner);
	const picture = referee ? findSitePicture(site, id) : shownSitePictures(site).find((each) => each.id === id);
	if (!picture) return null;
	// Its window is loaded only when one is opened, so these actions load without the window classes.
	const { openArt } = await import("../apps/ArtPopout.js");
	return openArt({
		// One window for each Site's picture, so a picture kept with two Sites is shown for the one it was opened from.
		key: `${entry.id}-${picture.id}`,
		src: picture.src,
		title: entry.name,
		caption: picture.caption,
		icon: "fa-solid fa-dungeon",
		share: referee ? share : null
	});
}
