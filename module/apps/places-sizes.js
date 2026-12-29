import { read } from "../client-settings.js";
import { shiftHexKey } from "../rules/realm-growth.js";
import { SYSTEM_ID } from "../system-id.js";

// How large each person left the Places window, and the note boxes of each hex
// in it, so both open as they were left. Kept per browser, since it's a matter
// of the screen it's read on.

/**
 * Client setting holding the sizes. A client setting is one record per browser,
 * shared by every world it opens, so each world keeps its own entry:
 * `{ [worldId]: PlacesSizes }`.
 */
const PLACES_SIZES_SETTING = "placesSizes";

/** Wait this long after the last change before saving, so a drag saves once. */
const SAVE_DELAY_MS = 500;

/**
 * @typedef {object} PlacesSizes
 * @property {{width: number, height: number}} [window]
 * @property {Record<string, Record<string, Record<string, number>>>} [boxes] The height a box was dragged to, in
 *   pixels, by Scene id, hex key and the box's name.
 */

/** @type {Record<string, PlacesSizes>|null} Every world's sizes with what's changed since the last save, or null with nothing to save. */
let unsaved = null;

let saveTimer;

/** Register the setting, and save what's waiting as the page goes. Called during init. */
export function registerPlacesSizes() {
	game.settings.register(SYSTEM_ID, PLACES_SIZES_SETTING, {
		scope: "client",
		config: false,
		type: Object,
		default: {}
	});
	globalThis.window?.addEventListener?.("beforeunload", savePlacesSizes);
}

/** @returns {PlacesSizes} This world's sizes, with what's waiting to be saved. */
const sizesHere = () => (unsaved ?? read(PLACES_SIZES_SETTING, {}))[game.world?.id] ?? {};

/** @param {(sizes: PlacesSizes) => void} change Changes this world's sizes in place. */
function changeSizes(change) {
	unsaved ??= structuredClone(read(PLACES_SIZES_SETTING, {}));
	change(unsaved[game.world.id] ??= {});
	clearTimeout(saveTimer);
	saveTimer = setTimeout(savePlacesSizes, SAVE_DELAY_MS);
}

/** Save what's waiting now, as when the window closes. */
export function savePlacesSizes() {
	clearTimeout(saveTimer);
	if (!unsaved) return;
	const sizes = unsaved;
	unsaved = null;
	game.settings.set(SYSTEM_ID, PLACES_SIZES_SETTING, sizes);
}

/** @param {unknown} size */
const isSize = (size) => Number.isFinite(size) && size > 0;

/** @returns {{width: number, height: number}|null} The size the window was last left at, or null if it was never resized here. */
export function keptWindowSize() {
	const { width, height } = sizesHere().window ?? {};
	return isSize(width) && isSize(height) ? { width, height } : null;
}

/** @param {{width: number, height: number}} size */
export function keepWindowSize({ width, height }) {
	changeSizes((sizes) => { sizes.window = { width, height }; });
}

/**
 * Stretch a hex's note boxes to the heights they were dragged to.
 * @param {HTMLElement|null|undefined} detail The hex as drawn.
 * @param {string} sceneId
 * @param {string} key The hex's key.
 */
export function stretchBoxes(detail, sceneId, key) {
	const heights = sizesHere().boxes?.[sceneId]?.[key];
	if (!heights) return;
	for (const box of detail?.querySelectorAll("textarea[name]") ?? []) {
		if (isSize(heights[box.name])) box.style.height = `${heights[box.name]}px`;
	}
}

/**
 * Keep the height of each of a hex's note boxes as it's dragged. The browser
 * writes a dragged height on the box itself, so a box without one was only
 * ever laid out, never dragged.
 * @param {HTMLElement|null|undefined} detail The hex as drawn.
 * @param {string} sceneId
 * @param {string} key The hex's key.
 * @returns {() => void} Stops watching.
 */
export function watchBoxes(detail, sceneId, key) {
	if (typeof ResizeObserver !== "function") return () => {};
	const observer = new ResizeObserver((entries) => {
		for (const { target: box } of entries) {
			const height = Math.round(Number.parseFloat(box.style.height));
			if (isSize(height) && height !== sizesHere().boxes?.[sceneId]?.[key]?.[box.name]) keepBoxHeight(sceneId, key, box.name, height);
		}
	});
	for (const box of detail?.querySelectorAll("textarea[name]") ?? []) observer.observe(box);
	return () => observer.disconnect();
}

/**
 * @param {string} sceneId
 * @param {string} key
 * @param {string} name
 * @param {number} height
 */
function keepBoxHeight(sceneId, key, name, height) {
	changeSizes((sizes) => {
		sizes.boxes ??= {};
		// A Realm deleted since leaves nothing behind.
		for (const id of Object.keys(sizes.boxes)) if (!game.scenes.has(id)) delete sizes.boxes[id];
		((sizes.boxes[sceneId] ??= {})[key] ??= {})[name] = height;
	});
}

/**
 * Move the heights with their hexes after a Realm's hexes moved, as an
 * expansion to the north or west moves them.
 * @param {string} sceneId
 * @param {{cols: number, rows: number}} offset
 * @param {object|null} realm The Realm as it now is; the heights of a hex no longer on it are let go.
 */
export function shiftBoxes(sceneId, offset, realm) {
	const kept = sizesHere().boxes?.[sceneId];
	if (!kept) return;
	const moved = Object.entries(kept).map(([key, heights]) => [shiftHexKey(key, offset, realm), heights]).filter(([key]) => key);
	changeSizes((sizes) => { sizes.boxes[sceneId] = Object.fromEntries(moved); });
}
