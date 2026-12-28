import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/actions/knights.js", () => ({ inCompany: () => true }));

const { addCreateButton, addTrackerButton } = await import("../../module/actions/muster.js");

/** As much of an element as the tracker's buttons are made of. */
class FakeElement {
	dataset = {};
	attributes = {};
	listeners = {};
	children = [];
	className = "";
	get classList() {
		return { contains: (name) => this.className.split(" ").includes(name) };
	}
	setAttribute(name, value) {
		this.attributes[name] = value;
	}
	append(...nodes) {
		this.children.push(...nodes);
	}
	addEventListener(type, listener) {
		this.listeners[type] = listener;
	}
}

/** One of core's own controls: Roll All, Roll NPCs or a player's blank. */
const core = (action) => Object.assign(new FakeElement(), { dataset: { action } });

/**
 * The Combat tracker as drawn, as far as a button added to it looks.
 * @param {FakeElement[]} left What core put left of the round's title.
 * @param {FakeElement[]} [nav] What core put in the row above: Create Combat, and the fights' tabs with any to show.
 * @returns {object}
 */
function tracker(left, nav = []) {
	const right = [core("spacer"), core("menu")];
	// `create.after(node)`, as far as the row's order goes.
	for (const child of nav) child.after = (node) => nav.splice(nav.indexOf(child) + 1, 0, node);
	const group = {
		children: left,
		prepend: (node) => left.unshift(node)
	};
	return Object.assign(new FakeElement(), {
		left,
		right,
		nav,
		querySelector: (selector) => {
			const action = /^\[data-action="(.+)"\]$/.exec(selector)?.[1];
			if (action) return [...nav, ...left, ...right].find((child) => child.dataset.action === action) ?? null;
			if (selector === '.encounters [data-action="createCombat"]') return nav.find((child) => child.dataset.action === "createCombat") ?? null;
			return selector === ".encounter-controls .control-buttons.left" ? group : null;
		}
	});
}

/** Core's Create Combat with no fight on the Scene: wide, its name on it. */
const createWide = () => Object.assign(core("createCombat"), { className: "combat-control-lg" });

/** Core's Create Combat with a fight on the Scene: a plus. */
const createPlus = () => Object.assign(core("createCombat"), { className: "inline-control icon fa-solid fa-plus" });

const muster = { action: "bastionlandMuster", icon: "fa-solid fa-chess-knight", label: "Bring the Company", onClick: vi.fn() };
const battlefield = { action: "bastionlandBattlefield", icon: "fa-solid fa-scroll", label: "New Battlefield", onClick: vi.fn() };

beforeEach(() => {
	vi.clearAllMocks();
	globalThis.HTMLElement = FakeElement;
	globalThis.document = { createElement: () => new FakeElement() };
	globalThis.game = { user: { isGM: true } };
});

afterEach(() => {
	for (const key of ["HTMLElement", "document", "game"]) delete globalThis[key];
});

describe("a Referee's button in the Combat tracker", () => {
	it("stands at the edge, ahead of core's own", () => {
		// Core's two are blanks with nobody in the fight: behind them this would float in mid-row.
		const html = tracker([core("rollAll"), core("rollNPC")]);
		addTrackerButton(html, muster);
		expect(html.left.map((child) => child.dataset.action)).toEqual(["bastionlandMuster", "rollAll", "rollNPC"]);
	});

	it("leaves the other side as core drew it", () => {
		// A blank added there for the button left the title too little room for its words.
		const html = tracker([core("rollAll"), core("rollNPC")]);
		addTrackerButton(html, muster);
		expect(html.right.map((child) => child.dataset.action)).toEqual(["spacer", "menu"]);
	});

	it("is the tracker's own kind of button, named for a screen reader", () => {
		const html = tracker([]);
		addTrackerButton(html, muster);
		const [button] = html.left;
		expect(button.className).toBe("inline-control combat-control icon fa-solid fa-chess-knight");
		expect(button.type).toBe("button");
		expect(button.dataset.tooltip).toBe("Bring the Company");
		expect(button.attributes["aria-label"]).toBe("Bring the Company");
	});

	it("does what it's for when pressed, and nothing else in the tracker does", () => {
		const html = tracker([]);
		addTrackerButton(html, muster);
		const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
		html.left[0].listeners.click(event);
		expect(muster.onClick).toHaveBeenCalledOnce();
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it("is added once however often the tracker is drawn", () => {
		const html = tracker([core("rollAll")]);
		addTrackerButton(html, muster);
		addTrackerButton(html, muster);
		expect(html.left).toHaveLength(2);
	});

	it("is the Referee's alone", () => {
		game.user.isGM = false;
		const html = tracker([core("spacer")]);
		addTrackerButton(html, muster);
		expect(html.left).toHaveLength(1);
	});

	it("takes the tracker as jQuery hands it over too", () => {
		const html = tracker([]);
		addTrackerButton({ 0: html }, muster);
		expect(html.left).toHaveLength(1);
	});
});

// New Battlefield is the usual way to begin a fight here, so it stands with Create Combat and not among the icons
// under it, where nothing said what it was.
describe("a Referee's button beside Create Combat", () => {
	it("shares the row with it while there is no fight, wide and with its name on it", () => {
		const html = tracker([core("rollAll"), core("rollNPC")], [createWide()]);
		addCreateButton(html, battlefield);
		expect(html.nav.map((child) => child.dataset.action)).toEqual(["createCombat", "bastionlandBattlefield"]);
		const [, button] = html.nav;
		expect(button.className).toBe("combat-control-lg");
		expect(button.type).toBe("button");
		const [mark, words] = button.children;
		expect(mark.className).toBe("fa-solid fa-scroll");
		expect(mark.attributes.inert).toBe("");
		expect(words.textContent).toBe("New Battlefield");
		// Its name is written on it: a hover tip would only say it twice.
		expect(button.dataset.tooltip).toBeUndefined();
	});

	it("is an icon after the plus once there is a fight, ahead of the fights' tabs, and named for a screen reader", () => {
		const html = tracker([], [createPlus(), core("cycleCombat"), core("trackerSettings")]);
		addCreateButton(html, battlefield);
		expect(html.nav.map((child) => child.dataset.action)).toEqual(["createCombat", "bastionlandBattlefield", "cycleCombat", "trackerSettings"]);
		const button = html.nav[1];
		expect(button.className).toBe("inline-control icon fa-solid fa-scroll");
		expect(button.children).toEqual([]);
		expect(button.dataset.tooltip).toBe("New Battlefield");
		expect(button.attributes["aria-label"]).toBe("New Battlefield");
	});

	it("leaves the row under it as it was", () => {
		const html = tracker([core("rollAll")], [createWide()]);
		addCreateButton(html, battlefield);
		expect(html.left.map((child) => child.dataset.action)).toEqual(["rollAll"]);
	});

	it("does what it's for when pressed, and nothing else in the tracker does", () => {
		const html = tracker([], [createWide()]);
		addCreateButton(html, battlefield);
		const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
		html.nav[1].listeners.click(event);
		expect(battlefield.onClick).toHaveBeenCalledOnce();
		expect(event.preventDefault).toHaveBeenCalled();
		expect(event.stopPropagation).toHaveBeenCalled();
	});

	it("is added once however often the tracker is drawn", () => {
		const html = tracker([], [createWide()]);
		addCreateButton(html, battlefield);
		addCreateButton(html, battlefield);
		expect(html.nav).toHaveLength(2);
	});

	it("is the Referee's alone, and isn't drawn where core draws no Create Combat", () => {
		// A player's tracker has no such row at all.
		const players = tracker([core("spacer")]);
		addCreateButton(players, battlefield);
		expect(players.nav).toEqual([]);
		game.user.isGM = false;
		const html = tracker([], [createWide()]);
		addCreateButton(html, battlefield);
		expect(html.nav).toHaveLength(1);
	});

	it("takes the tracker as jQuery hands it over too", () => {
		const html = tracker([], [createWide()]);
		addCreateButton({ 0: html }, battlefield);
		expect(html.nav).toHaveLength(2);
	});
});
