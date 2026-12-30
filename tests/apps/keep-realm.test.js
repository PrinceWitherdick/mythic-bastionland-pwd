import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROWS_SHOWN, askToKeepRealm as openWindow, keepRealmLines, rowsHeight, topClearOf } from "../../module/apps/keep-realm.js";
import { withBookText } from "../../module/rules/book-text.js";

const root = join(import.meta.dirname, "../..");
const lang = withBookText(JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
const format = (key, data) => String(lookup(key) ?? key).replace(/\{(\w+)\}/g, (_match, name) => data?.[name] ?? "");

/**
 * A rolled Realm, as far as the window reads one.
 * @param {object} [options]
 */
const fakeRealm = ({ seed = "abc123", holdings = 4, myths = 6, landmarks = 13, barriers = 24, rivers = [[{}, {}, {}]] } = {}) => ({
	seed,
	rivers,
	holdings: Array.from({ length: holdings }, (_, index) => ({ hex: { col: index, row: 1 } })),
	myths: Array.from({ length: myths }, (_, index) => ({ number: index + 1 })),
	landmarks: Array.from({ length: landmarks }, () => ({ type: "dwelling" })),
	barriers: Array.from({ length: barriers }, (_, index) => ({ edge: String(index) }))
});

/** A node the window writes a line into. */
const fakeNode = () => ({ textContent: "" });

/** The window as it stands on screen, with just enough of a button to press. */
function fakeWindow() {
	const nodes = {
		"[data-keep-again]": {
			dataset: {},
			disabled: false,
			classes: new Set(),
			classList: { add: (name) => nodes["[data-keep-again]"].classes.add(name), remove: (name) => nodes["[data-keep-again]"].classes.delete(name) },
			clicks: [],
			addEventListener: (_type, handler) => nodes["[data-keep-again]"].clicks.push(handler),
			// Pressing it waits on the roll, as a Referee pressing it can't.
			press: () => Promise.all(nodes["[data-keep-again]"].clicks.map((handler) => handler()))
		},
		"[data-keep-tally]": fakeNode(),
		"[data-keep-seed]": fakeNode(),
		"[data-keep-rolls]": {
			innerHTML: "",
			attributes: {},
			setAttribute: (name, value) => { nodes["[data-keep-rolls]"].attributes[name] = value; },
			removeAttribute: (name) => { delete nodes["[data-keep-rolls]"].attributes[name]; },
			style: {},
			/** @type {Record<string, Function[]>} What listens on the pictures, by the kind of event. */
			heard: {},
			addEventListener: (type, handler) => (nodes["[data-keep-rolls]"].heard[type] ??= []).push(handler),
			/** Something done to one of the pictures, or to nothing where `tile` is null. */
			send: (type, tile, more = {}) => (nodes["[data-keep-rolls]"].heard[type] ?? []).map((handler) => handler({ target: { closest: () => tile }, ...more })),
			// Clicking the picture at that place in the row waits on the Realm being laid, as a Referee clicking it can't.
			pick: (index) => Promise.all(nodes["[data-keep-rolls]"].send("click", { dataset: { keepRoll: String(index) } }))
		}
	};
	return {
		nodes,
		element: {
			querySelector: (selector) => nodes[selector] ?? null,
			getBoundingClientRect: () => ({ width: 340, height: 210 })
		},
		setPosition: vi.fn()
	};
}

/** The window the last call opened, once it has been rendered. */
let window_;
/** What the window was opened with. */
let options;
/** Presses the Keep button, closing the window. */
let keep;

/** Opens the window with what every Realm laid needs, for the tests that ask nothing of it. */
const askToKeepRealm = (given) => openWindow({ show: vi.fn(async (realm) => realm), sketch: () => "<svg></svg>", current: () => null, changedHook: "realmChanged", ...given });

beforeEach(() => {
	window_ = fakeWindow();
	options = null;
	// A 1000 by 1000 map drawn from 100, 100, in a browser 900 tall with no hotbar showing.
	globalThis.canvas = {
		ready: true,
		dimensions: { sceneRect: { x: 0, y: 0, width: 1000, height: 1000 } },
		primary: { getGlobalPosition: () => ({ x: 100, y: 100 }) },
		stage: { scale: { x: 1 } }
	};
	globalThis.document = { getElementById: () => null };
	globalThis.window = { innerHeight: 900 };
	globalThis.game = { i18n: { localize: (key) => lookup(key) ?? key, format } };
	globalThis.Hooks = { on: vi.fn(() => 1), off: vi.fn() };
	globalThis.ui = { notifications: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } };
	globalThis.foundry = {
		applications: {
			handlebars: { renderTemplate: vi.fn(async (_path, context) => JSON.stringify(context)) },
			api: {
				DialogV2: {
					wait: vi.fn(async (given) => {
						options = given;
						given.render({}, window_);
						return new Promise((resolve) => { keep = () => resolve("keep"); });
					})
				}
			}
		}
	};
});

afterEach(async () => {
	// The window is placed a moment after it opens, so that comes while there is still a browser to place it in.
	await new Promise((resolve) => { setTimeout(resolve, 0); });
	for (const name of ["canvas", "document", "window", "game", "ui", "foundry", "Hooks"]) delete globalThis[name];
});

describe("where the window stands in making a Realm", () => {
	const source = readFileSync(join(root, "module/actions/realm.js"), "utf8");
	const creating = source.slice(source.indexOf("export async function createRealmScene"), source.indexOf("async function refreshThumbnail"));

	it("asks before the Realm is pictured, given the Company or whispered as a key", () => {
		const asked = creating.indexOf("askToKeepRealm");
		expect(asked).toBeGreaterThan(-1);
		for (const after of ["refreshThumbnail(scene)", "placeCompanyAtStart", "postRealmKey"]) {
			expect(creating.indexOf(after), after).toBeGreaterThan(asked);
		}
	});

	it("asks only where something was rolled, not of a Realm drawn by hand", () => {
		expect(source).toContain("review: SETUP_PARTS.some((part) => rules.roll[part])");
	});

	// One roller, so a Realm rolled again from the window is the same in every way as one rerolled from the map.
	it("rolls again the way the Realm tools' Reroll does", () => {
		expect(creating).toContain("roll: () => lay((options) => rollRealmAgain(scene, options)),");
		expect(source.slice(source.indexOf("export async function rerollRealm"))).toContain("await rollRealmAgain(scene);");
	});

	// Myths settled by hand in the Myths window aren't thrown away by the next roll of the map.
	it("keeps the Myths once the Referee has settled any of them, and keeps its tally up with them", () => {
		expect(creating).toContain("settled ||= mythPicksKey(getRealm(scene)?.realm) !== mythPicksKey(rolled);");
		expect(creating).toContain("rolled = await put({ keepMyths: settled });");
		expect(source).toContain("changedHook: REALM_HISTORY_HOOK");
		expect(source).toContain("if (keepMyths) realm.myths = keepMythPicks(freshRandom(), g, realm, current.myths);");
	});
});

describe("what the window says about a rolled Realm", () => {
	it("counts what was laid on the map, and names the seed", () => {
		const { tally, seed } = keepRealmLines(fakeRealm());
		expect(seed).toBe("abc123");
		expect(tally).toContain("4 Holdings");
		expect(tally).toContain("6 Myths");
		expect(tally).toContain("13 Landmarks");
		expect(tally).toContain("24 Barriers");
	});

	it("says whether a river crosses the Realm, which is a reason to roll again", () => {
		expect(keepRealmLines(fakeRealm()).tally).toContain(lookup("bastionland.realm.keep.river"));
		expect(keepRealmLines(fakeRealm({ rivers: [] })).tally).toContain(lookup("bastionland.realm.keep.noRiver"));
		// A course of a single hex is no river, as the drawing tally counts them.
		expect(keepRealmLines(fakeRealm({ rivers: [[{}]] })).tally).toContain(lookup("bastionland.realm.keep.noRiver"));
		expect(keepRealmLines(fakeRealm({ rivers: [[{}, {}], [{}, {}]] })).tally).toContain("2 rivers");
	});
});

describe("keeping a rolled Realm", () => {
	it("keeps what's on the map when nothing is rolled again", async () => {
		const first = fakeRealm();
		const asked = askToKeepRealm({ realm: first, roll: vi.fn() });
		await Promise.resolve();
		keep();
		expect(await asked).toBe(first);
	});

	it("rolls another Realm onto the same Scene as often as it's asked, and keeps the last", async () => {
		const first = fakeRealm({ seed: "first1" });
		const second = fakeRealm({ seed: "second", landmarks: 10 });
		const third = fakeRealm({ seed: "third1", rivers: [] });
		const roll = vi.fn().mockResolvedValueOnce(second).mockResolvedValueOnce(third);
		const asked = askToKeepRealm({ realm: first, roll });
		await Promise.resolve();

		await window_.nodes["[data-keep-again]"].press();
		expect(window_.nodes["[data-keep-seed]"].textContent).toBe("second");
		expect(window_.nodes["[data-keep-tally]"].textContent).toContain("10 Landmarks");

		await window_.nodes["[data-keep-again]"].press();
		expect(roll).toHaveBeenCalledTimes(2);
		expect(window_.nodes["[data-keep-seed]"].textContent).toBe("third1");
		expect(window_.nodes["[data-keep-tally]"].textContent).toContain(lookup("bastionland.realm.keep.noRiver"));

		keep();
		expect(await asked).toBe(third);
	});

	it("holds the button while a Realm is being rolled, so two aren't set going at once", async () => {
		const button = window_.nodes["[data-keep-again]"];
		let land;
		const rolled = fakeRealm({ seed: "landed" });
		const roll = vi.fn(() => new Promise((resolve) => { land = () => resolve(rolled); }));
		const asked = askToKeepRealm({ realm: fakeRealm(), roll });
		await Promise.resolve();

		const pressed = button.press();
		expect(button.disabled).toBe(true);
		expect(button.classes.has("is-rolling")).toBe(true);
		// A second press while the first is still rolling rides the roll already going.
		const again = button.press();
		expect(roll).toHaveBeenCalledTimes(1);

		land();
		await Promise.all([pressed, again]);
		expect(button.disabled).toBe(false);
		expect(button.classes.has("is-rolling")).toBe(false);

		keep();
		expect(await asked).toBe(rolled);
	});

	it("waits on a roll set going as the window was closed", async () => {
		const first = fakeRealm({ seed: "first1" });
		const last = fakeRealm({ seed: "last12" });
		let land;
		const asked = askToKeepRealm({ realm: first, roll: () => new Promise((resolve) => { land = () => resolve(last); }) });
		await Promise.resolve();

		window_.nodes["[data-keep-again]"].press();
		// Closed while that Realm is still being written: what follows must take the Realm it lays down.
		keep();
		let settled = false;
		const kept = asked.then((realm) => { settled = true; return realm; });
		await Promise.resolve();
		expect(settled).toBe(false);

		land();
		expect(await kept).toBe(last);
	});

	it("keeps what's on the map when a roll fails, and says so", async () => {
		const first = fakeRealm();
		const roll = vi.fn(async () => { throw new Error("no room for a river"); });
		const asked = askToKeepRealm({ realm: first, roll });
		await Promise.resolve();

		vi.spyOn(console, "error").mockImplementation(() => {});
		await window_.nodes["[data-keep-again]"].press();
		expect(ui.notifications.error).toHaveBeenCalledWith(lookup("bastionland.realm.keep.failed"));
		expect(window_.nodes["[data-keep-again]"].disabled).toBe(false);

		keep();
		expect(await asked).toBe(first);
		vi.restoreAllMocks();
	});

	it("wears the system's own look, and closing it keeps the Realm rather than throwing", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn() });
		await Promise.resolve();
		expect(options.classes).toContain("bastionland-dialog");
		expect(options.rejectClose).toBe(false);
		// One button to have done with: rolling again is the window's own.
		expect(options.buttons.map((button) => button.action)).toEqual(["keep"]);
		keep();
		await asked;
	});

	it("says what a Realm rolled in play needs said, in place of a new Realm's own words", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn(), hint: "Said of a Realm in play." });
		await Promise.resolve();
		expect(JSON.parse(options.content).hint).toBe("Said of a Realm in play.");
		keep();
		await asked;

		const plain = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn() });
		await Promise.resolve();
		expect(JSON.parse(options.content).hint).toBe(lookup("bastionland.realm.keep.hint"));
		keep();
		await plain;
	});

	it("stands at the foot of the map, clear of it and of the hotbar", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn() });
		await Promise.resolve();
		// Centred on the map, and as low as the window's own height allows.
		expect(options.position).toMatchObject({ width: 340, left: 430 });
		expect(options.position.top).toBeLessThan(900);
		// Foundry puts it back where it was opened once its render hooks have run, so nothing is moved before then.
		expect(window_.setPosition).not.toHaveBeenCalled();
		await new Promise((resolve) => { setTimeout(resolve, 0); });
		// Placed again once it has been laid out and its height is known.
		expect(window_.setPosition).toHaveBeenCalledWith({ left: 430, top: 678 });
		keep();
		await asked;
	});
});

describe("going back to a Realm rolled earlier", () => {
	/** A picture that only says which Realm it's of. */
	const sketch = (realm) => `<svg data-seed="${realm.seed}"></svg>`;
	/** Lays the Realm asked for, and gives it back as laid. */
	const laying = () => vi.fn(async (realm) => realm);
	/** @returns {string[]} The seed of each Realm pictured in the row, in order. */
	const pictured = () => [...window_.nodes["[data-keep-rolls]"].innerHTML.matchAll(/data-seed="([^"]+)"/g)].map(([, seed]) => seed);
	/** @returns {number} Which picture in the row is marked as the Realm on the map. */
	const marked = () => window_.nodes["[data-keep-rolls]"].innerHTML.split("<button").slice(1).findIndex((button) => button.includes("is-shown"));

	it("pictures every Realm rolled, the one on the map marked", async () => {
		const roll = vi.fn().mockResolvedValueOnce(fakeRealm({ seed: "second" })).mockResolvedValueOnce(fakeRealm({ seed: "third1" }));
		const asked = askToKeepRealm({ realm: fakeRealm({ seed: "first1" }), roll, show: laying(), sketch });
		await Promise.resolve();
		expect(JSON.parse(options.content)).toMatchObject({ intro: lookup("bastionland.realm.keep.intro") });
		expect(pictured()).toEqual(["first1"]);
		expect(marked()).toBe(0);

		await window_.nodes["[data-keep-again]"].press();
		await window_.nodes["[data-keep-again]"].press();
		expect(pictured()).toEqual(["first1", "second", "third1"]);
		expect(marked()).toBe(2);
		// Each is a button named for the roll it was, pressed for the one on the map.
		const row = window_.nodes["[data-keep-rolls]"].innerHTML;
		expect(row).toContain('data-keep-roll="0" aria-pressed="false" aria-label="Roll 1"');
		expect(row).toContain('data-keep-roll="2" aria-pressed="true" aria-label="Roll 3"');
		keep();
		await asked;
	});

	it("lays the Realm clicked back on the map, says what it holds, and keeps it", async () => {
		const first = fakeRealm({ seed: "first1", landmarks: 13 });
		const second = fakeRealm({ seed: "second", landmarks: 10 });
		const show = laying();
		const asked = askToKeepRealm({ realm: first, roll: vi.fn().mockResolvedValueOnce(second), show, sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();
		expect(window_.nodes["[data-keep-seed]"].textContent).toBe("second");

		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(show).toHaveBeenCalledWith(first, { had: false });
		expect(window_.nodes["[data-keep-seed]"].textContent).toBe("first1");
		expect(window_.nodes["[data-keep-tally]"].textContent).toContain("13 Landmarks");
		// The one rolled after it is still there to go forward to.
		expect(pictured()).toEqual(["first1", "second"]);
		expect(marked()).toBe(0);

		await window_.nodes["[data-keep-rolls]"].pick(1);
		expect(show).toHaveBeenLastCalledWith(second, { had: false });
		expect(marked()).toBe(1);

		await window_.nodes["[data-keep-rolls]"].pick(0);
		keep();
		expect(await asked).toBe(first);
	});

	it("rolls on from a Realm gone back to, the new one at the end of the row", async () => {
		const roll = vi.fn().mockResolvedValueOnce(fakeRealm({ seed: "second" })).mockResolvedValueOnce(fakeRealm({ seed: "third1" }));
		const asked = askToKeepRealm({ realm: fakeRealm({ seed: "first1" }), roll, show: laying(), sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();
		await window_.nodes["[data-keep-rolls]"].pick(0);
		await window_.nodes["[data-keep-again]"].press();
		expect(pictured()).toEqual(["first1", "second", "third1"]);
		expect(marked()).toBe(2);
		keep();
		expect((await asked).seed).toBe("third1");
	});

	it("keeps the Realm as it's laid, where laying it changed it", async () => {
		const first = fakeRealm({ seed: "first1" });
		const laid = fakeRealm({ seed: "first1", myths: 3 });
		const asked = askToKeepRealm({ realm: first, roll: vi.fn().mockResolvedValueOnce(fakeRealm({ seed: "second" })), show: vi.fn(async () => laid), sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();
		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(window_.nodes["[data-keep-tally]"].textContent).toContain("3 Myths");
		keep();
		expect(await asked).toBe(laid);
	});

	it("keeps a Realm being left as it stands on the map, Myths settled since it was rolled and all", async () => {
		const first = fakeRealm({ seed: "first1" });
		const settled = fakeRealm({ seed: "first1", myths: 5 });
		const show = laying();
		// The Scene's own Realm: the first with its Myths settled, until another is rolled over it.
		let onMap = settled;
		const roll = vi.fn(async () => (onMap = fakeRealm({ seed: "second" })));
		const asked = askToKeepRealm({ realm: first, roll, show, sketch, current: () => onMap });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();
		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(show).toHaveBeenCalledWith(settled, { had: false });
		keep();
		await asked;
	});

	// Rolling clears the Scene's Undo, which calls the hook the window listens on while the new Realm is already on the map.
	it("doesn't take the Realm being rolled for the one being left, when the Scene says it changed mid-roll", async () => {
		const first = fakeRealm({ seed: "first1" });
		const second = fakeRealm({ seed: "second" });
		let changed;
		globalThis.Hooks = { on: vi.fn((_name, heard) => { changed = heard; return 7; }), off: vi.fn() };
		let onMap = first;
		const roll = vi.fn(async () => {
			onMap = second;
			changed();
			return second;
		});
		const show = laying();
		const asked = askToKeepRealm({ realm: first, roll, show, sketch, current: () => onMap, changedHook: "realmChanged" });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();
		expect(pictured()).toEqual(["first1", "second"]);

		// Myths settled with nothing being laid are still taken up.
		const settled = fakeRealm({ seed: "second", myths: 4 });
		onMap = settled;
		changed();
		expect(window_.nodes["[data-keep-tally]"].textContent).toContain("4 Myths");

		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(show).toHaveBeenCalledWith(first, { had: false });
		keep();
		await asked;
		expect(globalThis.Hooks.off).toHaveBeenCalledWith("realmChanged", 7);
	});

	it("heads the row with the Realm that stood before the roll, and says so when it's gone back to", async () => {
		const before = fakeRealm({ seed: "before" });
		const first = fakeRealm({ seed: "first1" });
		const show = laying();
		const asked = askToKeepRealm({ realm: first, had: [before], roll: vi.fn(), show, sketch });
		await Promise.resolve();
		expect(pictured()).toEqual(["before", "first1"]);
		expect(marked()).toBe(1);
		expect(JSON.parse(options.content).intro).toBe(lookup("bastionland.realm.keep.introHad"));
		const row = window_.nodes["[data-keep-rolls]"].innerHTML;
		expect(row).toContain(`data-keep-roll="0" aria-pressed="false" aria-label="${lookup("bastionland.realm.keep.had")}"`);
		expect(row).toContain('data-keep-roll="1" aria-pressed="true" aria-label="Roll 1"');

		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(show).toHaveBeenCalledWith(before, { had: true });
		await window_.nodes["[data-keep-rolls]"].pick(1);
		expect(show).toHaveBeenLastCalledWith(first, { had: false });
		keep();
		expect(await asked).toBe(first);
	});

	it("does nothing when the Realm already on the map is clicked", async () => {
		const show = laying();
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn(), show, sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-rolls]"].pick(0);
		await window_.nodes["[data-keep-rolls]"].pick(7);
		expect(show).not.toHaveBeenCalled();
		keep();
		await asked;
	});

	it("holds the row and the button while a Realm is laid, so two aren't set going at once", async () => {
		const first = fakeRealm({ seed: "first1" });
		let land;
		const show = vi.fn((realm) => new Promise((resolve) => { land = () => resolve(realm); }));
		const roll = vi.fn().mockResolvedValueOnce(fakeRealm({ seed: "second" }));
		const asked = askToKeepRealm({ realm: first, roll, show, sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();

		const button = window_.nodes["[data-keep-again]"];
		const row = window_.nodes["[data-keep-rolls]"];
		const picked = row.pick(0);
		expect(button.disabled).toBe(true);
		expect(row.attributes["aria-busy"]).toBe("true");
		// The die turns only for a roll.
		expect(button.classes.has("is-rolling")).toBe(false);
		// A roll asked for meanwhile rides the Realm already being laid.
		const pressed = button.press();
		expect(roll).toHaveBeenCalledTimes(1);

		// Closed while that Realm is still being written: what follows waits for it.
		keep();
		land();
		await Promise.all([picked, pressed]);
		expect(button.disabled).toBe(false);
		expect(row.attributes["aria-busy"]).toBeUndefined();
		expect(await asked).toBe(first);
	});

	it("keeps what's on the map when a Realm can't be brought back, and says so", async () => {
		const second = fakeRealm({ seed: "second" });
		const show = vi.fn(async () => { throw new Error("the Scene was deleted"); });
		const asked = askToKeepRealm({ realm: fakeRealm({ seed: "first1" }), roll: vi.fn().mockResolvedValueOnce(second), show, sketch });
		await Promise.resolve();
		await window_.nodes["[data-keep-again]"].press();

		vi.spyOn(console, "error").mockImplementation(() => {});
		await window_.nodes["[data-keep-rolls]"].pick(0);
		expect(ui.notifications.error).toHaveBeenCalledWith(lookup("bastionland.realm.keep.backFailed"));
		expect(marked()).toBe(1);
		keep();
		expect(await asked).toBe(second);
		vi.restoreAllMocks();
	});
});

describe("pointing at a Realm's small picture", () => {
	const sketch = (realm) => `<svg data-seed="${realm.seed}"></svg>`;
	/** A small picture as it stands in the window, with a drawing to copy. */
	const fakeTile = (seed) => {
		const tile = { seed, querySelector: (selector) => (selector === "svg" ? { cloneNode: () => ({ copyOf: seed }) } : null), contains: (node) => node === tile, matches: () => false };
		return tile;
	};

	beforeEach(() => {
		globalThis.game.tooltip = { activate: vi.fn(), deactivate: vi.fn() };
		globalThis.document.createElement = () => ({ className: "", children: [], append(...nodes) { this.children.push(...nodes); } });
	});

	it("has no words to show on hover, only a name for screen readers", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn(), show: vi.fn(), sketch });
		await Promise.resolve();
		const row = window_.nodes["[data-keep-rolls]"].innerHTML;
		expect(row).not.toContain("data-tooltip");
		expect(row).not.toContain("title=");
		expect(row).toContain('aria-label="Roll 1"');
		keep();
		await asked;
	});

	it("shows that Realm larger, and puts it away when the pointer leaves", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn(), show: vi.fn(), sketch });
		await Promise.resolve();
		const row = window_.nodes["[data-keep-rolls]"];
		const tile = fakeTile("first1");

		row.send("pointerover", tile);
		expect(game.tooltip.activate).toHaveBeenCalledTimes(1);
		const [onto, { html, cssClass, text }] = game.tooltip.activate.mock.calls[0];
		expect(onto).toBe(tile);
		// A copy of the drawing, handed over as an element: as markup, Foundry would clean the drawing out.
		expect(html.children).toEqual([{ copyOf: "first1" }]);
		expect(cssClass).toBe("bastionland-realm-larger");
		expect(text).toBeUndefined();

		// Moving about inside the same picture shows it once.
		row.send("pointerover", tile);
		row.send("pointerout", tile, { relatedTarget: tile });
		expect(game.tooltip.activate).toHaveBeenCalledTimes(1);
		expect(game.tooltip.deactivate).not.toHaveBeenCalled();

		row.send("pointerout", tile, { relatedTarget: {} });
		expect(game.tooltip.deactivate).toHaveBeenCalledTimes(1);
		// Pointed at the gap between two, nothing is shown.
		row.send("pointerover", null);
		expect(game.tooltip.activate).toHaveBeenCalledTimes(1);

		const next = fakeTile("second");
		row.send("pointerover", next);
		expect(game.tooltip.activate).toHaveBeenLastCalledWith(next, expect.objectContaining({ cssClass: "bastionland-realm-larger" }));
		keep();
		await asked;
		// Put away with the window.
		expect(game.tooltip.deactivate).toHaveBeenCalledTimes(2);
	});

	it("shows it for the keyboard's focus, but not for the focus a click leaves", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn(), show: vi.fn(), sketch });
		await Promise.resolve();
		const row = window_.nodes["[data-keep-rolls]"];
		const clicked = fakeTile("first1");
		row.send("focusin", clicked);
		expect(game.tooltip.activate).not.toHaveBeenCalled();

		const tabbedTo = { ...fakeTile("first1"), matches: (selector) => selector === ":focus-visible" };
		row.send("focusin", tabbedTo);
		expect(game.tooltip.activate).toHaveBeenCalledTimes(1);
		row.send("focusout", tabbedTo);
		expect(game.tooltip.deactivate).toHaveBeenCalledTimes(1);
		keep();
		await asked;
	});

	it("puts the larger picture away when the pictures are drawn again", async () => {
		const asked = askToKeepRealm({ realm: fakeRealm(), roll: vi.fn().mockResolvedValueOnce(fakeRealm({ seed: "second" })), show: vi.fn(), sketch });
		await Promise.resolve();
		window_.nodes["[data-keep-rolls]"].send("pointerover", fakeTile("first1"));
		await window_.nodes["[data-keep-again]"].press();
		expect(game.tooltip.deactivate).toHaveBeenCalledTimes(1);
		keep();
		await asked;
		// Nothing left to put away.
		expect(game.tooltip.deactivate).toHaveBeenCalledTimes(1);
	});
});

describe("the row of Realms in the window", () => {
	const template = readFileSync(join(root, "templates/dialogs/keep-realm.hbs"), "utf8");
	const styles = readFileSync(join(root, "styles/chat.css"), "utf8");

	// Foundry cleans a dialog's markup and drops any svg in it, so the pictures are drawn in once the window is up.
	it("is drawn by the window, into a row the template only names", () => {
		expect(template).toContain('data-keep-rolls role="group" aria-label="{{localize "bastionland.realm.keep.rolls"}}"');
		expect(template).not.toContain("<svg");
		expect(template.indexOf("data-keep-rolls")).toBeLessThan(template.indexOf("data-keep-again"));
	});

	it("wraps onto rows the window grows with, and scrolls past the height the window gives it", () => {
		const rule = styles.slice(styles.indexOf(".bastionland-keep-realm__rolls {"));
		const body = rule.slice(0, rule.indexOf("}"));
		expect(body).toContain("flex-wrap: wrap;");
		expect(body).toContain("overflow-y: auto;");
		// In the window's column it keeps its own height rather than being squeezed.
		expect(body).toContain("flex: none;");
		const picture = styles.slice(styles.indexOf(".bastionland-dialog .bastionland-keep-realm__roll {"));
		expect(picture.slice(0, picture.indexOf("}"))).toContain("flex: none;");
	});

	it("grows to four rows of pictures, measured from one of them", () => {
		expect(ROWS_SHOWN).toBe(4);
		// Four pictures 78.5 tall, three gaps of 5.6 between, and 3.2 of padding above and below.
		expect(rowsHeight({ tile: 78.5, gap: 5.6, padding: 6.4 })).toBe(338);
		expect(rowsHeight({ tile: 80 }, 2)).toBe(160);
	});

	it("moves a window that has grown up clear of the hotbar, and leaves one that stands clear", () => {
		// Its foot 12 clear of a hotbar at 800 is as low as it goes.
		expect(topClearOf({ top: 400, bottom: 788 }, 800)).toBeNull();
		expect(topClearOf({ top: 400, bottom: 872 }, 800)).toBe(316);
		// Never off the top of the screen.
		expect(topClearOf({ top: 30, bottom: 900 }, 800)).toBe(0);
		// A window not yet measured is left where it is.
		expect(topClearOf({ width: 340, height: 210 }, 800)).toBeNull();
	});

	it("frames the larger picture as a panel floating over the map", () => {
		const rule = styles.slice(styles.indexOf("#tooltip.bastionland-realm-larger {"));
		const body = rule.slice(0, rule.indexOf("}"));
		expect(body).toContain("max-width: none;");
		expect(body).toContain("border-radius: 6px;");
		expect(body).toContain("box-shadow: var(--bastionland-float);");
	});

	it("has words for each picture", () => {
		for (const key of ["rolls", "roll", "had", "intro", "introHad", "hintReroll", "backFailed"]) expect(lookup(`bastionland.realm.keep.${key}`), key).toEqual(expect.any(String));
		expect(lookup("bastionland.realm.keep.roll")).toContain("{number}");
	});
});

describe("a Realm rolled again from the map's tools", () => {
	const source = readFileSync(join(root, "module/actions/realm.js"), "utf8");
	const reroll = source.slice(source.indexOf("export async function rerollRealm"), source.indexOf("async function readPlayersMarks"));

	it("opens the same window, headed by the Realm the Scene had", () => {
		expect(reroll).toContain("realm: await roll(),");
		expect(reroll).toContain("had: [before],");
		expect(reroll).toContain("...onTheMap(scene)");
		expect(reroll.indexOf("askToKeepRealm")).toBeGreaterThan(reroll.indexOf("confirmDialog"));
	});

	// What each turn does is tried out in tests/actions/realm-reroll.test.js.
	it("pictures and whispers the key only once a Realm is kept, and not at all back at the Realm it had", () => {
		expect(reroll.indexOf("if (!turn.isBack()) await finishReroll(scene, seat);")).toBeGreaterThan(reroll.indexOf("await askToKeepRealm({"));
		// Only a Realm laid counts: a roll or a return that fails leaves things as they were.
		expect(reroll).toMatch(/const laid = await layKeptRealm\(scene, kept\);\r?\n\s*await \(had \? turn\.back\(\) : turn\.toNew\(\)\);/);
		expect(reroll).toMatch(/const rolled = await rollRealmAgain\(scene\);\r?\n\s*await turn\.toNew\(\);/);
	});

	it("opens one window to a Scene, however often the tool is pressed", () => {
		// Asked after in another tab first, so nothing is waited on between the check and the question or the window.
		expect(reroll).toMatch(/await askAnotherTab\(rerollPending\(scene\)\);\s*(?:\/\/[^\n]*\s*)?if \(rerollBarred\(scene\)\) return null;/);
		expect(source).toMatch(/function rerollBarred\(scene\) \{\r?\n\s*if \(lookingOver\.has\(scene\.id\)\) return true;/);
		expect(reroll).toContain("await lookOver(scene, async () => {");
	});

	// Re-roll, beside Place the Company over the map (module/apps/CompanyButton.js).
	it("goes straight to the window from the button over the map, unless the Realm is in play", () => {
		expect(reroll).toContain("export async function rerollRealm(scene, { unasked = false } = {}) {");
		expect(reroll).toContain("const inPlay = domains > 0 || Boolean(findCompanyToken(scene) || lastCompanyHex(scene));");
		expect(reroll).toMatch(/if \(!unasked \|\| inPlay\) \{\r?\n\s*const confirmed = await confirmDialog\(/);
		// Asked of both ways in at once, the second finds the window open.
		expect(reroll).toMatch(/if \(!confirmed\) return null;[\s\S]*?if \(rerollBarred\(scene\)\) return null;[\s\S]*?lookOver\(scene, /);
	});

	it("tells the button as the window opens and closes, from a new Realm as well", () => {
		const looking = source.slice(source.indexOf("async function lookOver(scene, work)"), source.indexOf("function realmSketcher"));
		// Told both ways, however the window is done with.
		expect(looking).toMatch(/lookingOver\.add\(scene\.id\);\s*Hooks\.callAll\(REALM_REVIEW_HOOK, scene\.id\);[\s\S]*finally \{\s*lookingOver\.delete\(scene\.id\);\s*Hooks\.callAll\(REALM_REVIEW_HOOK, scene\.id\);/);
		const creating = source.slice(source.indexOf("export async function createRealmScene"), source.indexOf("async function refreshThumbnail"));
		expect(creating).toContain("await lookOver(scene, () => askToKeepRealm({");
		// Nothing marks a Scene but the one that tells of it.
		expect(source.match(/lookingOver\.(add|delete)\(/g)).toHaveLength(2);
	});

	it("lays a Realm back whole, under the ids its Tiles had", () => {
		const laying = source.slice(source.indexOf("async function layKeptRealm"), source.indexOf("export function addNewRealmButton"));
		expect(laying).toContain("await writeRealm(scene, realm, g, textures, { replacing: true });");
		expect(laying).toContain("forgetRealmHistory(scene.id);");
		expect(laying).toContain("return getRealm(scene)?.realm ?? realm;");
	});
});
