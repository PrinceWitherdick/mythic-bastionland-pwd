import { watchBoard } from "./board.js";

/**
 * The map's next click, held by one thing at a time: a hex being asked for
 * (map-click.js) or a spot (point-pick.js). A right click, Escape or the Scene
 * going away gives up; a right drag still pans.
 */

/** @type {((how: {quiet: boolean}) => void)|null} Has whatever holds the map now give up. */
let giveUp = null;

/**
 * Hold the map, having whatever held it before give up quietly.
 * @param {object} options
 * @param {(event: PointerEvent) => void} options.onPress A press on the map, before the canvas sees it.
 * @param {(how: {quiet: boolean}) => void} options.onGiveUp Must let go. `quiet` where nobody gave up,
 *   but the Scene went or something else took the map.
 * @returns {() => void} Lets the map go.
 */
export function holdMap({ onPress, onGiveUp }) {
	giveUp?.({ quiet: true });
	const onKeyDown = (event) => {
		if (event.key !== "Escape") return;
		// Before Foundry takes the key for its own.
		event.preventDefault();
		event.stopImmediatePropagation();
		onGiveUp({ quiet: false });
	};
	const unwatch = watchBoard({ onPress, onRightClick: () => onGiveUp({ quiet: false }) });
	window.addEventListener("keydown", onKeyDown, true);
	const tearDown = Hooks.on("canvasTearDown", () => onGiveUp({ quiet: true }));
	giveUp = onGiveUp;
	return () => {
		unwatch();
		window.removeEventListener("keydown", onKeyDown, true);
		Hooks.off("canvasTearDown", tearDown);
		if (giveUp === onGiveUp) giveUp = null;
	};
}
