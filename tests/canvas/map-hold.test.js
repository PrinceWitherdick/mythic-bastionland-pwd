import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** One thing at a time has the map's next click, and lets go of everything it listened to. */

let board;
let keys;
let tornDown;

vi.mock("../../module/canvas/board.js", () => ({ watchBoard: (handlers) => { board.push(handlers); return () => board.splice(board.indexOf(handlers), 1); } }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));

const { holdMap } = await import("../../module/canvas/map-hold.js");
const { pickPoint } = await import("../../module/canvas/point-pick.js");

const event = (more = {}) => ({ preventDefault: vi.fn(), stopImmediatePropagation: vi.fn(), ...more });

/** Hold the map as a hex being asked for does, keeping how it was told to give up. */
function hold() {
	const told = [];
	const release = holdMap({ onPress: vi.fn(), onGiveUp: (how) => { told.push(how); release(); } });
	return { told, release };
}

beforeEach(() => {
	board = [];
	keys = [];
	tornDown = [];
	globalThis.window = { addEventListener: (_type, fn) => keys.push(fn), removeEventListener: (_type, fn) => keys.splice(keys.indexOf(fn), 1) };
	globalThis.Hooks = { on: (_name, fn) => { tornDown.push(fn); return fn; }, off: (_name, fn) => tornDown.splice(tornDown.indexOf(fn), 1) };
	globalThis.canvas = { ready: true, mousePosition: { x: 5, y: 6 } };
	globalThis.ui = { notifications: { info: vi.fn(() => "note"), remove: vi.fn() } };
});

afterEach(() => {
	tornDown[0]?.();
	for (const key of ["window", "Hooks", "canvas", "ui"]) delete globalThis[key];
});

describe("holding the map", () => {
	it("has whatever held it before give up quietly", () => {
		const first = hold();
		const second = hold();
		expect([first.told, second.told]).toEqual([[{ quiet: true }], []]);
		expect([board.length, keys.length, tornDown.length]).toEqual([1, 1, 1]);
		second.release();
		expect([board.length, keys.length, tornDown.length]).toEqual([0, 0, 0]);
	});

	it("gives up on Escape or a right click, and quietly where the Scene goes", () => {
		const escape = event({ key: "Escape" });
		const byKey = hold();
		keys[0](event({ key: "a" }));
		expect(byKey.told).toEqual([]);
		keys[0](escape);
		expect(byKey.told).toEqual([{ quiet: false }]);
		expect(escape.stopImmediatePropagation).toHaveBeenCalled();
		const byClick = hold();
		board[0].onRightClick();
		expect(byClick.told).toEqual([{ quiet: false }]);
		const byScene = hold();
		tornDown[0]();
		expect(byScene.told).toEqual([{ quiet: true }]);
	});
});

describe("asking for a spot", () => {
	it("takes the one clicked, leaving the asking open over one that may not be taken", async () => {
		let may = false;
		const asked = pickPoint("Where?", () => may);
		board[0].onPress(event({ button: 0 }));
		expect(board).toHaveLength(1);
		may = true;
		board[0].onPress(event({ button: 0 }));
		await expect(asked).resolves.toEqual({ x: 5, y: 6 });
		expect(ui.notifications.remove).toHaveBeenCalledWith("note");
		expect(board).toHaveLength(0);
	});

	it("gives up where a hex is asked for instead, and has a hex being asked for give up", async () => {
		const asked = pickPoint("Where?");
		const hex = hold();
		await expect(asked).resolves.toBeNull();
		const again = pickPoint("Where?");
		expect(hex.told).toEqual([{ quiet: true }]);
		board[0].onRightClick();
		await expect(again).resolves.toBeNull();
	});
});
