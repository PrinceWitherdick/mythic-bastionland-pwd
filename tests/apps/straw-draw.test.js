import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bannerFor } from "../../module/rules/straw-art.js";
import { STRAW_SIZES, clearLift } from "../../module/rules/straws.js";

let kept = null;
let mayPull = true;
let still = true;
const pullStraw = vi.fn();
const clearDraw = vi.fn();
const sendLift = vi.fn();
vi.mock("../../module/actions/straws.js", () => ({
	STRAWS_HOOK: "strawDraw",
	STRAW_LIFT_HOOK: "strawLift",
	clearDraw: (...args) => clearDraw(...args),
	getDraw: () => kept,
	mayPullHere: () => mayPull,
	pullStraw: (...args) => pullStraw(...args),
	sendLift: (...args) => sendLift(...args)
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ reducesMotion: () => still }));

const { closeStrawDraw, showStrawDraw } = await import("../../module/apps/StrawDraw.js");

/** How tall the stand-in cup is, in pixels: a straw's lift is a share of it. */
const CUP_PX = 300;

/** Just enough of an element for the card to be built, found and handled. */
function fakeElement(tag) {
	const style = {};
	const node = {
		tag, id: "", className: "", textContent: "", innerHTML: "", dataset: {}, attributes: {}, children: [], listeners: {}, parent: null, tabIndex: undefined,
		style: { setProperty: (name, value) => { style[name] = value; }, getPropertyValue: (name) => style[name] ?? "" },
		classList: {
			contains: (name) => node.className.split(/\s+/).includes(name),
			add: (...names) => { for (const name of names) if (!node.classList.contains(name)) node.className = `${node.className} ${name}`.trim(); },
			remove: (...names) => { node.className = node.className.split(/\s+/).filter((name) => !names.includes(name)).join(" "); },
			toggle: (name, on = !node.classList.contains(name)) => { node.classList[on ? "add" : "remove"](name); }
		},
		append: (...kids) => { for (const kid of kids) kid.parent = node; node.children.push(...kids); },
		replaceChildren: (...kids) => { for (const kid of node.children) kid.parent = null; node.children = []; node.append(...kids); },
		remove: () => { if (node.parent) node.parent.children = node.parent.children.filter((kid) => kid !== node); node.parent = null; },
		setAttribute: (key, value) => { node.attributes[key] = value; },
		getAttribute: (key) => node.attributes[key] ?? null,
		querySelectorAll: (tagName) => node.children.filter((kid) => kid.tag === tagName),
		addEventListener: (type, handler) => { node.listeners[type] = handler; },
		getBoundingClientRect: () => ({ height: CUP_PX }),
		setPointerCapture: vi.fn(),
		releasePointerCapture: vi.fn(),
		all: (className) => node.children.flatMap((kid) => [...(kid.classList.contains(className) ? [kid] : []), ...kid.all(className)]),
		one: (className) => node.all(className)[0] ?? null
	};
	return node;
}

const drawers = ["a", "b", "c"].map((id) => ({ actorId: id, name: `Sir ${id}`, img: `${id}.webp` }));
const draw = (more = {}) => ({ id: "draw1", order: drawers, turn: 0, straws: [null, null, null], ended: false, ...more });

/** @type {Record<string, Function>} */
let hooks = {};
let body = null;
let head = null;

/**
 * @param {object} [options]
 * @param {string|null} [options.cupHeight] The cup's height as the page's stylesheets have it: "" without the
 *   card's own stylesheet loaded, or null where styles can't be read at all.
 * @param {boolean} [options.referee] Whether a Referee is connected.
 */
function installWorld({ isGM = false, now = draw(), cupHeight = "9rem", referee = true } = {}) {
	body = fakeElement("body");
	head = fakeElement("head");
	kept = now;
	hooks = {};
	globalThis.document = { createElement: (tag) => fakeElement(tag), body, head };
	if (cupHeight !== null) globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => (name === "--h" ? cupHeight : "") });
	globalThis.foundry = { utils: { escapeHTML: (text) => text } };
	globalThis.Hooks = { on: (name, handler) => { hooks[name] = handler; } };
	globalThis.game = { user: { isGM }, users: { activeGM: referee ? { id: "gm" } : null } };
	showStrawDraw();
	return body.children[0] ?? null;
}

const strawAt = (root, slot) => root.all("bastionland-straws__straw").find((node) => node.dataset.slot === String(slot));
const gripOf = (straw) => straw.one("bastionland-straws__grip");
const liftOf = (straw) => Number(straw.style.getPropertyValue("--lift"));
const press = (straw, y = 500) => gripOf(straw).listeners.pointerdown({ pointerId: 1, button: 0, clientX: 100, clientY: y, preventDefault: vi.fn() });
const moveTo = (straw, y) => gripOf(straw).listeners.pointermove({ pointerId: 1, clientX: 100, clientY: y });
const letGo = (straw) => gripOf(straw).listeners.pointerup({ pointerId: 1 });

beforeEach(() => {
	vi.useFakeTimers();
	for (const mock of [pullStraw, clearDraw, sendLift]) mock.mockReset();
	mayPull = true;
	still = true;
});

afterEach(() => {
	closeStrawDraw();
	hooks.strawDraw?.(null);
	vi.useRealTimers();
	for (const key of ["document", "foundry", "Hooks", "game", "getComputedStyle"]) delete globalThis[key];
});

describe("the card", () => {
	it("isn't put up with no draw", () => {
		expect(installWorld({ now: null })).toBeNull();
	});

	it("comes up over everything for a browser that loads in the middle of a draw", () => {
		const root = installWorld();
		expect(root.id).toBe("bastionland-straws");
		expect(root.classList.contains("bastionland")).toBe(true);
		expect(root.attributes).toMatchObject({ role: "dialog", "aria-modal": "true" });
		expect(root.one("bastionland-straws__card").classList.contains("bastionland-page")).toBe(true);
	});

	it("comes up when a draw starts, and goes when the cup is put away", () => {
		installWorld({ now: null });
		hooks.strawDraw(draw());
		expect(body.children).toHaveLength(1);
		hooks.strawDraw(null);
		expect(body.children).toHaveLength(0);
	});

	it("stands a straw in the cup for each still in it, between the cup's back and its front", () => {
		const root = installWorld({ now: draw({ straws: [null, { by: 0, short: false }, null], turn: 1 }) });
		const cup = root.one("bastionland-straws__cup");
		expect(cup.children.map((kid) => kid.className)).toEqual(["bastionland-straws__cup-back", "bastionland-straws__standing", "bastionland-straws__cup-front"]);
		expect(root.all("bastionland-straws__straw").map((node) => node.dataset.slot)).toEqual(["0", "2"]);
	});

	it("hangs a banner down each side, behind the straws", () => {
		const card = installWorld().one("bastionland-straws__card");
		const banners = card.children.slice(0, 2);
		expect(banners.map((node) => node.className)).toEqual(["bastionland-straws__banner is-left", "bastionland-straws__banner is-right"]);
		for (const node of banners) {
			expect(node.src).toBe(bannerFor("draw1"));
			// Only there to look at, so a screen reader passes over it.
			expect(node.alt).toBe("");
		}
	});

	it("says whose turn it is, and shows their picture", () => {
		const root = installWorld();
		expect(root.one("bastionland-straws__turn").textContent).toBe('straws.turn.yours {"name":"Sir a"}');
		expect(root.one("bastionland-straws__hint").textContent).toBe("straws.hint.pull");
		expect(root.one("bastionland-straws__face").src).toBe("a.webp");
	});

	it("tells someone watching who draws", () => {
		mayPull = false;
		const root = installWorld();
		expect(root.one("bastionland-straws__turn").textContent).toBe('straws.turn.theirs {"name":"Sir a"}');
		expect(root.one("bastionland-straws__hint").textContent).toBe("straws.hint.watch");
	});

	it("tells the Referee they can pull for the player", () => {
		const root = installWorld({ isGM: true });
		expect(root.one("bastionland-straws__turn").textContent).toBe('straws.turn.theirs {"name":"Sir a"}');
		expect(root.one("bastionland-straws__hint").textContent).toBe("straws.hint.referee");
	});

	it("hands the stylesheet its sizes", () => {
		const root = installWorld();
		for (const name of ["--straw-w", "--stem-x", "--cup-w", "--showing", "--long"]) expect(Number(root.style.getPropertyValue(name))).toBeGreaterThan(0);
	});
});

/*
 * Foundry reads a system's list of stylesheets when the world is launched. A world still running from
 * before the card's was listed built the card unstyled, where nobody could see it, while the draw it
 * showed went on and couldn't be called off (the user met this on 2026-12-21).
 */
describe("the card's stylesheet", () => {
	const SHEET = /^systems\/.+\/styles\/straws\.css$/;

	it("is loaded by the card itself when the page hasn't got it", () => {
		installWorld({ cupHeight: "" });
		expect(head.children).toHaveLength(1);
		const [link] = head.children;
		expect(link.tag).toBe("link");
		expect(link.rel).toBe("stylesheet");
		expect(link.attributes.href).toMatch(SHEET);
	});

	it("is the one system.json lists", () => {
		installWorld({ cupHeight: "" });
		const manifest = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", "system.json"), "utf8"));
		expect(manifest.styles.map((path) => `systems/${manifest.id}/${path}`)).toContain(head.children[0].attributes.href);
	});

	it("is left alone when the page has it", () => {
		installWorld();
		expect(head.children).toHaveLength(0);
	});

	it("is loaded once, however often the card is put up", () => {
		installWorld({ cupHeight: "" });
		hooks.strawDraw(null);
		hooks.strawDraw(draw({ id: "draw2" }));
		hooks.strawDraw(null);
		hooks.strawDraw(draw({ id: "draw3" }));
		expect(head.children).toHaveLength(1);
	});

	it("is left alone where the page's styles can't be read", () => {
		installWorld({ cupHeight: null });
		expect(head.children).toHaveLength(0);
		expect(body.children).toHaveLength(1);
	});
});

describe("the straw's picture", () => {
	// A path handed to the stylesheet in a variable is read from the stylesheet's folder, and nothing is drawn.
	it("is set on each straw itself, in the cup and out of it", () => {
		const root = installWorld({ now: draw({ straws: [null, { by: 0, short: false }, null], turn: 1 }) });
		const pictured = [...root.all("bastionland-straws__stalk"), ...root.all("bastionland-straws__pulled")];
		expect(pictured).toHaveLength(3);
		for (const node of pictured) expect(node.style.getPropertyValue("background-image")).toMatch(/^url\("systems\/.+\/assets\/straws\/straw\.webp"\)$/);
		expect(root.style.getPropertyValue("--straw-art")).toBe("");
	});

	it("is turned about for the straws on the cup's left, so their ears nod outward", () => {
		const root = installWorld();
		expect(root.all("bastionland-straws__stalk").map((node) => node.classList.contains("is-flipped"))).toEqual([true, false, false]);
	});
});

describe("whose straws they are", () => {
	it("lets whoever's turn it is take hold of any straw", () => {
		const root = installWorld();
		for (const straw of root.all("bastionland-straws__straw")) {
			expect(straw.classList.contains("is-live")).toBe(true);
			expect(straw.tabIndex).toBe(0);
			expect(straw.attributes["aria-disabled"]).toBe("false");
		}
	});

	it("leaves them out of reach of everyone else", () => {
		mayPull = false;
		const root = installWorld();
		const straw = strawAt(root, 1);
		expect(straw.classList.contains("is-live")).toBe(false);
		expect(straw.tabIndex).toBe(-1);
		expect(straw.attributes["aria-disabled"]).toBe("true");
		press(straw);
		moveTo(straw, 300);
		straw.listeners.keydown({ key: "Enter", preventDefault: vi.fn() });
		expect(liftOf(straw)).toBe(0);
		expect(pullStraw).not.toHaveBeenCalled();
	});
});

describe("pulling a straw", () => {
	it("follows the pointer up", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 470);
		// Thirty pixels of a three hundred pixel cup, along a straw that all but stands upright.
		expect(liftOf(straw)).toBeCloseTo(0.1, 3);
		expect(straw.classList.contains("is-held")).toBe(true);
		expect(gripOf(straw).setPointerCapture).toHaveBeenCalledWith(1);
		expect(pullStraw).not.toHaveBeenCalled();
	});

	it("never pushes one down into the cup", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 560);
		expect(liftOf(straw)).toBe(0);
	});

	it("drops it back when let go short of coming free, asking for nothing", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 470);
		letGo(straw);
		expect(liftOf(straw)).toBe(0);
		expect(straw.classList.contains("is-dropping")).toBe(true);
		expect(straw.classList.contains("is-held")).toBe(false);
		expect(pullStraw).not.toHaveBeenCalled();
		expect(sendLift).toHaveBeenLastCalledWith("draw1", 1, 0);
	});

	it("lets another be tried after one is put back", () => {
		const root = installWorld();
		press(strawAt(root, 0));
		moveTo(strawAt(root, 0), 480);
		letGo(strawAt(root, 0));
		press(strawAt(root, 2));
		moveTo(strawAt(root, 2), 470);
		expect(liftOf(strawAt(root, 2))).toBeGreaterThan(0.05);
		expect(liftOf(strawAt(root, 0))).toBe(0);
	});

	it("drops it back when the pointer is lost", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 470);
		gripOf(straw).listeners.pointercancel({ pointerId: 1 });
		expect(liftOf(straw)).toBe(0);
		expect(pullStraw).not.toHaveBeenCalled();
	});

	it("takes it once it is pulled far enough, and asks for the pull once", async () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		pullStraw.mockReturnValue(new Promise(() => {}));
		press(straw);
		moveTo(straw, 500 - STRAW_SIZES.take * CUP_PX - 5);
		moveTo(straw, 300);
		expect(pullStraw).toHaveBeenCalledTimes(1);
		expect(pullStraw).toHaveBeenCalledWith(1);
		expect(liftOf(straw)).toBe(STRAW_SIZES.take);
		expect(root.classList.contains("is-waiting")).toBe(true);
	});

	it("takes hold of no other while that pull is being answered", () => {
		const root = installWorld();
		pullStraw.mockReturnValue(new Promise(() => {}));
		press(strawAt(root, 1));
		moveTo(strawAt(root, 1), 300);
		press(strawAt(root, 0));
		moveTo(strawAt(root, 0), 300);
		strawAt(root, 2).listeners.keydown({ key: "Enter", preventDefault: vi.fn() });
		expect(pullStraw).toHaveBeenCalledTimes(1);
		expect(liftOf(strawAt(root, 0))).toBe(0);
	});

	it("puts it back if the pull wasn't made", async () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		pullStraw.mockResolvedValue(false);
		press(straw);
		moveTo(straw, 300);
		await vi.advanceTimersByTimeAsync(0);
		expect(liftOf(straw)).toBe(0);
		expect(straw.classList.contains("is-dropping")).toBe(true);
		expect(root.classList.contains("is-waiting")).toBe(false);
	});

	it("takes one outright from the keyboard", () => {
		const root = installWorld();
		pullStraw.mockReturnValue(new Promise(() => {}));
		const event = { key: " ", preventDefault: vi.fn() };
		strawAt(root, 2).listeners.keydown(event);
		expect(pullStraw).toHaveBeenCalledWith(2);
		expect(event.preventDefault).toHaveBeenCalled();
		strawAt(root, 0).listeners.keydown({ key: "a", preventDefault: vi.fn() });
		expect(pullStraw).toHaveBeenCalledTimes(1);
	});

	it("keeps Space from Foundry, which would pause the game, on the straws and the card's buttons", () => {
		const root = installWorld({ isGM: true });
		expect(strawAt(root, 1).dataset.keyboardFocus).toBe("true");
		expect(root.one("bastionland-straws__actions").children[0].dataset.keyboardFocus).toBe("true");
	});

	it("ignores any button but the first", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		gripOf(straw).listeners.pointerdown({ pointerId: 1, button: 2, clientX: 100, clientY: 500, preventDefault: vi.fn() });
		moveTo(straw, 300);
		expect(liftOf(straw)).toBe(0);
		expect(pullStraw).not.toHaveBeenCalled();
	});
});

describe("telling the other screens", () => {
	it("says where a held straw is, a few times a second and no oftener", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 490);
		moveTo(straw, 480);
		moveTo(straw, 470);
		expect(sendLift).not.toHaveBeenCalled();
		vi.advanceTimersByTime(60);
		expect(sendLift).toHaveBeenCalledTimes(1);
		expect(sendLift.mock.calls[0][0]).toBe("draw1");
		expect(sendLift.mock.calls[0][1]).toBe(1);
		expect(sendLift.mock.calls[0][2]).toBeCloseTo(0.1, 2);
	});

	it("says at once that a straw was taken", () => {
		const root = installWorld();
		pullStraw.mockReturnValue(new Promise(() => {}));
		press(strawAt(root, 1));
		moveTo(strawAt(root, 1), 300);
		expect(sendLift).toHaveBeenLastCalledWith("draw1", 1, STRAW_SIZES.take);
	});
});

describe("a straw moved on another screen", () => {
	it("moves here too, and falls back when it is dropped there", () => {
		mayPull = false;
		const root = installWorld();
		const straw = strawAt(root, 2);
		hooks.strawLift({ id: "draw1", slot: 2, lift: 0.12 });
		expect(liftOf(straw)).toBe(0.12);
		expect(straw.classList.contains("is-remote")).toBe(true);
		hooks.strawLift({ id: "draw1", slot: 2, lift: 0 });
		expect(liftOf(straw)).toBe(0);
		expect(straw.classList.contains("is-dropping")).toBe(true);
		expect(straw.classList.contains("is-remote")).toBe(false);
	});

	it("never comes further than a taken straw does, whatever is said", () => {
		mayPull = false;
		const root = installWorld();
		hooks.strawLift({ id: "draw1", slot: 2, lift: 9 });
		expect(liftOf(strawAt(root, 2))).toBe(STRAW_SIZES.take);
		hooks.strawLift({ id: "draw1", slot: 2, lift: -3 });
		expect(liftOf(strawAt(root, 2))).toBe(0);
	});

	it("is let by when it is of another draw, a straw not in the cup, or the one in hand", () => {
		const root = installWorld({ now: draw({ straws: [{ by: 0, short: false }, null, null], turn: 1 }) });
		hooks.strawLift({ id: "old", slot: 2, lift: 0.1 });
		hooks.strawLift({ id: "draw1", slot: 0, lift: 0.1 });
		expect(liftOf(strawAt(root, 2))).toBe(0);
		press(strawAt(root, 1));
		moveTo(strawAt(root, 1), 485);
		hooks.strawLift({ id: "draw1", slot: 1, lift: 0.19 });
		expect(liftOf(strawAt(root, 1))).toBeCloseTo(0.05, 2);
	});
});

describe("a straw pulled", () => {
	const afterOne = () => draw({ straws: [null, { by: 0, short: false }, null], turn: 1 });

	it("stands beside the cup at its length, with who drew it named", () => {
		const root = installWorld();
		hooks.strawDraw(afterOne());
		expect(root.all("bastionland-straws__straw")).toHaveLength(2);
		const [pulled] = root.all("bastionland-straws__pulled");
		expect(Number(pulled.style.getPropertyValue("--length"))).toBe(STRAW_SIZES.long);
		expect(pulled.classList.contains("is-short")).toBe(false);
		const [name] = root.all("bastionland-straws__name");
		expect(name.textContent).toBe("Sir a");
		expect(name.classList.contains("bastionland-pill")).toBe(true);
		expect(root.one("bastionland-straws__turn").textContent).toBe('straws.turn.yours {"name":"Sir b"}');
	});

	it("slides clear of the cup first, showing its length, where things may move", () => {
		still = false;
		const root = installWorld();
		const straw = strawAt(root, 1);
		hooks.strawDraw(draw({ straws: [null, { by: 0, short: true }, null], ended: true }));
		expect(straw.classList.contains("is-leaving")).toBe(true);
		expect(Number(straw.style.getPropertyValue("--length"))).toBe(STRAW_SIZES.short);
		expect(liftOf(straw)).toBeCloseTo(clearLift(true), 4);
		expect(root.all("bastionland-straws__pulled")).toHaveLength(0);
		// Nothing can be taken hold of while it does.
		press(strawAt(root, 0));
		moveTo(strawAt(root, 0), 300);
		expect(pullStraw).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		expect(root.all("bastionland-straws__pulled")).toHaveLength(1);
		expect(root.classList.contains("is-over")).toBe(true);
	});

	it("is shown at once to a browser that wasn't watching it leave", () => {
		still = false;
		const root = installWorld({ now: afterOne() });
		expect(root.all("bastionland-straws__pulled")).toHaveLength(1);
	});
});

describe("the short straw", () => {
	const ended = () => draw({ straws: [{ by: 0, short: false }, null, { by: 1, short: true }], turn: 1, ended: true });

	it("names who drew it, marks them, and stands shorter than the rest", () => {
		const root = installWorld({ now: ended() });
		expect(root.classList.contains("is-over")).toBe(true);
		expect(root.one("bastionland-straws__turn").textContent).toBe('straws.turn.short {"name":"Sir b"}');
		expect(root.one("bastionland-straws__face").src).toBe("b.webp");
		expect(root.all("bastionland-straws__pulled").map((node) => Number(node.style.getPropertyValue("--length")))).toEqual([STRAW_SIZES.long, STRAW_SIZES.short]);
		expect(root.all("bastionland-straws__name").map((node) => [node.textContent, node.classList.contains("is-active")])).toEqual([["Sir a", false], ["Sir b", true]]);
	});

	it("leaves the last straw in the cup out of reach", () => {
		const root = installWorld({ now: ended() });
		const straw = strawAt(root, 1);
		expect(straw.classList.contains("is-live")).toBe(false);
		straw.listeners.keydown({ key: "Enter", preventDefault: vi.fn() });
		expect(pullStraw).not.toHaveBeenCalled();
	});
});

describe("putting the cup away", () => {
	const ended = () => draw({ straws: [{ by: 0, short: true }, null, null], ended: true });
	const button = (root) => root.one("bastionland-straws__actions").children[0];

	it("gives a player no way to put it away during a draw, while a Referee is there", () => {
		const root = installWorld();
		expect(root.one("bastionland-straws__actions").children).toHaveLength(0);
	});

	it("lets the Referee call a draw off for everyone", () => {
		const root = installWorld({ isGM: true });
		expect(button(root).children[1].textContent).toBe("straws.callOff");
		expect(button(root).classList.contains("bastionland-button")).toBe(true);
		button(root).listeners.click();
		expect(clearDraw).toHaveBeenCalledTimes(1);
	});

	it("lets the Referee put an ended draw away for everyone", () => {
		const root = installWorld({ isGM: true, now: ended() });
		expect(button(root).children[1].textContent).toBe("straws.close");
		button(root).listeners.click();
		expect(clearDraw).toHaveBeenCalledTimes(1);
	});

	it("lets a player put an ended draw away on their own screen, and keeps it away", () => {
		const root = installWorld({ now: ended() });
		button(root).listeners.click();
		expect(clearDraw).not.toHaveBeenCalled();
		expect(body.children).toHaveLength(0);
		hooks.strawDraw(ended());
		expect(body.children).toHaveLength(0);
		// The next draw comes up as any does.
		hooks.strawDraw(draw({ id: "draw2" }));
		expect(body.children).toHaveLength(1);
	});

	/** A Referee connects, or the last of them goes. */
	const refereeIs = (here) => {
		game.users.activeGM = here ? { id: "gm" } : null;
		hooks.userConnected({ isGM: true }, here);
	};

	// Nobody can pull a straw or call the draw off then, and the wash covers everything, after a reload too.
	it("lets a player hide a draw left with no Referee, on their own screen, until one is back", () => {
		const root = installWorld({ referee: false });
		expect(button(root).children[1].textContent).toBe("straws.hide");
		button(root).listeners.click();
		expect(clearDraw).not.toHaveBeenCalled();
		expect(body.children).toHaveLength(0);
		// Another player coming or going brings nothing back.
		hooks.userConnected({ isGM: false }, true);
		hooks.strawDraw(draw());
		expect(body.children).toHaveLength(0);
		refereeIs(true);
		expect(body.children).toHaveLength(1);
		expect(body.children[0].one("bastionland-straws__actions").children).toHaveLength(0);
	});

	it("offers that as the Referee goes and takes it away as they return, leaving a straw in hand", () => {
		const root = installWorld();
		const straw = strawAt(root, 1);
		press(straw);
		moveTo(straw, 470);
		refereeIs(false);
		expect(button(root).children[1].textContent).toBe("straws.hide");
		expect(strawAt(root, 1)).toBe(straw);
		expect(liftOf(straw)).toBeCloseTo(0.1, 3);
		refereeIs(true);
		expect(root.one("bastionland-straws__actions").children).toHaveLength(0);
	});

	it("brings nothing back where the hidden draw was called off meanwhile", () => {
		button(installWorld({ referee: false })).listeners.click();
		kept = null;
		refereeIs(true);
		expect(body.children).toHaveLength(0);
	});

	it("draws every glyph so a screen reader passes over it", () => {
		const root = installWorld({ isGM: true });
		expect(button(root).children[0]).toMatchObject({ tag: "i", className: expect.stringMatching(/^fa-solid [a-z-]+$/), inert: true });
	});
});
