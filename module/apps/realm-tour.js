import { isRealmDocument } from "../rules/realm-documents.js";
import { isPractice } from "../rules/tutorial.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Foundry Tours for a new world's GM. The first shows where Realms are made:
 * the Scenes tab, then the New Realm button at its top. A new world starts it
 * when its Welcome is first closed. The second shows the Realm tools under
 * the crown in Foundry's scene controls, then the two buttons a Realm puts
 * beside the sidebar, and starts once the world's first Realm is made. After
 * that both wait in Foundry's Tours window, under the system's name, to be
 * played again.
 */

/**
 * Client setting: whether the Tours start by themselves. Off, they only wait in
 * Foundry's Tours window. Kept in the browser, so a GM who skipped them in one
 * world isn't walked through them again in the next.
 */
export const TOURS_SETTING = "showTours";

/** Register the setting, among the system's settings for GMs. Called during init, before the Welcome reads it. */
export function registerToursSetting() {
	game.settings.register(SYSTEM_ID, TOURS_SETTING, {
		name: "bastionland.realmTour.setting.name",
		hint: "bastionland.realmTour.setting.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true
	});
}

/** @returns {boolean} Whether the Tours start by themselves in this browser. */
export const toursShown = () => Boolean(game.settings.get(SYSTEM_ID, TOURS_SETTING));

/** Its id among the system's Tours; game.tours keys it `${SYSTEM_ID}.newRealm`. */
export const REALM_TOUR = "newRealm";

/** A little over the 250ms Foundry's stylesheet takes to slide the sidebar open. */
const SIDEBAR_SLIDE_MS = 300;

/** The Tour as Foundry reads it: two steps, each opening the sidebar tab it points into. */
export const REALM_TOUR_CONFIG = Object.freeze({
	title: "bastionland.realmTour.title",
	description: "bastionland.realmTour.description",
	// For GMs only, as New Realm is.
	restricted: true,
	display: true,
	steps: [
		{
			id: "scenes",
			selector: "#sidebar-tabs [data-tab='scenes']",
			sidebarTab: "scenes",
			tooltipDirection: "LEFT",
			title: "bastionland.realmTour.scenes.title",
			content: "bastionland.realmTour.scenes.content"
		},
		{
			id: "newRealm",
			// The button addNewRealmButton puts in the Scenes directory.
			selector: "#scenes .bastionland-new-realm",
			sidebarTab: "scenes",
			tooltipDirection: "LEFT",
			title: "bastionland.realmTour.newRealm.title",
			content: "bastionland.realmTour.newRealm.content"
		}
	]
});

/** Its id among the system's Tours; game.tours keys it `${SYSTEM_ID}.realmButtons`. */
export const REALM_BUTTONS_TOUR = "realmButtons";

/** The column of buttons travels-controls.js puts beside the sidebar on a Realm. */
const REALM_BUTTONS = "#bastionland-travels-buttons";

/** The Realm control group RealmLayer puts among Foundry's scene controls, and the layer it works. */
const REALM_CONTROL = "realm";

/**
 * The tools of the control in hand, which Foundry lists right of the controls
 * themselves. Each button, not their column: on a short screen they wrap into
 * a second, which the column's own box doesn't grow to take in.
 */
const SCENE_TOOLS = "#scene-controls-tools [data-tool]";

/**
 * How far off what it points at Foundry opens a tooltip, where its own
 * TooltipManager can't be asked.
 */
const TOOLTIP_MARGIN_PX = 5;

/** How far past what it lights core's fade is cut: half its Tour.HIGHLIGHT_PADDING. */
const LIT_PAD_PX = 5;

/** The corners of core's fade, and the grey it dims the screen with (.tour-fadeout). */
const LIT_CORNER_PX = 4;
const FADE = "rgba(33, 33, 33, 0.6)";

/** Further than any screen runs. */
const FAR_PX = 100000;

/**
 * The second Tour: the crown that holds the Realm tools, then Mark the Hexes
 * Visited and Places, beside the sidebar.
 */
export const REALM_BUTTONS_TOUR_CONFIG = Object.freeze({
	title: "bastionland.realmButtonsTour.title",
	description: "bastionland.realmButtonsTour.description",
	restricted: true,
	display: true,
	steps: [
		{
			id: "tools",
			selector: `#scene-controls [data-control='${REALM_CONTROL}']`,
			// Opens the Realm tools beside the crown, as core's CanvasTour reads the same key.
			layer: REALM_CONTROL,
			// Not whichever tool was last in hand: picking up the brush would open its palette.
			tool: "inspect",
			// What the step opens beside the crown: lit with it, and its words stand clear of them.
			beside: SCENE_TOOLS,
			tooltipDirection: "RIGHT",
			title: "bastionland.realmButtonsTour.tools.title",
			content: "bastionland.realmButtonsTour.tools.content"
		},
		{
			id: "marks",
			selector: `${REALM_BUTTONS} [data-action='visitedMarks']`,
			tooltipDirection: "LEFT",
			title: "bastionland.realmButtonsTour.marks.title",
			content: "bastionland.realmButtonsTour.marks.content"
		},
		{
			id: "places",
			selector: `${REALM_BUTTONS} [data-action='places']`,
			tooltipDirection: "LEFT",
			title: "bastionland.realmButtonsTour.places.title",
			content: "bastionland.realmButtonsTour.places.content"
		}
	]
});

/**
 * Bring a sidebar tab forward, opening the sidebar if it was closed, and wait
 * until it is there to point at.
 * @param {string} [name] The tab, as `ui` holds it, e.g. "scenes".
 */
export async function showSidebarTab(name) {
	const tab = name ? ui[name] : null;
	if (!tab) return;
	const sliding = !ui.sidebar.expanded;
	tab.activate();
	if (!tab.rendered) await tab.render({ force: true });
	// A step's highlight is measured once, so a sidebar still sliding open would leave it short of its mark.
	if (sliding) await new Promise((resolve) => setTimeout(resolve, SIDEBAR_SLIDE_MS));
}

/**
 * Open a group of Foundry's scene controls, so its tools stand beside it to be
 * told of. Nothing is done where the group isn't listed, as the Realm's isn't
 * off a Realm, nor where it's already the one in hand.
 * @param {string} [name] The control group, e.g. "realm".
 * @param {string} [tool] The tool of it to pick up; left out, the one last in hand.
 * @returns {Promise<{control: string, tool?: string}|null>} The control and tool that were in hand, to hand
 *   back afterwards; null if nothing was changed.
 */
export async function showSceneControl(name, tool) {
	const controls = ui.controls;
	if (!name || !controls?.controls?.[name]) return null;
	const before = controls.control?.name;
	if (!before || before === name) return null;
	const held = { control: before, tool: controls.tool?.name };
	await controls.activate({ control: name, tool });
	return held;
}

/**
 * Hand back the scene controls a step took, unless the group that was in hand
 * has gone since.
 * @param {{control: string, tool?: string}|null} held What showSceneControl returned.
 * @returns {Promise<void>}
 */
export async function handBackSceneControl(held) {
	if (!held || !ui.controls?.controls?.[held.control]) return;
	await ui.controls.activate(held);
}

/**
 * @param {{left: number, top: number, right: number, bottom: number}} box
 * @returns {string} The box with core's rounded corners, as an SVG path.
 */
function boxPath(box) {
	const [l, t, r, b] = [box.left, box.top, box.right, box.bottom].map((edge) => Math.round(edge * 100) / 100);
	const q = LIT_CORNER_PX;
	return `M${l + q} ${t}H${r - q}Q${r} ${t} ${r} ${t + q}V${b - q}Q${r} ${b} ${r - q} ${b}H${l + q}Q${l} ${b} ${l} ${b - q}V${t + q}Q${l} ${t} ${l + q} ${t}Z`;
}

/**
 * Light what a step opened beside the thing it points at, as well as the thing
 * itself. Core's fade is one box whose wide shadow dims the rest of the screen,
 * so it can light only one place. Here it's spread over the whole screen and
 * cut through at both.
 * @param {HTMLElement|undefined} fade Core's fade, already drawn about the target.
 * @param {HTMLElement|null} target What the step points at.
 * @param {DOMRect[]} boxes What stands beside it, to its right.
 */
export function lightBeside(fade, target, boxes) {
	if (!fade?.style || !target || !boxes.length) return;
	const lit = (box) => ({ left: box.left - LIT_PAD_PX, top: box.top - LIT_PAD_PX, right: box.right + LIT_PAD_PX, bottom: box.bottom + LIT_PAD_PX });
	const spot = lit(target.getBoundingClientRect());
	const side = lit({
		left: Math.min(...boxes.map((box) => box.left)),
		top: Math.min(...boxes.map((box) => box.top)),
		right: Math.max(...boxes.map((box) => box.right)),
		bottom: Math.max(...boxes.map((box) => box.bottom))
	});
	// Two lights that crossed would dim each other where they met, so the second starts where the first ends.
	const level = side.top < spot.bottom && side.bottom > spot.top;
	if (level && side.left < spot.right && side.right > spot.right) side.left = spot.right;
	Object.assign(fade.style, {
		top: "0",
		left: "0",
		width: "100vw",
		height: "100vh",
		borderRadius: "0",
		boxShadow: "none",
		background: FADE,
		clipPath: `path(evenodd, "M0 0H${FAR_PX}V${FAR_PX}H0Z${boxPath(spot)}${boxPath(side)}")`
	});
}

/**
 * Foundry's own sidebar Tour opens each step's tab only for its own steps, and
 * its canvas Tour each step's controls, so this one does both for the Realm's.
 * @param {typeof foundry.nue.Tour} Tour
 */
const realmTourClass = (Tour) => class RealmTour extends Tour {
	/** The scene controls a step took from the Referee's hand, handed back as it ends. */
	#held = null;

	/** @override */
	async _preStep() {
		await super._preStep();
		await showSidebarTab(this.currentStep?.sidebarTab);
		this.#held = await showSceneControl(this.currentStep?.layer, this.currentStep?.tool);
	}

	/** @override */
	async _postStep() {
		await super._postStep();
		const held = this.#held;
		this.#held = null;
		await handBackSceneControl(held);
	}

	/** @override */
	async _renderStep() {
		await super._renderStep();
		const step = this.currentStep;
		const tooltip = game.tooltip?.tooltip;
		if (!step?.selector || !tooltip) return;
		// Marks the step as one of ours, for its spacing. Core clears the tooltip's classes each time it shows one.
		tooltip.classList.add("bastionland-tour");
		const beside = step.beside
			? [...document.querySelectorAll(step.beside)].map((element) => element.getBoundingClientRect()).filter((box) => box.width > 0)
			: [];
		if (!beside.length) return;
		// Core opens it hard against what it points at, which here is over the tools the step opened.
		tooltip.style.left = `${Math.ceil(Math.max(...beside.map((box) => box.right)) + TOOLTIP_MARGIN_PX)}px`;
		lightBeside(this.fadeElement, this.targetElement, beside);
	}
};

/** Register the Tours. Called during setup, once core's settings, which keep each Tour's progress, are there. */
export function registerRealmTour() {
	const RealmTour = realmTourClass(foundry.nue.Tour);
	game.tours.register(SYSTEM_ID, REALM_TOUR, new RealmTour(REALM_TOUR_CONFIG));
	game.tours.register(SYSTEM_ID, REALM_BUTTONS_TOUR, new RealmTour(REALM_BUTTONS_TOUR_CONFIG));
}

/**
 * @param {Scene} scene
 * @returns {boolean} Whether a Scene holds a Realm of the campaign's, not the Tutorial's practice Realm.
 */
const isCampaignRealm = (scene) => isRealmDocument(scene) && !isPractice(scene);

/** @returns {boolean} Whether any Scene in the world holds a Realm of the campaign's. */
export const worldHasRealm = () => game.scenes.some(isCampaignRealm);

/**
 * Start one of the system's Tours, saying in the console if it can't be shown.
 * @param {string} id
 * @param {string} failure What couldn't be shown, for the console.
 */
async function startTour(id, failure) {
	const tour = game.tours.get(`${SYSTEM_ID}.${id}`);
	try {
		// Started again from its first step, however far a Tour seen in another world got.
		await tour?.start();
	} catch (error) {
		console.error(`${SYSTEM_ID} | ${failure}`, error);
	}
}

/**
 * Walk a new world's GM to New Realm once the Welcome that greeted them is
 * closed. Not once a Realm is made, as the chat card beside the Welcome may
 * already have done, nor over another Tour still on screen, nor once the GM
 * has turned the Tours off.
 */
export async function showWhereRealmsAreMade() {
	if (!game.user.isGM || !toursShown() || worldHasRealm() || foundry.nue.Tour.tourInProgress) return;
	await startTour(REALM_TOUR, "Couldn't show where Realms are made");
}

/**
 * Show the GM the Realm tools and the buttons beside the sidebar once the
 * world's first Realm is made and in view. Not for a second Realm, nor while the buttons are hidden
 * because another Scene is in view, nor over another Tour still on screen,
 * nor once the GM has turned the Tours off.
 */
export async function showRealmButtons() {
	if (!game.user.isGM || !toursShown() || foundry.nue.Tour.tourInProgress) return;
	if (game.scenes.filter(isCampaignRealm).length !== 1) return;
	if (document.querySelector(REALM_BUTTONS)?.hidden !== false) return;
	await startTour(REALM_BUTTONS_TOUR, "Couldn't show the Realm's buttons");
}
