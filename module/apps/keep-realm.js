/**
 * Looking a freshly rolled Realm over before it's kept. A Realm is rolled onto
 * its Scene before the Referee has seen it, so a small window stands at the
 * foot of the map, out of the way of the map itself: Roll again lays another
 * Realm on the same Scene, as often as they like, a row of small pictures
 * keeps every Realm rolled so any of them can be laid back, and Keep this
 * Realm has done with it. Only what they keep is thumbnailed, given the
 * Company and whispered to the Referees as a Realm Key.
 */
import { t } from "../chat/cards.js";
import { finishPlacement } from "../rules/realm-drawing.js";
import { addRoll, rollName, startRolls, turnTo, withShown } from "../rules/realm-rolls.js";
import { escapeHTML } from "../rules/text.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { hotbarFloor, mapOnScreen } from "./map-screen.js";
import { waitDialog } from "./ui.js";

/** What the window is taken for until it's been laid out, so it's placed from the first. */
const UNMEASURED = Object.freeze({ width: 340, height: 310 });

/** The class on the button while a Realm is being rolled, which turns its die. */
const ROLLING = "is-rolling";

/** How many rows of Realms the window grows to show. Past that the rows scroll, and the window grows no taller. */
export const ROWS_SHOWN = 4;

/** Between the window's foot and the hotbar, as finishPlacement leaves. In CSS pixels. */
const FOOT_GAP = 12;

/** The class Foundry's tooltip wears while it shows a Realm larger. */
const LARGER = "bastionland-realm-larger";

/**
 * What the window says about the Realm as it stands: what was rolled onto the
 * map, and the seed it came from.
 * @param {import("../rules/realm.js").Realm} realm
 * @returns {{tally: string, seed: string}}
 */
export function keepRealmLines(realm) {
	// A river of a single hex is no river, as the drawing tally counts them.
	const rivers = realm.rivers.filter((river) => river.length > 1).length;
	const counts = t("realm.keep.counts", {
		holdings: realm.holdings.length,
		myths: realm.myths.length,
		landmarks: realm.landmarks.length,
		barriers: realm.barriers.length
	});
	const river = rivers === 0 ? t("realm.keep.noRiver") : rivers === 1 ? t("realm.keep.river") : t("realm.keep.rivers", { rivers });
	return { tally: `${counts} ${river}`, seed: realm.seed };
}

/**
 * The Realms rolled so far, each a small picture to click, the one on the map
 * marked. A picture is named for screen readers only: pointed at, it shows the
 * Realm larger rather than words (showLarger).
 * @param {import("../rules/realm-rolls.js").RealmRolls} rolls
 * @param {(realm: import("../rules/realm.js").Realm) => string} sketch Draws one, as SVG markup.
 * @returns {string} HTML.
 */
function rollsStrip(rolls, sketch) {
	return rolls.realms.map((realm, index) => {
		const { had, number } = rollName(rolls, index);
		const name = escapeHTML(had ? t("realm.keep.had") : t("realm.keep.roll", { number }));
		const shown = index === rolls.at;
		return `<button type="button" class="bastionland-keep-realm__roll${shown ? " is-shown" : ""}" data-keep-roll="${index}" aria-pressed="${shown}" aria-label="${name}">${sketch(realm)}</button>`;
	}).join("");
}

/**
 * How tall the Realms' pictures may stand before they scroll: so many rows of
 * them, the gaps between, and the padding round them.
 * @param {object} sizes In CSS pixels.
 * @param {number} sizes.tile One picture's height.
 * @param {number} [sizes.gap] Between rows.
 * @param {number} [sizes.padding] Above and below the rows together.
 * @param {number} [rows]
 * @returns {number} In whole CSS pixels.
 */
export function rowsHeight({ tile, gap = 0, padding = 0 }, rows = ROWS_SHOWN) {
	return Math.ceil((rows * tile) + ((rows - 1) * gap) + padding);
}

/**
 * Let the Realms' pictures wrap onto as many rows as the window shows, and
 * scroll past that. The pictures are as tall as the map is long, so the height
 * of so many rows is measured from one of them.
 * @param {HTMLElement} row What holds the pictures.
 */
function fitRows(row) {
	const first = row.querySelector?.("[data-keep-roll]");
	if (!first) return;
	const length = (value) => Number.parseFloat(value) || 0;
	// Its height as laid out, to a part of a pixel: rounded, four of them would let a sliver of a fifth row show.
	const tile = length(getComputedStyle(first).height) || first.offsetHeight;
	if (!tile) return;
	const style = getComputedStyle(row);
	row.style.maxHeight = `${rowsHeight({ tile, gap: length(style.rowGap), padding: length(style.paddingTop) + length(style.paddingBottom) })}px`;
}

/**
 * How far up a window that has grown must move to keep its foot clear of the hotbar.
 * @param {{top: number, bottom: number}} rect The window on screen, in CSS pixels.
 * @param {number} floor The hotbar's top.
 * @returns {number|null} Its new top, or null where it already stands clear.
 */
export function topClearOf(rect, floor) {
	const over = rect.bottom - (floor - FOOT_GAP);
	// Never so high that the title bar is off the screen and the window can't be dragged back.
	return over > 0 && rect.top > 0 ? Math.max(0, Math.round(rect.top - over)) : null;
}

/**
 * Show a Realm larger beside its small picture, in Foundry's own tooltip, which
 * keeps it on screen. A drawing handed over as an element is shown as it is; as
 * markup, Foundry would clean the drawing out of it.
 * @param {HTMLElement} tile The small picture's button.
 * @returns {boolean} Whether there was a drawing to show.
 */
function showLarger(tile) {
	const drawing = tile.querySelector?.("svg");
	if (!drawing || !game.tooltip) return false;
	const larger = document.createElement("div");
	larger.className = `${LARGER}__map`;
	larger.append(drawing.cloneNode(true));
	game.tooltip.activate(tile, { html: larger, cssClass: LARGER });
	return true;
}

/**
 * Hold the window over the foot of the map, centred on it and clear of the
 * hotbar, the way the Finish button stands under a Realm being drawn.
 * @param {{width: number, height: number}} size The window's own, in CSS pixels.
 * @returns {{left: number, top: number}|null} Null with no map on screen, where Foundry's own placing stands.
 */
function placement(size) {
	const map = mapOnScreen();
	if (!map) return null;
	const { left, top } = finishPlacement(map, { ...size, floor: hotbarFloor() });
	// Never so high that the title bar is off the screen and the window can't be dragged back.
	return { left, top: Math.max(0, top) };
}

/**
 * Show a Realm's lines in a window already up.
 * @param {HTMLElement} element The window.
 * @param {import("../rules/realm.js").Realm} realm
 */
function showRealm(element, realm) {
	const { tally, seed } = keepRealmLines(realm);
	const write = (selector, text) => {
		const node = element.querySelector(selector);
		if (node) node.textContent = text;
	};
	write("[data-keep-tally]", tally);
	write("[data-keep-seed]", seed);
	// A Realm set up without Myths has none to settle.
	const myths = element.querySelector("[data-keep-myths]");
	if (myths) myths.hidden = !realm.myths.length;
}

/**
 * Show the Referee what was rolled and let them roll again until they like it.
 * Each roll is laid on the Scene as it's made, so they're looking at the Realm
 * itself rather than a picture of one; what follows from a new Realm waits
 * until the window is closed. Every Realm rolled is kept in a row of small
 * pictures while the window is open, and clicking one lays it back.
 * @param {object} options
 * @param {import("../rules/realm.js").Realm} options.realm What's on the map now.
 * @param {() => Promise<import("../rules/realm.js").Realm|null>} options.roll Rolls another onto the same Scene.
 * @param {import("../rules/realm.js").Realm[]} [options.had] What stood on the map before it was rolled, to go back to.
 * @param {(realm: import("../rules/realm.js").Realm, which: {had: boolean}) => Promise<import("../rules/realm.js").Realm|null>} options.show
 *   Lays one of the Realms kept back on the Scene, and gives it as it now stands there. `had` is true of one
 *   that stood there before anything was rolled.
 * @param {(realm: import("../rules/realm.js").Realm) => string} options.sketch Draws a Realm small, as SVG markup.
 * @param {string|null} [options.hint] What's said under the buttons, in place of a new Realm's own.
 * @param {(() => unknown)|null} [options.myths] Opens the Realm's Myths to be settled. Omit to leave the offer out.
 * @param {() => import("../rules/realm.js").Realm|null} options.current What's on the map now, read again
 *   whenever `changedHook` is called, so the window keeps up with Myths settled while it's open, and as a Realm
 *   is left for another, so it's kept as it stood.
 * @param {string} options.changedHook
 * @returns {Promise<import("../rules/realm.js").Realm>} The Realm they kept.
 */
export async function askToKeepRealm({ realm, roll, show, sketch, current, changedHook, had = [], hint = null, myths = null }) {
	let shown = realm;
	let rolls = startRolls(realm, had);
	/** @type {HTMLElement|null} */
	let open = null;
	/** @type {Promise<void>|null} The Realm being laid on the Scene, while there is one. */
	let rolling = null;
	/** Whether one is, from the moment it's asked for: `rolling` is only set once its work has begun. */
	let laying = false;
	const onChange = () => {
		// A Realm being laid changes the Scene too, before the row has turned to it: that one is taken up once it's laid.
		if (laying) return;
		const now = current();
		if (!now || !open) return;
		shown = now;
		rolls = withShown(rolls, now);
		showRealm(open, now);
	};
	const hookId = Hooks.on(changedHook, onChange);
	const content = await foundry.applications.handlebars.renderTemplate(templatePath("dialogs/keep-realm.hbs"), {
		...keepRealmLines(realm),
		// Rolled over a Realm already in play, the row is headed by the one they had.
		intro: t(had.length ? "realm.keep.introHad" : "realm.keep.intro"),
		hint: hint ?? t("realm.keep.hint"),
		// Which six Myths the Realm holds is settled on its own, apart from the roll that made the Realm.
		myths: Boolean(myths) && realm.myths.length > 0
	});

	/** @type {object|null} The window itself, once it's up. */
	let app = null;
	/** @type {HTMLElement|null} The small picture whose Realm is shown larger, while one is. */
	let larger = null;
	/** Put the larger picture away. */
	const hideLarger = () => {
		if (!larger) return;
		larger = null;
		game.tooltip?.deactivate();
	};

	/**
	 * Draw the Realms rolled, bring the one on the map into view, and move the
	 * window up where another row of them has pushed its foot under the hotbar.
	 * @param {HTMLElement} element The window.
	 */
	const drawStrip = (element) => {
		const row = element.querySelector("[data-keep-rolls]");
		// The picture pointed at is about to be drawn again, and may be another Realm's.
		hideLarger();
		row.innerHTML = rollsStrip(rolls, sketch);
		fitRows(row);
		row.querySelector?.(".is-shown")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
		const top = topClearOf(element.getBoundingClientRect(), hotbarFloor());
		if (top !== null) app?.setPosition({ top });
	};

	/**
	 * Lay another Realm on the Scene and say what it holds. The button waits on
	 * it, and so does the row of Realms, so an impatient hand can't set two going
	 * at once.
	 * @param {HTMLElement} element The window.
	 * @param {HTMLButtonElement} button Roll again.
	 * @param {object} laying
	 * @param {boolean} laying.spin Whether the button's die turns meanwhile.
	 * @param {string} laying.failed What to say should it fail.
	 * @param {() => Promise<void>} laying.work
	 * @returns {Promise<void>} Once the Realm is on the Scene. Never rejects: one that fails is reported and let go.
	 */
	const lay = (element, button, { spin, failed, work }) => {
		if (rolling) return rolling;
		const row = element.querySelector("[data-keep-rolls]");
		button.disabled = true;
		if (spin) button.classList.add(ROLLING);
		row?.setAttribute?.("aria-busy", "true");
		laying = true;
		rolling = (async () => {
			try {
				// The Realm being left is kept as it stands, Myths settled since it was rolled and all.
				const leaving = current();
				if (leaving) rolls = withShown(rolls, leaving);
				await work();
				showRealm(element, shown);
				drawStrip(element);
			} catch (error) {
				console.error(`${SYSTEM_ID} | Couldn't lay another Realm`, error);
				ui.notifications.error(t(failed));
			} finally {
				rolling = null;
				laying = false;
				button.disabled = false;
				button.classList.remove(ROLLING);
				row?.removeAttribute?.("aria-busy");
			}
		})();
		return rolling;
	};

	/** Roll another Realm onto the Scene. */
	const rollAgain = (element, button) => lay(element, button, {
		spin: true,
		failed: "realm.keep.failed",
		work: async () => {
			const rolled = await roll();
			if (!rolled) return;
			shown = rolled;
			rolls = addRoll(rolls, rolled);
		}
	});

	/** Lay one of the Realms rolled earlier back on the Scene. */
	const goBack = (element, button, index) => {
		if (index === rolls.at || !rolls.realms[index]) return rolling ?? Promise.resolve();
		return lay(element, button, {
			spin: false,
			failed: "realm.keep.backFailed",
			work: async () => {
				const kept = rolls.realms[index];
				const laid = (await show(kept, { had: rollName(rolls, index).had })) ?? kept;
				shown = laid;
				rolls = turnTo(rolls, index, laid);
			}
		});
	};

	// Closing the window keeps what's on the map: the Realm is already rolled onto its Scene.
	await waitDialog({
		window: { title: t("realm.keep.title"), icon: "fa-solid fa-dice" },
		position: { width: UNMEASURED.width, ...(placement(UNMEASURED) ?? {}) },
		content,
		buttons: [{ action: "keep", label: t("realm.keep.keep"), icon: "fa-solid fa-check", default: true }],
		render: (_event, dialog) => {
			const element = dialog.element;
			open = element ?? null;
			app = dialog;
			const settle = element?.querySelector("[data-keep-myths]");
			if (settle && myths && !settle.dataset.wired) {
				settle.dataset.wired = "true";
				settle.addEventListener("click", () => myths());
			}
			const button = element?.querySelector("[data-keep-again]");
			if (!button || button.dataset.wired) return;
			button.dataset.wired = "true";
			button.addEventListener("click", () => rollAgain(element, button));
			const row = element.querySelector("[data-keep-rolls]");
			drawStrip(element);
			// One listener of each kind for them all, since they're drawn again with every Realm laid.
			const tileOf = (event) => event.target?.closest?.("[data-keep-roll]") ?? null;
			row.addEventListener("click", (event) => {
				const index = Number(tileOf(event)?.dataset.keepRoll ?? NaN);
				if (Number.isInteger(index)) return goBack(element, button, index);
			});
			// Pointed at, or come to with the keyboard, a picture shows its Realm larger.
			const point = (tile) => {
				if (!tile || tile === larger) return;
				larger = showLarger(tile) ? tile : null;
			};
			row.addEventListener("pointerover", (event) => point(tileOf(event)));
			row.addEventListener("pointerout", (event) => {
				if (larger && !larger.contains?.(event.relatedTarget)) hideLarger();
			});
			row.addEventListener("focusin", (event) => {
				const tile = tileOf(event);
				if (tile?.matches?.(":focus-visible")) point(tile);
			});
			row.addEventListener("focusout", hideLarger);
			// Placed again once it has been laid out, so the guess above is only ever a moment's worth. Foundry
			// puts a window where it was opened once its render hooks have run, so this waits until after that.
			setTimeout(() => {
				if (element.isConnected === false) return;
				const measured = element.getBoundingClientRect();
				const place = placement({ width: measured.width || UNMEASURED.width, height: measured.height || UNMEASURED.height });
				if (place) dialog.setPosition(place);
			}, 0);
		}
	});
	// A Realm set going as the window was closed is still being written: the Company
	// and the Realm Key wait for it, so they're taken from the Realm that was kept.
	await rolling;
	hideLarger();
	Hooks.off(changedHook, hookId);
	return shown;
}
