/**
 * The way back onto the map for a Company that isn't on it: a button held over
 * the top edge of a Realm Scene, shown to the Referee alone and only while
 * that Realm has no Company Token — before one has ever been placed, or after
 * the Token was deleted — and never on one made with the Company left off it.
 * A Realm being drawn by hand places its Company from the last page of
 * Creating a Realm instead, so the button comes up only once that window is
 * closed. Pressing it hands them the Company to carry under the
 * pointer and click into a hex, as the Starts the book names no place for do.
 *
 * While the Company carried are Wanderers, who the book only has arrive in the
 * Realm, the button stays up in the same place as Arrive at the Edge, which
 * rolls them a hex along the edge of the Realm for a Referee who'd rather not
 * choose one. A tick box beside it, Dry land only, keeps that roll out of the
 * Lakes, which it may otherwise land in.
 *
 * While the button places the Company, Re-roll stands to its left over a Realm
 * that was rolled: the Keep this Realm? window is gone by then, and this opens
 * it again on a new roll, the Realm they had at the head of its row. It stands
 * down while that window is open, on this screen or another Referee's.
 */
import { NO_COMPANY_FLAG, findCompanyToken } from "../actions/company.js";
import { REALM_REVIEW_HOOK, canRerollRealm, isDrawingRealm, isRealmScene, rerollRealm } from "../actions/realm.js";
import { COMPANY_PLACING_HOOK, arriveAtEdge, isPlacingCompany, isPlacingWanderers, startCompanyPlacement } from "../canvas/company-placement.js";
import { t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { companyButtonPlacement } from "../rules/company.js";
import { followMap, forgetNavigationFloor, mapOnScreen, mapPanelScale, navigationFloor } from "./map-screen.js";
import { SYSTEM_ID } from "../system-id.js";
import { phaseBannerFloor } from "./PhaseBanner.js";

/** @type {HTMLDivElement|null} What's held over the map while the button is up: the button, and its tick box after it. */
let bar = null;

/** @type {HTMLButtonElement|null} The one button, while it's up. */
let button = null;

/** @type {HTMLLabelElement|null} The Dry land only tick box, while the button is Arrive at the Edge. */
let tick = null;

/** @type {HTMLButtonElement|null} Re-roll, to the button's left, while there is a Realm to roll again. */
let reroll = null;

/** Whether Arrive at the Edge keeps out of the Lakes, as each browser left the tick box. */
const DRY_SETTING = "arriveDry";

/** @type {"place"|"edge"|null} What the button does while it's up: take the Company up, or have the Wanderers carried arrive at the edge. */
let mode = null;

/** What the button shows and says for each thing it does. */
const MODES = Object.freeze({
	place: { icon: "fa-solid fa-flag", label: "company.placing.button", hint: "company.placing.hint" },
	edge: { icon: "fa-solid fa-dice", label: "company.placing.edge", hint: "company.placing.edgeHint" }
});

/** @type {(() => void)|null} Stops it following the map, while it's up. */
let unfollow = null;

/** @type {{width: number, height: number, across: number}|null} The button's size, and how wide it stands with its tick box, which don't change once they're laid out, so a pan doesn't measure them again. */
let size = null;

/** What it's taken for until it has been laid out, so it's never left to fall where the interface would put it. */
const UNMEASURED = Object.freeze({ width: 180, height: 34, across: 180 });

/** Called as the button comes up or goes down, for the Finish button that stands beside it while it's up. */
export const COMPANY_BUTTON_HOOK = "bastionlandCompanyButton";

/** The Creating a Realm window's id: its last page places the Company, so the button waits while it's open. */
const DRAWING_WINDOW_ID = "bastionland-realm-drawing";

/**
 * @returns {"place"|"edge"|null} "place" where the Referee is looking at a Realm whose Company is nowhere on it,
 *   and isn't already carrying them or drawing that Realm with the Creating a Realm window open; "edge" while
 *   they carry Wanderers, wherever from; otherwise null.
 */
function wanted() {
	if (!game.user?.isGM || !canvas?.ready || !isRealmScene(canvas.scene)) return null;
	if (isPlacingCompany()) return isPlacingWanderers() ? "edge" : null;
	if (findCompanyToken(canvas.scene)) return null;
	// Made with the Company left off it, the Realm has no Company for the button to place.
	if (canvas.scene.getFlag?.(SYSTEM_ID, NO_COMPANY_FLAG)) return null;
	// Known by its id rather than imported, since that window stands Finish beside this button.
	return isDrawingRealm(canvas.scene) && foundry.applications.instances.has(DRAWING_WINDOW_ID) ? null : "place";
}

/** Do what the button is up for. */
function press() {
	if (mode === "edge") arriveAtEdge({ dry: read(DRY_SETTING, false) });
	else takeTheCompany();
}

/** Show what the button does now. */
function label() {
	const { icon, label: text, hint } = MODES[mode];
	button.innerHTML = `<i class="${icon}" inert></i> ${foundry.utils.escapeHTML(t(text))}`;
	button.dataset.tooltip = t(hint);
	// Its width follows its words, so it's measured again.
	size = null;
}

/** Put the tick box up beside Arrive at the Edge, or take it down where the button is for something else. */
function showTick() {
	tick?.remove();
	tick = null;
	if (mode !== "edge") return;
	tick = document.createElement("label");
	tick.className = "bastionland bastionland-check bastionland-company-tick";
	tick.innerHTML = `<input type="checkbox"${read(DRY_SETTING, false) ? " checked" : ""}> `
		+ `<span class="bastionland-check__label">${foundry.utils.escapeHTML(t("company.placing.dry"))}</span>`;
	tick.dataset.tooltip = t("company.placing.dryHint");
	tick.addEventListener("change", (event) => game.settings.set(SYSTEM_ID, DRY_SETTING, event.target.checked));
	bar.append(tick);
}

/**
 * Put Re-roll up to the left of Place the Company, or take it down: it's there
 * only for a Realm that can be rolled again, and not beside Arrive at the Edge.
 * It hangs off the bar's left end, outside its width, so the button it stands
 * beside stays centred over the map.
 */
function showReroll() {
	if (mode !== "place" || !canRerollRealm(canvas?.scene)) {
		reroll?.remove();
		reroll = null;
		return;
	}
	if (reroll) return;
	reroll = document.createElement("button");
	reroll.type = "button";
	reroll.id = "bastionland-company-reroll";
	reroll.className = "bastionland bastionland-map-button bastionland-company-reroll";
	reroll.innerHTML = `<i class="fa-solid fa-dice" inert></i> ${foundry.utils.escapeHTML(t("realm.reroll.button"))}`;
	reroll.dataset.tooltip = t("realm.reroll.buttonHint");
	// A Realm no Company has stood in is rolled without asking: the window keeps the Realm it had to go back to.
	reroll.addEventListener("click", () => rerollRealm(canvas?.scene, { unasked: true }));
	bar.prepend(reroll);
}

/** Take the Company up, and stand the button down while it's in hand. */
async function takeTheCompany() {
	const scene = canvas?.scene;
	closeCompanyButton();
	// A Company that can't be picked up after all — no picture to carry, or a GM
	// who moved on while it loaded — never reaches the placing hook, so the button
	// is stood back up here rather than left off the map until the canvas is ready again.
	if (!(await startCompanyPlacement(scene))) showCompanyButton();
}

/**
 * Where the button stands over the map: worked out afresh rather than read
 * off its style, so whatever stands beside it is placed right however the two
 * are ordered on a pan. The tick box beside it counts as part of it, though
 * the button alone is centred over the map.
 * @param {ReturnType<typeof mapOnScreen>} [map]
 * @returns {{left: number, top: number, width: number, height: number}|null} In CSS pixels, the interface scale
 *   included, or null while the button is down.
 */
export function companyButtonBox(map = mapOnScreen()) {
	if (!button || !map) return null;
	size ??= button.offsetWidth ? { width: button.offsetWidth, height: button.offsetHeight, across: bar.offsetWidth } : null;
	// Measured again on the next pan if it hasn't been laid out yet, but placed either way.
	const { width, height, across } = size ?? UNMEASURED;
	const scale = mapPanelScale();
	const { left, top } = companyButtonPlacement(map, { width, height, ceiling: Math.max(navigationFloor(), phaseBannerFloor()), scale });
	return { left, top, width: across * scale, height: height * scale };
}

/** Hold the button over the middle of the map's top edge, clear of the scene navigation and the Phase. */
function place(map = mapOnScreen()) {
	const box = companyButtonBox(map);
	if (!box) return;
	bar.style.left = `${box.left}px`;
	bar.style.top = `${box.top}px`;
}

/**
 * Show the button over the Realm on the canvas, or take it down where it
 * doesn't belong. Called as the canvas becomes ready, and again whenever
 * anything it depends on changes.
 */
export function showCompanyButton() {
	const wants = wanted();
	if (!wants) return closeCompanyButton();
	const changed = wants !== mode;
	mode = wants;
	if (!button) {
		button = document.createElement("button");
		button.type = "button";
		button.id = "bastionland-company-button";
		button.className = "bastionland bastionland-map-button bastionland-company-button";
		button.addEventListener("click", () => press());
		bar = document.createElement("div");
		bar.className = "bastionland-company-bar";
		bar.append(button);
		(document.getElementById("interface") ?? document.body).append(bar);
	}
	if (changed) {
		label();
		showTick();
	}
	// Asked each time: a Keep this Realm? window opening or closing changes it, and nothing else here.
	showReroll();
	place();
	unfollow ??= followMap(() => place());
	// What stands beside it is placed again, for its new width.
	if (changed) Hooks.callAll(COMPANY_BUTTON_HOOK);
}

/** Take the button down. */
export function closeCompanyButton() {
	const was = button;
	bar?.remove();
	bar = button = tick = reroll = mode = null;
	unfollow?.();
	unfollow = null;
	size = null;
	forgetNavigationFloor();
	if (was) Hooks.callAll(COMPANY_BUTTON_HOOK);
}

/**
 * The hooks the button watches: the Company being carried, and its Token
 * coming or going. The map moving is followed only while the button is up,
 * which is never for a player. With them, the setting that keeps the tick box
 * as it was left, and Keep this Realm? opening or closing, which Re-roll waits
 * on: another Referee's is told of by the Scene's flags, and is over once they've gone. Called during init.
 */
export function registerCompanyButton() {
	game.settings.register(SYSTEM_ID, DRY_SETTING, { scope: "client", config: false, type: Boolean, default: false });
	Hooks.on(COMPANY_PLACING_HOOK, () => showCompanyButton());
	Hooks.on(REALM_REVIEW_HOOK, (sceneId) => {
		if (sceneId === canvas?.scene?.id) showCompanyButton();
	});
	Hooks.on("updateScene", (scene, changes) => {
		if (scene.id === canvas?.scene?.id && changes?.flags?.[SYSTEM_ID]) showCompanyButton();
	});
	Hooks.on("userConnected", (user) => {
		if (user?.isGM) showCompanyButton();
	});
	// A Token is out of the Scene's collection only once its own hooks have run, so the
	// Realm is read on the turn after — once for a batch, however many Tokens it carries.
	let looking = false;
	const onToken = (token) => {
		if (token?.parent?.id !== canvas?.scene?.id || looking) return;
		looking = true;
		setTimeout(() => {
			looking = false;
			showCompanyButton();
		}, 0);
	};
	Hooks.on("createToken", onToken);
	Hooks.on("deleteToken", onToken);
}
