import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savePlacesSizes, shiftBoxes, stretchBoxes, watchBoxes } from "../../module/apps/places-sizes.js";

let stored;
let observers;

/** A hex as drawn, with its note boxes; the browser writes a dragged height on the box's own style. */
function drawnHex(...names) {
	const boxes = names.map((name) => ({ name, style: { height: "" } }));
	return { boxes, querySelectorAll: () => boxes };
}

/** Drag a box, as the browser tells whoever is watching it. */
function drag(box, height) {
	box.style.height = height;
	for (const observer of observers) if (observer.watched.has(box)) observer.tell([{ target: box }]);
}

/** The heights a hex's boxes are given on being drawn afresh. */
function heightsOn(sceneId, key) {
	const hex = drawnHex("note", "secret", "party");
	stretchBoxes(hex, sceneId, key);
	return hex.boxes.map(({ style }) => style.height);
}

beforeEach(() => {
	vi.useFakeTimers();
	stored = {};
	observers = [];
	globalThis.ResizeObserver = class {
		watched = new Set();
		constructor(tell) {
			this.tell = tell;
			observers.push(this);
		}
		observe(box) { this.watched.add(box); }
		disconnect() { this.watched.clear(); }
	};
	globalThis.game = {
		world: { id: "world-a" },
		scenes: new Map([["realm", {}], ["other", {}]]),
		settings: { get: (_scope, key) => stored[key] ?? {}, set: vi.fn((_scope, key, value) => { stored[key] = structuredClone(value); }) }
	};
});

afterEach(() => {
	savePlacesSizes();
	vi.useRealTimers();
	delete globalThis.ResizeObserver;
	delete globalThis.game;
});

describe("the heights of a hex's note boxes", () => {
	it("are kept for the hex and box they were dragged on, and no other", () => {
		const hex = drawnHex("note", "secret", "party");
		watchBoxes(hex, "realm", "3,4");
		drag(hex.boxes[1], "240.4px");
		// Drawn again at once, before anything is saved.
		expect(heightsOn("realm", "3,4")).toEqual(["", "240px", ""]);
		expect(heightsOn("realm", "3,5")).toEqual(["", "", ""]);
		expect(heightsOn("other", "3,4")).toEqual(["", "", ""]);

		drag(hex.boxes[1], "300px");
		vi.advanceTimersByTime(500);
		expect(game.settings.set).toHaveBeenCalledTimes(1);
		expect(stored.placesSizes).toEqual({ "world-a": { boxes: { realm: { "3,4": { secret: 300 } } } } });
		expect(heightsOn("realm", "3,4")).toEqual(["", "300px", ""]);
	});

	it("aren't kept for a box only laid out, or drawn at the height it already has", () => {
		stored.placesSizes = { "world-a": { boxes: { realm: { "3,4": { note: 200 } } } } };
		const hex = drawnHex("note", "secret");
		stretchBoxes(hex, "realm", "3,4");
		watchBoxes(hex, "realm", "3,4");
		for (const observer of observers) observer.tell(hex.boxes.map((target) => ({ target })));
		vi.advanceTimersByTime(500);
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("stop being watched once the hex is drawn over", () => {
		const hex = drawnHex("note");
		watchBoxes(hex, "realm", "3,4")();
		drag(hex.boxes[0], "300px");
		expect(heightsOn("realm", "3,4")).toEqual(["", "", ""]);
	});

	it("leave every other world's alone, and drop those of a Realm deleted since", () => {
		stored.placesSizes = { "world-a": { boxes: { gone: { "1,1": { note: 200 } } } }, "world-b": { boxes: { theirs: { "1,1": { note: 200 } } } } };
		const hex = drawnHex("note");
		watchBoxes(hex, "realm", "3,4");
		drag(hex.boxes[0], "150px");
		savePlacesSizes();
		expect(stored.placesSizes).toEqual({
			"world-a": { boxes: { realm: { "3,4": { note: 150 } } } },
			"world-b": { boxes: { theirs: { "1,1": { note: 200 } } } }
		});
	});

	it("move with their hexes as the Realm is expanded", () => {
		stored.placesSizes = { "world-a": { boxes: { realm: { "3,4": { note: 200 }, "1,1": { secret: 250 } } } } };
		shiftBoxes("realm", { cols: 2, rows: 0 }, null);
		expect(heightsOn("realm", "5,4")).toEqual(["200px", "", ""]);
		expect(heightsOn("realm", "3,4")).toEqual(["", "", ""]);
		// Land taken away again takes its heights with it.
		shiftBoxes("realm", { cols: -4, rows: 0 }, null);
		expect(heightsOn("realm", "1,4")).toEqual(["200px", "", ""]);
		savePlacesSizes();
		expect(Object.keys(stored.placesSizes["world-a"].boxes.realm)).toEqual(["1,4"]);
	});
});
