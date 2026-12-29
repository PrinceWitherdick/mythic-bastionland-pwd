/**
 * Dragging with the pointer onto a row of a list, as The Realm's Myths does:
 * one of the Realm's rows onto another to trade two Myths' numbers, or a Myth
 * of the table onto a row to give it that number. It is the pointer's own drag,
 * not the browser's: Firefox won't start one from a button, and what's dragged
 * there is mostly button. A press that hardly moves is left a click; one that
 * moves further carries what was pressed with it, marks the row under it, and
 * lets go onto that row, and the click that would follow the release is swallowed.
 */

/** How far, in pixels, a press must move before it's a drag rather than a click. */
export const DRAG_THRESHOLD = 5;

/** The events that end a press, heard on the page too: before it is a drag, a press may be let go anywhere. */
const STRAY_ENDS = Object.freeze(["pointerup", "pointercancel", "lostpointercapture"]);

/**
 * @typedef {object} Carry How what's dragged follows the pointer.
 * @property {(item: HTMLElement) => void} start
 * @property {(item: HTMLElement, dx: number, dy: number) => void} move By how far the pointer has come since the press.
 * @property {(item: HTMLElement) => void} end
 */

/**
 * @param {HTMLElement} from Where the things dragged are.
 * @param {object} options
 * @param {string} options.items A selector for them.
 * @param {(item: HTMLElement) => boolean} options.movable Whether one may be picked up.
 * @param {string|null} [options.fixed] A selector for what in one is pressed, never dragged.
 * @param {HTMLElement} options.onto The list let go onto.
 * @param {string} options.rows A selector for its rows.
 * @param {Carry} options.carry
 * @param {(item: HTMLElement, row: HTMLElement) => unknown} options.onDrop
 */
function wirePointerDrag(from, { items, movable, fixed = null, onto, rows, carry, onDrop }) {
	/** @type {{pointerId: number, item: HTMLElement, x: number, y: number, dragging: boolean, target: HTMLElement|null}|null} */
	let press = null;

	const mark = (target) => {
		if (!press || press.target === target) return;
		press.target?.classList.remove("is-drop-target");
		press.target = target;
		target?.classList.add("is-drop-target");
	};

	const end = () => {
		if (!press) return;
		mark(null);
		if (press.dragging) carry.end(press.item);
		from.classList.remove("is-sorting");
		for (const type of STRAY_ENDS) from.ownerDocument.removeEventListener(type, onStrayEnd);
		if (from.hasPointerCapture?.(press.pointerId)) from.releasePointerCapture(press.pointerId);
		press = null;
	};

	// A window drawn again mid-drag takes `from` away with its listeners, and the drag's end then goes to the page.
	// What was under it is gone too, so it's let go onto nothing.
	const onStrayEnd = (event) => {
		if (event.pointerId !== press?.pointerId) return;
		if (event.type === "lostpointercapture" && event.target !== from && event.target !== from.ownerDocument) return;
		end();
	};

	// The release that ends a drag is followed by a click on whatever it ended over, which would press that.
	const swallowClick = () => {
		const swallow = (event) => {
			event.preventDefault();
			event.stopPropagation();
		};
		from.addEventListener("click", swallow, { capture: true, once: true });
		setTimeout(() => from.removeEventListener("click", swallow, { capture: true }), 0);
	};

	from.addEventListener("pointerdown", (event) => {
		if (press || event.button !== 0) return;
		const item = event.target.closest?.(items);
		if (!item || !from.contains(item) || !movable(item) || (fixed && event.target.closest(fixed))) return;
		press = { pointerId: event.pointerId, item, x: event.clientX, y: event.clientY, dragging: false, target: null };
		for (const type of STRAY_ENDS) from.ownerDocument.addEventListener(type, onStrayEnd);
	});

	// The browser would drag a picture itself, as a file, and cancel the pointer that's dragging the row.
	from.addEventListener("dragstart", (event) => {
		if (press) event.preventDefault();
	});

	from.addEventListener("pointermove", (event) => {
		if (event.pointerId !== press?.pointerId) return;
		// Let go where nothing here could hear it, such as outside the browser's window.
		if (event.buttons === 0) return end();
		const [dx, dy] = [event.clientX - press.x, event.clientY - press.y];
		if (!press.dragging) {
			if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
			press.dragging = true;
			from.setPointerCapture?.(event.pointerId);
			from.classList.add("is-sorting");
			carry.start(press.item);
		}
		carry.move(press.item, dx, dy);
		// What's carried takes no pointer, so what's found here is the row beneath it.
		const under = from.ownerDocument.elementFromPoint(event.clientX, event.clientY)?.closest?.(rows) ?? null;
		mark(under && under !== press.item && onto.contains(under) ? under : null);
	});

	from.addEventListener("pointerup", (event) => {
		if (event.pointerId !== press?.pointerId) return;
		const { dragging, item, target } = press;
		end();
		if (!dragging) return;
		swallowClick();
		if (target) onDrop(item, target);
	});

	from.addEventListener("pointercancel", (event) => {
		if (event.pointerId === press?.pointerId) end();
	});
	from.addEventListener("lostpointercapture", (event) => {
		// A finger is captured by what it pressed, which loses it as the drag takes over: that isn't the drag's end.
		if (event.target === from && event.pointerId === press?.pointerId && press.dragging) end();
	});
}

/**
 * Drag one row of a list onto another. The row itself rides the pointer, up
 * and down only.
 * @param {HTMLElement} list
 * @param {object} options
 * @param {string} options.rows A selector for the list's rows.
 * @param {(row: HTMLElement) => boolean} options.movable Whether a row may be picked up.
 * @param {(from: HTMLElement, to: HTMLElement) => unknown} options.onDrop A row let go onto another.
 * @param {string} [options.fixed] A selector for what in a row is pressed, never dragged, such as its own buttons.
 */
export function wireRowDrag(list, { rows, movable, onDrop, fixed }) {
	wirePointerDrag(list, {
		items: rows,
		movable,
		fixed,
		onto: list,
		rows,
		onDrop,
		carry: {
			start: (row) => row.classList.add("is-dragging"),
			move: (row, _dx, dy) => {
				row.style.translate = `0 ${dy}px`;
			},
			end: (row) => {
				row.classList.remove("is-dragging");
				row.style.removeProperty("translate");
			}
		}
	});
}

/**
 * A copy of what's dragged out of its own box, to ride the pointer over the
 * window: drawn at the size it is, pictures and all, since the box it came from
 * may have sized it. It stays in the window, so the window's styles still reach it.
 * @param {HTMLElement} item
 * @returns {HTMLElement}
 */
function ghostOf(item) {
	const box = item.getBoundingClientRect();
	const ghost = item.ownerDocument.createElement("div");
	ghost.className = "bastionland-page bastionland-drag-ghost";
	const copy = item.cloneNode(true);
	copy.removeAttribute("data-action");
	const pictures = item.querySelectorAll("img");
	copy.querySelectorAll("img").forEach((img, index) => {
		const size = pictures[index]?.getBoundingClientRect();
		if (size) Object.assign(img.style, { width: `${size.width}px`, height: `${size.height}px` });
	});
	ghost.append(copy);
	Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
	(item.closest(".application") ?? item.ownerDocument.body).append(ghost);
	// Where a window around it is what it's placed against, rather than the screen, it's moved back under the pointer.
	const placed = ghost.getBoundingClientRect();
	Object.assign(ghost.style, { left: `${2 * box.left - placed.left}px`, top: `${2 * box.top - placed.top}px` });
	return ghost;
}

/**
 * Drag something from one part of a window onto a row of a list in another.
 * A copy of it rides the pointer, and the thing itself stays put, marked.
 * @param {HTMLElement} from Where the things dragged are.
 * @param {object} options
 * @param {string} options.items A selector for them.
 * @param {(item: HTMLElement) => boolean} options.movable Whether one may be picked up.
 * @param {HTMLElement} options.onto The list let go onto.
 * @param {string} options.rows A selector for its rows.
 * @param {(item: HTMLElement, row: HTMLElement) => unknown} options.onDrop
 * @param {(item: HTMLElement) => void} [options.onStart] As the drag begins, such as to take down a hover preview.
 */
export function wireDragOnto(from, { items, movable, onto, rows, onDrop, onStart = () => {} }) {
	/** @type {HTMLElement|null} The copy riding the pointer, of the one thing that can be dragged at a time. */
	let ghost = null;
	wirePointerDrag(from, {
		items,
		movable,
		onto,
		rows,
		onDrop,
		carry: {
			start: (item) => {
				onStart(item);
				// Copied before it's marked, so the copy isn't faded with it.
				ghost = ghostOf(item);
				item.classList.add("is-dragging");
				onto.classList.add("is-receiving");
			},
			move: (_item, dx, dy) => {
				ghost.style.translate = `${dx}px ${dy}px`;
			},
			end: (item) => {
				item.classList.remove("is-dragging");
				onto.classList.remove("is-receiving");
				ghost?.remove();
				ghost = null;
			}
		}
	});
}
