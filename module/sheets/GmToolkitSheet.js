import { CALENDAR_HOOK, calendarLabel, chronicleLabel, getCalendar } from "../actions/calendar.js";
import { drawStraws } from "../actions/straws.js";
import { WEATHER_HOOK, pickWeather, weatherButtonShown, weatherView } from "../actions/weather.js";
import { CITY_QUEST_HOOK, cityOmensSeen, cityQuestSetWorthy, resetCityQuest, rollCityOmen, setCityQuestWorthy } from "../actions/city-quest.js";
import { COMPANY_FLAG, NO_COMPANY_FLAG, companyTokenHex, findCompanyToken } from "../actions/company.js";
import { crisisRoll, worldDomains } from "../actions/dominion.js";
import { editThread, leaveOpen, openThreads, settleThread, threadView } from "../actions/threads.js";
import { threadsUnderWay } from "../actions/holding-threads.js";
import { COMPANION_FLAG } from "../actions/belonging.js";
import { companionsOf, worldCompanions } from "../actions/fallen.js";
import { addToCompany, canLeaveCompany, removeFromCompany } from "../actions/company-knights.js";
import { COMPANY_KNIGHT_FLAG, changesRiding, inCompany, playersOf, worldKnights } from "../actions/knights.js";
import { raiderStanding } from "../actions/raiders.js";
import { steedNameShown } from "../actions/squires.js";
import { steedOf } from "../actions/steeds.js";
import { getHexLore, sparkWhen } from "../actions/hex-lore.js";
import { hexLabel, hexName } from "../actions/hex-names.js";
import { getHexShared } from "../actions/hex-shared.js";
import { getTrackedHexes, setHexTracked } from "../actions/hex-tracked.js";
import { everySite, siteHex, siteHexWords } from "../actions/site-hex.js";
import { hasSiteJournal, openSiteJournal } from "../actions/site-journals.js";
import { getJourney, visitsLabel } from "../actions/journey.js";
import { hexStoreFlags, realmSceneChanges } from "../actions/scene-changes.js";
import { viewAndShowHex } from "../actions/travels.js";
import { CITY_CAST, addToCast, castActors, castKey, couldJoinCast, makeCastMember, removeFromCast } from "../actions/myth-cast.js";
import { bringCast } from "../actions/muster.js";
import { newBattlefield } from "../actions/battlefield.js";
import { editMythNote, getMythNotes } from "../actions/myth-notes.js";
import { awardMythGlory, replaceMyth, resolveMyth, unresolveMyth } from "../actions/myth-resolve.js";
import { askRevealMyth } from "../actions/myth-reveal.js";
import { markMythOmen } from "../actions/omens.js";
import { activateOmenScene, linkOmenScene, linkableScene, omenSceneChips, omenSceneIds, unlinkOmenScene, viewOmenScene } from "../actions/omen-scenes.js";
import { getRealm, isRealmScene, realmShown, sceneGeometry } from "../actions/realm.js";
import { rollMythTable } from "../actions/referee-rolls.js";
import { writeSeasonNotes } from "../actions/season-log.js";
import { isOwnMythEntry, openOwnMyth } from "../actions/own-myths.js";
import { isSiteEntry, newSite, readSite, setSiteTracked, siteFoundWords, siteTrackedAt } from "../actions/sites.js";
import { openArt } from "../apps/ArtPopout.js";
import { showCompanyButton } from "../apps/CompanyButton.js";
import { changeCompanyPicture } from "../apps/company-picture.js";
import { openHex } from "../apps/TravelsPlaces.js";
import { spinTable } from "../apps/roll-spin.js";
import { askForHex } from "../apps/ask-hex.js";
import { SaveAsTypedMixin } from "../apps/save-as-typed.js";
import { IN_USE, filterBySearch, renderWhenIdle } from "../apps/ui.js";
import { TIME_ACTIONS, setCalendarByHand, timeContext } from "../apps/time-controls.js";
import { loadArtIndex, mythLookup, pageNote, seerEntry } from "../book-art/art-index.js";
import { canReadTablesFromRulebook, peekTable, peekVerseForEntry, tableForEntry } from "../book-art/myth-tables.js";
import { startCompanyPlacement } from "../canvas/company-placement.js";
import { ringHoveredHex } from "../canvas/shown-hex.js";
import { postCard, statLabels, t, warn } from "../chat/cards.js";
import { changesFlag } from "../compat.js";
import { scrollBehavior } from "../client-settings.js";
import { openRulebookOrSetup } from "../rulebook/BookReader.js";
import { RULEBOOK_HOOK, hasRulebook } from "../rulebook/store.js";
import { MYTH_VERSE_VERSION } from "../rules/book-art.js";
import { isSeerRecord } from "../rules/knight-refs.js";
import { CITY_OMEN_COUNT, CITY_QUEST_END, CITY_QUEST_WORTHINESS, cityQuestOver, worthyOfCityQuest } from "../rules/city-quest.js";
import { PLACE_ORDERS, REALM_TABS, TOOLKIT_TABS, askedColumns, omenParts, omenRows, omenStage, pointsOpposite, realmPlaces, resolvedMyths, tableView } from "../rules/gm-toolkit.js";
import { changesRoster, companyRoster } from "../rules/company-roster.js";
import { rulingKnightOf } from "../rules/dominion.js";
import { squireOf } from "../rules/fallen.js";
import { isKnight } from "../rules/knight-types.js";
import { changesGlance } from "../rules/squires.js";
import { taskCount } from "../rules/council-tasks.js";
import { CAST_FLAG, castBlock, gatherCast } from "../rules/myth-cast.js";
import { mythGloryFor, mythNoteFor, mythRoll } from "../rules/myth-notes.js";
import { OMEN_COUNT, TERRAIN, featureAt, holdingName, terrainAt } from "../rules/realm.js";
import { isOwnMyth, mythWithOwn } from "../rules/own-myths.js";
import { markedPoints, pointCounts } from "../rules/sites.js";
import { crisisRollsDue, seasonLogView } from "../rules/season-log.js";
import { formatStatLine } from "../rules/stat-blocks.js";
import { PHASE_ICONS, SEASON_ICONS } from "../rules/time.js";
import { hexKey, inRealm, parseHexKey, sameHex } from "../rules/realm-geometry.js";
import { mythSlots } from "../rules/realm-myths.js";
import { latestWilderness } from "../rules/hex-lore.js";
import { isTracked, trackedInOrder } from "../rules/hex-tracked.js";
import { searchable } from "../rules/text.js";
import { RAIDER_FLAG } from "../rules/raiders.js";
import { BREED_FLAG } from "../rules/steeds.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SOLO_CHANGED_HOOK, isSolo, mythKeptFromMe, realmKnown, secretsKeptOn } from "../actions/solo.js";
import { armsHeld, glanceView, ponyKind, steedBreed, styledKnightName, trampleOf } from "./glance.js";
import { HeaderMenuMixin } from "./header-menu.js";
import { SETTINGS_TAB_ENTRY, SettingsTabMixin } from "./settings-tab.js";
import { TabRailMixin } from "./tab-rail.js";
import { TimelineTabMixin } from "./timeline-tab.js";
import { ViewableMixin } from "./viewable.js";
import { WritingMixin } from "./writing.js";
import { landmarkLabelKey, landmarkName } from "../rules/landmarks.js";
import { hexNumberWords, hexNumbering } from "../rules/hex-numbers.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** Each page's icon on the tab rail. */
const TAB_ICONS = Object.freeze({
	company: "fa-solid fa-people-group",
	myths: "fa-solid fa-dragon",
	places: "fa-solid fa-map-location-dot",
	time: "fa-solid fa-hourglass-half",
	timeline: "fa-solid fa-timeline",
	notes: "fa-solid fa-feather-pointed"
});

/**
 * The parts drawn from the Realm on show, redrawn whenever it changes. The
 * Time page lists the Realm's resolved Myths, waiting on the Season's turn.
 */
const REALM_PARTS = Object.freeze(["header", ...REALM_TABS, "time"]);

/** Pages that, while another page is open, wait to be drawn again until they're opened: those drawn from the Realm, and the Company. */
const DEFERRED_PARTS = new Set([...REALM_TABS, "time", "company"]);

/**
 * The flags on an actor the Company page reads: whom a follower follows; whom the Referee added to the Company; what
 * book steed a steed was; and whether a Knight is a Raider.
 */
const COMPANY_FLAGS = Object.freeze([COMPANION_FLAG, COMPANY_KNIGHT_FLAG, BREED_FLAG, RAIDER_FLAG]);

/** The one part that shows each of the Toolkit's own fields, so a change to those alone redraws only them. */
const SYSTEM_PARTS = Object.freeze({ seasons: "time", threads: "time", notes: "notes" });

/**
 * The parts one of the Realm's per-hex flags shows in, as scene-changes.js lists them.
 * @param {string} flag
 * @returns {readonly string[]}
 */
const hexFlagParts = (flag) => (hexStoreFlags().get(flag)?.toolkit ?? []).flatMap((part) => (part === "realm" ? REALM_PARTS : [part]));

/**
 * @param {object} known
 * @param {Record<string, () => unknown>} reads
 * @returns {object} `known`, with a field for each of `reads`, read the first time it's asked for and kept.
 */
function readWhenAsked(known, reads) {
	for (const [key, read] of Object.entries(reads)) {
		Object.defineProperty(known, key, {
			configurable: true,
			enumerable: true,
			get() {
				const value = read();
				Object.defineProperty(this, key, { value, enumerable: true });
				return value;
			}
		});
	}
	return known;
}

/** A field a redraw would disturb: any in use, and a dropdown, which a redraw would close while it's open. */
const BUSY = `${IN_USE}, select`;

/** How long to wait for a burst of changes to land before redrawing. */
const REDRAW_DELAY = 50;

/**
 * Show as much of a card just unfolded as the page has room for: all of it,
 * or from its heading down when it's taller than the page.
 * @param {HTMLElement} card
 */
function bringIntoView(card) {
	const page = card.closest("[data-tab]");
	const tall = page && card.offsetHeight > page.clientHeight;
	card.scrollIntoView({ block: tall ? "start" : "nearest", behavior: scrollBehavior() });
}

/**
 * Whether the Company is worthy of the City Quest (p172), as the Referee may set
 * it on the Myths page: left to the Knights, with what that says now, or set by hand.
 * @returns {{options: {value: string, label: string, selected: boolean}[], hint: string}}
 */
function cityWorthyContext() {
	const set = cityQuestSetWorthy();
	const now = worthyOfCityQuest(game.actors.filter(inCompany)) ? "worthy" : "unworthy";
	return {
		options: CITY_QUEST_WORTHINESS.map((value) => ({ value, label: t(`cityQuest.worthy.${value}`), selected: value === set })),
		hint: t(set === "auto" ? `cityQuest.worthy.autoNow.${now}` : `cityQuest.worthy.setHint.${set}`)
	};
}

/**
 * The GM Toolkit's sheet: the Company at a glance, a Realm's Myths and their Omens, the places of the
 * Realm and the hexes the Company has been to, with what the GM wrote and the
 * Spark Tables rolled for each, the campaign's Timeline, and the GM's own notes. Its pages
 * hang off a tab rail, as the Knight sheet's do. Only GMs ever open it.
 *
 * The fields on the Realm's pages have no names, so the sheet's own form never
 * sends them to the Actor: each is written where it lives, on the Realm's Scene,
 * by `#onToolkitField`. Only the notes are the Actor's.
 */
export class GmToolkitSheet extends TimelineTabMixin(TabRailMixin(SettingsTabMixin(ViewableMixin(HandlebarsApplicationMixin(SaveAsTypedMixin(WritingMixin(HeaderMenuMixin(ActorSheetV2))))))), { board: true }) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "bastionland", "bastionland-sheet", "bastionland-gm-toolkit"],
		position: { width: 820, height: 820 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			markOmen: GmToolkitSheet.#onMarkOmen,
			activateOmenScene: (_event, target) => activateOmenScene(GmToolkitSheet.#sceneIdFrom(target)),
			viewOmenScene: (_event, target) => viewOmenScene(GmToolkitSheet.#sceneIdFrom(target)),
			unlinkOmenScene: GmToolkitSheet.#onUnlinkOmenScene,
			mythResolved: GmToolkitSheet.#onMythResolved,
			mythUnresolved: GmToolkitSheet.#onMythUnresolved,
			awardMythGlory: GmToolkitSheet.#onAwardMythGlory,
			revealMyth: GmToolkitSheet.#onRevealMyth,
			rollCityOmen: () => rollCityOmen(),
			resetCityQuest: () => resetCityQuest(),
			showHex: GmToolkitSheet.#onShowHex,
			openHex: GmToolkitSheet.#onOpenHex,
			openSite: GmToolkitSheet.#onOpenDocument,
			siteJournal: GmToolkitSheet.#onSiteJournal,
			newSite: () => newSite(),
			newMyth: GmToolkitSheet.#onNewMyth,
			settleMyths: GmToolkitSheet.#onSettleMyths,
			rollMythTable: GmToolkitSheet.#onRollMythTable,
			showMythTable: GmToolkitSheet.#onShowMythTable,
			showMythArt: GmToolkitSheet.#onShowMythArt,
			editOwnMyth: GmToolkitSheet.#onEditOwnMyth,
			makeCastMember: GmToolkitSheet.#onMakeCastMember,
			openCastActor: GmToolkitSheet.#onOpenDocument,
			openCompanyActor: GmToolkitSheet.#onOpenDocument,
			leaveCompany: GmToolkitSheet.#onLeaveCompany,
			dropFromCast: GmToolkitSheet.#onDropFromCast,
			bringCastActor: GmToolkitSheet.#onBringCastActor,
			fightCast: GmToolkitSheet.#onFightCast,
			...TIME_ACTIONS,
			crisisRoll: GmToolkitSheet.#onCrisisRoll,
			leaveOpen: GmToolkitSheet.#onLeaveOpen,
			editThread: GmToolkitSheet.#onEditThread,
			settleThread: GmToolkitSheet.#onSettleThread,
			pickWeather: () => pickWeather(),
			drawStraws: () => drawStraws(),
			// With no copy yet, the button sets one up rather than doing nothing.
			openRulebook: openRulebookOrSetup,
			placesOrder: GmToolkitSheet.#onPlacesOrder,
			trackAdd: GmToolkitSheet.#onTrackAdd,
			trackHex: GmToolkitSheet.#onTrackHex,
			untrackHex: GmToolkitSheet.#onTrackHex,
			trackSite: GmToolkitSheet.#onTrackSite,
			untrackSite: GmToolkitSheet.#onTrackSite,
			companyPicture: GmToolkitSheet.#onCompanyPicture,
			placeLeftOffCompany: GmToolkitSheet.#onPlaceLeftOffCompany
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/gm-toolkit/header.hbs") },
		company: { template: templatePath("actor/gm-toolkit/company.hbs"), scrollable: [""] },
		myths: { template: templatePath("actor/gm-toolkit/myths.hbs"), scrollable: [""] },
		places: { template: templatePath("actor/gm-toolkit/places.hbs"), scrollable: [""] },
		time: { template: templatePath("actor/gm-toolkit/time.hbs"), scrollable: [""] },
		timeline: { template: templatePath("actor/gm-toolkit/timeline.hbs") },
		notes: { template: templatePath("actor/gm-toolkit/notes.hbs"), scrollable: [""] },
		settings: { template: templatePath("actor/gm-toolkit/settings.hbs"), scrollable: [""] }
	};

	/** The toolkit's pages, picked from the rail hung off the window's edge. */
	static RAIL_ANCHOR = ".bastionland-gm-toolkit__header";

	static TABS = {
		primary: {
			initial: TOOLKIT_TABS[0],
			tabs: [
				...TOOLKIT_TABS.map((id) => ({ id, icon: TAB_ICONS[id], label: `bastionland.gmToolkit.tabs.${id}` })),
				// The GM's own settings, and the Referee's.
				SETTINGS_TAB_ENTRY
			]
		}
	};

	/**
	 * @type {string|null} The Realm Scene the pages were drawn from: the one
	 *   chosen at the top of the sheet, or else the one the canvas showed.
	 */
	sceneId = null;

	/** Whether the Realm on show was chosen by hand, so the canvas no longer moves it. */
	#chosen = false;

	/** @type {string|null} A Realm the canvas has moved to, taken up once every page drawn from the Realm is drawn again. */
	#follow = null;

	/** @type {object|null|undefined} The art index: undefined until loaded, null if never imported. */
	#index;

	/** @type {[string, number][]} Hook ids to remove on close. */
	#hooks = [];

	/** Folds opened or closed by hand, by what they fold, so a redraw leaves them as they were. */
	#folds = new Map();

	/** Parts waiting to be redrawn. */
	#stale = new Set();

	/** @type {Map<string, Record<number, number>>} The row last rolled in each column of a Myth's table, by `#mythKey`. */
	#tableRolls = new Map();

	/** @type {Map<string, {img: string|null, members: object[]}>} Each Cast as the page last drew it, so a click knows the stat block it stands for. */
	#casts = new Map();

	/** Whether a Myth's table is being rolled, so a second click waits for it to land. */
	#spinning = false;

	/** Whether a redraw is already on its way. */
	#redrawing = false;

	/** @type {Record<string, string>} What each page with a search box is searched for, kept across redraws. */
	#searches = { places: "" };

	/** How the Places page lists its hexes, one of PLACE_ORDERS, kept across redraws. */
	#placesOrder = PLACE_ORDERS[0];

	/** @type {Set<string>} Everybody the Company page last drew, by uuid, so a change to one of them draws it again. */
	#companyShown = new Set();

	/**
	 * The Timeline page, every thread side by side as the Timeline window shows
	 * them, is drawn again on its own, once a batch of changes has landed.
	 * @override
	 */
	_redrawTimeline() {
		this.#redraw("timeline");
	}

	/**
	 * @returns {Scene|null} The Realm on show: the one the pages were drawn
	 *   from, or before they're drawn, the one on the canvas or the first there is.
	 */
	get scene() {
		const chosen = game.scenes.get(this.sceneId);
		return isRealmScene(chosen) ? chosen : realmShown();
	}

	/** @override */
	get title() {
		return this.actor.name;
	}

	/**
	 * @returns {{realm: string|null, chosen: boolean, folds: Record<string, boolean>, search: string, order: string}} The Realm shown,
	 *   whether by hand, what was folded or opened, and the Places page's search and order, kept over a reload.
	 */
	get keptView() {
		return { realm: this.sceneId, chosen: this.#chosen, folds: Object.fromEntries(this.#folds), search: this.#searches.places, order: this.#placesOrder };
	}

	/**
	 * Take up what a reload interrupted, before the first draw. The Places page
	 * lists Sites with no Realm at all, so its search and order don't wait on one.
	 * A Myth's folds go by its number, so with the Realm gone they're left too.
	 * @param {{realm?: string|null, chosen?: boolean, folds?: Record<string, boolean>, search?: string, order?: string}} view What `keptView` last gave.
	 */
	takeUpView({ realm, chosen, folds, search, order }) {
		// One turned to a Realm or a Myth already keeps to that.
		if (this.sceneId) return;
		if (typeof search === "string") this.#searches.places = search;
		if (PLACE_ORDERS.includes(order)) this.#placesOrder = order;
		if (!isRealmScene(game.scenes.get(realm))) return;
		this.sceneId = realm;
		this.#chosen = Boolean(chosen);
		this.#folds = new Map(Object.entries(folds ?? {}));
	}

	/**
	 * Open the Myths page on one Myth of a Realm, unfolded and brought into
	 * view, folding the one open before as a click on it would.
	 * @param {Scene} scene The Realm it stands in.
	 * @param {number} number Its number in the Realm.
	 */
	async showMyth(scene, number) {
		// Shown, not chosen: the pages still follow the canvas to the next Realm it shows.
		if (scene) {
			this.sceneId = scene.id;
			this.#follow = null;
		}
		for (const fold of this.#folds.keys()) if (fold.startsWith("myth:")) this.#folds.set(fold, false);
		this.#folds.set(`myth:${number}`, true);
		await this.render({ force: true, tab: "myths" });
		const card = this.element?.querySelector(`[data-myth-card][data-number="${number}"]`);
		if (card) bringIntoView(card);
	}

	/**
	 * Show a Realm at the next draw, letting go of one chosen by hand, so the
	 * pages follow the canvas again from there.
	 * @param {Scene} scene
	 */
	turnToRealm(scene) {
		this.sceneId = scene.id;
		this.#chosen = false;
		this.#follow = null;
	}

	/**
	 * Show a Realm chosen by hand, which the canvas then leaves alone.
	 * @param {string} id
	 */
	#choose(id) {
		this.sceneId = id;
		this.#chosen = true;
		this.#follow = null;
	}

	/**
	 * Fix the Realm this draw is made from, so that between draws every click
	 * acts on the Realm the page shows, whatever the canvas shows meanwhile. A
	 * Realm the canvas moved to is taken up only by a draw of every page drawn
	 * from the Realm, so no page is left showing the one before.
	 * @param {object} options
	 * @returns {Scene|null}
	 */
	#pinScene(options) {
		const drawn = options.parts ?? Object.keys(this.constructor.PARTS);
		if (this.#follow && REALM_PARTS.every((part) => drawn.includes(part))) {
			if (!this.#chosen && isRealmScene(game.scenes.get(this.#follow))) this.sceneId = this.#follow;
			this.#follow = null;
		}
		// One chosen and then unmade leaves the pages free to follow the canvas again.
		if (!isRealmScene(game.scenes.get(this.sceneId))) this.#chosen = false;
		const scene = this.scene;
		this.sceneId = scene?.id ?? null;
		return scene;
	}

	/**
	 * @param {object} myth
	 * @returns {string} The Myth in the Realm on show, by its roll rather than
	 *   its number, so one rolled in its place starts afresh.
	 */
	#mythKey(myth) {
		return `${this.scene?.id ?? ""}:${mythRoll(myth) || myth.number}`;
	}

	/* -------------------------------------------- */
	/*  Rendering                                   */
	/* -------------------------------------------- */

	/**
	 * A change to the Seasons log alone, such as a Season's notes, redraws the
	 * Time page, which keeps it, and the GM's notes saved redraw the Notes page,
	 * rather than every page.
	 * @override
	 */
	_configureRenderOptions(options) {
		super._configureRenderOptions(options);
		const changes = options.renderContext === "updateActor" ? options.renderData : null;
		const changed = Object.keys(changes ?? {}).filter((key) => !["_id", "_stats"].includes(key));
		if (changed.length !== 1 || changed[0] !== "system") return;
		const keys = Object.keys(changes.system);
		if (keys.length && keys.every((key) => Object.hasOwn(SYSTEM_PARTS, key))) options.parts = [...new Set(keys.map((key) => SYSTEM_PARTS[key]))];
	}

	/** @override */
	async _prepareContext(options) {
		const context = Object.assign(await super._prepareContext(options), { actor: this.actor, system: this.actor.system });
		if (this._drawsTimelineOnly(options)) return context;
		if (this.#index === undefined) this.#index = await loadArtIndex();
		const scene = this.#pinScene(options);
		const entry = scene ? getRealm(scene) : null;
		// Played alone, the Toolkit knows only what the Company has found.
		const realm = realmKnown(entry?.realm ?? null, scene);
		// The rest is read only when a part being drawn asks for it: most redraws are of a page or two.
		return Object.assign(context, {
			realmData: realm && readWhenAsked({ scene, realm, g: sceneGeometry(scene) }, {
				lore: () => getHexLore(scene),
				journey: () => getJourney(scene),
				shared: () => getHexShared(scene),
				tracked: () => getTrackedHexes(scene),
				notes: () => getMythNotes(scene),
				companyHex: () => companyTokenHex(scene)
			})
		});
	}

	/** @override */
	async _preparePartContext(partId, context, options) {
		const part = { ...(await super._preparePartContext(partId, context, options)) };
		part.tab = context.tabs?.[partId];
		this.#hiddenStale.delete(partId);
		const data = context.realmData;
		switch (partId) {
			case "header": return Object.assign(part, this.#headerContext(data));
			case "company": return Object.assign(part, this.#companyContext());
			case "myths": return Object.assign(part, this.#mythsContext(data));
			case "places": return Object.assign(part, this.#placesContext(data));
			case "time": return Object.assign(part, this.#timeContext(data));
			case "notes": return Object.assign(part, await this.#notesContext());
			default: return part;
		}
	}

	/**
	 * The Company at a glance: a band for each living Knight who rides with it,
	 * with the steed they ride, their Squire and the steed that Squire rides, and
	 * one for any Squire of the Company with no Knight among those. To read only:
	 * their own sheets change it. All it changes is who rides with the Company,
	 * by a Knight dropped on it or one so added taken off again.
	 * @returns {{bands: {columns: object[], short: boolean}[], empty: string}}
	 */
	#companyContext() {
		this.#companyShown.clear();
		// Read once for the whole page: every Knight's followers are found among the same actors.
		const companions = worldCompanions({ players: false });
		// A Knight's Squire is theirs whoever plays them, so one the Referee plays stands in their band too.
		const theirSquire = (knight) => squireOf({ uuid: knight.uuid, squire: knight.system.squire }, companions, { living: false })?.actor ?? null;
		const bands = companyRoster(worldKnights(inCompany), theirSquire).map(({ lead, squire }) => ({
			columns: [
				{ ...this.#companyRider(lead, companions), leaves: canLeaveCompany(lead) },
				this.#companySteed(lead, steedBreed),
				...(squire ? [this.#companyRider(squire, companions), this.#companySteed(squire, ponyKind)] : [{}, {}])
			],
			// With no Squire, half the band is bare, and a narrow page folds it away.
			short: !squire
		}));
		return { bands, empty: t(isSolo() ? "gmToolkit.company.emptySolo" : "gmToolkit.company.empty") };
	}

	/**
	 * @param {Actor} actor Somebody the Company page shows.
	 * @param {object} more What it says of them besides their scores.
	 * @returns {object} One column of a band, with nothing on it to roll or change.
	 */
	#companyPart(actor, more) {
		this.#companyShown.add(actor.uuid);
		return { img: actor.img, slain: Boolean(actor.system.slain), ...glanceView(actor), ...more, tags: more.tags.filter(Boolean) };
	}

	/**
	 * A Knight or a Squire on the Company page: a Knight by their title, with
	 * who plays them and how they stand, a Squire as a Squire; what they hold;
	 * and a Knight's followers, each by name.
	 * @param {Actor} actor
	 * @param {object[]} companions worldCompanions, gathered once for the page.
	 * @returns {object}
	 */
	#companyRider(actor, companions) {
		const { system } = actor;
		const players = playersOf(actor).map((id) => game.users.get(id)?.name).filter(Boolean).join(", ")
			|| (canLeaveCompany(actor) ? t("gmToolkit.company.noPlayer") : "");
		if (system.isSquire) return this.#companyPart(actor, { name: actor.name, tags: [t("squire.label"), players], arms: armsHeld(actor) });
		// A Raider counts Gold where a Knight counts Glory, and stands among Raiders by it.
		const raider = raiderStanding(actor);
		const standing = raider ? raider.ranks.find((rank) => rank.active)?.label : system.rank && t(`rank.${system.rank}`);
		const followers = companionsOf(actor, { companions }).filter((follower) => follower.uuid !== system.steed);
		for (const follower of followers) this.#companyShown.add(follower.uuid);
		return this.#companyPart(actor, {
			name: styledKnightName(actor) || actor.name,
			tags: [players, standing, t(raider ? "gmToolkit.company.gold" : "gmToolkit.company.glory", { count: system.glory })],
			arms: armsHeld(actor),
			followers: followers.map((follower) => ({ uuid: follower.uuid, name: follower.name }))
		});
	}

	/**
	 * @param {Actor} rider A Knight or a Squire on the Company page.
	 * @param {(steed: Actor) => string} kind What to call the steed, where its name doesn't say.
	 * @returns {object} The steed they ride, as a column of their band, or nothing to draw.
	 */
	#companySteed(rider, kind) {
		const steed = steedOf(rider);
		if (!steed) return {};
		return this.#companyPart(steed, { name: steedNameShown(rider, steed), tags: [kind(steed), trampleOf(steed)] });
	}

	/**
	 * The banner: which Realm the pages show, where the Company is, and the world's calendar.
	 * @param {object|null} data
	 */
	#headerContext(data) {
		const shown = data?.scene ?? null;
		const realms = game.scenes.filter(isRealmScene).map((scene) => ({ id: scene.id, name: scene.name, selected: scene.id === shown?.id }));
		const noCompany = Boolean(data) && !data.companyHex;
		return {
			realms,
			// With one Realm there is nothing to choose: the banner names it instead of offering a dropdown.
			onlyRealm: realms.length === 1 ? realms[0].name : null,
			clock: this.#clockContext(),
			rulebook: { have: hasRulebook(), tooltip: t(hasRulebook() ? "gmToolkit.rulebook" : "gmToolkit.rulebookSetup") },
			company: data?.companyHex ? { label: hexLabel(data.companyHex, data.scene), key: hexKey(data.companyHex) } : null,
			noCompany,
			companyLeftOff: noCompany && Boolean(data.scene?.getFlag?.(SYSTEM_ID, NO_COMPANY_FLAG))
		};
	}

	/**
	 * Each Myth with the Omen playing out and the one to come (p18, p27), and the City Quest (p172).
	 * @param {object|null} data
	 */
	#mythsContext(data) {
		const seen = cityOmensSeen();
		// Read once for the whole page: every Myth's Cast is gathered from the same
		// actors, and names their scores by the same words.
		const forCast = { actors: castActors(), labels: statLabels() };
		this.#casts.clear();
		const city = this.#index?.cityQuest;
		const cityQuest = {
			seen: t("cityQuest.seen", { count: seen.length, end: CITY_QUEST_END }),
			omens: seen.map((omen) => ({ number: omen, text: city?.omens?.[omen - 1] ?? t("cityQuest.omen", { omen, count: CITY_OMEN_COUNT }) })),
			over: cityQuestOver(seen),
			empty: !seen.length,
			worthy: cityWorthyContext(),
			missingText: !city?.omens,
			cast: this.#castContext({
				key: CITY_CAST,
				fold: "cast:city",
				cast: city?.cast,
				note: city?.castNote,
				missingText: !city?.cast,
				myth: t("cityQuest.title"),
				...forCast
			})
		};
		if (!data) return { noRealm: true, cityQuest };

		const myths = data.realm.myths.map((myth) => (myth.unknown ? this.#unknownMythContext(myth) : this.#mythContext(myth, data, forCast)));
		return {
			myths,
			// Played alone, which six the Realm holds is left to the dice. With none left, the window is how one is given back.
			choose: mythSlots(data.realm) > 0 && !secretsKeptOn(this.scene),
			// Opening one Myth folds the one open before, so the other five stay a row each.
			mythGroup: `${this.id}-myths`,
			missingText: Boolean(myths.length) && !this.#index?.myths?.length,
			cityQuest
		};
	}

	/**
	 * A Myth solo play hasn't met an Omen of yet: a row that says so, and no more.
	 * @param {object} myth From the Realm as the Company knows it.
	 */
	#unknownMythContext(myth) {
		return {
			number: myth.number,
			unknown: true,
			name: t("solo.unknownMyth"),
			seen: t("realm.panel.omensSeen", { omen: 0, count: OMEN_COUNT }),
			pips: Array.from({ length: OMEN_COUNT }, () => ({ met: false, current: false }))
		};
	}

	/**
	 * @param {object} myth From the Realm.
	 * @param {object} data
	 * @param {import("../rules/myth-cast.js").CastActor[]} actors Every actor a Cast could gather.
	 */
	#mythContext(myth, data, forCast) {
		const { name, page, entry } = mythLookup(this.#index, myth);
		const { current } = omenStage(myth.omen);
		const text = (number) => entry?.omens?.[number - 1] ?? null;
		const kept = mythNoteFor(data.notes, myth);
		const fold = `myth:${myth.number}`;
		// Played alone, only the Omens met are read, and a Myth's hex only once the Company has found it.
		const solo = secretsKeptOn(data.scene);
		const linked = omenSceneIds(data.scene, myth, { entry, notes: data.notes });
		const omens = omenRows(myth.omen).map((row, index) => ({
			...row,
			parts: omenParts(text(row.number) ?? t("myths.omenNumber", { number: row.number })),
			label: row.current ? t("gmToolkit.myths.current") : row.next ? t("gmToolkit.myths.next") : null,
			mark: row.current ? t("gmToolkit.myths.unmarkOmen") : t("gmToolkit.myths.markOmen", { number: row.number }),
			// The Scenes linked to it, to be activated when it comes.
			scenes: omenSceneChips(linked[index])
		}));
		return {
			number: myth.number,
			name,
			// A Myth the Referee wrote, while the world still has it, opens to be changed.
			own: isOwnMyth(myth) && entry ? myth.own : null,
			reference: pageNote(page),
			img: entry?.path ?? null,
			hex: myth.hex ? hexLabel(myth.hex, data.scene) : null,
			hexKey: myth.hex ? hexKey(myth.hex) : null,
			// On the players' map or not, pressed to change it. Played alone, there's nobody to keep it from.
			reveals: Boolean(myth.hex) && !solo,
			hidden: !myth.revealed,
			seen: t("realm.panel.omensSeen", { omen: myth.omen, count: OMEN_COUNT }),
			// On one line under the name, so it reads with the card folded.
			verse: this.#verse(entry, page)?.join(" / ") ?? null,
			// All six in order: the one playing out and the one to come in full,
			// every other cut to a line, which its row reads out on hover instead.
			// Clicking a row marks that Omen; clicking the one playing out takes
			// it back, so what each does is said where the pointer is.
			omens: solo ? omens.filter((omen) => omen.met) : omens,
			// A rule about all its Omens; played alone, unread until the first of them is met.
			omensNote: solo && myth.omen <= 0 ? null : entry?.omensNote || null,
			pips: omens,
			complete: myth.omen >= OMEN_COUNT,
			resolved: kept.resolved,
			// Resolved with nobody given its Glory, as when its window was closed: it can still be awarded.
			awardGlory: Boolean(game.user?.isGM && kept.resolved) && !mythGloryFor(data.notes, myth).length,
			note: kept.note,
			fold,
			open: this.#folds.get(fold) ?? false,
			table: this.#tableContext(myth, page, entry, pointsOpposite(text(current))),
			cast: this.#castContext({
				key: castKey(data.scene, myth),
				fold: `cast:${myth.number}`,
				cast: entry?.cast,
				note: entry?.castNote,
				missingText: !entry?.cast,
				img: entry?.path ?? null,
				myth: name,
				...forCast
			})
		};
	}

	/**
	 * The Cast printed beside a Myth's Omens (p18), with whoever the world has
	 * made of them and anyone else the GM has dropped in.
	 * @param {object} options
	 * @param {string} options.key Which Cast, as an actor's flag names it.
	 * @param {string} options.fold
	 * @param {object[]|null|undefined} options.cast From the art index.
	 * @param {string|null|undefined} options.note What the book says about the whole Cast.
	 * @param {boolean} options.missingText Whether the book's own words are still to be imported.
	 * @param {string|null} [options.img] The Myth's picture, worn by whoever is made from it.
	 * @param {string} options.myth The Myth's name, which the folder its Cast is filed in takes.
	 * @param {import("../rules/myth-cast.js").CastActor[]} options.actors
	 * @param {Record<string, string>} options.labels What each score is called, read once for the page.
	 */
	#castContext({ key, fold, cast, note, missingText, img = null, myth, actors, labels }) {
		const { members, extras, made } = gatherCast(cast, actors, key);
		this.#casts.set(key, { img, myth, members, extras });
		return {
			key,
			fold,
			img,
			open: this.#folds.get(fold) ?? false,
			summary: members.length ? t("gmToolkit.cast.summary", { made, count: members.length }) : t("gmToolkit.cast.title"),
			note: note || null,
			// The Armour joins the stat line and the rest is run together; the entry keeps its printed lines for making an actor of it.
			members: members.map((member) => ({ ...member, statLine: formatStatLine(member.stats, labels), ...castBlock(member.lines) })),
			extras,
			made,
			empty: !members.length && !extras.length,
			missingText
		};
	}

	/**
	 * The verse under a Myth's name: from the index, or else read from the
	 * world's rulebook for an index imported before the verses were.
	 * @param {object|null} entry From the art index.
	 * @param {number|null} page
	 * @returns {string[]|null} One entry a line, or null while it's read or where there's none.
	 */
	#verse(entry, page) {
		return peekVerseForEntry(this.#index, entry, { page, versionFloor: MYTH_VERSE_VERSION }, () => this.#redraw("myths"));
	}

	/**
	 * The table printed beside a Myth's Omens, which they call "opposite": from
	 * the index, or else read from the world's rulebook while the page waits.
	 * @param {object} myth
	 * @param {number|null} page
	 * @param {object|null} entry From the art index.
	 * @param {boolean} called Whether the Omen playing out points to it, which unfolds it.
	 * @returns {object|null} Null for a Myth whose page there's no way to read.
	 */
	#tableContext(myth, page, entry, called) {
		const key = this.#mythKey(myth);
		const fold = `table:${key}`;
		const read = peekTable(page);
		const table = entry?.table ?? read ?? null;
		if (!table) {
			if (!page) return null;
			const reading = read === undefined && canReadTablesFromRulebook();
			// Each read is made once however often the page is drawn meanwhile, and the redraws it asks for fold into one.
			if (reading) tableForEntry(this.#index, entry, { page }).then(() => this.#redraw("myths"));
			return { fold, reading };
		}
		return {
			fold,
			open: this.#folds.get(fold) ?? called,
			name: table.name,
			...tableView(table, this.#tableRolls.get(key), (column) => t("gmToolkit.myths.rollColumn", { column }))
		};
	}

	/**
	 * Every place in the Realm, each hex once, by column then row: the hexes
	 * the Company has come into, the last three reached unfolded, then the
	 * rest; or its Holdings, Landmarks and every other hex visited or written
	 * about; or the hexes the GM chose to track, in the order added. And the
	 * Sites, by name; on the Tracking list only those the GM tracks, in the order
	 * added, and none of the Sites part at all while none is tracked.
	 * @param {object|null} data
	 */
	#placesContext(data) {
		const search = this.#searches.places;
		if (!data) return { noRealm: true, sites: this.#sitesPart(false), search };

		const order = this.#placesOrder;
		const places = realmPlaces(data.realm, data.lore, data.journey, data.shared);
		const card = (hex, removable = false) => this.#hexCard(data, hex, { removable });
		const section = (key, cards, hint = false) => ({
			heading: t(`gmToolkit.places.${key}`),
			hint: hint ? t(`gmToolkit.places.${key}Hint`) : null,
			empty: t(`gmToolkit.places.${key}None`),
			cards
		});
		let sections;
		switch (order) {
			case "visited":
				sections = [
					section("visited", places.visited.map((hex) => card(hex))),
					section("unvisited", places.unvisited.map((hex) => card(hex)), true)
				];
				break;
			case "kind":
				sections = [
					section("holdings", places.holdings.map((holding) => card(holding.hex))),
					section("landmarks", places.landmarks.map((landmark) => card(landmark.hex))),
					section("others", places.others.map((hex) => card(hex)), true)
				];
				break;
			default:
				// A hex a smaller map has left behind isn't shown, though it's kept should the map grow again.
				sections = [{
					...section("tracked", trackedInOrder(data.tracked).filter((hex) => inRealm(data.g, hex)).map((hex) => card(hex, true)), true),
					add: true
				}];
		}
		return {
			summary: t("gmToolkit.places.summary", { count: places.visited.length, total: data.g.cols * data.g.rows }),
			orders: PLACE_ORDERS.map((key) => ({ key, label: t(`gmToolkit.places.orders.${key}`), active: key === order })),
			sections,
			sites: this.#sitesPart(order === "custom"),
			search
		};
	}

	/**
	 * The Places page's Sites: every one by name with a way to draw a new one,
	 * or on the Tracking list only those the GM tracks.
	 * @param {boolean} tracking
	 * @returns {object|null} Null when tracking and no Site is tracked.
	 */
	#sitesPart(tracking) {
		const entries = everySite();
		if (tracking) {
			const tracked = entries.filter(siteTrackedAt).sort((a, b) => siteTrackedAt(a) - siteTrackedAt(b));
			return tracked.length ? { hint: t("gmToolkit.places.sitesTrackedHint"), rows: tracked.map((entry) => this.#siteRow(entry, true)) } : null;
		}
		const rows = entries.map((entry) => this.#siteRow(entry));
		return { hint: t("gmToolkit.places.sitesHint"), rows, add: true };
	}

	/**
	 * A Site on one row: its name, the hex it's in, how many of each kind of
	 * point it has, and how many of them the players have found.
	 * @param {JournalEntry} entry
	 * @param {boolean} [removable] On the Tracking list, where its pin takes it off.
	 * @returns {object}
	 */
	#siteRow(entry, removable = false) {
		const site = readSite(entry);
		const points = markedPoints(site).map((key) => site.points[key]);
		const counts = Object.entries(pointCounts(site))
			.filter(([, count]) => count)
			.map(([kind, count]) => `${count} ${t(`sites.points.${kind}.${count === 1 ? "label" : "plural"}`)}`);
		// A button to its hex only on the Realm shown; another Realm's is told, not shown.
		const place = siteHex(entry);
		const hex = place ? siteHexWords(place, this.scene) : "";
		return {
			uuid: entry.uuid,
			name: entry.name,
			hex,
			hexKey: place && place.scene.id === this.scene?.id ? hexKey(place.hex) : "",
			counts,
			found: siteFoundWords(site),
			journal: hasSiteJournal(entry, site),
			tracked: Boolean(siteTrackedAt(entry)),
			removable,
			search: searchable([entry.name, hex, ...counts, ...points.map((point) => point.text)].join(" "))
		};
	}

	/**
	 * One hex on a row: what stands in it, when the Company was there, and the
	 * wilderness as last rolled. Its search reads what the GM wrote and rolled
	 * there too, which Places shows when the row is clicked.
	 * @param {object} data
	 * @param {{col: number, row: number}} hex
	 * @param {object} [options]
	 * @param {boolean} [options.removable] Whether it has a × taking it off the Tracking list.
	 * @returns {object}
	 */
	#hexCard(data, hex, { removable = false } = {}) {
		const key = hexKey(hex);
		const here = featureAt(data.realm, hex);
		const place = this.#placeIn(here);
		const { self, status } = place;
		// The GM's name for the hex heads its card, and what stands there follows it.
		const given = hexName(data.scene, hex);
		const title = given || place.title;
		const kind = given ? [place.title, place.kind].filter(Boolean).join(", ") || null : place.kind;
		const record = data.lore.hexes[key] ?? null;
		const visits = data.journey.hexes[key] ?? null;
		// What the players were told of it, and their own note on it.
		const shared = data.shared?.hexes[key] ?? null;
		const terrain = terrainAt(data.realm, data.g, hex);
		const label = hexNumberWords(hex, hexNumbering(data.scene), t);
		const terrainName = terrain ? t(`realm.terrain.${TERRAIN[terrain - 1]}`) : null;
		// What heads the card isn't listed again under it.
		const features = [...status, ...this.#featuresIn(self ? { ...here, [self]: null } : here)];
		const visited = visits && visitsLabel(visits);
		// The wilderness as it was last rolled, read at a glance.
		const wild = latestWilderness(record).map((spark) => ({
			text: t("gmToolkit.wildChip", { table: spark.table, prompt: spark.prompt }),
			when: sparkWhen(spark)
		}));
		const said = [title, kind, label, terrainName, ...features.map((feature) => feature.text), visited, record?.note, record?.secret, shared?.party?.text, ...(record?.sparks ?? []).flatMap((spark) => [spark.name, spark.prompt, spark.table, spark.when && calendarLabel(spark.when)])];
		return {
			key,
			// Everything the card says, for the Places page's search.
			search: searchable(said.filter(Boolean).join(" ")),
			title: title ?? label,
			kind,
			// A place's own name heads its card, so the hex it's in is named beside it.
			hex: title && title !== label ? label : null,
			terrain: terrainName,
			features,
			companyHere: sameHex(data.companyHex, hex),
			visits: visited,
			wild,
			tracked: isTracked(data.tracked, hex),
			removable
		};
	}

	/**
	 * What heads a hex's card: the Holding in it, else the Landmark, by name or
	 * by what it is while it has none, and saying what it is only once. A hex
	 * holding neither is headed by its own name.
	 * @param {{holding: object|null, landmark: object|null}} here What stands in the hex, as `featureAt` finds it.
	 * @returns {{title: string|undefined, kind: string|null, self: "holding"|"landmark"|null, status: {text: string, hidden: boolean}[]}}
	 */
	#placeIn({ holding, landmark }) {
		const named = (name, what) => ({ title: name || what, kind: name ? what : null });
		if (holding) {
			const { title, kind } = named(holding.name, t(`realm.holdings.${holding.style}`));
			return { title, kind: [kind, holding.seat ? t("gmToolkit.places.seat") : null].filter(Boolean).join(", ") || null, self: "holding", status: [] };
		}
		if (landmark) {
			const seer = this.#seerOf(landmark);
			return {
				...named(landmark.name, t(landmarkLabelKey(landmark))),
				self: "landmark",
				status: [
					seer && { text: t("gmToolkit.places.seer", { name: seer.name }), hidden: false },
					!landmark.revealed && { text: t("gmToolkit.places.notFound"), hidden: true }
				].filter(Boolean)
			};
		}
		return { title: undefined, kind: null, self: null, status: [] };
	}

	/**
	 * What the Realm says stands in a hex, each flagged when players can't see it yet.
	 * @param {{holding: object|null, myth: object|null, landmark: object|null}} here As `featureAt` finds it.
	 * @returns {{text: string, hidden: boolean}[]}
	 */
	#featuresIn({ holding, myth, landmark }) {
		const features = [];
		if (holding) {
			const named = holdingName(holding, t);
			features.push({ text: holding.seat ? `${named} (${t("gmToolkit.places.seat")})` : named, hidden: false });
		}
		if (myth) {
			const { name } = mythLookup(this.#index, myth);
			features.push({ text: t("gmToolkit.places.myth", { number: myth.number, name }), hidden: !myth.revealed });
		}
		if (landmark) {
			const named = landmarkName(landmark, t);
			const seer = this.#seerOf(landmark);
			features.push({ text: seer ? `${named}: ${seer.name}` : named, hidden: !landmark.revealed });
		}
		return features;
	}

	/**
	 * @param {object} landmark
	 * @returns {object|null} The Seer who keeps it, from the art index, if one does.
	 */
	#seerOf(landmark) {
		return isSeerRecord(landmark.seer) ? seerEntry(this.#index, landmark.seer) : null;
	}

	/** The calendar at the banner's end, each part of it set by hand from there. */
	#clockContext() {
		const calendar = getCalendar();
		const { season, phase } = calendar;
		// The banner shows the date alone, so the Referee's own blocks aren't worked out for it.
		const { age, seasons, phases } = timeContext({ referee: false });
		// Hovering the Age reads the date out in full, as a chronicle would, before how to set it.
		const tooltip = `${chronicleLabel(calendar)} ${t("gmToolkit.clockHint")}`;
		// Only a table with FXMaster to draw the weather is shown it, and a GM may hide it even then.
		const weather = weatherButtonShown() ? weatherView() : null;
		return { age, season, seasonIcon: SEASON_ICONS[season], phaseIcon: PHASE_ICONS[phase], seasons, phases, weather, tooltip };
	}

	/**
	 * The world's calendar and what moves it (p17). The Season it is in comes
	 * with what's owed before it turns: the Domains' Crisis Rolls (p20), and the
	 * Realm's resolved Myths, each replaced by a new one in the next Season
	 * (p27). Below it, the record of every other Season.
	 * @param {object|null} data
	 */
	#timeContext(data) {
		const calendar = getCalendar();
		const waiting = data ? resolvedMyths(data.realm, data.notes) : [];
		// The log by Age, the newest first, and each Age's Seasons the newest first too.
		const ages = seasonLogView(this.actor.system.seasons, calendar).map(({ age, seasons }) => ({ age, seasons: [...seasons].reverse() }));
		const knights = worldKnights();
		const domains = worldDomains();
		const { record, ...now } = ages.flatMap(({ seasons }) => seasons).find((entry) => entry.current);
		return {
			...timeContext(),
			thisSeason: {
				...now,
				label: t("gmToolkit.time.thisSeason", { season: t(`time.seasons.${now.season}`) }),
				icon: SEASON_ICONS[now.season],
				notes: record.notes,
				turn: this.#seasonTurn(record.turn)
			},
			crisisRolls: crisisRollsDue(domains, calendar).map((domain) => ({ id: domain.id, name: domain.name, ruler: rulingKnightOf(domain, knights)?.name ?? null })),
			threads: this.#threadsContext(data, waiting, domains),
			// Played alone, a Myth not yet met has no name to give, and one not yet found no hex.
			resolved: waiting.map((myth) => ({
				number: myth.number,
				name: this.#mythName(myth),
				hex: myth.hex ? hexLabel(myth.hex, data.scene) : null
			})),
			pastAges: ages.map(({ age, seasons }) => {
				const past = seasons.filter((entry) => !entry.current).map((entry) => this.#pastSeason(entry));
				const fold = `age-${age}`;
				return {
					age,
					label: t("gmToolkit.seasons.age", { age }),
					count: t(`gmToolkit.seasons.count.${past.length === 1 ? "one" : "other"}`, { count: past.length }),
					seasons: past,
					fold,
					// The Age the world is in lies open, the ones before it folded away.
					open: this.#folds.get(fold) ?? age === now.age
				};
			}).filter(({ seasons }) => seasons.length)
		};
	}

	/**
	 * A Season before this one, folded to one row under its Age.
	 * @param {{key: string, season: string, record: import("../rules/season-log.js").SeasonRecord}} entry
	 */
	#pastSeason({ record, ...entry }) {
		const fold = `season-${entry.key}`;
		return {
			...entry,
			label: t(`time.seasons.${entry.season}`),
			icon: SEASON_ICONS[entry.season],
			notes: record.notes,
			// The Myths resolved in it (p27); its events (p17) only mattered while it lasted.
			myths: record.myths.map(({ name }) => name),
			turn: this.#seasonTurn(record.turn),
			fold,
			open: this.#folds.get(fold) ?? false
		};
	}

	/**
	 * How a Season ended, as its card told the table, or null while it hasn't.
	 * @param {import("../rules/season-log.js").SeasonTurn|null} turn
	 */
	#seasonTurn(turn) {
		return turn && {
			title: turn.title,
			ended: t("gmToolkit.seasons.ended", { title: turn.title }),
			note: turn.note,
			entries: turn.entries
		};
	}

	/** The GM's own notes. */
	async #notesContext() {
		return {
			enrichedNotes: await foundry.applications.ux.TextEditor.implementation.enrichHTML(this.actor.system.notes, {
				secrets: this.actor.isOwner,
				relativeTo: this.actor
			})
		};
	}

	/**
	 * What the table has left open (actions/threads.js), and under it what the
	 * Realm itself still holds open, read from where each is kept: Myths whose
	 * Omens have begun, Holdings' Threads under way, Crises a Domain hasn't
	 * resolved, and Council tasks in hand.
	 * @param {object|null} data The Realm on show.
	 * @param {object[]} resolved Its Myths already resolved.
	 * @param {Actor[]} domains The world's Domains.
	 * @returns {{list: object[], also: string[]}}
	 */
	#threadsContext(data, resolved, domains) {
		const scene = data?.scene ?? null;
		const done = new Set(resolved.map((myth) => myth.number));
		const myths = (data?.realm.myths ?? [])
			.filter((myth) => myth.omen > 0 && !done.has(myth.number))
			.map((myth) => t("threads.alsoMyth", {
				name: this.#mythName(myth),
				omen: myth.omen,
				count: OMEN_COUNT
			}));
		const counted = (key, name, count) => (count > 1 ? t(`threads.${key}Many`, { name, count }) : t(`threads.${key}`, { name }));
		const held = domains.flatMap((domain) => {
			const crises = domain.system.crises?.length ?? 0;
			const tasks = taskCount(domain.system.tasks);
			return [crises ? counted("alsoCrises", domain.name, crises) : null, tasks ? counted("alsoTasks", domain.name, tasks) : null].filter(Boolean);
		});
		const courts = threadsUnderWay(scene).map((thread) => t("threads.alsoThread", thread));
		return { list: openThreads().map((thread) => threadView(thread, { scene })), also: [...myths, ...courts, ...held] };
	}

	/**
	 * @param {{number: number, unknown?: boolean}} myth One of the Realm's.
	 * @returns {string} Its name, or, played alone, that it's a Myth not yet met.
	 */
	#mythName(myth) {
		return myth.unknown ? t("solo.unknownMyth") : mythLookup(this.#index, myth).name;
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Whatever stands for a hex rings it on the map while the pointer is over it, when that Realm is on the canvas.
		this.element.addEventListener("pointerover", (event) => {
			const holder = event.target.closest?.("[data-hex]");
			const hex = parseHexKey(holder?.dataset.hex);
			const scene = hex && this.scene;
			if (scene) ringHoveredHex(scene, hex, holder);
		});
		const onRealmDocument = (document) => {
			if (document.parent?.id === this.scene?.id) this.#redraw(...REALM_PARTS);
		};
		// A Realm made, renamed, unmade or deleted changes the choice of Realms, and can change the one on show.
		const onScenes = () => this.#redraw(...REALM_PARTS);
		// Most writes to the Realm on show are what's kept for its hexes, which only some pages show,
		// or the weather, which none does. Another Realm's hexes don't show here at all.
		const onSceneChange = (scene, changes) => {
			const { realm, system, hexFlags } = realmSceneChanges(changes);
			if ("name" in changes || (realm && (system || scene.id === this.scene?.id))) return onScenes();
			if (scene.id === this.scene?.id) this.#redraw(...[...hexFlags].flatMap(hexFlagParts));
		};
		const onCompany = (token) => {
			if (token.parent?.id === this.scene?.id && token.getFlag?.(SYSTEM_ID, COMPANY_FLAG)) this.#redraw("header", "places");
		};
		// Only a move, or the Company mark itself, changes where the Company is.
		const onCompanyChange = (token, changes) => ["x", "y", "flags"].some((key) => key in changes) && onCompany(token);
		// A Myth the Referee wrote is named wherever the Realm's Myths are, once the Realm on show holds it.
		const onJournal = (entry) => {
			if (isSiteEntry(entry)) this.#redraw("places");
			const scene = this.scene;
			if (isOwnMythEntry(entry) && scene && mythWithOwn(getRealm(scene)?.realm.myths ?? [], entry.id)) this.#redraw(...REALM_TABS, "time");
		};
		const onDomain = (actor) => actor.type === "domain" && this.#redraw("time");
		// Until a Realm is chosen by hand, the pages follow the canvas to the Realm it shows.
		const onCanvas = () => {
			const shown = canvas?.scene;
			if (this.#chosen || !isRealmScene(shown)) return;
			this.#follow = shown.id === this.sceneId ? null : shown.id;
			if (this.#follow) renderWhenIdle(this, { parts: REALM_PARTS, busy: BUSY });
		};
		// An actor made, deleted, renamed, repictured, put in a Cast or taken out of one changes the Myths page.
		const onCast = (actor) => couldJoinCast(actor) && this.#redraw("myths");
		// Only the Cast flag itself, since the system writes plenty of others on an
		// actor -- goods pictures, a breed, a hex's lore -- that the Myths page can't see.
		const onCastChange = (actor, changes) => (["name", "img"].some((key) => key in changes) || changesFlag(changes, CAST_FLAG)) && onCast(actor);
		// Only a Crisis Roll or a new name changes the Time page's list of Domains.
		// Its Crises and Council tasks are among what the page lists as still open.
		const onDomainChange = (actor, changes) => ("name" in changes || ["crisisRolled", "crises", "tasks"].some((key) => changes.system?.[key] !== undefined)) && onDomain(actor);
		// A Knight's Glory or death can change what the Myths page says of the Company's worth for the City Quest.
		// So can one who joins the Company or leaves it.
		const onWorthyChange = (actor, changes) => ((changes.system?.glory !== undefined && inCompany(actor))
			|| (isKnight(actor) && changesRiding(changes))) && this.#redraw("myths");
		// The Company page shows whoever it last drew, and any Knight may join or leave them.
		const onCompanyActor = (actor) => (isKnight(actor) || this.#companyShown.has(actor.uuid)) && this.#redraw("company");
		// Scores are drawn only for those on the page. A Knight who isn't on it joins by what the roster reads, and
		// of anybody else, only being made somebody's follower, or let go, puts them on the page or takes them off.
		const onCompanyActorChange = (actor, changes) => {
			const shown = this.#companyShown.has(actor.uuid);
			const told = (shown && changesGlance(changes))
				|| (shown || isKnight(actor) ? changesRoster(changes, COMPANY_FLAGS) : changesFlag(changes, COMPANION_FLAG));
			if (told) this.#redraw("company");
		};
		// What they hold, the Armour they wear and what a steed tramples with are all things they carry.
		const onCompanyItem = (item) => this.#companyShown.has(item.parent?.uuid) && this.#redraw("company");
		const listen = (names, fn) => names.map((name) => [name, Hooks.on(name, fn)]);
		this.#hooks = [
			...listen(["createTile", "updateTile", "deleteTile"], onRealmDocument),
			...listen(["createScene", "deleteScene"], onScenes),
			...listen(["updateScene"], onSceneChange),
			...listen(["createToken", "deleteToken"], onCompany),
			...listen(["updateToken"], onCompanyChange),
			...listen(["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"], onJournal),
			...listen([CITY_QUEST_HOOK], () => this.#redraw("myths")),
			// One listener for each, fanning out to the pages that care, rather than
			// a pair of them running down every actor the world writes.
			...listen(["createActor", "deleteActor"], (actor) => {
				onDomain(actor);
				onCast(actor);
				onCompanyActor(actor);
			}),
			...listen(["updateActor"], (actor, changes) => {
				onDomainChange(actor, changes);
				onCastChange(actor, changes);
				onWorthyChange(actor, changes);
				onCompanyActorChange(actor, changes);
			}),
			...listen(["createItem", "updateItem", "deleteItem"], onCompanyItem),
			// A player renamed is named anew under their Knight, and turning Solo Play on or off changes who rides with the Company.
			...listen(["updateUser"], (_user, changes) => "name" in changes && this.#redraw("company")),
			...listen([SOLO_CHANGED_HOOK], () => this.#redraw("company")),
			...listen(["canvasReady"], onCanvas),
			...listen([CALENDAR_HOOK], () => this.#redraw("header", "time")),
			...listen([WEATHER_HOOK], () => this.#redraw("header")),
			...listen([RULEBOOK_HOOK], () => this.#redraw("header"))
		];
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// A <details> says it's been folded or unfolded only to itself. Parts not
		// drawn this time kept theirs, and already have a listener.
		for (const part of options.parts ?? []) {
			for (const details of this.parts?.[part]?.querySelectorAll("details[data-fold]") ?? []) {
				details.addEventListener("toggle", () => {
					// One drawn open says so too, so only a fold opened by hand counts as news.
					const opened = details.open && this.#folds.get(details.dataset.fold) !== true;
					this.#folds.set(details.dataset.fold, details.open);
					if (opened && details.hasAttribute("data-myth-card")) bringIntoView(details);
				});
			}
		}
		for (const part of Object.keys(this.#searches)) {
			if (!options.parts?.includes(part)) continue;
			this.parts[part]?.querySelector(".bastionland-gm-toolkit__search")?.addEventListener("input", (event) => {
				this.#searches[part] = event.target.value;
				this.#applySearch(part);
			});
			this.#applySearch(part);
		}
	}

	/**
	 * Show only the hexes and Sites a page's search finds, and only the sections
	 * that still hold one. With no search, everything is shown.
	 * @param {string} part The page searched.
	 */
	#applySearch(part) {
		filterBySearch(this.parts?.[part], this.#searches[part], ".bastionland-gm-toolkit__no-match");
	}

	/**
	 * The Settings page is shown to a GM: the Toolkit is every GM's own.
	 * @override
	 */
	_showsSettingsTab(user) {
		return Boolean(user?.isGM);
	}

	/**
	 * The Company's picture, among the Referee's settings: the Token's HUD is
	 * the only other way to it once the Realm is made.
	 * @override
	 */
	_settingsButtons() {
		return {
			referee: [{ action: "companyPicture", label: "bastionland.company.picture", hint: "bastionland.gmToolkit.companyPictureHint", icon: "fa-solid fa-flag" }]
		};
	}

	/**
	 * Choose the picture the Company carries on the Realm on show, whether or
	 * not their Token is on its map yet.
	 * @this {GmToolkitSheet}
	 */
	static async #onCompanyPicture() {
		const scene = this.scene;
		if (!scene) {
			ui.notifications.info(t("myths.noRealm"));
			return;
		}
		await changeCompanyPicture(findCompanyToken(scene), scene);
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		for (const [name, id] of this.#hooks) Hooks.off(name, id);
		this.#hooks = [];
		this.#stale.clear();
		// Opened again, the pages show the Realm on the canvas then, unless one was chosen.
		this.#follow = null;
		if (!this.#chosen) this.sceneId = null;
	}

	/**
	 * Redraw some parts once a batch of changes has landed, and once whoever is
	 * typing in one of them has left the field: a redraw puts every field back
	 * to its saved value. The notes are never among them, so an open editor
	 * isn't swept away by a Token moving.
	 * @param {...string} parts
	 */
	#redraw(...parts) {
		for (const part of parts) this.#stale.add(part);
		if (this.#redrawing || !this.#stale.size) return;
		this.#redrawing = true;
		setTimeout(() => {
			this.#redrawing = false;
			// A page drawn from the Realm that isn't open waits until it is.
			const open = this.tabGroups.primary;
			const stale = [...this.#stale].filter((part) => {
				if (!DEFERRED_PARTS.has(part) || part === open) return true;
				this.#hiddenStale.add(part);
				return false;
			});
			this.#stale.clear();
			if (stale.length) renderWhenIdle(this, { parts: stale, busy: BUSY });
		}, REDRAW_DELAY);
	}

	/** Pages that missed a change while another was open. */
	#hiddenStale = new Set();

	/**
	 * A page that missed a change while hidden is drawn again as it's opened.
	 * @override
	 */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		if (this.#hiddenStale.has(tab)) renderWhenIdle(this, { parts: [tab], busy: BUSY });
	}

	/* -------------------------------------------- */
	/*  Fields                                      */
	/* -------------------------------------------- */

	/**
	 * The Realm's fields are written where they live, and never sent to the
	 * Actor; only the notes are the Actor's own.
	 * @override
	 */
	_onChangeForm(formConfig, event) {
		const field = event.target?.dataset?.toolkitField;
		if (!field) return super._onChangeForm(formConfig, event);
		return this.#onToolkitField(field, event.target);
	}

	/**
	 * @param {string} field
	 * @param {HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement} target
	 */
	async #onToolkitField(field, target) {
		const scene = this.scene;
		switch (field) {
			// A search filters its page as it's typed, and is never saved.
			case "search": return;
			case "realm":
				if (!target.value || target.value === this.sceneId) return;
				this.#choose(target.value);
				return this.render({ parts: REALM_PARTS });
			case "cityQuestWorthy": return setCityQuestWorthy(target.value);
			case "mythNote": {
				const myth = this.#mythFrom(target);
				if (myth) await editMythNote(scene, myth, { note: target.value });
				return;
			}
			case "seasonNotes": {
				const key = target.closest("[data-season-key]")?.dataset.seasonKey;
				if (key) await writeSeasonNotes(key, target.value);
				return;
			}
			case "season":
			case "phase":
				// A pick is made once chosen, so the banner needn't wait for the GM to leave the drop-down.
				target.blur();
				await setCalendarByHand({ [field]: target.value });
				return;
			default:
		}
	}

	/**
	 * A Scene dropped on one of a Myth's Omens is linked to it; anything else
	 * goes the way Foundry sends it, an actor to a Cast.
	 * @override
	 */
	async _onDropDocument(event, document) {
		if (document?.documentName !== "Scene") return super._onDropDocument(event, document);
		const element = event.target instanceof HTMLElement ? event.target : null;
		if (!element || !this.isEditable) return null;
		const omen = Number(element.closest("[data-omen]")?.dataset.omen);
		const myth = omen ? this.#mythFrom(element) : null;
		if (!myth || mythKeptFromMe(myth, this.scene)) {
			warn("omenScenes.dropOnOmen");
			return null;
		}
		if (!linkableScene(document)) return null;
		await linkOmenScene(this.scene, myth, omen, document);
		return document;
	}

	/**
	 * Dropping a Knight anywhere on the Toolkit while its Company page is open
	 * adds them to the Company. Dropping an actor on a Myth counts them among its
	 * Cast, and dropping one on the City Quest among the City's.
	 * @override
	 */
	async _onDropActor(event, actor) {
		const element = event.target instanceof HTMLElement ? event.target : null;
		if (!element || !this.isEditable || actor.uuid === this.actor.uuid) return null;
		if (this.tabGroups.primary === "company") return addToCompany(actor);
		// A Cast already on the page says which it is; anywhere else on a Myth's card means that Myth's.
		const fold = element.closest("[data-cast-key]");
		const myth = fold ? null : this.#mythFrom(element);
		// Played alone, a Myth not yet met has no Cast to join, and naming it would give it away.
		if (mythKeptFromMe(myth, this.scene)) return null;
		const key = fold?.dataset.castKey || (myth && castKey(this.scene, myth));
		if (!key) return null;
		return addToCast(actor, key, myth ? mythLookup(this.#index, myth).name : t("cityQuest.title"));
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {{key: string, img: string|null, myth: string, member: object|null}|null} The Cast
	 *   a control belongs to, and the entry it stands for, as the page last drew them.
	 */
	#castFrom(target) {
		const key = target.closest("[data-cast-key]")?.dataset.castKey;
		const cast = key ? this.#casts.get(key) : null;
		if (!cast) return null;
		const index = Number(target.closest("[data-cast-index]")?.dataset.castIndex);
		return { key, img: cast.img, myth: cast.myth, member: cast.members[index] ?? null };
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {object|null} The Myth a control belongs to, read afresh from the Realm.
	 */
	#mythFrom(target) {
		const number = Number(target.closest("[data-number]")?.dataset.number);
		const scene = this.scene;
		return (scene && getRealm(scene)?.realm.myths.find((myth) => myth.number === number)) ?? null;
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {{col: number, row: number}|null} The hex a control belongs to.
	 */
	static #hexFrom(target) {
		return parseHexKey(target.closest("[data-hex]")?.dataset.hex);
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {foundry.abstract.Document|null} The document a control belongs to, by its UUID.
	 */
	static #documentFrom(target) {
		return fromUuidSync(target.closest("[data-uuid]")?.dataset.uuid ?? "");
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {string|undefined} The Scene a control belongs to, such as one linked to an Omen.
	 */
	static #sceneIdFrom(target) {
		return target.closest("[data-scene-id]")?.dataset.sceneId;
	}

	/**
	 * @param {HTMLElement} target
	 * @returns {string|undefined} The thread left open that a control belongs to.
	 */
	static #threadIdFrom(target) {
		return target.closest("[data-thread-id]")?.dataset.threadId;
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/**
	 * The Omen clicked is the one the Company has met: Omens come in order (p18),
	 * so every Omen before it is met too and every one after it is still to come.
	 * Clicking the Omen playing out takes it back, which is how a mistaken tap is
	 * undone where it was made. Nothing goes to chat, not even to the GMs.
	 * @this {GmToolkitSheet}
	 */
	static #onMarkOmen(event, target) {
		// A click that misses a linked Scene's buttons, between them, doesn't mark the Omen.
		if (event.target?.closest?.(".bastionland-omen-scenes")) return;
		const myth = this.#mythFrom(target);
		const number = Number(target.dataset.omen);
		if (!myth || !Number.isInteger(number)) return;
		return markMythOmen(this.scene, myth.number, number === myth.omen ? number - 1 : number);
	}

	/**
	 * Roll on a Myth's table, a d6 for each column or for the one clicked. The
	 * card is posted as the highlight starts down the table to stop on each row rolled.
	 * @this {GmToolkitSheet}
	 */
	static async #onRollMythTable(_event, target) {
		const myth = this.#mythFrom(target);
		if (!myth || this.#spinning) return;
		const { name, page, entry } = mythLookup(this.#index, myth);
		const table = entry?.table ?? peekTable(page);
		if (!table) return;

		const columns = askedColumns(table, Number(target.dataset.column));
		// Taken before the dice roll, while the Realm on show is the one clicked in.
		const key = this.#mythKey(myth);
		this.#spinning = true;
		try {
			const { roll, results, prompt } = await rollMythTable(table, columns);
			this.#tableRolls.set(key, {
				...this.#tableRolls.get(key),
				...Object.fromEntries(results.map((result) => [result.index, result.roll]))
			});
			// The card goes out at once, so its dice roll while the highlight runs.
			// GMs only, as with the Omen card: it names a Myth the players may not know.
			const card = postCard(null, "spark", {
				name: table.name,
				tagline: page ? t("gmToolkit.myths.tableTagline", { name, page }) : t("gmToolkit.myths.ownTableTagline", { name }),
				prompt,
				results
			}, { rolls: [roll], mode: "gm" });
			const shown = target.closest("[data-number]")?.querySelector("[data-myth-table]");
			await Promise.all([card, spinTable(shown, columns, results)]);
		} finally {
			this.#spinning = false;
		}
	}

	/**
	 * An Omen's "see opposite": unfold the Myth's table and bring it into view.
	 * @this {GmToolkitSheet}
	 */
	static #onShowMythTable(event, target) {
		// In an Omen cut to a line, the link opens the table, not the Omen.
		event.preventDefault();
		const fold = target.closest("[data-number]")?.querySelector("details[data-myth-fold]");
		if (!fold) return;
		fold.open = true;
		fold.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
	}

	/**
	 * Open the Myth's picture in a window of its own, from where it can be shown
	 * to the players.
	 * @this {GmToolkitSheet}
	 */
	static #onShowMythArt(_event, target) {
		const myth = this.#mythFrom(target);
		const { name, page, entry } = myth ? mythLookup(this.#index, myth) : {};
		// The verse goes under the picture as the book prints it, one line under the other.
		if (entry?.path) openArt({ src: entry.path, title: name, caption: this.#verse(entry, page)?.join("\n") ?? "", icon: TAB_ICONS.myths });
	}

	/**
	 * The group feels the Myth is resolved: mark it so, keep it in this
	 * Season's record, and award the Glory that comes with it (p27). Another Myth
	 * takes its place next Season. The group may resolve it at any Omen,
	 * for the players' own deeds can bring it to an end (p16).
	 * @this {GmToolkitSheet}
	 */
	static async #onMythResolved(_event, target) {
		const myth = this.#mythFrom(target);
		if (!myth) return;
		await resolveMyth(this.scene, myth, { name: mythLookup(this.#index, myth).name });
	}

	/**
	 * Award the Glory of a Myth resolved with none given (p6, p27), kept with
	 * the Myth so Unresolve can take it back.
	 * @this {GmToolkitSheet}
	 */
	static async #onAwardMythGlory(_event, target) {
		const myth = this.#mythFrom(target);
		if (!myth) return;
		await awardMythGlory(this.scene, myth);
	}

	/**
	 * Show a Myth on the players' map, or hide it again, asking first.
	 * @this {GmToolkitSheet}
	 */
	static async #onRevealMyth(_event, target) {
		const myth = this.#mythFrom(target);
		if (!myth) return;
		await askRevealMyth(this.scene, myth, mythLookup(this.#index, myth).name);
	}

	/** @this {GmToolkitSheet} */
	static async #onMythUnresolved(_event, target) {
		const myth = this.#mythFrom(target);
		if (!myth) return;
		await unresolveMyth(this.scene, myth);
	}

	/**
	 * Roll the new Myth that replaces a resolved one (p27), in the same hex and
	 * under the same number, with none of its Omens met. A Realm never holds the
	 * same Myth twice, so a Myth it already has, the resolved one included, is
	 * rolled again. What was written about the old Myth stays with the old roll,
	 * so taking the roll back with the Realm's Undo brings it back too.
	 * @this {GmToolkitSheet}
	 */
	static async #onNewMyth(_event, target) {
		const myth = this.#mythFrom(target);
		if (myth && this.scene) await replaceMyth(this.scene, myth, this.#index);
	}

	/**
	 * Open a Myth the Referee wrote, to read or change what they wrote.
	 * @this {GmToolkitSheet}
	 */
	static #onEditOwnMyth(_event, target) {
		const myth = this.#mythFrom(target);
		if (isOwnMyth(myth)) openOwnMyth(myth.own);
	}

	/**
	 * Open the Realm's Myths, where which six the Realm holds is settled: one
	 * rolled again, all of them rolled again, or one chosen from the book's
	 * table. Nothing here is posted, since none of it is play: it's the Realm
	 * being made or mended.
	 * @this {GmToolkitSheet}
	 */
	static async #onSettleMyths(_event, target) {
		const scene = this.scene;
		if (!scene) return;
		// Opened from a Myth's own card it opens on that Myth; from the page, on the first.
		const myth = this.#mythFrom(target);
		// A window of its own, like the Knight chooser, loaded only when one is asked for.
		const { openMythChooser } = await import("../apps/MythChooser.js");
		openMythChooser({ scene, number: myth?.number ?? null });
	}

	/**
	 * Place the Company on a Realm made with them left off it: the mark is cleared, so the map offers them
	 * again if they're put down or their Token is deleted, and the Referee is handed them on that Realm.
	 * @this {GmToolkitSheet}
	 */
	static async #onPlaceLeftOffCompany() {
		const scene = this.scene;
		if (!scene || findCompanyToken(scene)) return;
		await scene.unsetFlag(SYSTEM_ID, NO_COMPANY_FLAG);
		if (canvas.scene?.id !== scene.id) await scene.view();
		if (!(await startCompanyPlacement(scene))) showCompanyButton();
	}

	/**
	 * Show a hex on the map: view its Realm, pan there, ping it and ring it in
	 * green for this GM alone, and open the Lay of the Land on it. A shared ping would
	 * show every player where a hidden Myth lies, so none is sent.
	 * @this {GmToolkitSheet}
	 */
	static async #onShowHex(_event, target) {
		const hex = GmToolkitSheet.#hexFrom(target);
		const scene = this.scene;
		if (await viewAndShowHex(scene, hex)) openHex({ scene, hex });
	}

	/**
	 * Open a place's hex in Places, where everything kept for it is read and changed.
	 * @this {GmToolkitSheet}
	 */
	static #onOpenHex(_event, target) {
		const hex = GmToolkitSheet.#hexFrom(target);
		if (hex && this.scene) return openHex({ scene: this.scene, hex });
	}

	/**
	 * Make one of a Cast: an NPC, or a Structure for a stat block that is one.
	 * @this {GmToolkitSheet}
	 */
	static async #onMakeCastMember(_event, target) {
		const cast = this.#castFrom(target);
		if (!cast?.member) return;
		const made = await makeCastMember(cast.member, { key: cast.key, img: cast.img, myth: cast.myth });
		if (made) ui.notifications.info(t("gmToolkit.cast.created", { name: made.name }));
	}

	/**
	 * Open the sheet of what a control stands for: one of a Cast, or a Site.
	 * @this {GmToolkitSheet}
	 */
	static #onOpenDocument(_event, target) {
		return GmToolkitSheet.#documentFrom(target)?.sheet?.render({ force: true });
	}

	/** @this {GmToolkitSheet} */
	static #onLeaveCompany(_event, target) {
		const actor = GmToolkitSheet.#documentFrom(target);
		return actor ? removeFromCompany(actor) : null;
	}

	/** @this {GmToolkitSheet} */
	static #onDropFromCast(_event, target) {
		const actor = GmToolkitSheet.#documentFrom(target);
		return actor ? removeFromCast(actor) : null;
	}

	/**
	 * Bring one of a Cast onto the Scene being looked at and into its fight,
	 * hidden from the players with Alt held, as an Alt-drag places a Token.
	 * @this {GmToolkitSheet}
	 */
	static #onBringCastActor(event, target) {
		const actor = GmToolkitSheet.#documentFrom(target);
		return actor ? bringCast([actor], { hidden: Boolean(event.altKey) }) : null;
	}

	/**
	 * Set out a Battlefield against a Cast: whoever of it the world has comes ticked.
	 * @this {GmToolkitSheet}
	 */
	static #onFightCast(_event, target) {
		const key = target.closest("[data-cast-key]")?.dataset.castKey;
		const cast = key ? this.#casts.get(key) : null;
		if (!cast) return null;
		const actors = [...cast.members.flatMap((member) => member.actors), ...cast.extras].map(({ uuid }) => fromUuidSync(uuid)).filter(Boolean);
		return newBattlefield({ name: cast.myth, cast: { key, name: cast.myth, actors } });
	}

	/**
	 * Take a Scene off the Omen it's linked to.
	 * @this {GmToolkitSheet}
	 */
	static #onUnlinkOmenScene(_event, target) {
		const myth = this.#mythFrom(target);
		const omen = Number(target.closest("[data-omen]")?.dataset.omen);
		const id = GmToolkitSheet.#sceneIdFrom(target);
		return myth && omen && id ? unlinkOmenScene(this.scene, myth, omen, id) : null;
	}

	/**
	 * List the Places page's hexes another way: the last visited first, by kind, or the GM's own list.
	 * @this {GmToolkitSheet}
	 */
	static #onPlacesOrder(_event, target) {
		const order = target.dataset.order;
		if (!PLACE_ORDERS.includes(order) || order === this.#placesOrder) return;
		this.#placesOrder = order;
		this.#redraw("places");
	}

	/**
	 * Put a hex on the Custom list: clicked on the map while the Realm is the
	 * Scene there, the toolkit folding out of the way meanwhile, or else given
	 * by its column and row. It comes in unfolded.
	 * @this {GmToolkitSheet}
	 */
	static async #onTrackAdd() {
		const scene = this.scene;
		if (!scene) return;
		const hex = await askForHex(this, scene, {
			pick: t("gmToolkit.places.track.pick"),
			label: (at) => t("gmToolkit.places.track.pickHere", { hex: hexLabel(at, scene) }),
			title: t("gmToolkit.places.track.title"),
			icon: "fa-solid fa-thumbtack",
			ok: t("gmToolkit.places.track.ok")
		});
		if (hex) await setHexTracked(scene, hex, true);
	}

	/**
	 * Pin a hex to the Places page, or take it off: trackHex or untrackHex.
	 * @this {GmToolkitSheet}
	 */
	static #onTrackHex(_event, target) {
		const hex = GmToolkitSheet.#hexFrom(target);
		if (hex && this.scene) return setHexTracked(this.scene, hex, target.dataset.action === "trackHex");
	}

	/**
	 * Leave something open, tied to the hex the Company stands in if the Referee ticks it.
	 * @this {GmToolkitSheet}
	 */
	static #onLeaveOpen() {
		const scene = this.scene;
		return leaveOpen({ scene, hex: scene ? companyTokenHex(scene) : null, tied: false });
	}

	/** @this {GmToolkitSheet} */
	static #onEditThread(_event, target) {
		const scene = this.scene;
		return editThread(GmToolkitSheet.#threadIdFrom(target), scene, scene ? companyTokenHex(scene) : null);
	}

	/** @this {GmToolkitSheet} */
	static #onSettleThread(_event, target) {
		return settleThread(GmToolkitSheet.#threadIdFrom(target));
	}

	/** @this {GmToolkitSheet} */
	static #onCrisisRoll(_event, target) {
		const domain = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (domain?.type === "domain") return crisisRoll(domain);
	}

	/**
	 * Pin a Site to the Places page, or take it off: trackSite or untrackSite.
	 * @this {GmToolkitSheet}
	 */
	static #onTrackSite(_event, target) {
		const entry = GmToolkitSheet.#documentFrom(target);
		if (isSiteEntry(entry)) return setSiteTracked(entry, target.dataset.action === "trackSite");
	}

	/** @this {GmToolkitSheet} */
	static #onSiteJournal(_event, target) {
		const entry = GmToolkitSheet.#documentFrom(target);
		if (entry) return openSiteJournal(entry);
	}
}
