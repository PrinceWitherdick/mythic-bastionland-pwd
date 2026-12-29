import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { withBookText } from "../../module/rules/book-text.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const lang = withBookText(JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")));
const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);

let tours;
let registered;
/** Every Tour registered, by its key in game.tours. */
let registry;

/** Foundry's Tour, as far as the Realm's reaches into it. */
class Tour {
	static tourInProgress = false;

	constructor(config) {
		this.config = config;
		this.stepIndex = 0;
	}

	get currentStep() {
		return this.config.steps[this.stepIndex] ?? null;
	}

	async _preStep() {}

	async _postStep() {
		Tour.cleared += 1;
	}

	async _renderStep() {
		// Core shows the step's tooltip afresh, with none of the classes it had.
		game.tooltip?.tooltip?.classList.clear();
		// And fades the screen about what the step points at.
		this.targetElement = { getBoundingClientRect: () => Tour.target };
		this.fadeElement = { style: { boxShadow: "core's" } };
	}
}

/** How many steps core has cleared away. */
Tour.cleared = 0;

/** Where the thing a step points at stands: the crown, tenth of the controls. */
Tour.target = { left: 16, top: 376, right: 48, bottom: 408, width: 32 };

/**
 * A tool listed beside the controls.
 * @param {number} column Which column of tools it's in, from 0.
 * @param {number} row Its row, from 0.
 */
const toolBox = (column, row) => ({ left: 56 + (column * 40), top: 16 + (row * 40), right: 88 + (column * 40), bottom: 48 + (row * 40), width: 32 });

/**
 * Foundry's scene controls, as the Tour reaches into them.
 * @param {object} [options]
 * @param {string[]} [options.listed] The control groups this Scene lists.
 * @param {string} [options.control] The group in hand.
 * @param {string} [options.tool] The tool in hand.
 */
function installControls({ listed = ["tokens", "realm"], control = "tokens", tool = "select" } = {}) {
	const controls = {
		controls: Object.fromEntries(listed.map((name) => [name, { name }])),
		control: { name: control },
		tool: { name: tool },
		activate: vi.fn(async (change) => {
			controls.control = { name: change.control };
			controls.tool = { name: change.tool };
		})
	};
	globalThis.ui = { ...globalThis.ui, controls };
	return controls;
}

/**
 * The tooltip a step is shown in, and the page it's measured against.
 * @param {object} [options]
 * @param {object[]} [options.tools] Where each tool listed beside the controls stands.
 */
function installTooltip({ tools = [toolBox(0, 0)] } = {}) {
	const classes = new Set();
	const tooltip = {
		style: {},
		classList: { add: (name) => classes.add(name), contains: (name) => classes.has(name), clear: () => classes.clear() }
	};
	game.tooltip = { tooltip };
	globalThis.document = {
		querySelectorAll: (selector) => (selector === "#scene-controls-tools [data-tool]" ? tools.map((box) => ({ getBoundingClientRect: () => box })) : [])
	};
	return tooltip;
}

/**
 * A sidebar and its Scenes tab.
 * @param {object} [options]
 * @param {boolean} [options.expanded] Whether the sidebar is open.
 * @param {boolean} [options.rendered] Whether the Scenes tab has been drawn yet.
 */
function installSidebar({ expanded = true, rendered = true } = {}) {
	const sidebar = { expanded };
	const scenes = {
		rendered,
		activate: vi.fn(() => { sidebar.expanded = true; }),
		render: vi.fn(async () => { scenes.rendered = true; })
	};
	globalThis.ui = { sidebar, scenes };
	return scenes;
}

/**
 * A world as the Tour sees it.
 * @param {object} [options]
 * @param {boolean} [options.isGM]
 * @param {object[]} [options.scenes]
 * @param {boolean} [options.shown] Whether the Tours start by themselves.
 */
function installWorld({ isGM = true, scenes = [], shown = true } = {}) {
	registered = null;
	registry = new Map();
	globalThis.game = {
		user: { isGM },
		scenes,
		settings: {
			register: vi.fn(),
			get: (namespace, key) => (namespace === SYSTEM_ID && key === tours.TOURS_SETTING ? shown : undefined)
		},
		tours: {
			register: vi.fn((namespace, id, tour) => {
				registry.set(`${namespace}.${id}`, tour);
				// The first, where Realms are made, is the one most of these tests walk.
				if (id === "newRealm") registered = { namespace, id, tour };
			}),
			get: (key) => registry.get(key)
		}
	};
}

/**
 * The column of buttons beside the sidebar, as the Tour looks for it.
 * @param {boolean|null} hidden Whether it's hidden, or null for none drawn.
 */
function installButtons(hidden) {
	const column = hidden === null ? null : { hidden };
	globalThis.document = { querySelector: (selector) => (selector === "#bastionland-travels-buttons" ? column : null) };
}

beforeAll(async () => {
	globalThis.foundry = { nue: { Tour } };
	tours = await import("../../module/apps/realm-tour.js");
});

beforeEach(() => {
	Tour.tourInProgress = false;
	Tour.cleared = 0;
	installWorld();
	installSidebar();
});

afterEach(() => {
	vi.useRealTimers();
	delete globalThis.game;
	delete globalThis.ui;
	delete globalThis.document;
});

describe("the Tours setting", () => {
	it("is kept in the browser, so it holds in every world, and on to start with", () => {
		tours.registerToursSetting();
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, tours.TOURS_SETTING, expect.objectContaining({
			scope: "client", config: true, type: Boolean, default: true
		}));
		const [[, , { name, hint }]] = game.settings.register.mock.calls;
		for (const key of [name, hint, "bastionland.realmTour.welcome.label", "bastionland.realmTour.welcome.hint"]) {
			expect(typeof lookup(key), key).toBe("string");
		}
	});
});

describe("where Realms are made", () => {
	it("is a Foundry Tour under the system's name, for GMs, listed to be played again", () => {
		tours.registerRealmTour();
		expect(game.tours.register).toHaveBeenCalledWith(SYSTEM_ID, tours.REALM_TOUR, expect.any(Tour));
		expect(registered.tour.config).toMatchObject({ restricted: true, display: true });
	});

	it("points at the Scenes tab, then at its New Realm button", () => {
		const [scenes, newRealm] = tours.REALM_TOUR_CONFIG.steps;
		expect(scenes.selector).toBe("#sidebar-tabs [data-tab='scenes']");
		expect(newRealm.selector).toBe("#scenes .bastionland-new-realm");
		expect(tours.REALM_TOUR_CONFIG.steps.every((step) => step.sidebarTab === "scenes")).toBe(true);
		// The class the Scenes directory's button is given.
		const realm = readFileSync(join(root, "module/actions/realm.js"), "utf8");
		expect(realm).toContain(`className: "bastionland-new-realm"`);
	});

	it("says every word from the language file", () => {
		const { title, description, steps } = tours.REALM_TOUR_CONFIG;
		const keys = [title, description, ...steps.flatMap((step) => [step.title, step.content])];
		for (const key of keys) expect(typeof lookup(key), key).toBe("string");
	});

	it("opens the step's sidebar tab before drawing it", async () => {
		const scenes = installSidebar();
		tours.registerRealmTour();
		await registered.tour._preStep();
		expect(scenes.activate).toHaveBeenCalled();
		expect(scenes.render).not.toHaveBeenCalled();
	});

	it("draws a tab that hasn't been drawn yet", async () => {
		const scenes = installSidebar({ rendered: false });
		await tours.showSidebarTab("scenes");
		expect(scenes.render).toHaveBeenCalledWith({ force: true });
	});

	it("waits for a closed sidebar to slide open before its step is measured", async () => {
		vi.useFakeTimers();
		installSidebar({ expanded: false });
		let shown = false;
		tours.showSidebarTab("scenes").then(() => { shown = true; });
		await vi.advanceTimersByTimeAsync(100);
		expect(shown).toBe(false);
		await vi.advanceTimersByTimeAsync(300);
		expect(shown).toBe(true);
	});

	it("walks a GM through it", async () => {
		tours.registerRealmTour();
		registered.tour.start = vi.fn(async () => {});
		await tours.showWhereRealmsAreMade();
		expect(registered.tour.start).toHaveBeenCalledTimes(1);
	});

	it("leaves players, worlds with a Realm, the Tours turned off, and other Tours alone", async () => {
		const realmScene = { flags: { [SYSTEM_ID]: { realm: { cols: 12 } } } };
		const cases = [
			["a player", () => installWorld({ isGM: false })],
			["a Realm made", () => installWorld({ scenes: [{ flags: {} }, realmScene] })],
			["the Tours turned off", () => installWorld({ shown: false })],
			["another Tour on screen", () => { installWorld(); Tour.tourInProgress = true; }]
		];
		for (const [name, install] of cases) {
			Tour.tourInProgress = false;
			install();
			tours.registerRealmTour();
			registered.tour.start = vi.fn(async () => {});
			await tours.showWhereRealmsAreMade();
			expect(registered.tour.start, name).not.toHaveBeenCalled();
		}
	});

	it("says in the console when the Tour can't be shown, and goes on", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		tours.registerRealmTour();
		registered.tour.start = vi.fn(async () => { throw new Error("The expected targetElement does not exist"); });
		await expect(tours.showWhereRealmsAreMade()).resolves.toBeUndefined();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});
});

describe("the Realm's buttons", () => {
	const realmScene = { flags: { [SYSTEM_ID]: { realm: { cols: 12 } } } };
	const buttonsTour = () => registry.get(`${SYSTEM_ID}.${tours.REALM_BUTTONS_TOUR}`);

	it("is a second Foundry Tour under the system's name, for GMs, listed to be played again", () => {
		tours.registerRealmTour();
		expect(game.tours.register).toHaveBeenCalledWith(SYSTEM_ID, tours.REALM_BUTTONS_TOUR, expect.any(Tour));
		expect(buttonsTour().config).toMatchObject({ restricted: true, display: true });
	});

	/** Stand the Tour on one of its steps. */
	const onStep = (id) => {
		tours.registerRealmTour();
		const tour = buttonsTour();
		tour.stepIndex = tours.REALM_BUTTONS_TOUR_CONFIG.steps.findIndex((step) => step.id === id);
		return tour;
	};

	it("goes from the crown to Mark the Hexes Visited, then Places", () => {
		expect(tours.REALM_BUTTONS_TOUR_CONFIG.steps.map((step) => step.id)).toEqual(["tools", "marks", "places"]);
	});

	it("points at the crown in Foundry's scene controls, opening to the right of it", () => {
		const [crown] = tours.REALM_BUTTONS_TOUR_CONFIG.steps;
		expect(crown).toMatchObject({
			selector: "#scene-controls [data-control='realm']",
			layer: "realm",
			tool: "inspect",
			beside: "#scene-controls-tools [data-tool]",
			tooltipDirection: "RIGHT"
		});
		// The name the Realm's control group and its layer are given, and the tool it starts on.
		const layer = readFileSync(join(root, "module/canvas/RealmLayer.js"), "utf8");
		expect(layer).toContain(`name: "realm",`);
		expect(layer).toContain(`layer: "realm",`);
		expect(layer).toContain(`activeTool: "inspect"`);
	});

	it("names the first two Realm tools as the controls do", () => {
		const content = lookup("bastionland.realmButtonsTour.tools.content");
		for (const tool of ["inspect", "terrain"]) expect(content).toContain(lookup(`bastionland.realm.tools.${tool}`));
		// Three short paragraphs, as core splits a step's words.
		expect(content.split("\n")).toHaveLength(3);
	});

	it("opens the Realm tools for the crown's step, and hands back what was in hand as it ends", async () => {
		const controls = installControls();
		const tour = onStep("tools");
		await tour._preStep();
		expect(controls.activate).toHaveBeenCalledTimes(1);
		expect(controls.activate).toHaveBeenLastCalledWith({ control: "realm", tool: "inspect" });

		await tour._postStep();
		expect(Tour.cleared).toBe(1);
		expect(controls.activate).toHaveBeenCalledTimes(2);
		expect(controls.activate).toHaveBeenLastCalledWith({ control: "tokens", tool: "select" });

		// Handed back once: a step ended twice, as a Tour closed on it is, changes nothing more.
		await tour._postStep();
		expect(controls.activate).toHaveBeenCalledTimes(2);
	});

	it("leaves the scene controls be where the Realm tools are already open, aren't listed, or aren't the step's", async () => {
		const cases = [
			["the Realm tools in hand", () => installControls({ control: "realm", tool: "terrain" }), "tools"],
			["no Realm in view", () => installControls({ listed: ["tokens"] }), "tools"],
			["a step beside the sidebar", () => installControls(), "marks"]
		];
		for (const [name, install, step] of cases) {
			const controls = install();
			const tour = onStep(step);
			await tour._preStep();
			await tour._postStep();
			expect(controls.activate, name).not.toHaveBeenCalled();
		}
	});

	it("doesn't hand back a control group that has gone", async () => {
		const controls = installControls();
		const tour = onStep("tools");
		await tour._preStep();
		delete controls.controls.tokens;
		await tour._postStep();
		expect(controls.activate).toHaveBeenCalledTimes(1);
	});

	it("stands the crown's step clear of the tools opened beside it", async () => {
		// On a short screen the tools wrap into a second column, further out.
		const tooltip = installTooltip({ tools: [toolBox(0, 0), toolBox(0, 1), toolBox(1, 0)] });
		await onStep("tools")._renderStep();
		expect(tooltip.classList.contains("bastionland-tour")).toBe(true);
		// Past the outermost tool's right edge by core's own 5px; the stylesheet adds the rest.
		expect(tooltip.style.left).toBe("133px");
		const css = readFileSync(join(root, "styles/mythic-bastionland.css"), "utf8");
		expect(css).toMatch(/#tooltip\.bastionland-tour\.text-right \{\s*margin-left: 12px;/);
	});

	it("leaves a step where core put it when there are no tools to clear", async () => {
		const cases = [
			["no tools listed", "tools", { tools: [] }],
			["tools not drawn", "tools", { tools: [{ left: 0, top: 0, right: 0, bottom: 0, width: 0 }] }],
			["a step beside the sidebar", "marks", {}]
		];
		for (const [name, step, options] of cases) {
			const tooltip = installTooltip(options);
			const tour = onStep(step);
			await tour._renderStep();
			expect(tooltip.style.left, name).toBeUndefined();
			expect(tooltip.classList.contains("bastionland-tour"), name).toBe(true);
			// Core's fade is left as it drew it.
			expect(tour.fadeElement.style, name).toEqual({ boxShadow: "core's" });
		}
	});

	it("lights the tools with the crown, where core's fade lights the crown alone", async () => {
		installTooltip({ tools: [toolBox(0, 0), toolBox(0, 7)] });
		const tour = onStep("tools");
		await tour._renderStep();
		const { style } = tour.fadeElement;
		expect(style).toMatchObject({ top: "0", left: "0", width: "100vw", height: "100vh", boxShadow: "none", background: "rgba(33, 33, 33, 0.6)" });
		// The whole screen, cut through about the crown and about the column of tools, each 5px out as core's is.
		const cuts = style.clipPath.match(/M[\d.-]+ [\d.-]+H/g);
		expect(style.clipPath.startsWith(`path(evenodd, "M0 0H`)).toBe(true);
		expect(cuts).toEqual(["M0 0H", "M15 371H", "M55 11H"]);
		expect(style.clipPath).toContain("V409");
		expect(style.clipPath).toContain("V329");
	});

	it("starts the tools' light where the crown's ends when they stand level, so neither dims the other", async () => {
		// A screen so short the crown has tools right beside it, 8px off.
		Tour.target = { left: 16, top: 16, right: 48, bottom: 48, width: 32 };
		installTooltip({ tools: [toolBox(0, 0), toolBox(0, 1)] });
		const tour = onStep("tools");
		await tour._renderStep();
		// The crown's light runs to 53, and the tools' would have begun at 51.
		expect(tour.fadeElement.style.clipPath.match(/M[\d.-]+ [\d.-]+H/g)).toEqual(["M0 0H", "M15 11H", "M57 11H"]);
		Tour.target = { left: 16, top: 376, right: 48, bottom: 408, width: 32 };
	});

	it("points at Mark the Hexes Visited, then at Places, in the column beside the sidebar", () => {
		const [, marks, places] = tours.REALM_BUTTONS_TOUR_CONFIG.steps;
		expect(marks.selector).toBe("#bastionland-travels-buttons [data-action='visitedMarks']");
		expect(places.selector).toBe("#bastionland-travels-buttons [data-action='places']");
		// The id and actions the column's buttons are given.
		const controls = readFileSync(join(root, "module/canvas/travels-controls.js"), "utf8");
		expect(controls).toContain(`TRAVELS_BUTTONS_ID = "bastionland-travels-buttons"`);
		expect(controls).toContain(`{ marks: "visitedMarks", places: "places" }`);
	});

	it("says every word from the language file", () => {
		const { title, description, steps } = tours.REALM_BUTTONS_TOUR_CONFIG;
		const keys = [title, description, ...steps.flatMap((step) => [step.title, step.content])];
		for (const key of keys) expect(typeof lookup(key), key).toBe("string");
	});

	it("walks a GM through them once the world's first Realm is in view", async () => {
		installWorld({ scenes: [{ flags: {} }, realmScene] });
		installButtons(false);
		tours.registerRealmTour();
		buttonsTour().start = vi.fn(async () => {});
		await tours.showRealmButtons();
		expect(buttonsTour().start).toHaveBeenCalledTimes(1);
	});

	it("leaves players, second Realms, the Tours turned off, hidden buttons and other Tours alone", async () => {
		const cases = [
			["a player", () => { installWorld({ isGM: false, scenes: [realmScene] }); installButtons(false); }],
			["a second Realm", () => { installWorld({ scenes: [realmScene, realmScene] }); installButtons(false); }],
			["the Tours turned off", () => { installWorld({ scenes: [realmScene], shown: false }); installButtons(false); }],
			["buttons hidden", () => { installWorld({ scenes: [realmScene] }); installButtons(true); }],
			["no buttons drawn", () => { installWorld({ scenes: [realmScene] }); installButtons(null); }],
			["another Tour on screen", () => { installWorld({ scenes: [realmScene] }); installButtons(false); Tour.tourInProgress = true; }]
		];
		for (const [name, install] of cases) {
			Tour.tourInProgress = false;
			install();
			tours.registerRealmTour();
			buttonsTour().start = vi.fn(async () => {});
			await tours.showRealmButtons();
			expect(buttonsTour().start, name).not.toHaveBeenCalled();
		}
	});

	it("says in the console when the Tour can't be shown, and goes on", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		installWorld({ scenes: [realmScene] });
		installButtons(false);
		tours.registerRealmTour();
		buttonsTour().start = vi.fn(async () => { throw new Error("The expected targetElement does not exist"); });
		await expect(tours.showRealmButtons()).resolves.toBeUndefined();
		expect(error).toHaveBeenCalled();
		error.mockRestore();
	});
});
