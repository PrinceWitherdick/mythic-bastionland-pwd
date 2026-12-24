import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CARD_MS } from "../../module/rules/pause-rules.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Invented words, as if read from the book. */
const WORDS = {
	"bastionland.pauseRules.cards.saves.text": "Roll low (p10).",
	"bastionland.pauseRules.cards.turns.text": "Walk, then act.",
	"bastionland.pauseRules.cards.feats.text": "Brag loudly."
};

vi.mock("../../module/book-art/book-text.js", () => ({ BOOK_TEXT_HOOK: "bookText" }));

/** An element, as far as the panel is one. */
class FakeElement {
	constructor(tag) {
		this.tag = tag;
		this.children = [];
		this.className = "";
		this.dataset = {};
		this.style = { setProperty: (name, value) => { this.style[name] = value; } };
		this.listeners = {};
		this.textContent = "";
		this.parent = null;
		const names = () => new Set(this.className.split(" ").filter(Boolean));
		const set = (change) => (name) => {
			const now = names();
			now[change](name);
			this.className = [...now].join(" ");
		};
		this.classList = { add: set("add"), remove: set("delete"), toggle: (name, on) => set(on ? "add" : "delete")(name), contains: (name) => names().has(name) };
	}

	get firstElementChild() {
		return this.children[0] ?? null;
	}

	append(...children) {
		for (const child of children) child.parent = this;
		this.children.push(...children);
	}

	before(sibling) {
		sibling.parent = this.parent;
		this.parent.children.splice(this.parent.children.indexOf(this), 0, sibling);
	}

	replaceChildren(...children) {
		this.children = [];
		this.append(...children);
	}

	remove() {
		this.parent.children = this.parent.children.filter((child) => child !== this);
	}

	addEventListener(name, listener) {
		this.listeners[name] = listener;
	}

	getBoundingClientRect() {
		return {};
	}
}

let rules;
let body;
let words;
let settings;
let hooks;

beforeEach(async () => {
	vi.resetModules();
	vi.useFakeTimers({ now: 60_000_000 * CARD_MS });
	body = new FakeElement("body");
	words = { ...WORDS };
	settings = {};
	hooks = {};
	globalThis.document = { body, getElementById: (id) => body.children.find((child) => child.id === id) ?? null, createElement: (tag) => new FakeElement(tag) };
	globalThis.Hooks = { on: (name, callback) => { hooks[name] = callback; } };
	globalThis.game = {
		ready: true,
		paused: true,
		view: "game",
		i18n: { localize: (key) => words[key] ?? (/\.text$|\.keywords\./.test(key) ? "" : key), format: (key) => words[key] ?? key },
		settings: { get: (_id, key) => settings[key] }
	};
	rules = await import("../../module/apps/pause-rules.js");
	rules.registerPauseRules();
});

afterEach(() => {
	vi.useRealTimers();
	for (const name of ["document", "Hooks", "game"]) delete globalThis[name];
});

const panel = () => body.children[0];
const shown = () => panel()?.firstElementChild.firstElementChild.children.map((child) => child.textContent);

describe("the Basic Rules while paused", () => {
	it("go up as the game is paused, and come down as it's taken up again", () => {
		hooks.pauseGame(true);
		expect(shown()).toHaveLength(2);
		game.paused = false;
		hooks.pauseGame(false);
		expect(body.children).toEqual([]);
		vi.advanceTimersByTime(CARD_MS * 3);
		expect(body.children).toEqual([]);
	});

	it("stand just ahead of Foundry's banner on the page, so one band goes behind both", () => {
		const banner = new FakeElement("figure");
		banner.id = "pause";
		body.append(new FakeElement("div"), banner);
		rules.showPauseRules();
		expect(body.children.indexOf(banner)).toBe(2);
		expect(body.children[1].classList.contains("bastionland-pause-rules")).toBe(true);
	});

	it("change slowly, fading between, and deal only cards whose words were read", () => {
		rules.showPauseRules();
		const seen = new Set([shown()[1]]);
		for (let turn = 0; turn < 2; turn++) {
			const before = shown()[1];
			// From one card's arrival to the next's leaving is a turn, less the fade it came in by.
			vi.advanceTimersByTime(turn ? CARD_MS - 1200 : CARD_MS);
			expect(panel().classList.contains("is-fading")).toBe(true);
			expect(shown()[1]).toBe(before);
			vi.advanceTimersByTime(1200);
			expect(panel().classList.contains("is-fading")).toBe(false);
			expect(shown()[1]).not.toBe(before);
			seen.add(shown()[1]);
		}
		// The book's reference to a page is left out: there's nothing here to click.
		expect([...seen].every((text) => ["Roll low.", "Walk, then act.", "Brag loudly."].includes(text))).toBe(true);
	});

	it("bring the next at once on a tap, and keep it up for a turn at least", () => {
		rules.showPauseRules();
		const tap = () => panel().firstElementChild.listeners.click();
		const first = shown()[1];
		vi.advanceTimersByTime(CARD_MS - 5000);
		tap();
		// A second tap while the first card is still leaving doesn't skip one.
		tap();
		expect(panel().style["--bastionland-pause-fade"]).toBe("200ms");
		vi.advanceTimersByTime(200);
		const second = shown()[1];
		expect(second).not.toBe(first);
		expect(panel().classList.contains("is-fading")).toBe(false);
		vi.advanceTimersByTime(CARD_MS);
		expect(shown()[1]).toBe(second);
		expect(panel().classList.contains("is-fading")).toBe(false);
		// The table has caught up: this one leaves with everyone else's, as slowly as ever.
		vi.advanceTimersByTime(4800);
		expect(panel().classList.contains("is-fading")).toBe(true);
		expect(panel().style["--bastionland-pause-fade"]).toBe("1200ms");
		vi.advanceTimersByTime(1200);
		expect(shown()[1]).not.toBe(second);
	});

	it("stay while the pointer rests on them, and move on once it leaves", () => {
		rules.showPauseRules();
		const { pointerenter, pointerleave, click } = panel().firstElementChild.listeners;
		const first = shown()[1];
		vi.advanceTimersByTime(CARD_MS - 1000);
		pointerenter();
		vi.advanceTimersByTime(CARD_MS * 10);
		expect(shown()[1]).toBe(first);
		expect(panel().classList.contains("is-fading")).toBe(false);
		// A tap still brings the next, which is held in its turn.
		click();
		vi.advanceTimersByTime(200);
		const second = shown()[1];
		expect(second).not.toBe(first);
		vi.advanceTimersByTime(CARD_MS * 10);
		expect(shown()[1]).toBe(second);
		// Its turn is long over, so it goes shortly after the pointer does.
		pointerleave();
		vi.advanceTimersByTime(1900);
		expect(panel().classList.contains("is-fading")).toBe(false);
		vi.advanceTimersByTime(100);
		expect(panel().classList.contains("is-fading")).toBe(true);
		vi.advanceTimersByTime(1200);
		expect(shown()[1]).not.toBe(second);
	});

	it("hold the next card when the pointer arrives as the last is leaving", () => {
		rules.showPauseRules();
		vi.advanceTimersByTime(CARD_MS + 500);
		panel().firstElementChild.listeners.pointerenter();
		vi.advanceTimersByTime(700);
		const next = shown()[1];
		expect(panel().classList.contains("is-fading")).toBe(false);
		vi.advanceTimersByTime(CARD_MS * 5);
		expect(shown()[1]).toBe(next);
	});

	it("aren't still held after a pause that ended under the pointer", () => {
		rules.showPauseRules();
		panel().firstElementChild.listeners.pointerenter();
		game.paused = false;
		hooks.pauseGame(false);
		game.paused = true;
		hooks.pauseGame(true);
		const first = shown()[1];
		vi.advanceTimersByTime((CARD_MS * 2) + 1200);
		expect(shown()[1]).not.toBe(first);
	});

	it("change by the clock again after taps, and come down with the pause", () => {
		rules.showPauseRules();
		for (let taps = 0; taps < 5; taps++) {
			panel().firstElementChild.listeners.click();
			vi.advanceTimersByTime(200);
		}
		const ahead = shown()[1];
		vi.advanceTimersByTime((2 * CARD_MS) + 1200);
		expect(shown()[1]).not.toBe(ahead);
		panel().firstElementChild.listeners.click();
		game.paused = false;
		hooks.pauseGame(false);
		vi.advanceTimersByTime(CARD_MS * 3);
		expect(body.children).toEqual([]);
	});

	it("say under each that a click brings the next", () => {
		rules.showPauseRules();
		expect(panel().firstElementChild.children.at(-1).textContent).toBe("bastionland.pauseRules.next");
	});

	it("are put up once, however often they're asked for", () => {
		rules.showPauseRules();
		rules.showPauseRules();
		expect(body.children).toHaveLength(1);
	});

	it("show nothing until the rulebook is read, then go up at once", () => {
		words = {};
		rules.showPauseRules();
		expect(body.children).toEqual([]);
		words = { ...WORDS };
		hooks.bookText();
		expect(body.children).toHaveLength(1);
	});

	it("take Impaired's and Blast's words from their rule word popups", () => {
		words = { "bastionland.keywords.blast": "Hits the lot." };
		rules.showPauseRules();
		expect(shown()).toEqual(["bastionland.pauseRules.cards.blast.title", "Hits the lot."]);
	});

	it("follow this person's setting as it changes", () => {
		rules.showPauseRules();
		settings.pauseRules = false;
		hooks.clientSettingChanged(`${SYSTEM_ID}.pauseRules`);
		expect(body.children).toEqual([]);
		settings.pauseRules = true;
		hooks.clientSettingChanged(`${SYSTEM_ID}.pauseRules`);
		expect(body.children).toHaveLength(1);
	});

	it("wait for the game to load, and leave a stream's page alone", () => {
		game.ready = false;
		rules.showPauseRules();
		expect(body.children).toEqual([]);
		game.ready = true;
		game.view = "stream";
		rules.showPauseRules();
		expect(body.children).toEqual([]);
	});

	it("change without a fade under Reduce Motion", () => {
		settings.reduceMotion = true;
		rules.showPauseRules();
		const before = shown()[1];
		vi.advanceTimersByTime(CARD_MS);
		expect(panel().classList.contains("is-fading")).toBe(false);
		expect(shown()[1]).not.toBe(before);
	});
});
