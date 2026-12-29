/**
 * Draw Straws on the screen: while a draw is under way, a dark wash is laid
 * over everything and a parchment card stands in the middle with the cup, so
 * nobody at the table misses it. Whoever's turn it is drags a straw up out of
 * the cup. Let go before it comes free, it drops back, and another can be
 * tried; pulled far enough, it is taken. Everyone else watches it move.
 *
 * The straws pulled stand beside the cup at their full length, so the short
 * one is plain to see beside the long ones.
 *
 * Plain DOM on the body, as the Phase banner is, since it is no window: it
 * can't be moved, and only the Referee can put it away while a draw is on. With no
 * Referee connected nobody can pull a straw or call the draw off, so each player
 * may hide it on their own screen until one is back.
 */
import { STRAWS_HOOK, STRAW_LIFT_HOOK, clearDraw, getDraw, mayPullHere, pullStraw, sendLift } from "../actions/straws.js";
import { t } from "../chat/cards.js";
import { reducesMotion } from "../client-settings.js";
import { CUP, STRAW, bannerFor, lipAt } from "../rules/straw-art.js";
import { STRAW_SIZES, clearLift, drawerNow, isTaken, pulledStraws, shortDrawer, strawLayout } from "../rules/straws.js";
import { SYSTEM_PATH } from "../system-id.js";
import { button, el, label, picture, wash } from "./table-card.js";

/** The card's own stylesheet, as system.json lists it. */
const STYLESHEET = `${SYSTEM_PATH}/styles/straws.css`;

/** How long a taken straw is given to slide clear of the cup before the cup is drawn again. */
const LEAVE_MS = 800;

/** How often, at most, the other screens are told where a held straw is. */
const TELL_MS = 50;

/** The cup's height in pixels where the screen can't be measured. */
const FALLBACK_CUP_PX = 300;

/** @type {HTMLElement|null} The wash and its card, while a draw is shown. */
let root = null;

/** @type {Record<string, HTMLElement>} The parts of the card that are drawn again as the draw moves on. */
let parts = {};

/** @type {Map<number, HTMLElement>} The straws in the cup, by their slot. */
let straws = new Map();

/** @type {import("../rules/straws.js").Draw|null} The draw as it is shown. */
let shown = null;

/** @type {string|null} An ended draw this user has put away, so it isn't shown to them again. */
let putAway = null;

/** @type {string|null} A draw this player has hidden while no Referee is connected, shown again once one is. */
let hidden = null;

/** @type {{slot: number, node: HTMLElement, grip: HTMLElement, pointer: number, x: number, y: number, unit: number, sin: number, cos: number}|null} The straw in hand. */
let held = null;

/** Whether a pull has been asked for and not yet answered. */
let waiting = false;

/** @type {ReturnType<typeof setTimeout>|null} Set while a taken straw slides clear. */
let leaving = null;

/** @type {{id: string, slot: number, lift: number}|null} Where the held straw is, not yet told to the others. */
let untold = null;

/** @type {ReturnType<typeof setTimeout>|null} */
let telling = null;

/**
 * Give a node the straw's picture. Set on the node itself: a path handed to the stylesheet
 * in a variable would be read from the stylesheet's folder, not the page's.
 * @param {HTMLElement} node
 * @returns {HTMLElement}
 */
function withStraw(node) {
	node.style.setProperty("background-image", `url("${STRAW.file}")`);
	return node;
}

/** @returns {number} The cup's height on this screen, in pixels: a straw's lift is a share of it. */
const cupHeight = () => parts.cup?.getBoundingClientRect?.().height || FALLBACK_CUP_PX;

/** @returns {boolean} Whether this user may take hold of a straw now. */
const isLive = () => Boolean(shown && !shown.ended && !waiting && !leaving && mayPullHere(shown));

/**
 * @param {HTMLElement} node A straw.
 * @param {number} lift How far it is pulled up, as a share of the cup's height.
 */
const setLift = (node, lift) => node.style.setProperty("--lift", String(Number(lift.toFixed(4))));

/** Tell the other screens where the held straw has got to. */
function tellNow() {
	clearTimeout(telling);
	telling = null;
	const told = untold;
	untold = null;
	if (told) sendLift(told.id, told.slot, Number(told.lift.toFixed(3)));
}

/**
 * @param {number} slot
 * @param {number} lift
 * @param {boolean} [now] Whether to tell at once: a drop or a take, which mustn't be lost.
 */
function tell(slot, lift, now = false) {
	if (!shown) return;
	untold = { id: shown.id, slot, lift };
	if (now) tellNow();
	else telling ??= setTimeout(tellNow, TELL_MS);
}

/**
 * Let a straw fall back into the cup.
 * @param {HTMLElement} node
 * @param {number} slot
 */
function drop(node, slot) {
	node.classList.remove("is-held", "is-remote");
	node.classList.add("is-dropping");
	setLift(node, 0);
	tell(slot, 0, true);
}

/** Open the hand, whatever becomes of the straw. */
function letGo() {
	if (!held) return;
	const { node, grip, pointer } = held;
	held = null;
	node.classList.remove("is-held");
	try {
		grip.releasePointerCapture?.(pointer);
	} catch {
		// The pointer was already gone.
	}
}

/**
 * Take a straw out of the cup: ask for the pull, and put the straw back if it wasn't made.
 * @param {number} slot
 * @param {HTMLElement} node
 * @returns {Promise<void>}
 */
async function take(slot, node) {
	if (!isLive()) return;
	waiting = true;
	root?.classList.add("is-waiting");
	node.classList.remove("is-dropping", "is-remote");
	setLift(node, STRAW_SIZES.take);
	tell(slot, STRAW_SIZES.take, true);
	let pulled;
	try {
		pulled = await pullStraw(slot);
	} finally {
		waiting = false;
		root?.classList.remove("is-waiting");
	}
	if (!pulled && straws.get(slot) === node) drop(node, slot);
}

/**
 * @param {PointerEvent} event
 * @param {number} slot
 * @param {HTMLElement} node
 * @param {HTMLElement} grip
 * @param {number} lean The straw's lean, in degrees.
 */
function grab(event, slot, node, grip, lean) {
	if (held || !isLive() || (event.button ?? 0) !== 0) return;
	event.preventDefault?.();
	grip.setPointerCapture?.(event.pointerId);
	const turn = (lean * Math.PI) / 180;
	held = { slot, node, grip, pointer: event.pointerId, x: event.clientX, y: event.clientY, unit: cupHeight(), sin: Math.sin(turn), cos: Math.cos(turn) };
	node.classList.remove("is-dropping", "is-remote");
	node.classList.add("is-held");
}

/** @param {PointerEvent} event */
function drag(event) {
	if (!held || event.pointerId !== held.pointer) return;
	// A straw comes out along its own length, so only the pointer's travel that way counts.
	const along = (event.clientX - held.x) * held.sin - (event.clientY - held.y) * held.cos;
	const lift = Math.max(0, along / held.unit);
	const { slot, node } = held;
	if (isTaken(lift)) {
		letGo();
		take(slot, node);
		return;
	}
	setLift(node, lift);
	tell(slot, lift);
}

/** @param {PointerEvent} event */
function release(event) {
	if (!held || event.pointerId !== held.pointer) return;
	const { slot, node } = held;
	letGo();
	drop(node, slot);
}

/**
 * @param {number} slot
 * @param {{across: number, lean: number, flip: boolean}} place
 * @param {boolean} live Whether this user may pull it.
 * @returns {HTMLElement} A straw standing in the cup.
 */
function strawNode(slot, place, live) {
	const node = el("div", `bastionland-straws__straw${live ? " is-live" : ""}`);
	node.dataset.slot = String(slot);
	node.setAttribute("role", "button");
	node.setAttribute("aria-label", t("straws.straw", { n: slot + 1 }));
	node.setAttribute("aria-disabled", String(!live));
	node.tabIndex = live ? 0 : -1;
	// Foundry leaves the keyboard to what's so marked: otherwise Space here would pause the game too.
	node.dataset.keyboardFocus = "true";
	const x = CUP.mouth[0] + place.across * (CUP.mouth[1] - CUP.mouth[0]);
	node.style.setProperty("--x", x.toFixed(4));
	node.style.setProperty("--y", lipAt(x).toFixed(4));
	node.style.setProperty("--lean", String(place.lean));
	node.style.setProperty("--lift", "0");
	const grip = el("span", "bastionland-straws__grip");
	node.append(withStraw(el("span", `bastionland-straws__stalk${place.flip ? " is-flipped" : ""}`)), grip);
	grip.addEventListener("pointerdown", (event) => grab(event, slot, node, grip, place.lean));
	grip.addEventListener("pointermove", drag);
	for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) grip.addEventListener(type, release);
	// The keyboard has no halfway: Enter or Space takes the straw.
	node.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault?.();
		take(slot, node);
	});
	return node;
}

/**
 * @param {{short: boolean, drawer: import("../rules/straws.js").Drawer}} pulled
 * @returns {HTMLElement} A straw out of the cup, standing at its full length.
 */
function pulledNode({ short, drawer }) {
	const node = withStraw(el("span", `bastionland-straws__pulled${short ? " is-short" : ""}`));
	node.style.setProperty("--length", String(short ? STRAW_SIZES.short : STRAW_SIZES.long));
	node.dataset.tooltip = drawer.name;
	return node;
}

/** @returns {boolean} Whether a Referee is connected, without whom a draw can't go on. */
const refereeHere = () => Boolean(game.users?.activeGM);

/** The Referee's button, or a player's once the draw has ended or while there's no Referee to go on with it. */
function actionButtons(draw) {
	if (game.user.isGM) return [button(t(draw.ended ? "straws.close" : "straws.callOff"), "fa-solid fa-xmark", () => clearDraw())];
	if (!draw.ended) {
		if (refereeHere()) return [];
		return [button(t("straws.hide"), "fa-solid fa-eye-slash", () => {
			hidden = draw.id;
			closeStrawDraw();
		})];
	}
	return [button(t("straws.close"), "fa-solid fa-xmark", () => {
		putAway = draw.id;
		closeStrawDraw();
	})];
}

/**
 * Load the card's stylesheet if the page hasn't got it. Foundry reads a system's list of
 * stylesheets when the world is launched, so a world still running from before this one was
 * listed draws the card with none: a cup and straws with no size, while the draw it shows
 * goes on. The cup's height is set only by that stylesheet, which is how its lack is told.
 */
function ensureStylesheet() {
	const style = globalThis.getComputedStyle?.(root);
	if (!style || style.getPropertyValue("--h").trim()) return;
	if ([...document.head.querySelectorAll("link")].some((link) => link.getAttribute("href") === STYLESHEET)) return;
	const link = document.createElement("link");
	link.rel = "stylesheet";
	link.setAttribute("href", STYLESHEET);
	document.head.append(link);
}

/** Build the wash and the card, empty. */
function build() {
	root = wash("bastionland-straws", t("straws.title"));
	// The sizes the stylesheet draws to, from the one place that knows the pictures.
	const strawHeight = STRAW_SIZES.ear / STRAW.ear;
	const sizes = {
		"--straw-w": (strawHeight * STRAW.width) / STRAW.height,
		"--stem-x": STRAW.stemX,
		"--cup-w": CUP.width / CUP.height,
		"--showing": STRAW_SIZES.showing,
		"--long": STRAW_SIZES.long
	};
	for (const [name, value] of Object.entries(sizes)) root.style.setProperty(name, String(Number(value.toFixed(4))));

	const card = el("div", "bastionland-page bastionland-table-card__card bastionland-straws__card");
	parts = {
		bannerLeft: el("img", "bastionland-straws__banner is-left"),
		bannerRight: el("img", "bastionland-straws__banner is-right"),
		turn: el("p", "bastionland-table-card__turn bastionland-straws__turn"),
		hint: el("p", "bastionland-hint bastionland-straws__hint"),
		face: el("img", "bastionland-table-card__face bastionland-straws__face"),
		cup: el("div", "bastionland-straws__cup"),
		standing: el("div", "bastionland-straws__standing"),
		rack: el("div", "bastionland-straws__rack"),
		drawn: el("div", "bastionland-straws__drawn"),
		actions: el("div", "bastionland-table-card__actions bastionland-straws__actions")
	};
	for (const image of [parts.bannerLeft, parts.bannerRight, parts.face]) image.alt = "";
	parts.turn.setAttribute("aria-live", "polite");
	parts.cup.append(picture(CUP.back, "bastionland-straws__cup-back"), parts.standing, picture(CUP.front, "bastionland-straws__cup-front"));
	const who = el("div", "bastionland-table-card__frame bastionland-straws__who");
	who.append(parts.face);
	const stage = el("div", "bastionland-straws__stage");
	stage.append(who, parts.cup, parts.rack);
	// The banners first, so the straws are drawn over them.
	card.append(parts.bannerLeft, parts.bannerRight, el("h2", "bastionland-title bastionland-straws__title", t("straws.title")), parts.turn, parts.hint, stage, parts.drawn, parts.actions);
	root.append(card);
	document.body.append(root);
	ensureStylesheet();
}

/**
 * Draw the card for a draw as it stands.
 * @param {import("../rules/straws.js").Draw} draw
 */
function paint(draw) {
	if (!root) build();
	letGo();
	shown = draw;
	const mine = !draw.ended && mayPullHere(draw);
	const who = drawerNow(draw) ?? shortDrawer(draw);
	const name = who?.name ?? "";
	root.classList.toggle("is-over", draw.ended);

	if (draw.ended) parts.turn.textContent = t("straws.turn.short", { name });
	else parts.turn.textContent = t(mine && !game.user.isGM ? "straws.turn.yours" : "straws.turn.theirs", { name });
	if (draw.ended) parts.hint.textContent = "";
	else if (!mine) parts.hint.textContent = t("straws.hint.watch");
	else parts.hint.textContent = t(game.user.isGM ? "straws.hint.referee" : "straws.hint.pull");
	parts.face.src = who?.img ?? "";
	for (const banner of [parts.bannerLeft, parts.bannerRight]) banner.src = bannerFor(draw.id);

	const layout = strawLayout(draw.straws.length);
	straws = new Map();
	draw.straws.forEach((pulled, slot) => {
		if (!pulled) straws.set(slot, strawNode(slot, layout[slot], mine));
	});
	parts.standing.replaceChildren(...straws.values());

	const pulled = pulledStraws(draw);
	parts.rack.replaceChildren(...pulled.map(pulledNode));
	parts.drawn.replaceChildren(...pulled.map(({ short, drawer }) => label(drawer.name, "bastionland-straws__name", short)));
	parts.actions.replaceChildren(...actionButtons(draw));
}

/** Take the card and its wash off the screen. */
export function closeStrawDraw() {
	clearTimeout(leaving);
	clearTimeout(telling);
	leaving = null;
	telling = null;
	untold = null;
	held = null;
	waiting = false;
	root?.remove();
	root = null;
	parts = {};
	straws = new Map();
	shown = null;
}

/**
 * The draw has changed: a new one, a straw pulled, or the cup put away.
 * @param {import("../rules/straws.js").Draw|null} draw
 */
function onDraw(draw) {
	clearTimeout(leaving);
	leaving = null;
	if (!draw || (draw.ended && putAway === draw.id) || (hidden === draw.id && !refereeHere())) {
		if (!draw) putAway = hidden = null;
		closeStrawDraw();
		return;
	}
	// The straw just pulled slides clear of the cup, showing its length, before the cup is drawn again.
	const before = shown;
	const slot = before?.id === draw.id ? draw.straws.findIndex((pulled, index) => pulled && !before.straws[index]) : -1;
	const node = slot >= 0 ? straws.get(slot) : null;
	if (!node || reducesMotion()) {
		paint(draw);
		return;
	}
	letGo();
	shown = draw;
	const { short } = draw.straws[slot];
	node.classList.remove("is-held", "is-remote", "is-dropping");
	node.classList.add("is-leaving");
	node.style.setProperty("--length", String(short ? STRAW_SIZES.short : STRAW_SIZES.long));
	setLift(node, clearLift(short));
	leaving = setTimeout(() => {
		leaving = null;
		paint(draw);
	}, LEAVE_MS);
}

/**
 * Someone else is moving a straw.
 * @param {{id: string, slot: number, lift: number}} moved
 */
function onLift({ id, slot, lift }) {
	if (!shown || shown.id !== id || held?.slot === slot || waiting || leaving) return;
	const node = straws.get(slot);
	if (!node) return;
	node.classList.toggle("is-remote", lift > 0);
	node.classList.toggle("is-dropping", lift <= 0);
	setLift(node, Math.min(Math.max(lift, 0), STRAW_SIZES.take));
}

/**
 * Somebody has connected or gone. A draw hidden for want of a Referee comes back
 * with one; a card still up is given its Hide button, or has it taken away,
 * with nothing else on it drawn again, since a straw may be in hand.
 */
function onUserConnected() {
	if (hidden && refereeHere()) {
		hidden = null;
		onDraw(getDraw());
	} else if (shown) parts.actions.replaceChildren(...actionButtons(shown));
}

/** Show a draw whenever there is one, on this screen. Called once the game is ready. */
export function showStrawDraw() {
	Hooks.on(STRAWS_HOOK, onDraw);
	Hooks.on(STRAW_LIFT_HOOK, onLift);
	Hooks.on("userConnected", onUserConnected);
	onDraw(getDraw());
}
