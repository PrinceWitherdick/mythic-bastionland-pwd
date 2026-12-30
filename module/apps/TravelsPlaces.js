import { renameHex } from "../actions/hex-names.js";
import { rulerChangeShows } from "../actions/holding-ruler.js";
import { keepClearOfCompany } from "./clear-of-company.js";
import { TRAVELS_CHANGED_HOOK, forgetHexBarrierMet, forgetHexPartyNote, forgetHexTold, writePartyNote } from "../actions/hex-shared.js";
import { openHexPicture } from "../actions/hex-pictures.js";
import { forgetHexVisit } from "../actions/journey.js";
import { siteChangeShows } from "../actions/site-hex.js";
import { isSiteEntry } from "../actions/sites.js";
import { THREADS_CHANGED_HOOK } from "../actions/threads.js";
import { PEOPLE_FILTER, showHexOnMap, travelsHexDetail, travelsListContext } from "../actions/travels.js";
import { ART_INDEX_HOOK, loadArtIndex } from "../book-art/art-index.js";
import { t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { ringHoveredHex } from "../canvas/shown-hex.js";
import { hexKey, parseHexKey } from "../rules/realm-geometry.js";
import { shiftHexKey } from "../rules/realm-growth.js";
import { realmFlag } from "../rules/realm-documents.js";
import { JOURNEY_KINDS, TRAVELS_FILTERS, TRAVELS_GROUPS, TRAVELS_SORTS, TRAVELS_VIEWS } from "../rules/travels.js";
import { chartScrollBy, haloPoints } from "../rules/travels-chart.js";
import { searchable } from "../rules/text.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { PLACES_ID } from "../window-ids.js";
import { holdChartPlace, wireChartZoom } from "./chart-zoom.js";
import { HEX_GM_ACTIONS, hexGmContext, hexGmHeaderButtons, hexGmState, restoreHexGmTab, wireHexGmPart } from "./hex-gm-part.js";
import { wireHexRename } from "./hex-rename.js";
import { keepWindowSize, keptWindowSize, savePlacesSizes, shiftBoxes, stretchBoxes, watchBoxes } from "./places-sizes.js";
import { refreshBookFlip } from "./BookFlip.js";
import { SaveAsTypedMixin } from "./save-as-typed.js";
import { refreshSparkKeep } from "./SparkTables.js";
import { confirmDelete, hangHeaderButtons, pictureOf, renderWhenIdle } from "./ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** Tell the windows that keep things in the hex chosen here that it's moved, or Places has closed. */
function chosenHexMoved() {
	refreshSparkKeep();
	refreshBookFlip();
}

/** Client setting: which page of the players' record this browser opens on. */
export const TRAVELS_VIEW_SETTING = "travelsView";

/** Register the page kept between openings. Called during init. */
export function registerTravelsViewSetting() {
	game.settings.register(SYSTEM_ID, TRAVELS_VIEW_SETTING, {
		scope: "client",
		config: false,
		type: String,
		default: TRAVELS_VIEWS[0]
	});
}

/** @returns {string} The page this browser last chose, or the first. */
function storedView() {
	const view = read(TRAVELS_VIEW_SETTING, TRAVELS_VIEWS[0]);
	return TRAVELS_VIEWS.includes(view) ? view : TRAVELS_VIEWS[0];
}

/**
 * How a list of the Company's places is being looked at, kept while the page
 * is drawn again: the Realm it shows, what was typed in its search, the page
 * shown, the tag it's narrowed to, its order, the hex chosen, whether the
 * chart draws the way the Company went, whether the chart has been shown yet,
 * and how close it was brought.
 * @typedef {object} TravelsListState
 * @property {string|null} realm
 * @property {string} search
 * @property {string} view
 * @property {string} filter
 * @property {string} sort
 * @property {string} group One of TRAVELS_GROUPS: the places of note by kind, or as one list.
 * @property {string} kind What the journey is narrowed to: one of JOURNEY_KINDS, or "" for every line.
 * @property {Record<string, boolean>} folds What was folded (true) or opened (false) by hand, by key; the rest keep to how they start.
 * @property {Set<string>} shut The keys of what was folded by hand on a narrowed page, which opens every fold; let go once it's narrowed some other way.
 * @property {string} narrowing What `shut` was folded under.
 * @property {Set<string>} more The keys of the lists whose cap was lifted.
 * @property {string|null} selected
 * @property {boolean} route
 * @property {boolean} charted
 * @property {{realm: string|null, box: object}|null} zoom The part of a zoomed chart shown, and its Realm.
 */

/** @returns {TravelsListState} A list's state as it first opens. */
export const travelsState = () => ({ realm: null, search: "", view: storedView(), filter: "", sort: TRAVELS_SORTS[0], group: TRAVELS_GROUPS[0], kind: "", folds: {}, shut: new Set(), narrowing: "", more: new Set(), selected: null, route: false, charted: false, zoom: null });

/** How much of what was typed in the search is kept over a reload. */
const MAX_KEPT_SEARCH = 200;

/**
 * What was typed, picked and folded in a list, kept over a reload beside its
 * Realm and hex: plain values, as a setting holds them. The page shown is kept
 * already, by TRAVELS_VIEW_SETTING.
 * @param {TravelsListState} state
 * @returns {object}
 */
export function keptListChoices({ search, filter, sort, group, kind, folds, more, route, zoom }) {
	return { search, filter, sort, group, kind, folds: { ...folds }, more: [...more], route, zoom: zoom?.box ? { realm: zoom.realm, box: { ...zoom.box } } : null };
}

/**
 * Put a list back as it was left when the page unloaded. Whatever doesn't read
 * as one of the list's own choices, as a filter it no longer has, is left as
 * the list opens.
 * @param {TravelsListState} state Its Realm already set.
 * @param {unknown} kept What keptListChoices gave.
 */
export function restoreListChoices(state, kept) {
	if (!kept || typeof kept !== "object") return;
	if (typeof kept.search === "string") state.search = kept.search.slice(0, MAX_KEPT_SEARCH);
	if (kept.filter === "" || [...TRAVELS_FILTERS, PEOPLE_FILTER].includes(kept.filter)) state.filter = kept.filter;
	if (TRAVELS_SORTS.includes(kept.sort)) state.sort = kept.sort;
	if (TRAVELS_GROUPS.includes(kept.group)) state.group = kept.group;
	if (kept.kind === "" || JOURNEY_KINDS.includes(kept.kind)) state.kind = kept.kind;
	if (kept.folds && typeof kept.folds === "object") state.folds = Object.fromEntries(Object.entries(kept.folds).filter(([, folded]) => typeof folded === "boolean"));
	if (Array.isArray(kept.more)) state.more = new Set(kept.more.filter((key) => typeof key === "string"));
	if (typeof kept.route === "boolean") state.route = kept.route;
	const box = kept.zoom?.box;
	if (state.realm && kept.zoom?.realm === state.realm && box && [box.x, box.y, box.width, box.height].every(Number.isFinite) && box.width > 0 && box.height > 0) {
		state.zoom = { realm: state.realm, box: { x: box.x, y: box.y, width: box.width, height: box.height } };
		// Left where it was brought to, not moved to where the Company stands, as a chart first shown is.
		state.charted = true;
	}
}

/**
 * @param {HTMLElement|SVGElement} target Anything standing for a hex.
 * @returns {{scene: Scene, hex: {col: number, row: number}}|null}
 */
function rowOf(target) {
	const scene = game.scenes.get(target.closest("[data-scene-id]")?.dataset.sceneId);
	const hex = parseHexKey(target.dataset.hex ?? "");
	return scene && hex ? { scene, hex } : null;
}

/**
 * Open the hex a row, a hex of the chart or a line of the journey stands
 * for, in the Places window.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
export function openTravelsRow(_event, target) {
	const row = rowOf(target);
	if (row) openPlaces({ sceneId: row.scene.id, hex: row.hex });
}

/**
 * Show the hex a row stands for on the map.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
export function showTravelsRow(_event, target) {
	const row = rowOf(target);
	if (row) return showHexOnMap(row.scene, row.hex);
}

/**
 * What a line of the journey stands for, forgotten by its × in the Places
 * window, each handed its Scene, hex and the ref the line carries.
 * @type {Record<string, (scene: Scene, hex: {col: number, row: number}, ref: string) => Promise<boolean>|undefined>}
 */
const FORGET_JOURNEY = Object.freeze({
	arrived(scene, hex, ref) {
		const order = Number(ref);
		if (ref !== "" && Number.isInteger(order)) return forgetHexVisit(scene, hex, order);
	},
	told: (scene, hex, ref) => (ref ? forgetHexTold(scene, hex, ref) : undefined),
	met: (scene, hex, ref) => (ref ? forgetHexBarrierMet(scene, hex, ref) : undefined),
	noted: (scene, hex) => forgetHexPartyNote(scene, hex)
});

/**
 * Forget a line of the journey: a visit, a telling, a Barrier met or the
 * Company's note. GMs only.
 * @param {Event} _event
 * @param {HTMLElement} target
 */
async function forgetJourneyLine(_event, target) {
	if (!game.user.isGM) return;
	const row = rowOf(target);
	const forget = FORGET_JOURNEY[target.dataset.kind];
	if (!row || !forget) return;
	// Read before asking: the list may be drawn again meanwhile.
	const { kind, ref = "" } = target.dataset;
	const sure = await confirmDelete({ title: t("travels.journey.forgetTitle"), message: t(`travels.journey.forgetConfirm.${kind}`) });
	if (sure) return forget(row.scene, row.hex, ref);
}

/**
 * Fold or open what a fold's button heads: a section of places, a Season or a
 * ride. Only an attribute changes, never `hidden`, which is the filter's.
 * @param {HTMLElement} button The fold's button, carrying its key.
 * @param {TravelsListState} state
 * @param {boolean} folded
 */
function setFold(button, state, folded) {
	button.closest("[data-search-section]")?.toggleAttribute("data-folded", folded);
	button.setAttribute("aria-expanded", String(!folded));
	state.folds[button.dataset.travelsFold] = folded;
}

/**
 * Show each fold as it stands: on a narrowed page, open unless it was folded
 * there by hand; on any other, as it's kept.
 * @param {HTMLElement} list
 * @param {TravelsListState} state
 */
function showFolds(list, state) {
	for (const button of list.querySelectorAll("[data-travels-fold]")) {
		const section = button.closest("[data-search-section]");
		const narrowed = Boolean(button.closest("[data-narrowed]"));
		const shut = narrowed && state.shut.has(button.dataset.travelsFold);
		section?.toggleAttribute("data-shut", shut);
		button.setAttribute("aria-expanded", String(narrowed ? !shut : !section?.hasAttribute("data-folded")));
	}
}

/**
 * Bring a row out from under whatever keeps it from sight: every fold over it
 * opened, and its list's cap lifted if it waits behind that.
 * @param {TravelsListState} state
 * @param {HTMLElement|null|undefined} row
 */
function revealRow(state, row) {
	if (!row) return;
	for (let fold = row.closest("[data-folded]"); fold; fold = fold.parentElement?.closest("[data-folded]")) {
		const button = [...fold.querySelectorAll("[data-travels-fold]")].find((each) => each.closest("[data-search-section]") === fold);
		if (button) setFold(button, state, false);
		else fold.removeAttribute("data-folded");
	}
	const shut = row.closest("[data-shut]");
	if (shut) {
		const button = shut.querySelector("[data-travels-fold]");
		state.shut.delete(button?.dataset.travelsFold);
		shut.removeAttribute("data-shut");
		button?.setAttribute("aria-expanded", "true");
	}
	const capped = row.hasAttribute("data-over") ? row.closest("[data-capped]") : null;
	if (!capped) return;
	capped.removeAttribute("data-capped");
	const key = capped.parentElement?.querySelector("[data-travels-more]")?.dataset.travelsMore;
	if (key) state.more.add(key);
}

/**
 * Hide what the search and the filter chosen leave out: rows of the list and
 * lines of the journey go, and hexes of the chart fade. The places and the
 * chart are narrowed by what a hex holds, the journey by what happened.
 * A page that's narrowed says so, and its folds open and its caps lift by
 * themselves (the stylesheet's doing) until it's narrowed no longer. What's
 * folded by hand meanwhile stays so until it's narrowed some other way.
 * @param {HTMLElement} list
 * @param {TravelsListState} state
 */
function applyTravelsFilter(list, state) {
	const words = searchable(state.search.trim());
	const tag = state.filter;
	const journey = list.querySelector('[data-view="journey"]');
	const kept = (element) => {
		if (words && !element.dataset.search.includes(words)) return false;
		if (journey?.contains(element)) return !state.kind || (element.dataset.kinds ?? "").split(" ").includes(state.kind);
		return !tag || (element.dataset.tags ?? "").split(" ").includes(tag);
	};
	for (const page of list.querySelectorAll("[data-view]")) page.toggleAttribute("data-narrowed", Boolean(words || (page === journey ? state.kind : tag)));
	const narrowing = JSON.stringify([words, tag, state.kind]);
	if (narrowing !== state.narrowing) state.shut.clear();
	state.narrowing = narrowing;
	showFolds(list, state);
	const shown = new Set();
	for (const element of list.querySelectorAll("[data-search]")) {
		element.hidden = !kept(element);
		const hex = element.querySelector("[data-hex]")?.dataset.hex;
		if (!element.hidden && hex && element.matches(".bastionland-travels__row")) shown.add(hex);
	}
	for (const section of list.querySelectorAll("[data-search-section]")) {
		section.hidden = !section.querySelector("[data-search]:not([hidden])");
	}
	// The list holds every hex the chart draws, so the chart follows it.
	for (const place of list.querySelectorAll(".bastionland-travels-chart__place")) {
		place.classList.toggle("is-dimmed", !shown.has(place.dataset.hex));
	}
	// A Holding never reached has no row, so it answers to the tag and its own name.
	for (const mark of list.querySelectorAll(".bastionland-travels-chart__afar")) {
		const name = searchable(mark.querySelector("title")?.textContent ?? "");
		mark.classList.toggle("is-dimmed", Boolean(tag && tag !== "holding") || Boolean(words && !name.includes(words)));
	}
	const page = list.querySelector(`[data-view="${state.view}"]`);
	const found = state.view === "chart" ? shown.size : page?.querySelectorAll("[data-search]:not([hidden])").length ?? 0;
	const none = list.querySelector(".bastionland-travels__no-match");
	if (none) none.hidden = !page?.hasAttribute("data-narrowed") || found > 0;
}

/**
 * @param {Element} element
 * @returns {HTMLElement|null} The nearest box round it that scrolls.
 */
function scrollerOf(element) {
	for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
		const { overflowY } = getComputedStyle(box);
		if ((overflowY === "auto" || overflowY === "scroll") && box.scrollHeight > box.clientHeight) return box;
	}
	return null;
}

/**
 * @param {HTMLElement} list
 * @param {string|null} key
 * @returns {SVGPolygonElement|null} The outline of a hex on the chart: one the players know, or one ruled faintly.
 */
const chartOutline = (list, key) => (key
	? list.querySelector(`.bastionland-travels-chart__place[data-hex="${key}"] .bastionland-travels-chart__hex, .bastionland-travels-chart__grid [data-outline="${key}"]`)
	: null);

/**
 * Bring a hex of the chart into view once it's laid out, a zoomed chart
 * moving to it and the page scrolling to it: the one asked for, else where
 * the Company stands, else the hex chosen.
 * @param {HTMLElement} list
 * @param {string|null} [key]
 */
export function showChartPlace(list, key = null) {
	const places = ".bastionland-travels-chart__place";
	const place = chartOutline(list, key)
		?? list.querySelector(`${places}.is-here`) ?? list.querySelector(`${places}.is-selected`);
	if (!place) return;
	requestAnimationFrame(() => {
		if (!place.isConnected) return;
		holdChartPlace(place);
		const scroller = scrollerOf(place);
		if (scroller) scroller.scrollTop += chartScrollBy(place.getBoundingClientRect(), scroller.getBoundingClientRect());
	});
}

/**
 * Mark another hex chosen on a page as drawn: its row, and its hex of the chart
 * with the ring moved round it, so a pick needn't draw every page again.
 * @param {HTMLElement} list
 * @param {string} key
 * @returns {boolean} False where there was no ring to move, and the page must be drawn again.
 */
function markChosen(list, key) {
	const outline = chartOutline(list, key);
	const halo = list.querySelector(".bastionland-travels-chart__halo");
	if (outline && !halo) return false;
	if (outline) {
		const ring = haloPoints(outline.getAttribute("points"));
		for (const line of halo.children) line.setAttribute("points", ring);
		// On the hex's ground, under its marks, as the chart draws it.
		outline.after(halo);
	}
	for (const each of list.querySelectorAll(".bastionland-travels__row, .bastionland-travels-chart__place")) {
		const button = each.matches("[data-hex]") ? each : each.querySelector("[data-hex]");
		const chosen = button?.dataset.hex === key;
		each.classList.toggle("is-selected", chosen);
		if (chosen) button.setAttribute("aria-current", "true");
		else button?.removeAttribute("aria-current");
	}
	return true;
}

/**
 * Hang the list's search, pages, filters, order and Realm choice on a freshly
 * drawn page.
 * @param {HTMLElement|null|undefined} root
 * @param {TravelsListState} state
 * @param {() => void} redraw Draws the page again, as for another Realm or order.
 */
export function wireTravelsList(root, state, redraw) {
	const list = root?.querySelector(".bastionland-travels");
	if (!list) return;
	const apply = () => applyTravelsFilter(list, state);
	const search = list.querySelector(".bastionland-travels__search");
	if (search) {
		search.value = state.search;
		search.addEventListener("input", (event) => {
			state.search = event.target.value;
			apply();
		});
	}
	apply();
	wireChartZoom(list, state);
	// The chart opens on where the Company stands, the first time it's shown; drawn again, it stays where it was.
	if (state.view === "chart" && !state.charted) {
		state.charted = true;
		showChartPlace(list);
	}

	list.addEventListener("click", (event) => {
		const tab = event.target.closest?.("[data-travels-view]");
		if (tab) {
			state.view = tab.dataset.travelsView;
			for (const each of list.querySelectorAll("[data-travels-view]")) each.setAttribute("aria-pressed", String(each === tab));
			for (const page of list.querySelectorAll("[data-view]")) page.hidden = page.dataset.view !== state.view;
			// The journey is narrowed by its own pills, on its own page.
			const filters = list.querySelector("[data-travels-filters]");
			if (filters) filters.hidden = state.view === "journey";
			game.settings.set(SYSTEM_ID, TRAVELS_VIEW_SETTING, state.view).catch(() => null);
			apply();
			if (state.view === "chart") {
				state.charted = true;
				showChartPlace(list);
			}
			return;
		}
		const fold = event.target.closest?.("[data-travels-fold]");
		if (fold) {
			const open = fold.getAttribute("aria-expanded") === "true";
			if (!fold.closest("[data-narrowed]")) setFold(fold, state, open);
			else {
				// A narrowed page opens every fold, so one folded there is kept apart from how it stands otherwise.
				state.shut[open ? "add" : "delete"](fold.dataset.travelsFold);
				showFolds(list, state);
			}
			return;
		}
		const more = event.target.closest?.("[data-travels-more]");
		if (more) {
			const key = more.dataset.travelsMore;
			if (!state.more.delete(key)) state.more.add(key);
			redraw();
			return;
		}
		const group = event.target.closest?.("[data-travels-group]");
		if (group) {
			state.group = group.dataset.travelsGroup;
			redraw();
			return;
		}
		const kind = event.target.closest?.("[data-travels-kind]");
		if (kind) {
			state.kind = kind.dataset.travelsKind;
			for (const each of list.querySelectorAll("[data-travels-kind]")) each.setAttribute("aria-pressed", String(each === kind));
			apply();
			return;
		}
		const filter = event.target.closest?.("[data-travels-filter]");
		if (filter) {
			state.filter = filter.dataset.travelsFilter;
			for (const each of list.querySelectorAll("[data-travels-filter]")) each.setAttribute("aria-pressed", String(each === filter));
			apply();
		}
	});

	// A hex of the chart is a button to the keyboard as well.
	list.addEventListener("keydown", (event) => {
		const place = event.target.closest?.(".bastionland-travels-chart__place[data-action]");
		if (!place || (event.key !== "Enter" && event.key !== " ")) return;
		event.preventDefault();
		place.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
	});

	// Whatever stands for a hex rings it on the map while the pointer is over it, as "Show on the map" does.
	list.addEventListener("pointerover", (event) => {
		const holder = event.target.closest?.(".bastionland-travels__row, .bastionland-travels-chart__place, .bastionland-travels-journey__place, .bastionland-travels-journey__entry");
		const button = holder?.matches("[data-hex]") ? holder : holder?.querySelector("[data-hex]");
		const row = button && rowOf(button);
		if (row) ringHoveredHex(row.scene, row.hex, holder);
	});

	list.querySelector(".bastionland-travels__realm")?.addEventListener("change", (event) => {
		state.realm = event.target.value;
		state.selected = null;
		redraw();
	});
	list.querySelector("[data-travels-sort]")?.addEventListener("change", (event) => {
		state.sort = event.target.value;
		redraw();
	});
	list.querySelector("[data-travels-route]")?.addEventListener("change", (event) => {
		state.route = event.target.checked;
		redraw();
	});
	// On a sheet, the page sits inside the Actor's form, which none of these are for.
	list.addEventListener("change", (event) => event.stopPropagation());
}

/**
 * The places the Company has been to, and those it has only heard of, on one
 * Realm, as a list, a chart and a journey, with the hex chosen among them
 * beside: what stands there that they've found, when they were there, what
 * the Referee told them of it, and their own note. For a GM, the hex beside
 * is the one place it's read and changed: any hex of the Realm can be chosen,
 * and the Lay of the Land under it holds what the GM keeps there.
 */
export class TravelsPlaces extends SaveAsTypedMixin(HandlebarsApplicationMixin(ApplicationV2)) {
	static DEFAULT_OPTIONS = {
		id: PLACES_ID,
		classes: [SYSTEM_ID, "bastionland", "bastionland-travels-window"],
		position: { width: 800, height: 640 },
		window: { icon: "fa-solid fa-map-location-dot", resizable: true },
		actions: {
			pickTravelsHex: TravelsPlaces.#onPick,
			showTravelsHex: showTravelsRow,
			forgetJourney: forgetJourneyLine,
			pingHex: TravelsPlaces.#onPing,
			openPicture: TravelsPlaces.#onOpenPicture,
			openSite: TravelsPlaces.#onOpenSite,
			// The GM's part of the chosen hex: each takes the hex shown.
			...Object.fromEntries(Object.entries(HEX_GM_ACTIONS).map(([action, act]) => [action, function (_event, target) {
				const at = game.user.isGM ? this.gmAt() : null;
				if (at) return act(at, target);
			}]))
		}
	};

	static PARTS = {
		body: { template: templatePath("apps/travels-places.hbs"), scrollable: [".bastionland-travels-places__main", ".bastionland-travels-detail"] }
	};

	/** @type {TravelsListState} */
	state = travelsState();

	/** Whether the chosen row is brought into view on the next draw, after a hex was opened from elsewhere. */
	reveal = false;

	/** @type {[string, number][]} The hooks this window draws again on. */
	#hooks = [];

	/** @type {import("./hex-gm-part.js").HexGmState} How the GM left the Lay of the Land, kept from hex to hex. */
	hexGm = hexGmState();

	/** Stops watching the hex's note boxes for being dragged taller. */
	#unwatchBoxes = () => {};

	/** @type {object|null|undefined} The art index, read once for a GM: it names the Myths and Seers in the GM's part of the chosen hex. */
	#index;

	/** @returns {Promise<object|null>} The art index for a GM, null for a player. */
	async #gmIndex() {
		if (!game.user?.isGM) return null;
		if (this.#index === undefined) this.#index = await loadArtIndex();
		return this.#index;
	}

	/**
	 * Show the hex chosen on the map, ringed till the next click.
	 * @this {TravelsPlaces}
	 */
	static #onPing() {
		const at = this.chosen();
		if (at) return showHexOnMap(at.scene, at.hex);
	}

	/**
	 * Open one of the chosen hex's pictures larger: a Referee's own, or one a player was shown.
	 * @this {TravelsPlaces}
	 */
	static #onOpenPicture(_event, target) {
		const at = this.chosen();
		if (at) return openHexPicture(at.scene, at.hex, pictureOf(target));
	}

	/**
	 * Open a Site in the chosen hex: for a player, their map of one the Referee has shared.
	 * @this {TravelsPlaces}
	 */
	static #onOpenSite(_event, target) {
		const entry = fromUuidSync(target.dataset.uuid ?? "");
		if (isSiteEntry(entry)) return entry.sheet.render({ force: true });
	}

	/** @override */
	_initializeApplicationOptions(options) {
		const initial = super._initializeApplicationOptions(options);
		// A GM's hex holds the Lay of the Land as well, so the window opens wider for them.
		if (game.user?.isGM) initial.position.width = Math.max(initial.position.width ?? 0, 960);
		// However it was last left, over either.
		Object.assign(initial.position, keptWindowSize());
		return initial;
	}

	/**
	 * Keep the size the window is dragged to, for the next time it opens. Only
	 * the end of a drag on its corner counts, which is all the corner captures
	 * the pointer for: Foundry also shrinks a window to fit a smaller browser,
	 * and minimizes it, and the size stays kept through both.
	 * @override
	 */
	_attachFrameListeners() {
		super._attachFrameListeners();
		this.window.resize?.addEventListener("lostpointercapture", () => {
			const { width, height } = this.position;
			keepWindowSize({ width: Math.round(width), height: Math.round(height) });
		});
	}

	/** @override */
	get title() {
		return t("travels.title");
	}

	/** @returns {{scene: Scene, hex: {col: number, row: number}}|null} The hex chosen, and its Realm. */
	chosen() {
		const scene = game.scenes.get(this.state.realm);
		const hex = parseHexKey(this.state.selected ?? "");
		return scene && hex ? { scene, hex } : null;
	}

	/**
	 * @returns {{realm: string, selected: string|null, list: object, gm: {tab: string, showing: string|null}}|null}
	 *   What's kept over a reload: the Realm and hex shown, what was typed, picked and folded in the list, and
	 *   the tab the Lay of the Land was left on.
	 */
	get keptView() {
		const { realm, selected } = this.state;
		if (!realm) return null;
		const { tab, drawn, showing } = this.hexGm;
		return { realm, selected, list: keptListChoices(this.state), gm: { tab, showing: selected && drawn === selected ? showing : null } };
	}

	/**
	 * Before its first draw, go back to what `keptView` gave as the page last
	 * unloaded: the hex it was showing, and as it was left inside, the list's
	 * search, filter, order and folds, and the Lay of the Land on the tab it
	 * showed. With its Realm gone since, it opens on the Realm it shows first.
	 * @param {{realm: string, selected: string|null, list?: object, gm?: object}} view
	 */
	takeUpView({ realm, selected, list, gm }) {
		if (!game.scenes.has(realm)) return;
		this.state.realm = realm;
		this.state.selected = selected;
		restoreListChoices(this.state, list);
		// A chart brought closer comes back where it was, not moved to the hex chosen.
		this.reveal = Boolean(selected) && !(this.state.view === "chart" && this.state.zoom);
		restoreHexGmTab(this.hexGm, gm, selected);
	}

	/**
	 * The hex chosen, for the GM's part of it.
	 * @returns {{scene: Scene, hex: {col: number, row: number}, state: object, redraw: () => Promise<unknown>}|null}
	 */
	gmAt() {
		const at = this.chosen();
		return at && { ...at, state: this.hexGm, redraw: () => this.#drawDetail() };
	}

	/**
	 * @returns {Promise<((scene: Scene, view: object) => object|null)|null>} What builds the GM's part of a hex, none for a player.
	 */
	async #gmPart() {
		if (!game.user?.isGM) return null;
		const index = await this.#gmIndex();
		return (scene, view) => hexGmContext({ scene, hex: view.hex, view, index, state: this.hexGm });
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const list = travelsListContext(this.state.realm, { ...this.state, detail: true, gmPart: await this.#gmPart() });
		if (list.sceneId) this.state.realm = list.sceneId;
		if (list.selected !== undefined) this.state.selected = list.selected;
		return Object.assign(context, list);
	}

	/**
	 * Stretch the note boxes before the page is scrolled back to where it was,
	 * or a page still short of its height would stop above it.
	 * @override
	 */
	_syncPartState(partId, newElement, priorElement, state) {
		this.#stretchBoxes(newElement);
		super._syncPartState(partId, newElement, priorElement, state);
	}

	/** @param {HTMLElement} root What the chosen hex is drawn in. */
	#stretchBoxes(root) {
		const at = this.chosen();
		if (at) stretchBoxes(root.querySelector(".bastionland-travels-detail"), at.scene.id, hexKey(at.hex));
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		wireTravelsList(this.element, this.state, () => this.render());
		this.#wireDetail();
		// Rolls on the Spark Tables, and prompts from Flip the Book, are kept in the hex a GM has chosen here.
		chosenHexMoved();
		if (this.reveal) {
			this.reveal = false;
			this.showChosen();
		}
	}

	/** Bring the chosen hex into view: its row scrolled to, and on the chart, the chart moved to it rather than the Company. */
	showChosen() {
		const row = this.element?.querySelector(".bastionland-travels__row.is-selected");
		// Out from under a folded section or a list's cap first.
		revealRow(this.state, row);
		row?.scrollIntoView({ block: "nearest" });
		const list = this.element?.querySelector(".bastionland-travels");
		if (list && this.state.view === "chart") showChartPlace(list, this.state.selected);
	}

	/**
	 * Choose a hex of the Realm shown. Only the chosen hex changes, so only its
	 * detail is drawn again, and the pages are marked where they stand.
	 * @param {string} key
	 * @returns {Promise<unknown>}
	 */
	choose(key) {
		this.state.selected = key;
		const list = this.element?.querySelector(".bastionland-travels");
		if (!list || !markChosen(list, key)) return this.render();
		return this.#drawDetail();
	}

	/** Write the Company's note when its box is left, not at every key. */
	#wireDetail() {
		this.#unwatchBoxes();
		this.#unwatchBoxes = () => {};
		this.element.querySelector(".bastionland-travels-detail textarea[name='party']")?.addEventListener("change", (event) => {
			const scene = game.scenes.get(this.state.realm);
			const hex = parseHexKey(event.target.dataset.hex ?? "");
			if (scene && hex) writePartyNote(scene, hex, event.target.value);
		});
		// A GM's Journal of the hex, then Ping, follow the hex chosen, in the title bar.
		hangHeaderButtons(this.element, "bastionland-places-header", [
			...(game.user.isGM ? hexGmHeaderButtons(this.element) : []),
			...(this.element.querySelector(".bastionland-travels-detail[data-ping]")
				? [{ action: "pingHex", icon: "fa-solid fa-location-crosshairs", label: t("travels.ping"), tooltip: t("travels.pingHint") }]
				: [])
		]);
		// A GM names the chosen hex by clicking its heading.
		const at = this.chosen();
		if (!at) return;
		const { scene, hex } = at;
		const detail = this.element.querySelector(".bastionland-travels-detail");
		wireHexRename(detail, (name) => renameHex(scene, hex, name));
		// Each note box opens as tall as it was last dragged on this hex.
		this.#stretchBoxes(this.element);
		this.#unwatchBoxes = watchBoxes(detail, scene.id, hexKey(hex));
		if (game.user.isGM) wireHexGmPart(detail, { scene, hex, state: this.hexGm });
	}

	/**
	 * Draw the chosen hex again, leaving the rest of the page as drawn.
	 * @returns {Promise<unknown>}
	 */
	async #drawDetail() {
		const shown = this.element?.querySelector(".bastionland-travels-detail");
		const detail = shown && this.state.selected ? travelsHexDetail(this.state.realm, this.state.selected, await this.#gmPart()) : null;
		if (!detail) return this.render();
		const html = await foundry.applications.handlebars.renderTemplate(templatePath("apps/parts/travels-hex-detail.hbs"), { ...detail, partId: `${this.id}-body` });
		const drawn = document.createElement("template");
		drawn.innerHTML = html;
		const fresh = drawn.content.querySelector(".bastionland-travels-detail");
		if (!fresh || !shown.isConnected) return this.render();
		shown.replaceWith(fresh);
		this.#wireDetail();
		chosenHexMoved();
	}

	/**
	 * Draw again when anything the Company knows of the Realm changes, or a GM
	 * comes or goes, which decides whether the note can be written. Opening
	 * over the Company's Token, it moves aside from it.
	 * @override
	 */
	_onFirstRender(context, options) {
		super._onFirstRender(context, options);
		keepClearOfCompany(this, options);
		const redraw = (sceneId) => {
			if (!sceneId || sceneId === this.state.realm) renderWhenIdle(this);
		};
		const listen = (name, act) => this.#hooks.push([name, Hooks.on(name, act)]);
		listen("userConnected", () => redraw(null));
		listen(TRAVELS_CHANGED_HOOK, redraw);
		// An Import PDF run while it's open names the hex's Myths and Seers from the new index.
		listen(ART_INDEX_HOOK, () => {
			this.#index = undefined;
			renderWhenIdle(this);
		});
		// The Sites of the hex chosen, and whether there's any to put in one: made, deleted, moved, renamed, shared or explored.
		const siteChanged = (entry, changes) => {
			if (isSiteEntry(entry) && siteChangeShows(entry, changes, this.state.realm, this.state.selected)) redraw(null);
		};
		const siteMade = (entry) => isSiteEntry(entry) && redraw(null);
		listen("createJournalEntry", siteMade);
		listen("updateJournalEntry", siteChanged);
		listen("deleteJournalEntry", siteMade);
		// What's left open in the hex shown, changed here, in the Toolkit or by another Referee: the GM's alone to see.
		if (game.user?.isGM) {
			listen(THREADS_CHANGED_HOOK, () => redraw(null));
			// The Domain ruling the Holding shown: made, deleted, renamed, or given another Holding or ruler.
			const domainMade = (actor) => rulerChangeShows(actor) && redraw(null);
			listen("createActor", domainMade);
			listen("updateActor", (actor, changes) => rulerChangeShows(actor, changes) && redraw(null));
			listen("deleteActor", domainMade);
		}
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#unwatchBoxes();
		savePlacesSizes();
		for (const [name, id] of this.#hooks) Hooks.off(name, id);
		this.#hooks = [];
		// Rolls on the Spark Tables go back to the Company's hex, and Flip the Book to a hex clicked on the map.
		chosenHexMoved();
	}

	/**
	 * Choose the hex a row, a hex of the chart or a line of the journey stands for.
	 * @this {TravelsPlaces}
	 * @param {Event} _event
	 * @param {HTMLElement} target
	 */
	static async #onPick(_event, target) {
		const hex = parseHexKey(target.dataset.hex ?? "");
		if (hex) return this.choose(hexKey(hex));
	}
}

/**
 * Open the Company's places, bringing the window forward if it's already open.
 * A GM opens any hex of the Realm in it, and its Lay of the Land with it.
 * @param {object} [options]
 * @param {string} [options.sceneId] The Realm to show.
 * @param {{col: number, row: number}} [options.hex] The hex to choose in it.
 * @returns {TravelsPlaces}
 */
export function openPlaces(options) {
	return showPlaces(options).app;
}

/**
 * Open the Company's places, as openPlaces does.
 * @param {object} [options] As openPlaces takes them.
 * @param {string} [options.sceneId]
 * @param {{col: number, row: number}} [options.hex]
 * @returns {{app: TravelsPlaces, drawn: Promise<TravelsPlaces>}} The window, and when it has been drawn and put where it goes.
 */
function showPlaces({ sceneId, hex } = {}) {
	const app = reopenablePlaces();
	// Open on this Realm already: only the hex chosen is drawn again.
	if (hex && app.rendered && !app.minimized && (!sceneId || sceneId === app.state.realm)) {
		app.bringToFront();
		return { app, drawn: app.choose(hexKey(hex)).then(() => app.showChosen()).then(() => app) };
	}
	if (sceneId && sceneId !== app.state.realm) {
		app.state.realm = sceneId;
		app.state.selected = null;
	}
	if (hex) {
		app.state.selected = hexKey(hex);
		app.reveal = true;
	}
	return { app, drawn: app.render({ force: true }) };
}

/**
 * Open one hex of a Realm in Places: for a GM, any hex, with its Lay of the
 * Land under what the players know of it.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {{col: number, row: number}} options.hex
 * @returns {Promise<TravelsPlaces>} Once the window has been drawn and put where it goes, so another can be placed beside it.
 */
export const openHex = ({ scene, hex }) => showPlaces({ sceneId: scene.id, hex }).drawn;

/**
 * The window to render when it was open as the page last unloaded: the one open
 * already, as on a hex just arrived in, or else a new one.
 * @returns {TravelsPlaces}
 */
export function reopenablePlaces() {
	return foundry.applications.instances.get(TravelsPlaces.DEFAULT_OPTIONS.id) ?? new TravelsPlaces();
}

/**
 * Draw the Places window again after its Realm changed, once the GM has
 * finished typing: while a Realm is drawn by hand, or its Undo changes,
 * nothing else tells it.
 * @param {string} sceneId
 */
export function refreshPlaces(sceneId) {
	const app = foundry.applications.instances.get(TravelsPlaces.DEFAULT_OPTIONS.id);
	if (app?.rendered && app.state.realm === sceneId) renderWhenIdle(app);
}

/**
 * Keep the hex chosen in Places chosen after a Realm's hexes moved, as an
 * expansion to the north or west moves them.
 * @param {string} sceneId
 * @param {{cols: number, rows: number}} offset
 */
export function followMovedPlaces(sceneId, offset) {
	const realm = realmFlag(game.scenes?.get(sceneId));
	// The note boxes' heights go with their hexes, whether or not the window is open.
	shiftBoxes(sceneId, offset, realm);
	const app = foundry.applications.instances.get(TravelsPlaces.DEFAULT_OPTIONS.id);
	if (!app || app.state.realm !== sceneId) return;
	// A hex of land taken away again, as a Realm put back from its backup takes it, is chosen no longer.
	app.state.selected = realm ? shiftHexKey(app.state.selected ?? "", offset, realm) : null;
	if (app.rendered) renderWhenIdle(app);
}
