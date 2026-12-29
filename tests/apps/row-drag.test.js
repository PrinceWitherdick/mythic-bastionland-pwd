import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAG_THRESHOLD, wireDragOnto, wireRowDrag } from "../../module/apps/row-drag.js";

/** Just enough of an element for the drag: events, classes, a style, and finding its row. */
class FakeElement extends EventTarget {
	constructor(name, parent = null) {
		super();
		this.name = name;
		this.parent = parent;
		this.classes = new Set();
		this.classList = {
			add: (name) => this.classes.add(name),
			remove: (name) => this.classes.delete(name),
			contains: (name) => this.classes.has(name)
		};
		this.style = { translate: "", removeProperty: (key) => { this.style[key] = ""; } };
	}

	closest(selector) {
		for (let node = this; node; node = node.parent) if (node.matches(selector)) return node;
		return null;
	}

	matches(selector) {
		return selector.split(",").some((part) => part.trim() === `.${this.name}`);
	}

	contains(other) {
		for (let node = other; node; node = node.parent) if (node === this) return true;
		return false;
	}

	// Enough for a copy to ride the pointer: where it is, its pictures, and being copied and put away.
	set className(value) {
		this.classes = new Set(value.split(" "));
	}

	box = { left: 100, top: 50, width: 80, height: 60 };
	children = [];
	attributes = new Map();
	getBoundingClientRect() {
		return this.box;
	}
	querySelectorAll() {
		return [];
	}
	cloneNode() {
		const copy = new FakeElement(this.name);
		for (const name of this.classes) copy.classes.add(name);
		copy.attributes = new Map(this.attributes);
		return copy;
	}
	removeAttribute(name) {
		this.attributes.delete(name);
	}
	append(child) {
		this.children.push(child);
		child.parent = this;
		child.box = { ...this.box, left: Number.parseFloat(child.style.left) || 0, top: Number.parseFloat(child.style.top) || 0 };
	}
	remove() {
		if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
		this.parent = null;
	}
}

let list;
let rows;
let under;
const dropped = vi.fn();

/** Send a pointer event to a target, bubbling up to the list as the browser would. */
function send(type, target, { x = 0, y = 0, button = 0, buttons = 1, pointerId = 1 } = {}) {
	const event = new Event(type, { bubbles: true, cancelable: true });
	Object.assign(event, { clientX: x, clientY: y, button, buttons, pointerId });
	Object.defineProperty(event, "target", { value: target });
	list.dispatchEvent(event);
	return event;
}

function click() {
	const event = new Event("click", { bubbles: true, cancelable: true });
	list.dispatchEvent(event);
	return event;
}

beforeEach(() => {
	vi.useFakeTimers();
	dropped.mockReset();
	list = new FakeElement("list");
	list.setPointerCapture = vi.fn();
	list.hasPointerCapture = () => false;
	list.ownerDocument = Object.assign(new EventTarget(), { elementFromPoint: () => under });
	rows = [1, 2, 3].map((number) => {
		const row = new FakeElement("row", list);
		row.number = number;
		row.pick = new FakeElement("pick", row);
		row.die = new FakeElement("die", row);
		return row;
	});
	rows[2].classList.add("is-empty");
	under = null;
	wireRowDrag(list, { rows: ".row", movable: (row) => !row.classList.contains("is-empty"), fixed: ".die", onDrop: dropped });
});

afterEach(() => {
	vi.useRealTimers();
});

describe("dragging a row onto another", () => {
	it("lets go onto the row beneath, marking it on the way, and swallows the click after", () => {
		send("pointerdown", rows[0].pick, { y: 10 });
		under = rows[1].pick;
		send("pointermove", list, { y: 40 });
		expect(rows[0].classList.contains("is-dragging")).toBe(true);
		expect(rows[0].style.translate).toBe("0 30px");
		expect(rows[1].classList.contains("is-drop-target")).toBe(true);
		expect(list.classList.contains("is-sorting")).toBe(true);
		send("pointerup", list, { y: 40 });
		expect(dropped).toHaveBeenCalledWith(rows[0], rows[1]);
		// Put back as it was.
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		expect(rows[1].classList.contains("is-drop-target")).toBe(false);
		expect(rows[0].style.translate).toBe("");
		expect(click().defaultPrevented).toBe(true);
		// Only the one click: the next is a click again.
		expect(click().defaultPrevented).toBe(false);
	});

	it("stops the browser dragging a row's picture as a file, which would end the drag", () => {
		// Nothing pressed here, so nothing of ours to protect.
		expect(send("dragstart", rows[0].pick).defaultPrevented).toBe(false);
		send("pointerdown", rows[0].pick);
		expect(send("dragstart", rows[0].pick).defaultPrevented).toBe(true);
		send("pointerup", list);
		expect(send("dragstart", rows[0].pick).defaultPrevented).toBe(false);
	});

	it("drops onto a number with no Myth, which can't itself be picked up", () => {
		send("pointerdown", rows[2].pick, { y: 0 });
		send("pointermove", list, { y: 40 });
		expect(rows[2].classList.contains("is-dragging")).toBe(false);
		send("pointerdown", rows[1].pick, { y: 0 });
		under = rows[2].pick;
		send("pointermove", list, { y: 40 });
		send("pointerup", list, { y: 40 });
		expect(dropped).toHaveBeenCalledWith(rows[1], rows[2]);
	});

	it("leaves a press that hardly moves a click", () => {
		send("pointerdown", rows[0].pick, { y: 10 });
		send("pointermove", list, { y: 10 + DRAG_THRESHOLD - 1 });
		send("pointerup", list);
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		expect(dropped).not.toHaveBeenCalled();
		expect(click().defaultPrevented).toBe(false);
	});

	it("forgets a press let go outside the list before it was a drag, or where nothing heard it", () => {
		send("pointerdown", rows[0].pick, { y: 0 });
		list.ownerDocument.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
		send("pointermove", list, { y: 40 });
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		// Let go outside the browser's window, the pointer comes back with no button held.
		send("pointerdown", rows[0].pick, { y: 0 });
		send("pointermove", list, { y: 40, buttons: 0 });
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		send("pointermove", list, { y: 80 });
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
	});

	it("never drags from a row's own buttons, or with any button but the first", () => {
		send("pointerdown", rows[0].die, { y: 0 });
		send("pointermove", list, { y: 40 });
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		send("pointerup", list);
		send("pointerdown", rows[0].pick, { y: 0, button: 2 });
		send("pointermove", list, { y: 40 });
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
	});

	it("drops onto nothing when let go over itself or outside the list, and puts the row back on a cancel", () => {
		send("pointerdown", rows[0].pick, { y: 0 });
		under = rows[0].pick;
		send("pointermove", list, { y: 40 });
		send("pointerup", list, { y: 40 });
		expect(dropped).not.toHaveBeenCalled();
		vi.runAllTimers();
		send("pointerdown", rows[0].pick, { y: 0 });
		under = rows[1].pick;
		send("pointermove", list, { y: 40 });
		send("pointercancel", list);
		expect(rows[0].classList.contains("is-dragging")).toBe(false);
		expect(rows[1].classList.contains("is-drop-target")).toBe(false);
		send("pointerup", list);
		expect(dropped).not.toHaveBeenCalled();
	});
});

describe("dragging a Myth of the table onto a row", () => {
	let grid;
	let cards;
	let body;
	let doc;
	const given = vi.fn();
	const started = vi.fn();

	/** Send a pointer event to the table, as the browser would. */
	function sendTo(type, target, { x = 0, y = 0, button = 0, pointerId = 1 } = {}) {
		const event = new Event(type, { bubbles: true, cancelable: true });
		Object.assign(event, { clientX: x, clientY: y, button, pointerId });
		Object.defineProperty(event, "target", { value: target });
		grid.dispatchEvent(event);
		return event;
	}

	beforeEach(() => {
		given.mockReset();
		started.mockReset();
		body = new FakeElement("body");
		doc = Object.assign(new EventTarget(), { body, createElement: (name) => new FakeElement(name), elementFromPoint: () => under });
		grid = new FakeElement("grid");
		grid.ownerDocument = doc;
		grid.setPointerCapture = vi.fn();
		cards = ["goblin", "taken"].map((name) => {
			const card = new FakeElement("card", grid);
			card.ownerDocument = doc;
			card.attributes.set("data-action", "pick");
			card.roll = name;
			return card;
		});
		cards[1].classList.add("is-taken");
		wireDragOnto(grid, { items: ".card", movable: (card) => !card.classList.contains("is-taken"), onto: list, rows: ".row", onStart: started, onDrop: given });
	});

	it("carries a copy of the card over the window and gives it to the row let go onto", () => {
		sendTo("pointerdown", cards[0], { x: 110, y: 60 });
		under = rows[1].pick;
		sendTo("pointermove", grid, { x: 20, y: 90 });
		expect(started).toHaveBeenCalledWith(cards[0]);
		const [ghost] = body.children;
		expect(ghost.classList.contains("bastionland-drag-ghost")).toBe(true);
		// The copy is drawn where the card is, isn't faded with it, and can't be pressed.
		expect(ghost.style.left).toBe("100px");
		expect(ghost.style.top).toBe("50px");
		expect(ghost.style.translate).toBe("-90px 30px");
		const [copy] = ghost.children;
		expect(copy.classList.contains("is-dragging")).toBe(false);
		expect(copy.attributes.has("data-action")).toBe(false);
		expect(cards[0].classList.contains("is-dragging")).toBe(true);
		expect(list.classList.contains("is-receiving")).toBe(true);
		expect(rows[1].classList.contains("is-drop-target")).toBe(true);
		sendTo("pointerup", grid, { x: 20, y: 90 });
		expect(given).toHaveBeenCalledWith(cards[0], rows[1]);
		expect(body.children).toEqual([]);
		expect(cards[0].classList.contains("is-dragging")).toBe(false);
		expect(list.classList.contains("is-receiving")).toBe(false);
		expect(rows[1].classList.contains("is-drop-target")).toBe(false);
	});

	it.each(["pointerup", "pointercancel", "lostpointercapture"])("puts the copy away when the table is drawn again mid-drag and the page gets the %s", (type) => {
		sendTo("pointerdown", cards[0], { x: 110, y: 60 });
		under = rows[1].pick;
		sendTo("pointermove", grid, { x: 20, y: 90 });
		expect(body.children).toHaveLength(1);
		// Another pointer's end isn't this drag's.
		doc.dispatchEvent(Object.assign(new Event(type), { pointerId: 2 }));
		expect(body.children).toHaveLength(1);
		doc.dispatchEvent(Object.assign(new Event(type), { pointerId: 1 }));
		expect(body.children).toEqual([]);
		expect(given).not.toHaveBeenCalled();
	});

	it("goes on when a finger's press is let go of by what it pressed, as the drag takes it over", () => {
		sendTo("pointerdown", cards[0], { x: 110, y: 60 });
		under = rows[1].pick;
		sendTo("pointermove", grid, { x: 20, y: 90 });
		sendTo("lostpointercapture", cards[0]);
		expect(body.children).toHaveLength(1);
		sendTo("pointerup", grid);
		expect(given).toHaveBeenCalledWith(cards[0], rows[1]);
	});

	it("gives it to nothing let go anywhere but a row, and never picks up a Myth the Realm has", () => {
		sendTo("pointerdown", cards[0], { x: 110, y: 60 });
		under = cards[0];
		sendTo("pointermove", grid, { x: 150, y: 90 });
		sendTo("pointerup", grid);
		expect(given).not.toHaveBeenCalled();
		vi.runAllTimers();
		sendTo("pointerdown", cards[1], { x: 110, y: 60 });
		under = rows[0].pick;
		sendTo("pointermove", grid, { x: 20, y: 90 });
		sendTo("pointerup", grid);
		expect(started).toHaveBeenCalledTimes(1);
		expect(given).not.toHaveBeenCalled();
	});
});
