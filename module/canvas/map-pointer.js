/**
 * Follow the pointer while it's over the canvas, for what the map shows of the
 * hex under it. Off the map, such as onto the sidebar or a window, nothing is
 * pointed at.
 * @param {() => void} update Called on every move over the canvas, and as the pointer leaves it.
 * @returns {{over: () => boolean, attach: () => void, detach: () => void}} Whether the pointer is over the canvas, and
 *   how to start and stop following it. Stopping is safe with the canvas already gone.
 */
export function watchPointer(update) {
	let over = false;
	const onMove = () => {
		over = true;
		update();
	};
	const onLeave = () => {
		over = false;
		update();
	};
	return {
		over: () => over,
		attach() {
			canvas.stage.on("pointermove", onMove);
			canvas.app?.view?.addEventListener("pointerleave", onLeave);
		},
		detach() {
			canvas?.stage?.off("pointermove", onMove);
			canvas?.app?.view?.removeEventListener("pointerleave", onLeave);
			over = false;
		}
	};
}
