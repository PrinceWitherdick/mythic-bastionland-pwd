import { t } from "../chat/cards.js";
import { captionPicture, removePicture } from "../rules/hex-lore.js";
import { captionShownPicture, hidePicture, showPicture } from "../rules/hex-shared.js";
import { MAX_HEX_PICTURES, drawnPicture, picturesContext } from "../rules/pictures.js";
import { viewWords } from "../rules/travels.js";
import { choosePicture } from "./choose-picture.js";
import { writeHexFlags } from "./hex-flags.js";
import { editHexLore, getHexRecord, keepHexPicture } from "./hex-lore.js";
import { hexLabel } from "./hex-names.js";
import { editHexShared, getHexSharedRecord } from "./hex-shared.js";
import { isRealmScene } from "./realm.js";
import { sendPicture } from "./send-picture.js";
import { playersHexView } from "./travels.js";

/**
 * The pictures a Referee keeps with a hex, such as a castle for a Seat of
 * Power. Each is the Referee's own, beside their notes on the hex, until they
 * show it: then it opens on the players' screens, and a copy is kept with
 * what they were told of the hex, for them to open again from Places.
 */

/** @returns {import("../rules/pictures.js").Picture[]} The Referee's pictures of a hex, oldest first. */
const keptPictures = (scene, hex) => getHexRecord(scene, hex)?.pictures ?? [];

/** @returns {object[]} The pictures of a hex the players hold, oldest shown first. */
const shownPictures = (scene, hex) => getHexSharedRecord(scene, hex)?.pictures ?? [];

/**
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {string} How the players know the hex, by which a picture of it is titled for them.
 */
const playersTitle = (scene, hex) => viewWords(playersHexView(scene, hex), t).title;

/**
 * The Referee's pictures of a hex for the Lay of the Land. Every one says
 * whether the players hold it.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {import("../rules/hex-lore.js").HexRecord|null} [record] The hex's lore, where the caller has it.
 * @returns {{list: {id: string, src: string, caption: string, shown: boolean}[], full: boolean, max: number, maxCaption: number}}
 */
export function hexPicturesContext(scene, hex, record = getHexRecord(scene, hex)) {
	const shown = new Set(shownPictures(scene, hex).map(({ id }) => id));
	const list = (record?.pictures ?? []).map((picture) => ({ ...drawnPicture(picture), shown: shown.has(picture.id) }));
	return picturesContext(list, MAX_HEX_PICTURES);
}

/**
 * Choose a picture to keep with a hex, through the FilePicker, which uploads
 * as well. It opens where the hex's last picture was chosen from.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<Application>|null} Null where nothing more can be kept.
 */
export function addHexPicture(scene, hex) {
	if (!game.user.isGM || !isRealmScene(scene)) return null;
	return choosePicture({
		read: () => ({ list: keptPictures(scene, hex), max: MAX_HEX_PICTURES }),
		full: "hexPictures.full",
		already: "hexPictures.already",
		keep: (picture) => keepHexPicture(scene, hex, picture)
	});
}

/**
 * Show the players a picture of a hex: it opens on the screen of everyone
 * signed in, titled by the hex as they know it, and is kept for them to open
 * again. With no one signed in it's kept all the same. A caption typed just
 * before is written first, as each write to the hex waits for the one before.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @returns {Promise<boolean>} Whether the players hold it now.
 */
export async function showHexPictureToPlayers(scene, hex, id) {
	if (!game.user.isGM || !isRealmScene(scene)) return false;
	await editHexShared(scene, (shared) => {
		const kept = keptPictures(scene, hex).find((each) => each.id === id);
		return kept ? showPicture(shared, hex, kept) : shared;
	});
	// A write refused, as while the Realm's map is being expanded, shows nothing: the players couldn't find it again.
	const picture = keptPictures(scene, hex).find((each) => each.id === id);
	if (!picture || !shownPictures(scene, hex).some((each) => each.id === id)) return false;
	// Read once it's kept, as the hex may be theirs to open only now.
	const title = playersTitle(scene, hex);
	const sent = sendPicture({ src: picture.src, title, caption: picture.caption });
	ui.notifications.info(t(sent ? "hexPictures.shown" : "hexPictures.keptForLater", { hex: title }));
	return true;
}

/**
 * Take a picture away from a hex, from the players as well where they hold it.
 * The file itself stays where it is.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @returns {Promise<boolean>} Whether anything was taken away.
 */
export const removeHexPicture = (scene, hex, id) => writeHexFlags(scene, [
	editHexLore.change((lore) => removePicture(lore, hex, id)),
	editHexShared.change((shared) => hidePicture(shared, hex, id))
]);

/**
 * Write the line under one of a hex's pictures, on the players' copy too where they hold it.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @param {string} caption
 * @returns {Promise<boolean>} Whether the caption changed.
 */
export const writeHexPictureCaption = (scene, hex, id, caption) => writeHexFlags(scene, [
	editHexLore.change((lore) => captionPicture(lore, hex, id, caption)),
	editHexShared.change((shared) => captionShownPicture(shared, hex, id, caption))
]);

/**
 * Open a picture of a hex larger. A Referee opens their own, with Show Players
 * in its title bar; a player opens only what they were shown.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} id The picture's.
 * @returns {Promise<Application|null>} Null where this user has no such picture.
 */
export async function openHexPicture(scene, hex, id) {
	if (!isRealmScene(scene)) return null;
	const gm = Boolean(game.user.isGM);
	const picture = (gm ? keptPictures(scene, hex) : shownPictures(scene, hex)).find((each) => each.id === id);
	if (!picture) return null;
	// Its window is loaded only when one is opened, so these actions load without the window classes.
	const { openArt } = await import("../apps/ArtPopout.js");
	return openArt({
		// One window for each hex's picture, so a picture kept with two hexes is shown for the one it was opened from.
		key: `${scene.id}-${hex.col}-${hex.row}-${picture.id}`,
		src: picture.src,
		title: gm ? hexLabel(hex, scene) : playersTitle(scene, hex),
		caption: picture.caption ?? "",
		share: gm ? () => showHexPictureToPlayers(scene, hex, id) : null
	});
}
