/**
 * The pictures a Referee keeps with a hex of a Realm, such as a castle for a
 * Seat of Power, or with a Site, to show the players when the Company gets
 * there. A hex's are kept with the Referee's own hex lore until they're shown,
 * and from then a copy is held with what the players were told of the hex, so
 * they can look again; a Site's each say whether they're shown (sites.js).
 * This is what one picture is in any of them, and how a list of them changes.
 * Pure, so it can be tested without Foundry.
 */
import { oneLine, trimmedText } from "./text.js";

/**
 * How many pictures one hex keeps. The whole Scene rides to every client on
 * each change, so the list has an end.
 */
export const MAX_HEX_PICTURES = 12;

/** How long a picture's caption may run. */
export const MAX_PICTURE_CAPTION = 120;

/** How long a picture's path may be; anything longer isn't one a FilePicker gave. */
const MAX_PICTURE_SRC = 1000;

/**
 * @typedef {object} Picture
 * @property {string} id      So one can be shown, captioned or taken away without disturbing the rest.
 * @property {string} src     Its path, as the FilePicker gave it.
 * @property {string} [caption] A line the Referee wrote for it. Only a picture with one has it.
 */

/** @returns {string} A caption as it's kept: one line, trimmed and cut to length. */
export const cleanCaption = (caption) => oneLine(caption, MAX_PICTURE_CAPTION);

/**
 * @param {unknown} raw
 * @param {number} index Stands in for an id that went missing, unique within its list.
 * @returns {Picture|null} Null for anything without a path to a picture.
 */
export function normalisePicture(raw, index) {
	if (!raw || typeof raw !== "object") return null;
	const src = trimmedText(raw.src);
	if (!src || src.length > MAX_PICTURE_SRC) return null;
	const caption = cleanCaption(raw.caption);
	return { id: trimmedText(raw.id) || String(index), src, ...(caption ? { caption } : {}) };
}

/**
 * @param {unknown} raw
 * @param {(raw: unknown, index: number) => object|null} [read] Reads one of them.
 * @param {number} [max] How many are kept, where it isn't a hex that keeps them.
 * @returns {object[]} The pictures a record holds, each id once, the oldest dropping off past the cap.
 */
export function normalisePictures(raw, read = normalisePicture, max = MAX_HEX_PICTURES) {
	const seen = new Set();
	return (Array.isArray(raw) ? raw : []).map(read).filter((picture) => {
		if (!picture || seen.has(picture.id)) return false;
		seen.add(picture.id);
		return true;
	}).slice(-max);
}

/**
 * @param {Picture} picture
 * @returns {{id: string, src: string, caption: string}} The picture as a window draws it: only what a player may
 *   see of it, its caption there whether or not it has one.
 */
export const drawnPicture = ({ id, src, caption = "" }) => ({ id, src, caption });

/**
 * @template {Picture} T
 * @param {T[]} list The Referee's pictures of one thing, as its window lists them.
 * @param {number} max How many it may hold.
 * @returns {{list: T[], full: boolean, max: number, maxCaption: number}} What the `bastionland.picture-tiles`
 *   partial draws them from, and whether there's room for another.
 */
export const picturesContext = (list, max) => ({ list, full: list.length >= max, max, maxCaption: MAX_PICTURE_CAPTION });

/**
 * @template {Picture} T
 * @param {T[]} pictures
 * @param {T|null} picture One read already, to go after the rest.
 * @param {number} max How many the list may hold.
 * @returns {T[]} The list itself for no picture, one it has already, or when it's full.
 */
export function picturesWith(pictures, picture, max) {
	if (!picture || pictures.length >= max || pictures.some(({ id, src }) => id === picture.id || src === picture.src)) return pictures;
	return [...pictures, picture];
}

/**
 * @template {Picture} T
 * @param {T[]} pictures
 * @param {string} id
 * @returns {T[]} The list itself where it has no such picture.
 */
export const picturesWithout = (pictures, id) => (pictures.some((picture) => picture.id === id) ? pictures.filter((picture) => picture.id !== id) : pictures);

/**
 * Write the line under a picture. Rubbing it out takes it away.
 * @param {Picture[]} pictures
 * @param {string} id
 * @param {string} caption
 * @returns {Picture[]} The list itself where it has no such picture, or it reads so already.
 */
export function picturesCaptioned(pictures, id, caption) {
	const picture = pictures.find((each) => each.id === id);
	const words = cleanCaption(caption);
	if (!picture || (picture.caption ?? "") === words) return pictures;
	const { caption: _was, ...rest } = picture;
	return pictures.map((each) => (each === picture ? { ...rest, ...(words ? { caption: words } : {}) } : each));
}
