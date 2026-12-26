import { t } from "../chat/cards.js";
import { holdMap } from "./map-hold.js";

/**
 * Asking a user for a spot on the Scene they're viewing: a left click takes
 * the spot under the pointer, ahead of whatever tool is in hand, and a right
 * click, Escape or the Scene going away gives up. A right drag still pans.
 */

/**
 * @param {string} message What the standing notification asks for; how to stop is added to it.
 * @param {(point: {x: number, y: number}) => boolean} [allowed] Whether a spot may be taken. One that may not leaves the asking open.
 * @returns {Promise<{x: number, y: number}|null>} Null where they gave up, or there's no Scene to click.
 */
export function pickPoint(message, allowed = () => true) {
	if (!canvas?.ready) return Promise.resolve(null);
	return new Promise((resolve) => {
		const end = (point) => {
			release();
			ui.notifications.remove(note);
			resolve(point);
		};
		const release = holdMap({
			onPress: (event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.stopImmediatePropagation();
				const { x, y } = canvas.mousePosition;
				if (allowed({ x, y })) end({ x, y });
			},
			onGiveUp: () => end(null)
		});
		const note = ui.notifications.info(`${message} ${t("hexPick.stop")}`, { permanent: true });
	});
}
