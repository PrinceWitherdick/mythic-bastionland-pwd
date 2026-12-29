import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REALM_FLAG } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Where the map is on screen, so the button has somewhere to be held. Put back before each test. */
const MAP = Object.freeze({ left: 200, top: 300, right: 800, bottom: 900 });
const map = { ...MAP };

/** The foot of the scene navigation, which map-screen measures for the button and map-screen's own tests cover. */
const nav = { floor: 56, forgotten: 0 };

vi.mock("../../module/apps/map-screen.js", () => ({
	mapPanelScale: () => 1,
	mapOnScreen: () => map,
	navigationFloor: () => nav.floor,
	forgetNavigationFloor: () => (nav.forgotten += 1),
	// Just the hooks of map-screen's own follower, which its own tests cover, taken off again as it stops.
	followMap: (place) => {
		const remeasure = () => {
			nav.forgotten += 1;
			place();
		};
		const followed = [["canvasPan", place], ["renderSceneNavigation", remeasure], ["collapseSceneNavigation", remeasure]];
		for (const [name, fn] of followed) Hooks.on(name, fn);
		return () => {
			for (const [name, fn] of followed) hooks[name] = hooks[name].filter((hook) => hook !== fn);
		};
	}
}));

const placement = { placing: false, started: 0, takes: true, wanderers: false, arrived: 0, dry: null };
vi.mock("../../module/canvas/company-placement.js", () => ({
	COMPANY_PLACING_HOOK: "test.companyPlacing",
	isPlacingCompany: () => placement.placing,
	isPlacingWanderers: () => placement.placing && placement.wanderers,
	arriveAtEdge: ({ dry }) => {
		placement.arrived += 1;
		placement.dry = dry;
		placement.placing = false;
		return true;
	},
	startCompanyPlacement: async () => {
		placement.started += 1;
		// A Company that can’t be picked up — no picture to carry, a GM who moved on
		// while it loaded — is refused without ever reaching the placing hook.
		if (!placement.takes) return false;
		placement.placing = true;
		return true;
	}
}));

/** Whether a Keep this Realm? window is open over the Realm, and what Re-roll has asked for. */
const rolling = { open: false, asked: [] };
vi.mock("../../module/actions/realm.js", async (importOriginal) => {
	const actual = await importOriginal();
	return {
		...actual,
		// Which Scenes have a window open is the module's own to know, so the window is stood in for here.
		canRerollRealm: (scene) => !rolling.open && actual.canRerollRealm(scene),
		rerollRealm: async (...args) => void rolling.asked.push(args)
	};
});

const { closeCompanyButton, companyButtonBox, registerCompanyButton, showCompanyButton } = await import("../../module/apps/CompanyButton.js");
const { REALM_REVIEW_HOOK, canRerollRealm } = await vi.importActual("../../module/actions/realm.js");

const g = realmGeometry();

/** Just enough of an element for a button held over the map, and for the bar it stands in with its tick box. */
function element(tag) {
	return {
		tag,
		children: [],
		dataset: {},
		style: {},
		innerHTML: "",
		// The bar lays out what's in it a gap apart, as its rule does; Re-roll hangs outside it, as its own does.
		get offsetWidth() {
			return tag === "div" ? this.children.filter((child) => child.id !== "bastionland-company-reroll").reduce((sum, child) => sum + child.offsetWidth + 12, -12) : 160;
		},
		offsetHeight: 32,
		listeners: {},
		addEventListener(type, handler) {
			this.listeners[type] = handler;
		},
		append(child) {
			child.parent = this;
			this.children.push(child);
		},
		prepend(child) {
			child.parent = this;
			this.children.unshift(child);
		},
		remove() {
			this.parent.children = this.parent.children.filter((child) => child !== this);
		}
	};
}

let interfaceElement;
let scene;
/** @type {Record<string, Function[]>} */
let hooks;

/** @type {Record<string, unknown>} What this browser keeps. */
let settings;

/** @returns {object|undefined} What's held over the map, while the button is up. */
const bar = () => interfaceElement.children[0];

/** @returns {object|undefined} The Dry land only tick box, while it's up. */
const tick = () => bar()?.children.find(({ tag }) => tag === "label");

/** @returns {object|undefined} The button, while it's up. */
const shown = () => bar()?.children.find(({ id }) => id === "bastionland-company-button");

/** @returns {object|undefined} Re-roll, while it's up. */
const reroll = () => bar()?.children.find(({ id }) => id === "bastionland-company-reroll");

/** The Company's own Token, as the Scene keeps it. */
const companyToken = { parent: { id: "realm1" }, getFlag: (scope, key) => scope === SYSTEM_ID && key === "company" };

beforeEach(() => {
	placement.placing = false;
	placement.started = 0;
	placement.takes = true;
	placement.wanderers = false;
	placement.arrived = 0;
	placement.dry = null;
	rolling.open = false;
	rolling.asked = [];
	settings = {};
	Object.assign(map, MAP);
	nav.floor = 56;
	nav.forgotten = 0;
	interfaceElement = { children: [], append: element("body").append };
	scene = {
		id: "realm1",
		flags: { [SYSTEM_ID]: { [REALM_FLAG]: { size: g.size, cols: g.cols, rows: g.rows } } },
		tokens: [],
		getFlag: () => undefined
	};
	hooks = {};

	globalThis.game = {
		user: { isGM: true },
		settings: { register: vi.fn(), get: (_scope, key) => settings[key], set: (_scope, key, value) => (settings[key] = value) },
		i18n: { localize: (key) => key, format: (key) => key }
	};
	globalThis.canvas = { ready: true, scene };
	globalThis.foundry = { utils: { escapeHTML: (text) => text } };
	globalThis.Hooks = { on: (name, fn) => (hooks[name] ??= []).push(fn), off: vi.fn(), callAll: vi.fn() };
	globalThis.document = {
		createElement: element,
		getElementById: (id) => (id === "interface" ? interfaceElement : null)
	};
});

afterEach(() => {
	closeCompanyButton();
	for (const key of ["game", "canvas", "foundry", "Hooks", "document"]) delete globalThis[key];
	vi.useRealTimers();
});

describe("the Place the Company button", () => {
	it("stands over the middle of the map's top edge, for a Realm with no Company on it", () => {
		showCompanyButton();
		expect(shown()).toBeTruthy();
		expect(shown().dataset.tooltip).toBe("bastionland.company.placing.hint");
		// Centred over the map, above its top edge.
		expect(bar().style.left).toBe(`${Math.round(500 - 80)}px`);
		expect(bar().style.top).toBe(`${300 - 12 - 32}px`);
	});

	it("keeps out of the way of a Realm whose Company is already on the map", () => {
		scene.tokens = [companyToken];
		showCompanyButton();
		expect(shown()).toBeUndefined();
	});

	it("stays down over a Realm made with the Company left off it", () => {
		scene.getFlag = (scope, key) => scope === SYSTEM_ID && key === "noCompany";
		showCompanyButton();
		expect(shown()).toBeUndefined();
	});

	it("is the Referee's alone, and only over a Realm", () => {
		game.user.isGM = false;
		showCompanyButton();
		expect(shown()).toBeUndefined();

		game.user.isGM = true;
		canvas.scene = { id: "other", flags: {}, tokens: [], getFlag: () => undefined };
		showCompanyButton();
		expect(shown()).toBeUndefined();
	});

	it("waits while Creating a Realm is open over a Realm being drawn, whose last page places the Company", () => {
		const drawing = { ...scene.flags[SYSTEM_ID], drawing: true };
		scene.flags[SYSTEM_ID] = drawing;
		scene.getFlag = (scope, key) => (scope === SYSTEM_ID ? drawing[key] : undefined);
		const instances = new Map([["bastionland-realm-drawing", {}]]);
		foundry.applications = { instances };
		showCompanyButton();
		expect(shown()).toBeUndefined();

		// Closed early, the button takes the Company up instead.
		instances.clear();
		showCompanyButton();
		expect(shown()).toBeTruthy();

		// Once the Realm is finished, the window has nothing to do with it.
		drawing.drawing = false;
		instances.set("bastionland-realm-drawing", {});
		showCompanyButton();
		expect(shown()).toBeTruthy();
	});

	it("hands the Company over on a click, and stands down while it's carried", async () => {
		showCompanyButton();
		await shown().listeners.click();
		expect(placement.started).toBe(1);
		expect(interfaceElement.children).toHaveLength(0);

		// Asked again while it's in hand, it stays down.
		showCompanyButton();
		expect(shown()).toBeUndefined();
	});

	it("stands back up where the Company can't be picked up after all", async () => {
		placement.takes = false;
		showCompanyButton();
		await shown().listeners.click();
		expect(placement.started).toBe(1);
		// Nothing was taken up and no hook fired, so the way back onto the map is still there.
		expect(shown()).toBeTruthy();
	});

	it("comes back when the Company is given up, and goes as its Token arrives", () => {
		vi.useFakeTimers();
		registerCompanyButton();
		showCompanyButton();
		expect(shown()).toBeTruthy();

		// Carried off, then given up again: the placing hook is what it watches.
		placement.placing = true;
		hooks["test.companyPlacing"].forEach((fn) => fn());
		expect(shown()).toBeUndefined();
		placement.placing = false;
		hooks["test.companyPlacing"].forEach((fn) => fn());
		expect(shown()).toBeTruthy();

		// A Token standing for the Company takes the button away, and deleting it brings it back.
		scene.tokens = [companyToken];
		hooks.createToken.forEach((fn) => fn(companyToken));
		vi.runAllTimers();
		expect(shown()).toBeUndefined();

		scene.tokens = [];
		hooks.deleteToken.forEach((fn) => fn(companyToken));
		vi.runAllTimers();
		expect(shown()).toBeTruthy();
	});

	it("follows the map as the canvas pans only while it's up, without making a button of its own", () => {
		registerCompanyButton();
		expect(hooks.canvasPan ?? []).toHaveLength(0);
		expect(shown()).toBeUndefined();

		showCompanyButton();
		bar().style.left = "";
		hooks.canvasPan.forEach((fn) => fn());
		expect(bar().style.left).toBe(`${Math.round(500 - 80)}px`);
	});
});

describe("Re-roll, left of Place the Company", () => {
	/** A Realm Scene set up as told, being drawn by hand or not. */
	const realmScene = ({ setup = null, drawing = false } = {}) => {
		const flags = { [REALM_FLAG]: { size: g.size, cols: g.cols, rows: g.rows, ...(setup ? { setup } : {}) }, drawing };
		return { id: "realm2", flags: { [SYSTEM_ID]: flags }, tokens: [], getFlag: (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined) };
	};

	it("stands before the button in the bar, which stays centred over the map", () => {
		showCompanyButton();
		expect(reroll().innerHTML).toContain("bastionland.realm.reroll.button");
		expect(reroll().dataset.tooltip).toBe("bastionland.realm.reroll.buttonHint");
		expect(bar().children).toEqual([reroll(), shown()]);
		// Hung outside the bar, it moves nothing: not the button, nor what stands beside it.
		expect(bar().style.left).toBe("420px");
		expect(companyButtonBox().width).toBe(160);
	});

	it("opens Keep this Realm? on a new roll, unasked where the Realm isn't in play", () => {
		showCompanyButton();
		reroll().listeners.click();
		expect(rolling.asked).toEqual([[scene, { unasked: true }]]);
		// The Company is still to place.
		expect(placement.started).toBe(0);
		expect(shown()).toBeTruthy();
	});

	it("stands down while Keep this Realm? is open, and comes back as it closes", () => {
		registerCompanyButton();
		rolling.open = true;
		showCompanyButton();
		expect(shown()).toBeTruthy();
		expect(reroll()).toBeUndefined();

		rolling.open = false;
		hooks[REALM_REVIEW_HOOK].forEach((fn) => fn("realm1"));
		expect(reroll()).toBeTruthy();

		rolling.open = true;
		// Another Realm's window is nothing to this one.
		hooks[REALM_REVIEW_HOOK].forEach((fn) => fn("elsewhere"));
		expect(reroll()).toBeTruthy();
		hooks[REALM_REVIEW_HOOK].forEach((fn) => fn("realm1"));
		expect(reroll()).toBeUndefined();
		expect(shown()).toBeTruthy();
	});

	it("stands down while another Referee looks the rolls over, and comes back as they finish or go", () => {
		registerCompanyButton();
		const other = { id: "other", isGM: true, active: true };
		game.user.id = "gm";
		game.users = { get: (id) => (id === "other" ? other : undefined) };
		const flags = scene.flags[SYSTEM_ID];
		const changed = (changes, where = scene) => hooks.updateScene.forEach((fn) => fn(where, changes));
		const written = { flags: { [SYSTEM_ID]: { rerolling: {} } } };
		showCompanyButton();

		flags.rerolling = { by: "other", seat: null, back: true };
		// Neither another Scene's change nor one to something else of this one's is looked at.
		changed(written, { id: "elsewhere" });
		changed({ name: "The Vale" });
		expect(reroll()).toBeTruthy();
		changed(written);
		expect(reroll()).toBeUndefined();
		expect(shown()).toBeTruthy();

		delete flags.rerolling;
		changed(written);
		expect(reroll()).toBeTruthy();

		flags.rerolling = { by: "other", seat: null, back: true };
		changed(written);
		other.active = false;
		hooks.userConnected.forEach((fn) => fn(other, false));
		expect(reroll()).toBeTruthy();
	});

	it("is made once, however often the button is asked for", () => {
		showCompanyButton();
		const first = reroll();
		showCompanyButton();
		expect(reroll()).toBe(first);
		expect(bar().children).toHaveLength(2);
	});

	it("isn't offered beside Arrive at the Edge, and goes with the button", () => {
		showCompanyButton();
		placement.placing = true;
		placement.wanderers = true;
		showCompanyButton();
		expect(reroll()).toBeUndefined();
		expect(bar().children).toEqual([shown(), tick()]);

		placement.placing = false;
		showCompanyButton();
		expect(reroll()).toBeTruthy();
		closeCompanyButton();
		expect(interfaceElement.children).toHaveLength(0);
	});

	it("is for a Realm with something left to the dice, once it's done being drawn", () => {
		expect(canRerollRealm(realmScene())).toBe(true);
		const parts = ["terrain", "rivers", "holdings", "myths", "landmarks", "barriers"];
		const none = Object.fromEntries(parts.map((part) => [part, false]));
		// Drawn by hand throughout, there is nothing to roll again.
		expect(canRerollRealm(realmScene({ setup: { roll: none } }))).toBe(false);
		expect(canRerollRealm(realmScene({ setup: { roll: { ...none, myths: true } } }))).toBe(true);
		expect(canRerollRealm(realmScene({ drawing: true }))).toBe(false);
		expect(canRerollRealm({ id: "other", flags: {}, tokens: [], getFlag: () => undefined })).toBe(false);
		game.user.isGM = false;
		expect(canRerollRealm(realmScene())).toBe(false);
	});
});

describe("Arrive at the Edge", () => {
	it("stands in the button's place while the Company carried are Wanderers, and rolls them a hex", async () => {
		registerCompanyButton();
		placement.wanderers = true;
		showCompanyButton();
		expect(shown().innerHTML).toContain("bastionland.company.placing.button");

		await shown().listeners.click();
		expect(placement.started).toBe(1);
		// Taken up, the Wanderers are offered the edge in the same place.
		hooks["test.companyPlacing"].forEach((fn) => fn());
		expect(shown().innerHTML).toContain("fa-dice");
		expect(shown().innerHTML).toContain("bastionland.company.placing.edge");
		expect(shown().dataset.tooltip).toBe("bastionland.company.placing.edgeHint");
		expect(bar().style.top).toBe(`${300 - 12 - 32}px`);

		shown().listeners.click();
		expect(placement.arrived).toBe(1);
		expect(placement.started).toBe(1);
	});

	it("comes up over a Realm whose Company is already on it, for Wanderers carried to another hex", () => {
		scene.tokens = [companyToken];
		placement.placing = true;
		placement.wanderers = true;
		showCompanyButton();
		expect(shown().innerHTML).toContain("bastionland.company.placing.edge");
	});

	it("even while Creating a Realm is open, whose page hands over the Company", () => {
		const drawing = { ...scene.flags[SYSTEM_ID], drawing: true };
		scene.flags[SYSTEM_ID] = drawing;
		scene.getFlag = (scope, key) => (scope === SYSTEM_ID ? drawing[key] : undefined);
		foundry.applications = { instances: new Map([["bastionland-realm-drawing", {}]]) };
		placement.placing = true;
		placement.wanderers = true;
		showCompanyButton();
		expect(shown().innerHTML).toContain("bastionland.company.placing.edge");
	});

	it("goes back to placing the Company once the Wanderers are given up", () => {
		placement.placing = true;
		placement.wanderers = true;
		showCompanyButton();
		const edge = shown();
		placement.placing = false;
		showCompanyButton();
		// The same button, saying what it does now.
		expect(shown()).toBe(edge);
		expect(shown().innerHTML).toContain("bastionland.company.placing.button");
		expect(shown().dataset.tooltip).toBe("bastionland.company.placing.hint");
	});
});

describe("Dry land only", () => {
	const carryWanderers = () => {
		placement.placing = true;
		placement.wanderers = true;
		showCompanyButton();
	};

	it("stands beside Arrive at the Edge alone, unticked until it's asked for", () => {
		showCompanyButton();
		expect(tick()).toBeUndefined();

		carryWanderers();
		expect(tick().innerHTML).toContain("bastionland.company.placing.dry");
		expect(tick().innerHTML).not.toContain("checked");
		expect(tick().dataset.tooltip).toBe("bastionland.company.placing.dryHint");
		// After the button, in the bar that lines them up; the button alone stays centred over the map.
		expect(bar().children).toEqual([shown(), tick()]);
		expect(bar().style.left).toBe("420px");
		// What stands beside the button stands clear of the tick box too.
		expect(companyButtonBox().width).toBe(160 + 12 + 160);

		placement.placing = false;
		showCompanyButton();
		expect(tick()).toBeUndefined();
		expect(companyButtonBox().width).toBe(160);
	});

	it("lets the roll land in a Lake until it's ticked, and remembers", () => {
		carryWanderers();
		shown().listeners.click();
		expect(placement.dry).toBe(false);

		carryWanderers();
		tick().listeners.change({ target: { checked: true } });
		shown().listeners.click();
		expect(placement.dry).toBe(true);

		closeCompanyButton();
		expect(interfaceElement.children).toHaveLength(0);
		carryWanderers();
		expect(tick().innerHTML).toContain("checked");
	});
});

describe("keeping out of the way", () => {
	it("drops below the scene navigation where the map has panned up under it", () => {
		map.top = 20;
		showCompanyButton();
		expect(bar().style.top).toBe(`${56 + 12}px`);

		// With no scenes shown, the navigation holds nothing back.
		nav.floor = 0;
		closeCompanyButton();
		showCompanyButton();
		expect(bar().style.top).toBe(`${12}px`);
	});

	it("measures the navigation again once it has been drawn, folded away or rescaled", () => {
		registerCompanyButton();
		showCompanyButton();
		nav.forgotten = 0;
		for (const name of ["renderSceneNavigation", "collapseSceneNavigation"]) hooks[name].forEach((fn) => fn());
		expect(nav.forgotten).toBe(2);
	});
});

describe("a button not yet laid out", () => {
	it("is still held over the map, and measured again on the next pan", () => {
		registerCompanyButton();
		const laidOut = element;
		globalThis.document.createElement = (tag) => Object.defineProperties(laidOut(tag), { offsetWidth: { value: 0, writable: true }, offsetHeight: { value: 0, writable: true } });
		showCompanyButton();
		// Taken for a button of about the right size rather than left where the interface would drop it.
		expect(bar().style.top).toBe(`${300 - 12 - 34}px`);

		Object.assign(shown(), { offsetWidth: 160, offsetHeight: 32 });
		hooks.canvasPan.forEach((fn) => fn());
		expect(bar().style.top).toBe(`${300 - 12 - 32}px`);
		expect(bar().style.left).toBe(`${Math.round(500 - 80)}px`);
	});
});
