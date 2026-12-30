import { isActiveGM } from "./module/active-gm.js";
import { calendarLabel, getCalendar, registerCalendarSetting, watchCalendar } from "./module/actions/calendar.js";
import { registerCityQuestSetting, rollCityOmen } from "./module/actions/city-quest.js";
import { awardGlory } from "./module/actions/glory.js";
import { assignGmToolkit, ensureGmToolkit, GM_TOOLKIT_TYPE, openGmToolkit, registerGmToolkitHooks } from "./module/actions/gm-toolkit.js";
import { GOODS_PICTURES_STEP, pictureExistingGoods, registerGoodsPictures } from "./module/actions/goods-icons.js";
import { registerJourneyHooks } from "./module/actions/journey.js";
import { registerNightTravel } from "./module/actions/night-travel.js";
import { registerSolo } from "./module/actions/solo.js";
import { registerBlogLandmarks } from "./module/actions/blog-landmarks.js";
import { registerOneSessionRealms } from "./module/actions/one-session-realms.js";
import { registerHoldingThreads } from "./module/actions/holding-threads.js";
import { registerFeastPursuits } from "./module/actions/feast-pursuits.js";
import { registerKnightlyGrind } from "./module/actions/knightly-grind.js";
import { registerRaiders } from "./module/actions/raiders.js";
import { registerBlogTables } from "./module/actions/blog-tables.js";
import { registerBigCompanies } from "./module/actions/big-companies.js";
import { registerMythicRivers } from "./module/actions/mythic-rivers.js";
import { registerSceptres } from "./module/actions/sceptres.js";
import { openSeerbones, registerSeerbones, watchSeerbones } from "./module/actions/seerbones.js";
import { registerRefereeExtras } from "./module/actions/referee-extras.js";
import { registerStrangeKnights } from "./module/actions/strange-knights.js";
import { registerDuplicateKnightGuard, registerDuplicateKnights } from "./module/actions/knights.js";
import { registerSkyAndWeather } from "./module/actions/sky-weather.js";
import { registerFounding } from "./module/actions/found-domain.js";
import { registerHomecoming } from "./module/actions/homecoming.js";
import { registerPersonArmsSettings } from "./module/actions/person-arms.js";
import { registerPhaseEndSettings } from "./module/actions/phase-end.js";
import { DOMAIN_FOLDER_STEP, fileExistingDomains, fileWaitingDomains, registerDomainFolderHooks } from "./module/actions/domain-folder.js";
import { NPC_KNIGHT_FOLDERS_STEP, fileLooseNpcKnights, fileWaitingKnights, registerKnightCreateDialog, registerKnightFolderHooks } from "./module/actions/knight-folders.js";
import { openOfferedKnights, registerUnchosenKnightHooks } from "./module/actions/new-knight.js";
import { watchTableRenewals } from "./module/actions/knight-tables.js";
import { watchRestocks } from "./module/actions/restock.js";
import { KNIGHT_TOKEN_NAMES_STEP, registerKnightTokenNames, showExistingKnightNames } from "./module/actions/knight-token-names.js";
import { FOLLOWER_TOKEN_LINK_STEP, KNIGHT_TOKEN_LINK_STEP, STEED_TOKEN_LINK_STEP, linkExistingFollowerTokens, linkExistingKnightTokens, linkExistingSteedTokens, registerCompanionTokenLink, registerKnightTokenLink } from "./module/actions/knight-token-link.js";
import { KNIGHTS_SEEN_STEP, registerKnightsSeen, showExistingKnights } from "./module/actions/knights-seen.js";
import { registerThreadsWatch } from "./module/actions/threads.js";
import { registerMuster } from "./module/actions/muster.js";
import { newBattlefield, registerBattlefield } from "./module/actions/battlefield.js";
import { markTheSlain, SLAIN_STEP } from "./module/actions/slain.js";
import { COUNCIL_RETAINERS_STEP, seatCouncilRetainers } from "./module/actions/court.js";
import { registerLedgerHooks } from "./module/actions/ledger.js";
import { addNewRealmButton, keepRealmLooks, moveRealmPictures, newRealm, registerRealmSettings, stepRealmHistory } from "./module/actions/realm.js";
import { openRefereeRolls, registerWeatherStreakSetting, rollLuck, rollRefereeTable } from "./module/actions/referee-rolls.js";
import { registerSessionEndSetting } from "./module/actions/session-end.js";
import { eventLabel, registerMonthNames, seasonEventsNow } from "./module/actions/season-events.js";
import { SESSION_MACRO_STEP, ensureSessionHotbar, seedSessionMacro } from "./module/actions/session-macro.js";
import { SITE_MACRO_STEP, ensureSiteHotbar, seedSiteMacro } from "./module/actions/site-macro.js";
import { pickWeather, registerWeatherHooks, registerWeatherSetting } from "./module/actions/weather.js";
import { addNewSiteButton, newSite } from "./module/actions/sites.js";
import { registerOwnKnightRenameHooks } from "./module/actions/own-knight-renames.js";
import { addNewKnightButton, newOwnKnight, renameOldOwnKnightsFolder } from "./module/actions/own-knights.js";
import { addNewMythButton, newOwnMyth, renameOldOwnMythsFolder } from "./module/actions/own-myths.js";
import { SQUIRE_PONY_NAMES_STEP, registerCompanionQueries, registerPonyNames, registerSquiresAnyCompany, renameSquirePonies, watchCompanySize } from "./module/actions/squires.js";
import { registerSteedNames } from "./module/actions/steeds.js";
import { COMPANION_LINES_STEP, COMPANION_NAMES_STEP, KNIGHT_PROPERTY_STEP, POSSESSION_DETAILS_STEP, POSSESSION_EFFECTS_STEP, POSSESSION_SPLITS_STEP, THROWN_AND_PAIRS_STEP, catchUpThrownAndPairs, dropCompanionLines, dropOwnerFromCompanionNames, fillPossessionDetails, fillPossessionEffects, retypeKnightProperty, splitKnightGear } from "./module/actions/property.js";
import { TABLE_RESULTS_STEP, routeTableResults } from "./module/actions/table-stats.js";
import { STRUCTURE_ACTORS_STEP, convertStructureNpcs, registerCollisions } from "./module/actions/structures.js";
import { NPC_KNIGHTS_STEP, convertImportedNpcKnights, convertNpcKnights, registerNpcKnightCreateChoice, watchHeldNpcKnights } from "./module/actions/npc-knights.js";
import { KNIGHT_TYPES, NPC_KNIGHT_TYPE } from "./module/rules/knight-types.js";
import { addSurpriseOption, registerSurpriseHooks, rollSurprise } from "./module/actions/surprise.js";
import { advancePhase, turnAge, turnSeason, weeksPass } from "./module/actions/time.js";
import { registerTurnOrder } from "./module/actions/turn-order.js";
import { registerAskReferee } from "./module/actions/ask-referee.js";
import { registerSeatingLater } from "./module/actions/starts.js";
import { registerMythClaims, registerReplaceMyth } from "./module/actions/myth-resolve.js";
import { registerTimeCapture, watchWrites } from "./module/actions/time-capture.js";
import { registerTimeUndo, undoAdvance, undoOffer } from "./module/actions/time-undo.js";
import { registerRulerDeaths } from "./module/actions/dominion.js";
import { registerAbilityBlows, registerUnhorsed } from "./module/actions/damage.js";
import { registerKnightPowers } from "./module/actions/knight-powers.js";
import { PASSION_TRIGGERS_STEP, fillPassionTriggers, registerPassionCards } from "./module/actions/passions.js";
import { registerPossessionEffects } from "./module/actions/possession-effects.js";
import { registerLastingQueries } from "./module/actions/lasting-dice.js";
import { TEST_WORLD_MACRO_STEP, seedTestWorldMacro, syncTestWorldMacro, populateTestWorld } from "./module/actions/test-world-macro.js";
import { REFEREE_NAME_STEP, TOOLKIT_MACRO_STEP, ensureToolkitHotbar, renameOldToolkit, seedToolkitMacro } from "./module/actions/toolkit-macro.js";
import { registerOmenEntered } from "./module/actions/phase-roll.js";
import { wildernessRoll } from "./module/actions/wilderness.js";
import { registerWildernessTableCards, registerWildernessTables } from "./module/actions/wilderness-table.js";
import { registerArrivals } from "./module/actions/arrivals.js";
import { registerCompanyButton } from "./module/apps/CompanyButton.js";
import { openKnightChooser } from "./module/apps/KnightChooser.js";
import { openRealmAppearance, registerRealmAppearanceMenu } from "./module/apps/RealmAppearance.js";
import { registerDropdowns } from "./module/apps/dropdown.js";
import { openSessionEnd } from "./module/apps/SessionEnd.js";
import { installShieldClips } from "./module/apps/shield-clips.js";
import { SiteSheet } from "./module/apps/SiteSheet.js";
import { OwnKnightSheet } from "./module/apps/OwnKnightSheet.js";
import { OwnMythSheet } from "./module/apps/OwnMythSheet.js";
import { openSparkTables, registerSparkTablesSetting, toggleSparkTables } from "./module/apps/SparkTables.js";
import { registerPauseRules, showPauseRules } from "./module/apps/pause-rules.js";
import { registerPhaseBanner, showPhaseBanner } from "./module/apps/PhaseBanner.js";
import { showSeerbones } from "./module/apps/SeerbonesTable.js";
import { registerRealmTour, registerToursSetting } from "./module/apps/realm-tour.js";
import { registerTravelRulesSetting } from "./module/apps/TravelRules.js";
import { openWildernessTables, registerWildernessTablesMenu } from "./module/apps/WildernessTables.js";
import { WELCOME_STEP, greetGM, openWelcome, registerWelcome, welcomeOnlyNewWorlds, welcomesThisWorld } from "./module/apps/Welcome.js";
import { addSoloTag } from "./module/apps/solo-tag.js";
import { addDirectoryButton } from "./module/apps/ui.js";
import { GOODS_FOLDERS_STEP, GOODS_THROWN_STEP, markThrownGoods, seedGoodsFolders } from "./module/book-art/goods-folders.js";
import { BORROWED_ATTACKS_STEP, CAST_DETAILS_STEP, CAST_LEADERS_AND_BOWS_STEP, CAST_MISREADINGS_STEP, CAST_THROWN_STEP, CAST_WEAPON_NAMES_STEP, LINGERING_CAST_STEP, NPC_PACK_STEP, OR_ATTACKS_STEP, TOOLKIT_CAST_MARKS_STEP, fillCastDetails, fillOwedNpcPack, lendBorrowedAttacks, markLingeringAttacks, markOrAttacks, markThrownCast, markToolkitCast, mendCastLeadersAndBows, mendCastMisreadings, nameCastWeapons, openNpcPack, seedNpcPack } from "./module/book-art/npc-pack.js";
import { importBookArt } from "./module/book-art/importer.js";
import { squareKnightTokens } from "./module/book-art/square-tokens.js";
import { ensureImportMacro, registerBookArtSettings } from "./module/book-art/macro.js";
import { BastionlandToken, registerTokenHeraldryHooks } from "./module/canvas/BastionlandToken.js";
import { registerCombatRingHooks, registerCombatRingSetting } from "./module/canvas/combat-ring.js";
import { registerRealmTokenRuler } from "./module/canvas/realm-token-ruler.js";
import { registerSoloPlaceables } from "./module/canvas/solo-placeables.js";
import { RealmLayer } from "./module/canvas/RealmLayer.js";
import { registerHexLoreSettings } from "./module/actions/hex-lore.js";
import { registerHexJournals, syncEveryRealm } from "./module/actions/hex-journals.js";
import { registerSiteJournals, syncEverySite } from "./module/actions/site-journals.js";
import { registerRealmHooks } from "./module/canvas/realm-hooks.js";
import { registerAttackFx } from "./module/actions/attack-fx.js";
import { registerAttackMemory } from "./module/actions/attack-memory.js";
import { registerCompanyPictureSetting } from "./module/apps/company-picture.js";
import { registerAttackCards } from "./module/chat/attack-card.js";
import { registerPackCards } from "./module/chat/pack-card.js";
import { registerUsedUpNotices } from "./module/actions/attack.js";
import { registerGambitMarks } from "./module/chat/gambit-marks.js";
import { registerStoppedMoves } from "./module/actions/stopped-move.js";
import { t } from "./module/chat/cards.js";
import { registerMoraleCards } from "./module/chat/morale-card.js";
import { FXMASTER_CARD_STEP, WELCOME_CARDS_STEP, postFxMasterCard, postWelcomeCards, registerWelcomeCards } from "./module/chat/welcome-cards.js";
import { registerCompanyLostCard } from "./module/chat/company-lost.js";
import { registerExplorationCards } from "./module/chat/exploration-card.js";
import { registerHexTargets } from "./module/chat/hex-target.js";
import { registerHiddenRolls } from "./module/chat/hidden-rolls.js";
import { registerPostedAt } from "./module/chat/posted-at.js";
import { learnServerClock } from "./module/server-now.js";
import { registerFallenCards } from "./module/chat/fallen-card.js";
import { registerRevengeCards } from "./module/chat/revenge-card.js";
import { registerLandmarkCards } from "./module/chat/landmark-card.js";
import { registerOmenSceneCards } from "./module/actions/omen-scenes.js";
import { registerOffCourse } from "./module/actions/off-course.js";
import { registerDuelCards } from "./module/chat/duel-card.js";
import { registerLeadingHooks } from "./module/actions/leading.js";
import { registerStanceHooks } from "./module/actions/stances.js";
import { DomainModel } from "./module/data-models/DomainModel.js";
import { GmToolkitModel } from "./module/data-models/GmToolkitModel.js";
import { KnightModel } from "./module/data-models/KnightModel.js";
import { NpcModel } from "./module/data-models/NpcModel.js";
import { StructureModel } from "./module/data-models/StructureModel.js";
import { TimelinePageModel } from "./module/data-models/TimelinePageModel.js";
import { registerTimelineStoreHooks, syncTrackPages } from "./module/actions/timeline-store.js";
import { TIMELINE_PAGE_TYPE } from "./module/rules/timeline.js";
import { openTimeline, reopenableTimeline } from "./module/apps/TimelineWindow.js";
import { createTimelinePageSheet } from "./module/apps/TimelinePageSheet.js";
import { applyKindColours, migrateTimelineReach, registerTimelineSettings } from "./module/apps/timeline-ui.js";
import {
	AbilityModel,
	ArmourModel,
	GearModel,
	PassionModel,
	ScarModel,
	WeaponModel
} from "./module/data-models/items.js";
import { registerClientSettings } from "./module/client-settings.js";
import { registerFonts } from "./module/fonts.js";
import { BastionlandItemSheet } from "./module/sheets/BastionlandItemSheet.js";
import { DomainSheet } from "./module/sheets/DomainSheet.js";
import { GmToolkitSheet } from "./module/sheets/GmToolkitSheet.js";
import { KnightSheet } from "./module/sheets/KnightSheet.js";
import { NpcSheet } from "./module/sheets/NpcSheet.js";
import { registerSettingsTabHooks } from "./module/sheets/settings-tab.js";
import { StructureSheet } from "./module/sheets/StructureSheet.js";
import { registerWritingHooks } from "./module/sheets/writing.js";
import { registerRestorableWindow, registerSheetRestore, restoreOpenSheets } from "./module/sheets/restore-open-sheets.js";
import { openRulebook, openRulebookOrSetup, reopenableReader, toggleRulebook } from "./module/rulebook/BookReader.js";
import { adoptKeptRulebook, bringInRulebook, rereadOldImport } from "./module/rulebook/bring-in.js";
import { RULEBOOK_MACRO_STEP, ensureRulebookHotbar, seedRulebookMacro } from "./module/rulebook/macro.js";
import { LUCK_MACRO_STEP, ensureLuckHotbar, seedLuckMacro } from "./module/actions/luck-macro.js";
import { ATTACK_MACRO_STEP, attackFromHotbar, ensureAttackHotbar, seedAttackMacro } from "./module/actions/attack-macro.js";
import { PLACES_MACRO_STEP, ensurePlacesHotbar, seedPlacesMacro } from "./module/actions/places-macro.js";
import { TUTORIAL_MACRO_STEP, ensureTutorialHotbar, seedTutorialMacro } from "./module/actions/tutorial-macro.js";
import { listenForPlay } from "./module/actions/tutorial.js";
import { openTutorial } from "./module/apps/Tutorial.js";
import { registerPracticeGround } from "./module/tutorial/ground.js";
import { TIMELINE_MACRO_STEP, ensureTimelineHotbar, seedTimelineMacro } from "./module/actions/timeline-macro.js";
import { drawStraws, registerStrawDraw } from "./module/actions/straws.js";
import { STRAWS_MACRO_STEP, ensureStrawsHotbar, seedStrawsMacro } from "./module/actions/straws-macro.js";
import { showStrawDraw } from "./module/apps/StrawDraw.js";
import { registerHexSharedQuery } from "./module/actions/hex-shared.js";
import { openHex, openPlaces, reopenablePlaces } from "./module/apps/TravelsPlaces.js";
import { ensureHotbarOrder } from "./module/actions/hotbar-order.js";
import { PLAYER_KNIGHTS_STEP, grantPlayerActorCreate, registerPlayerKnightDialog } from "./module/actions/player-knights.js";
import { registerCoreWindowSkin } from "./module/apps/core-windows.js";
import { openRulebookSetup } from "./module/rulebook/RulebookSetup.js";
import { registerPageLinks } from "./module/rulebook/page-links.js";
import { registerWrittenNotices } from "./module/apps/written-notice.js";
import { tidyKeptJournals } from "./module/actions/kept-journals.js";
import { registerKeywordTips } from "./module/rulebook/keyword-tips.js";
import { catchUpBookText, loadBookText, registerBookText } from "./module/book-art/book-text.js";
import { registerArtIndexStamp } from "./module/book-art/art-index.js";
import { registerRulebookShare } from "./module/rulebook/share.js";
import { watchQuerySenders } from "./module/compat.js";
import { RULEBOOK_HOOK, canKeepRulebook, canReadRulebook, findKeptRulebook, hasRulebook, registerRulebookSettings } from "./module/rulebook/store.js";
import { SYSTEM_ID, templatePath } from "./module/system-id.js";
import { isSetupDone, registerWorldSetup, runWorldSetup } from "./module/world-setup.js";
import { registerRemedyQuery, registerRestAfterCombat, restAfterCombat, warnDyingAfterCombat } from "./module/actions/recovery.js";
import { registerHandOverQuery } from "./module/actions/hand-over.js";
import { rollHirelingVirtues } from "./module/actions/npc.js";
import { registerAfflictionHooks } from "./module/actions/afflictions.js";
import { ABILITY_KITS_STEP, ABILITY_LISTS_STEP, BOOK_EFFECT_KITS_STEP, LATER_KITS_STEP, LINKED_KITS_STEP, POWER_KITS_STEP, fillAbilityKits, fillAbilityLists, fillBookEffectKits, fillLaterKits, fillLinkedKits, fillPowerKits, registerAbilityCards, watchSunsets } from "./module/actions/abilities.js";

const ITEM_MODELS = {
	weapon: WeaponModel,
	armour: ArmourModel,
	gear: GearModel,
	ability: AbilityModel,
	passion: PassionModel,
	scar: ScarModel
};

/** What macros reach the system through, such as Import PDF. */
const API = Object.freeze({
	bringInRulebook,
	// Only the art and tables, for macros written before Import PDF kept a copy to read as well.
	importBookArt,
	openKnightChooser,
	newRealm,
	openRealmAppearance,
	wildernessRoll,
	openWildernessTables,
	rollSurprise,
	openRefereeRolls,
	rollRefereeTable,
	rollLuck,
	// An Attack with whoever's Token is selected, or a player's own Knight, for the Attack macro.
	attackFromHotbar,
	openSparkTables,
	// The Lay of the Land is the GM's part of a hex in Places now; macros that open it open that.
	openHexLore: openHex,
	// The Company's own record of the places it has been, for the players' Places macro.
	openPlaces,
	// The campaign's Timeline, every thread side by side, for the players' Timeline macro.
	openTimeline,
	// The Time window became the GM Toolkit's Time page; macros that open it still work, and
	// a player's, which once showed the calendar to read, says where it stands.
	openTimePanel: () => (game.user.isGM ? openGmToolkit("time") : ui.notifications.info(calendarLabel(getCalendar()))),
	openSessionEnd,
	// A game of Seerbones, while the world has them in use: anybody may ask for one.
	openSeerbones: () => openSeerbones(),
	// Draw Straws among the Company's Knights, for the Referee's macro.
	drawStraws,
	newSite,
	// A page of parchment for a fight, the Company down one side and their foes down the other.
	newBattlefield,
	newOwnMyth,
	newOwnKnight,
	openGmToolkit,
	// The Myths window became the GM Toolkit's first page; macros that open it still work.
	openMythsPanel: () => openGmToolkit("myths"),
	// The NPC chooser gave way to the NPCs compendium; macros that open it open that instead.
	openNpcChooser: openNpcPack,
	rollCityOmen,
	awardGlory,
	getCalendar,
	pickWeather,
	openRulebook,
	openRulebookSetup,
	toggleRulebook,
	openWelcome,
	// The lessons, for everybody's Tutorial macro.
	openTutorial,
	// The (TEST ONLY) Populate World macro, which can't import populate.js by path under the release bundle.
	populateTestWorld
});

/**
 * @param {string} what What couldn't be done, such as "Couldn't rename the Homebrew Knights folder".
 * @returns {(error: unknown) => void} A catch handler that logs the failure under the system's name.
 */
const logFailure = (what) => (error) => console.error(`${SYSTEM_ID} | ${what}`, error);

/** The Referee's tools GMs get in the Roll Tables directory, in order. */
const REFEREE_TOOLS = [
	{ className: "bastionland-referee-rolls", icon: "fa-solid fa-dice-d6", label: "refereeRolls.title", open: openRefereeRolls },
	{ className: "bastionland-spark-tables", icon: "fa-solid fa-wand-sparkles", label: "spark.title", open: openSparkTables },
	{ className: "bastionland-time", icon: "fa-solid fa-hourglass-half", label: "time.title", open: () => openGmToolkit("time") },
	{ className: "bastionland-sites", icon: "fa-solid fa-dungeon", label: "sites.newSite", open: newSite },
	{ className: "bastionland-gm-toolkit", icon: "fa-solid fa-book-open-reader", label: "gmToolkit.name", open: openGmToolkit }
];

Hooks.once("init", () => {
	CONFIG.Actor.dataModels.knight = KnightModel;
	// The Referee's own Knights: the same rules and sheet, never one of the Company.
	CONFIG.Actor.dataModels[NPC_KNIGHT_TYPE] = KnightModel;
	CONFIG.Actor.dataModels.npc = NpcModel;
	CONFIG.Actor.dataModels.domain = DomainModel;
	CONFIG.Actor.dataModels.structure = StructureModel;
	CONFIG.Actor.dataModels[GM_TOOLKIT_TYPE] = GmToolkitModel;
	Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
	CONFIG.JournalEntryPage.dataModels[TIMELINE_PAGE_TYPE] = TimelinePageModel;

	const { DocumentSheetConfig } = foundry.applications.apps;
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, KnightSheet, {
		types: [...KNIGHT_TYPES],
		makeDefault: true,
		label: "bastionland.sheet.title"
	});
	DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, BastionlandItemSheet, {
		types: Object.keys(ITEM_MODELS),
		makeDefault: true,
		label: "bastionland.sheet.title"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, NpcSheet, {
		types: ["npc"],
		makeDefault: true,
		label: "bastionland.sheet.title"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, DomainSheet, {
		types: ["domain"],
		makeDefault: true,
		label: "bastionland.sheet.title"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, StructureSheet, {
		types: ["structure"],
		makeDefault: true,
		label: "bastionland.sheet.title"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, GmToolkitSheet, {
		types: [GM_TOOLKIT_TYPE],
		makeDefault: true,
		label: "bastionland.gmToolkit.name"
	});
	// A Site's Journal entry names this sheet in its flags, so it opens on its map. Other entries never do.
	DocumentSheetConfig.registerSheet(foundry.documents.JournalEntry, SYSTEM_ID, SiteSheet, {
		makeDefault: false,
		canBeDefault: false,
		label: "bastionland.sites.sheet"
	});
	// So does a Myth the Referee wrote, so it opens to be written.
	DocumentSheetConfig.registerSheet(foundry.documents.JournalEntry, SYSTEM_ID, OwnMythSheet, {
		makeDefault: false,
		canBeDefault: false,
		label: "bastionland.ownMyth.sheet"
	});
	// And a Knight the Referee wrote, with their Seer.
	DocumentSheetConfig.registerSheet(foundry.documents.JournalEntry, SYSTEM_ID, OwnKnightSheet, {
		makeDefault: false,
		canBeDefault: false,
		label: "bastionland.ownKnight.sheet"
	});
	// A thread of the Timeline reads in the sidebar as its journal page; it's written from the Timeline window.
	DocumentSheetConfig.registerSheet(foundry.documents.JournalEntryPage, SYSTEM_ID, createTimelinePageSheet(), {
		types: [TIMELINE_PAGE_TYPE],
		makeDefault: true,
		label: "bastionland.timeline.title"
	});

	// Partials shared by the Knight, NPC and Structure sheets, and used inside chat cards,
	// which render outside any sheet.
	foundry.applications.handlebars.loadTemplates({
		"bastionland.item-row": templatePath("actor/parts/item-row.hbs"),
		"bastionland.realm-pictures": templatePath("apps/parts/realm-pictures.hbs"),
		"bastionland.item-stock": templatePath("item/parts/stock.hbs"),
		"bastionland.add-item": templatePath("actor/parts/add-item.hbs"),
		"bastionland.virtue-scores": templatePath("actor/parts/virtue-scores.hbs"),
		"bastionland.armour-badge": templatePath("actor/parts/armour-badge.hbs"),
		"bastionland.npc-header": templatePath("actor/parts/npc-header.hbs"),
		"bastionland.condition-items": templatePath("actor/parts/condition-items.hbs"),
		"bastionland.morale-broken": templatePath("actor/parts/morale-broken.hbs"),
		"bastionland.feat-list": templatePath("actor/parts/feat-list.hbs"),
		"bastionland.chronicle-tab": templatePath("actor/parts/chronicle-tab.hbs"),
		"bastionland.recovery-list": templatePath("actor/parts/recovery-list.hbs"),
		"bastionland.age-choices": templatePath("actor/parts/age-choices.hbs"),
		"bastionland.gambit-list": templatePath("actor/parts/gambit-list.hbs"),
		"bastionland.scar-list": templatePath("actor/parts/scar-list.hbs"),
		"bastionland.steed-block": templatePath("actor/parts/steed-block.hbs"),
		"bastionland.glance-scores": templatePath("actor/parts/glance-scores.hbs"),
		"bastionland.harm-button": templatePath("actor/parts/harm-button.hbs"),
		"bastionland.book-table-line": templatePath("actor/parts/book-table-line.hbs"),
		"bastionland.table-sentence": templatePath("actor/parts/table-sentence.hbs"),
		"bastionland.renewal-die": templatePath("actor/parts/renewal-die.hbs"),
		"bastionland.hex-target": templatePath("chat/parts/hex-target.hbs"),
		"bastionland.realm-tally": templatePath("apps/parts/realm-tally.hbs"),
		"bastionland.realm-count": templatePath("apps/parts/realm-count.hbs"),
		"bastionland.realm-swatch": templatePath("apps/parts/realm-swatch.hbs"),
		"bastionland.season-events": templatePath("apps/parts/season-events.hbs"),
		"bastionland.omen-scenes": templatePath("apps/parts/omen-scenes.hbs"),
		"bastionland.off-course": templatePath("apps/parts/off-course.hbs"),
		"bastionland.gm-toolkit-hex": templatePath("actor/gm-toolkit/hex-card.hbs"),
		"bastionland.track-pin": templatePath("actor/gm-toolkit/track-pin.hbs"),
		"bastionland.gm-toolkit-cast": templatePath("actor/gm-toolkit/cast.hbs"),
		"bastionland.gm-toolkit-cast-actor": templatePath("actor/gm-toolkit/cast-actor.hbs"),
		"bastionland.season-turn": templatePath("actor/gm-toolkit/season-turn.hbs"),
		"bastionland.company-picture": templatePath("dialogs/parts/company-picture.hbs"),
		"bastionland.company-start": templatePath("dialogs/parts/company-start.hbs"),
		"bastionland.circle-knights": templatePath("dialogs/parts/circle-knights.hbs"),
		"bastionland.pick-list": templatePath("dialogs/parts/pick-list.hbs"),
		"bastionland.steed-name": templatePath("dialogs/parts/steed-name.hbs"),
		"bastionland.realm-picture": templatePath("dialogs/parts/realm-picture.hbs"),
		"bastionland.save-result": templatePath("chat/parts/save-result.hbs"),
		"bastionland.die-face": templatePath("chat/parts/die-face.hbs"),
		"bastionland.card-acts": templatePath("chat/parts/acts.hbs"),
		"bastionland.spark-entries": templatePath("chat/parts/spark-entries.hbs"),
		"bastionland.settings-tab": templatePath("actor/parts/settings-tab.hbs"),
		"bastionland.hex-gm": templatePath("apps/parts/hex-gm.hbs"),
		"bastionland.book-own-options": templatePath("apps/parts/book-own-options.hbs"),
		"bastionland.picture-tiles": templatePath("apps/parts/picture-tiles.hbs"),
		"bastionland.shown-pictures": templatePath("apps/parts/shown-pictures.hbs"),
		"bastionland.travels-list": templatePath("apps/parts/travels-list.hbs"),
		"bastionland.travels-hex-detail": templatePath("apps/parts/travels-hex-detail.hbs"),
		"bastionland.hex-heading": templatePath("apps/parts/hex-heading.hbs"),
		"bastionland.hex-spark": templatePath("apps/parts/hex-spark.hbs"),
		"bastionland.person-traits": templatePath("apps/parts/person-traits.hbs"),
		"bastionland.spark-pick-tables": templatePath("apps/parts/spark-pick-tables.hbs"),
		"bastionland.travels-tab": templatePath("actor/parts/travels-tab.hbs"),
		"bastionland.timeline-thread": templatePath("apps/parts/timeline-thread.hbs"),
		"bastionland.timeline-card": templatePath("apps/parts/timeline-card.hbs"),
		"bastionland.timeline-filter": templatePath("apps/parts/timeline-filter.hbs"),
		"bastionland.timeline-board": templatePath("apps/parts/timeline-board.hbs"),
		"bastionland.timeline-toolbar": templatePath("apps/parts/timeline-toolbar.hbs"),
		"bastionland.timeline-new": templatePath("apps/parts/timeline-new.hbs"),
		"bastionland.timeline-heading": templatePath("apps/parts/timeline-heading.hbs"),
		"bastionland.timeline-add": templatePath("apps/parts/timeline-add.hbs"),
		"bastionland.timeline-cards": templatePath("apps/parts/timeline-cards.hbs"),
		"bastionland.timeline-invite": templatePath("apps/parts/timeline-invite.hbs"),
		"bastionland.timeline-lane-head": templatePath("apps/parts/timeline-lane-head.hbs"),
		"bastionland.timeline-scrub": templatePath("apps/parts/timeline-scrub.hbs"),
		"bastionland.timeline-entry-tag": templatePath("dialogs/parts/timeline-entry-tag.hbs")
	});

	// The sheets' faces, offered by Foundry's font menus as well as the stylesheet.
	registerFonts();

	// Each person's own Text Size, Contrast, Typeface and the like, applied before
	// any window is drawn, and the Settings page on Knight sheets and the GM Toolkit.
	registerClientSettings();
	registerSettingsTabHooks();
	// A Chronicle written together: a picture pasted by someone who may not upload files is left out, and what
	// the system adds to one reaches the editors open on it.
	registerWritingHooks();

	registerBookArtSettings();

	// Remembers the one-time setup each world has had.
	registerWorldSetup();

	// The world's calendar of Ages, Seasons and Phases.
	registerCalendarSetting();
	// What each time advance writes, noted so the Referee can take it back.
	registerTimeCapture();

	// The Referee's own Company pictures, offered in the gallery once used.
	registerCompanyPictureSetting();

	// What the last session's end left for the next one (p17).
	registerSessionEndSetting();

	// The blight a Curse leaves: the next travelling Phase counts as travelling blind.
	registerOffCourse();

	// The weather, for a table with FXMaster to draw it; it follows the active Scene.
	registerWeatherSetting();
	registerWeatherHooks();

	// The Omens of the City the Company has encountered.
	registerCityQuestSetting();
	registerWeatherStreakSetting();

	// Attack cards take Deny and Gambits after the roll, then apply the Damage.
	registerAttackCards();
	// Pack cards gather allies' dice before an Attack whose Knight joins them is rolled (p56).
	registerPackCards();
	registerUsedUpNotices();
	registerGambitMarks();
	registerStoppedMoves();

	// Attacks drawn on the map and heard at the table, for a world with Sequencer,
	// JB2A and the SoundFx Library.
	registerAttackFx();

	// The Attack dialog opens on the choices last rolled with for that actor.
	registerAttackMemory();

	// Damage cards and group prompts roll Wavering Morale.
	registerMoraleCards();

	// A Wilderness card offers what the Landmark it found asks of the Company.
	registerLandmarkCards();
	// …and activates the Scenes the Referee linked to the Omen it shows.
	registerOmenSceneCards();
	// …and puts back a Roll Table of the Referee’s own it found used up.
	registerWildernessTableCards();
	registerExplorationCards();
	// A hex a card names rings on the map when pointed at, and takes the map there when clicked.
	registerHexTargets();
	// A hidden roll never reaches the chat, or the dice, of anybody it isn't for.
	registerHiddenRolls();
	// Each message is stamped with the time of day, which the Realm's growth log is kept by; this computer's clock is set by the server's first.
	learnServerClock();
	registerPostedAt();
	registerFallenCards();
	// A Humiliation's dealer brought down asks whether that was the revenge (p9).
	registerRevengeCards();

	// Duel cards resolve both duelists' Attacks together, and settle Glory staked on them.
	registerDuelCards();

	// A Warband's leader stops sharing its Damage when their next turn starts.
	registerLeadingHooks();
	registerStanceHooks();
	// The players act first in a fight (p8): nobody rolls initiative.
	registerTurnOrder();
	registerSurpriseHooks();
	registerAfflictionHooks();
	// A coin flipped for a life whose loser this user couldn't change is killed from the card (p120).
	registerAbilityCards();
	// A hireling taken from the book's compendium rolls its Virtues as it's made (p13).
	Hooks.on("preCreateActor", rollHirelingVirtues);
	Hooks.on("deleteCombat", (combat) => restAfterCombat(combat));
	Hooks.on("deleteCombat", (combat) => warnDyingAfterCombat(combat));

	// Each Knight's Ledger of the changes made to them.
	registerLedgerHooks();

	// Each Knight gets a folder of their own in the Company's, where their steed and Squire are kept.
	registerKnightFolderHooks();
	// Domains are kept together in a folder of their own, rather than with the Knights who rule them.
	registerDomainFolderHooks();

	// A Knight made blank shows an empty page until they're chosen, and opens for the player they're given to.
	registerUnchosenKnightHooks();

	// A Knight the Referee wrote, or their Seer, renamed from anywhere: the characters going by the old name follow.
	registerOwnKnightRenameHooks();

	// The Timeline keeps a page for each Knight, Domain and Realm as they come, and each reader their own Filter.
	registerTimelineStoreHooks();
	registerTimelineSettings();

	// Sheets left open come back where they were after a reload.
	registerSheetRestore();

	// The outline the sheet and the heraldry painter clip the shield to.
	installShieldClips();

	// Every dropdown in the system's windows drops a list drawn on the parchment
	// rather than the browser's own.
	registerDropdowns();

	// The GM's own copy of the rulebook, read in Foundry's PDF viewer, with a
	// hotkey, Show Players, and the book reopening after a reload.
	registerRulebookSettings();
	registerRestorableWindow("rulebook", "BookReader", reopenableReader);
	// The Company's Places window reopens after a reload too.
	registerRestorableWindow("places", "TravelsPlaces", reopenablePlaces);
	// And the Timeline.
	registerRestorableWindow("timeline", "TimelineWindow", reopenableTimeline);
	registerRulebookShare();
	// A player's note on a hex, written for them by the active GM.
	registerHexSharedQuery();
	// v13 doesn't tell a User query's handler who sent it, so it's heard off the socket.
	watchQuerySenders();
	// Every "(p16)" in a window or chat card opens the book at that page.
	registerPageLinks();
	// A hex's Journal entry has a button to the hex in the Lay of the Land.
	registerWrittenNotices();
	// Hovering a rule word, such as Exposed or Hefty, says what it means.
	registerKeywordTips();
	// Every client hears when Import PDF writes a new art index.
	registerArtIndexStamp();
	// The rules text the system shows is the book's own, read from the GM's PDF.
	registerBookText();
	// The Basic Rules, one at a time while the game is paused.
	registerPauseRules();
	game.keybindings.register(SYSTEM_ID, "openRulebook", {
		name: "bastionland.rulebook.keybinding.name",
		hint: "bastionland.rulebook.keybinding.hint",
		editable: [{ key: "KeyB" }],
		onDown: () => toggleRulebook()
	});

	// Realm Scenes: the GM's Realm tools, Barriers that stop Tokens, and the hex readout.
	CONFIG.Canvas.layers.realm = { layerClass: RealmLayer, group: "interface" };
	RealmLayer.listenForPaintAgain();
	registerRealmHooks();
	CONFIG.Token.objectClass = BastionlandToken;
	// Foundry's Token ruler, which on a Realm tells the Company's pace as it's dragged.
	registerRealmTokenRuler();
	// Solo play keeps the Realm's secrets off the Referee's map too.
	registerSoloPlaceables();
	registerTokenHeraldryHooks();
	// A click on a Token in a Combat puts Attack, Take Damage and its Saves round it.
	registerCombatRingSetting();
	registerCombatRingHooks();
	// Foundry's own Undo key reaches the Realm layer; Redo has no key of Foundry's.
	game.keybindings.register(SYSTEM_ID, "redoRealm", {
		name: "bastionland.realm.keybinding.redo.name",
		hint: "bastionland.realm.keybinding.redo.hint",
		editable: [
			{ key: "KeyY", modifiers: ["Control"] },
			{ key: "KeyZ", modifiers: ["Control", "Shift"] }
		],
		restricted: true,
		onDown: () => {
			if (!canvas.ready || canvas.activeLayer !== canvas.realm) return false;
			stepRealmHistory(canvas.scene, "redo");
			return true;
		}
	});

	// How Realm Scenes are drawn: a skin, a set of colours, and the GM's own pictures.
	registerRealmSettings();
	registerRealmAppearanceMenu();

	// What the GM has written about each hex of a Realm, and how a hex with
	// nothing written down is offered to them.
	registerHexLoreSettings();
	// And a Journal entry for each hex something is kept for, kept up to date as it changes.
	registerHexJournals();
	// And one for each Site, hidden till a GM shares it.
	registerSiteJournals();

	// The Phase of the Day at the top of the screen, turning with the calendar for everyone, and
	// for GMs the ways of moving time on and End the Session hanging under it.
	registerPhaseBanner({
		moves: {
			phase: () => advancePhase(),
			weeks: weeksPass,
			months: turnSeason,
			year: turnAge,
			end: openSessionEnd,
			nextEvent: () => {
				const { next } = seasonEventsNow();
				return next ? eventLabel(next.key) : null;
			},
			// The last advance taken back, should it have been pressed by mistake.
			undo: () => undoAdvance(),
			undoable: undoOffer
		}
	});

	// Travel and Exploration beside Realm Scenes, folded or open as each browser left it.
	registerTravelRulesSetting();

	// Whether a Spark Table roll runs its highlight, as each browser left the tick box.
	registerSparkTablesSetting();
	// Whether Roll a Person hands them a weapon or armour, and how rare, as each browser left it.
	registerPersonArmsSettings();
	// 6 opens them for the GM, ahead of the hotbar's own 6; players' 6 still runs their macro.
	game.keybindings.register(SYSTEM_ID, "openSparkTables", {
		name: "bastionland.spark.keybinding.name",
		hint: "bastionland.spark.keybinding.hint",
		editable: [{ key: "Digit6" }],
		restricted: true,
		onDown: () => toggleSparkTables()
	});

	// The GM Toolkit: one per world, each GM's character so C opens it, and where the Company has been on each Realm.
	registerGmToolkitHooks();
	registerJourneyHooks();
	// Without a guide and light the Company travels blind by night, and what the Night cost is taken as it ends.
	registerNightTravel();
	// What coming into a hex calls for: a Myth's Omen, dire weather, a Gallop, a Holding's mood (p18, p27).
	registerOmenEntered();
	registerArrivals();
	registerPhaseEndSettings();
	// The day's sky and weather, rolled as the Company breaks camp, and the fog that hides the way (p197).
	registerSkyAndWeather();
	// A player's ask for a search, a Wilderness Roll and the like, done from the Referee's card.
	registerAskReferee();
	// The Tutorial's practice ground: its cards, and a player's asking for their practice Knight.
	registerPracticeGround(openTutorial);
	// A Courtier Start made before the Knights seats them at Court from the Referee's card later.
	registerSeatingLater();
	// The Season card's buttons that roll a new Myth for each resolved one (p27).
	registerReplaceMyth();
	registerMythClaims();
	// A time advance's cards carry the Referee's Undo.
	registerTimeUndo();
	// A ruling Knight's death passes their Domain on (p21).
	registerRulerDeaths();
	// A steed brought down throws its rider, for d6 (p10).
	registerUnhorsed();
	registerAbilityBlows();
	// Knights' Abilities that call for a card or a choice, and Possessions used from the sheet.
	registerKnightPowers();
	registerPassionCards();
	registerPossessionEffects();
	// A weapon tempered by a Wound its owner can't record for the user applying it (p98).
	registerLastingQueries();
	registerCollisions();
	registerSolo();
	// No two characters are the same Knight from the book, unless the Referee says they may be.
	registerDuplicateKnights();
	// Squires are for a Company of 2 Knights or fewer (p7), unless the Referee says any may take them.
	registerSquiresAnyCompany();
	registerBlogLandmarks();
	registerOneSessionRealms();
	registerHoldingThreads();
	registerFeastPursuits();
	registerKnightlyGrind();
	registerStrangeKnights();
	registerRaiders();
	registerRefereeExtras();
	registerBlogTables();
	registerMythicRivers();
	registerBigCompanies();
	registerSceptres();
	registerSeerbones();
	registerMonthNames();
	registerWildernessTables();
	registerWildernessTablesMenu();
	registerDuplicateKnightGuard();
	// A ruler back at their Holding from a long absence makes the Crisis Roll.
	registerHomecoming();
	registerFounding();

	// Players may make their own Knights, and Create Actor offers them nothing else.
	registerPlayerKnightDialog();
	// A Referee's Create Actor offers NPC Knight as a choice under Knight, not as a type beside NPC.
	registerNpcKnightCreateChoice();
	// A player's Knight is filed in the Company, so Create Actor offers them no folder.
	registerKnightCreateDialog();
	// Foundry's own windows that come up in play (Create, Delete, User Configuration, hex and Site journals) wear the parchment.
	registerCoreWindowSkin();

	// Weapons, armour, gear, beasts and structures get a picture their name calls for.
	registerGoodsPictures();

	// Everyone at the table sees a Knight's name when hovering over their Token.
	registerKnightTokenNames();
	// A Knight's Token is the Knight: what lands on it lands on their sheet.
	registerKnightTokenLink();
	// So are the Tokens of the steed they ride and of their followers.
	registerCompanionTokenLink();
	// Every player may look at a Knight of the Company's, read only.
	registerKnightsSeen();
	// The Combat tracker's button that brings the Company onto the Scene and into the fight.
	registerMuster();
	// And the one beside it that sets a fight out on a page of parchment, with whoever is to be in it.
	registerBattlefield();
	// What's left open is drawn again on every client once the Toolkit's list of it changes.
	registerThreadsWatch();

	// A steed renamed by its Knight keeps what the book called it under the name.
	registerSteedNames();
	// A Squire's pony nobody has named is renamed with its Squire.
	registerPonyNames();

	// What the Referee finishes for a player's companions: sharing those they made,
	// parting a Knight and Squire, and restoring the Company members a Remedy reaches.
	registerCompanionQueries();
	registerRemedyQuery();
	// A possession a player hands to a character they don't own.
	registerHandOverQuery();
	// Draw Straws: the cup every screen shows, and a player's pull from it.
	registerStrawDraw();
	// The card that offers everybody their rest once a Combat ends.
	registerRestAfterCombat();

	// The window a new world greets its GM with, offering to bring in the rulebook PDF.
	registerWelcome();

	// Whether the Tours that follow it start by themselves, which the Welcome offers to turn off.
	registerToursSetting();

	// And the chat cards waiting beside it, to import the PDF and create a Realm.
	registerWelcomeCards();

	// A Company Token deleted by mistake: the GMs are whispered a way to put it back.
	registerCompanyLostCard();

	// And a Realm with no Company on it at all offers the Referee one over the map.
	registerCompanyButton();

	// Macros reach the system through here, such as Import PDF.
	game.system.api = API;
});

// Tokens keep facing the same way when moved around the map, unless the GM turns
// Token Automatic Rotation back on. Core registers the setting after init.
Hooks.once("setup", () => {
	// The book's words for the rules text, read by Import PDF, before any window draws.
	loadBookText();
	const autoRotate = game.settings.settings.get("core.tokenAutoRotate");
	if (autoRotate) autoRotate.default = false;
	// Foundry's Tours keep their progress in a core setting, also registered after init.
	registerRealmTour();
});

// Roll Surprise sits in the Combat Tracker's encounter menu.
Hooks.on("getCombatContextOptions", addSurpriseOption);

/** Each macro's hotbar slot, given in this order once world setup is done. */
const HOTBAR_MACROS = [ensureToolkitHotbar, ensureSessionHotbar, ensureRulebookHotbar, ensureLuckHotbar, ensureAttackHotbar, ensurePlacesHotbar, ensureTimelineHotbar, ensureSiteHotbar, ensureStrawsHotbar, ensureTutorialHotbar];

/** One-time work for each world, run in this order by the active GM. */
const WORLD_SETUP = Object.freeze([
	// First, so it sees whether any other step has been done here before.
	{ key: WELCOME_STEP, run: welcomeOnlyNewWorlds },
	// Right after it, so only a world it still greets is posted them.
	{ key: WELCOME_CARDS_STEP, run: () => postWelcomeCards(welcomesThisWorld) },
	// A world already in play hears of the weather on the map once; a new one has just been told.
	{ key: FXMASTER_CARD_STEP, run: () => postFxMasterCard(welcomesThisWorld) },
	{ key: RULEBOOK_MACRO_STEP, run: seedRulebookMacro },
	{ key: LUCK_MACRO_STEP, run: seedLuckMacro },
	{ key: ATTACK_MACRO_STEP, run: seedAttackMacro },
	{ key: PLACES_MACRO_STEP, run: seedPlacesMacro },
	{ key: TUTORIAL_MACRO_STEP, run: seedTutorialMacro },
	{ key: TIMELINE_MACRO_STEP, run: seedTimelineMacro },
	{ key: SITE_MACRO_STEP, run: seedSiteMacro },
	{ key: TOOLKIT_MACRO_STEP, run: seedToolkitMacro },
	{ key: SESSION_MACRO_STEP, run: seedSessionMacro },
	{ key: STRAWS_MACRO_STEP, run: seedStrawsMacro },
	// Once only, so a GM who takes it away again under Configure Permissions keeps it away.
	{ key: PLAYER_KNIGHTS_STEP, run: grantPlayerActorCreate },
	// In the Macro Directory only, never on a hotbar.
	{ key: TEST_WORLD_MACRO_STEP, run: seedTestWorldMacro },
	{ key: GOODS_FOLDERS_STEP, run: seedGoodsFolders },
	// Worlds that imported the book before there was an NPCs compendium. Import PDF fills it itself,
	// and either way it takes in the Seers compendium there used to be.
	{ key: NPC_PACK_STEP, run: seedNpcPack },
	// Worlds whose Cast had weapons named by the sentence they're in. Before the steps below, which find them by name.
	{ key: CAST_WEAPON_NAMES_STEP, run: nameCastWeapons },
	// Worlds that imported the book before attacks printed with "or" were one or the other.
	{ key: OR_ATTACKS_STEP, run: markOrAttacks },
	// Worlds that imported the book before swarms had a scale and each of a Cast carried its Cast's note.
	{ key: CAST_DETAILS_STEP, run: fillCastDetails },
	{ key: STRUCTURE_ACTORS_STEP, run: convertStructureNpcs },
	// Knights made before their Property was read into weapons and armour.
	{ key: KNIGHT_PROPERTY_STEP, run: retypeKnightProperty },
	// After it, so the companions it makes are named as the rest: their own sheet says whose they are.
	{ key: COMPANION_NAMES_STEP, run: dropOwnerFromCompanionNames },
	// After it too, so the pieces it read get their counts, restocks and armour conditions.
	{ key: POSSESSION_DETAILS_STEP, run: fillPossessionDetails },
	// Again, for the odds a possession gives (p88), the Virtue it costs should something befall it (p62)
	// and Damage that burns on (p173), read since.
	{ key: "possessionOddsAndLosses", run: fillPossessionDetails, repeats: POSSESSION_DETAILS_STEP },
	// Again, for a possession that keeps its bearer in the saddle (p44), read since.
	// Only that detail, so the others a Referee cleared since aren't put back.
	{ key: "possessionSeats", run: () => fillPossessionDetails({ only: ["keepsSeat"] }), repeats: POSSESSION_DETAILS_STEP },
	// Knights made before their Ability's settings, and any weapon it gives, came from their page.
	{ key: ABILITY_KITS_STEP, run: fillAbilityKits },
	// Knights made from an import that stopped their Ability at the colon before its list of choices.
	{ key: ABILITY_LISTS_STEP, run: fillAbilityLists },
	// Again, for the Knights whose Abilities were given settings later, and only those.
	{ key: BOOK_EFFECT_KITS_STEP, run: fillBookEffectKits, repeats: ABILITY_KITS_STEP },
	// Again, for the Abilities that count the sides, temper a weapon, or are spent by the weapon they give.
	{ key: LINKED_KITS_STEP, run: fillLinkedKits, repeats: ABILITY_KITS_STEP },
	// The Knight audit of 2026-11-04: lines read as two possessions cut in two, thrown weapons ranged and
	// pairs filling both hands, what possessions do when used, followers off the Property list, six more
	// Abilities' kits, and table results carried again where they now land somewhere else. In that order,
	// so the results land on possessions already cut and read.
	{ key: POSSESSION_SPLITS_STEP, run: splitKnightGear },
	{ key: THROWN_AND_PAIRS_STEP, run: catchUpThrownAndPairs, repeats: POSSESSION_DETAILS_STEP },
	{ key: POSSESSION_EFFECTS_STEP, run: fillPossessionEffects, repeats: POSSESSION_DETAILS_STEP },
	{ key: COMPANION_LINES_STEP, run: dropCompanionLines },
	{ key: POWER_KITS_STEP, run: fillPowerKits, repeats: ABILITY_KITS_STEP },
	{ key: TABLE_RESULTS_STEP, run: routeTableResults },
	// The Knight audit of 2026-12-24: Passions offered as their moment comes, five more Abilities' kits, a
	// weapon that snares whoever it Wounds, and table results that fight with the weapon's own dice.
	{ key: PASSION_TRIGGERS_STEP, run: fillPassionTriggers },
	{ key: LATER_KITS_STEP, run: fillLaterKits, repeats: ABILITY_KITS_STEP },
	// Weapons alone, since effects were read on armour and gear before, and one a Referee cleared there isn't put back.
	{ key: "possessionSnares", run: () => fillPossessionDetails({ only: ["effect"], types: ["weapon"] }), repeats: POSSESSION_EFFECTS_STEP },
	{ key: "tableResultsBorrowed", run: () => routeTableResults({ borrowed: true }), repeats: TABLE_RESULTS_STEP },
	// Worlds that imported the book before a weapon's Damage could burn on each round (p173).
	{ key: LINGERING_CAST_STEP, run: markLingeringAttacks },
	// Again, for the Cast the book fields only as Warbands though their names don't say so.
	{ key: "warbandCast", run: fillCastDetails, repeats: CAST_DETAILS_STEP },
	// Again, for the Cast whose stat block has them fight on through a Mortal Wound.
	{ key: "fightsOnCast", run: fillCastDetails, repeats: "warbandCast" },
	// Worlds whose Cast had bows that weren't ranged, and the Militia's leader's longbow as the Warband's own (p11).
	{ key: CAST_LEADERS_AND_BOWS_STEP, run: mendCastLeadersAndBows },
	// Worlds made before the Cast printed with no attack were lent the one their author has since given.
	{ key: BORROWED_ATTACKS_STEP, run: lendBorrowedAttacks },
	// Cast the Referee Toolkit made while it left off whom the book fields as a Warband, or who fights on.
	{ key: TOOLKIT_CAST_MARKS_STEP, run: markToolkitCast },
	// Worlds that imported the book before the rest of the Cast's stat blocks were read rightly.
	{ key: CAST_MISREADINGS_STEP, run: mendCastMisreadings },
	// Worlds that imported the book before the Cast's javelins and throwing axes, and those bought, were ranged.
	{ key: CAST_THROWN_STEP, run: markThrownCast },
	{ key: GOODS_THROWN_STEP, run: markThrownGoods },
	// After it, so the older steeds it finds are drawn the same as the new.
	{ key: GOODS_PICTURES_STEP, run: pictureExistingGoods },
	// Knights made while their Tokens showed their name to no one.
	{ key: KNIGHT_TOKEN_NAMES_STEP, run: showExistingKnightNames },
	// Knights made while their Tokens took a copy of them, so a blow on the map never reached the sheet.
	{ key: KNIGHT_TOKEN_LINK_STEP, run: linkExistingKnightTokens },
	// Steeds taken while their Tokens took a copy of them, so a blow on the map never reached the rider's page.
	{ key: STEED_TOKEN_LINK_STEP, run: linkExistingSteedTokens },
	// And their followers, such as a hawk from a Knight's Property.
	{ key: FOLLOWER_TOKEN_LINK_STEP, run: linkExistingFollowerTokens },
	// Worlds from before Slain was a mark, when VIG 0 alone told the dead.
	{ key: SLAIN_STEP, run: markTheSlain },
	// Domains from before the Council was filled from the Court, when its seats were names written in.
	{ key: COUNCIL_RETAINERS_STEP, run: seatCouncilRetainers },
	{ key: "realmSheetPictures", run: moveRealmPictures },
	{ key: "realmLookPerScene", run: keepRealmLooks },
	// Again, once each Scene has its own look: for terrain pictures named by terrain rather than
	// number, and for Scenes drawn when a river through a Valley had a picture of its own, now that
	// it is the river laid over the Valley's own picture. One pass redraws a Scene for both.
	{ key: "realmValleyRivers", run: moveRealmPictures },
	// Hex and Site entries older versions made: a hex's Rolled page goes, its Notes are the Referee's Notes
	// by name, and pages the server left with nothing to show get their HTML.
	{ key: "keptJournalPages", run: tidyKeptJournals },
	// Again, for hex entries from before the Referee's Notes were called that, when their page was What's Here.
	{ key: "hexNotesPages", run: tidyKeptJournals, repeats: "keptJournalPages" },
	// Worlds from before the toolkit was the Referee's, whose toolkit and macro are still called GM Toolkit.
	{ key: REFEREE_NAME_STEP, run: renameOldToolkit },
	// Ponies made while Squires were named for their Knight, and still called "Squire to Eve’s Pony" after their Squire was named.
	{ key: SQUIRE_PONY_NAMES_STEP, run: renameSquirePonies },
	// Last, so every step before it still finds the Referee's Knights as Knights: worlds from before NPC
	// Knights were an Actor type, whose Knights in the NPCs folder are played by the Referee.
	{ key: NPC_KNIGHTS_STEP, run: convertNpcKnights },
	// After it, so those it makes are filed too: NPC Knights from before each had a folder of their own.
	{ key: NPC_KNIGHT_FOLDERS_STEP, run: fileLooseNpcKnights },
	// Domains made while each was kept with the Knight ruling it.
	{ key: DOMAIN_FOLDER_STEP, run: fileExistingDomains },
	// After it, so the Referee's own Knights are told from the Company's: Knights made while only their player could
	// open their sheet. Once only, so a Knight the Referee hides again under Configure Ownership stays hidden.
	{ key: KNIGHTS_SEEN_STEP, run: showExistingKnights }
]);

Hooks.once("ready", async () => {
	// Time advances are noted from here, after every other module's init hooks, so each write is seen as they leave it.
	watchWrites();
	// The Phase at the top of the screen, for everyone at the table.
	showPhaseBanner();
	// A game of Seerbones being played, for a browser that loads in the middle of one; or one it's being asked to.
	showSeerbones();
	watchSeerbones();
	// A draw of straws under way, for a browser that loads in the middle of one.
	showStrawDraw();
	// A world often loads paused.
	showPauseRules();
	// Each kind of Timeline entry in the colour the Referee chose for it.
	applyKindColours();
	// A world from when the Timeline was on or off has that as a choice of where it shows.
	migrateTimelineReach().catch(logFailure("Couldn't update the Timeline setting"));
	// Nothing else waits on this.
	squareKnightTokens();
	// A world imported before the rules text was read has it found in the rulebook it keeps.
	catchUpBookText();
	// Only small Companies may keep Squires: the GMs hear when the Company grows past that.
	watchCompanySize();
	// A Knight brought in from an older compendium, marked as the Referee's own, comes in as an NPC Knight.
	convertImportedNpcKnights();
	// An NPC Knight given to a player joins the Company.
	watchHeldNpcKnights();
	// Knights made while no GM was on get their folders now.
	fileWaitingKnights();
	// And Domains made then go in with the others.
	fileWaitingDomains();
	// The written Knights' and Myths' folders, made as "Your Knights" and "Your Myths", are called Homebrew now.
	renameOldOwnKnightsFolder().catch(logFailure("Couldn't rename the Homebrew Knights folder"));
	renameOldOwnMythsFolder().catch(logFailure("Couldn't rename the Homebrew Myths folder"));
	// A Knight given to this player while they were away opens for them to choose.
	openOfferedKnights();
	// What is played ticks the steps of whichever lesson the Tutorial has open.
	listenForPlay();
	// A Knight's table rolled again each Season, Night or Day is marked, and its player told, when that time comes.
	watchCalendar();
	watchTableRenewals();
	watchRestocks();
	// A rune etched for a number fades at sunset, for another to be etched (p100).
	watchSunsets();
	// Each hex something is kept for gets its Journal entry, if it has none yet or is behind.
	syncEveryRealm();
	// And each Site with something drawn or written on it.
	syncEverySite();
	// A world with no rulebook takes up the one another world kept on this server, however old the world.
	// Setup waits on the look only while a new world's welcome cards are still to post, so they don't ask
	// for a book that's already there; after that, the hotbars and the Toolkit don't wait on the server.
	const finding = isActiveGM() ? findKeptRulebook().catch(logFailure("Couldn't look for a kept rulebook")) : Promise.resolve();
	const setup = (isSetupDone(WELCOME_CARDS_STEP) ? Promise.resolve() : finding).then(() => runWorldSetup(WORLD_SETUP));
	// Its import runs beside the load rather than holding it up, and a failure is logged rather than thrown.
	// A world last imported by an older Import PDF reads its book again, for what the new one reads better.
	Promise.all([finding, setup])
		.then(() => adoptKeptRulebook(welcomesThisWorld))
		.then((adopted) => adopted || rereadOldImport(welcomesThisWorld))
		.catch(logFailure("Couldn't take up the kept rulebook"))
		.then(fillOwedNpcPack)
		.catch(logFailure("Couldn't fill the NPCs compendium again"));
	await Promise.all([
		restoreOpenSheets(),
		// Once every macro has its slot, the GM Toolkit (a player's Attack) is put in the first,
		// a GM's Import PDF and End the Session in the last two, and a player's Luck Roll in the last.
		Promise.all([ensureImportMacro(), HOTBAR_MACROS.reduce((placed, ensure) => placed.then(ensure), setup)])
			.then(ensureHotbarOrder),
		setup.then(syncTestWorldMacro),
		// Once world setup has decided whether this world is new, which it does by its having no Actors.
		// Every GM, not only the one who made it, is then given it as their character.
		setup.then(ensureGmToolkit).then(assignGmToolkit),
		// The Timeline has a page for every thread, and each is named after its thread.
		setup.then(syncTrackPages)
	]);
	// A new world's GM is welcomed last, on top of any sheets that came back.
	greetGM();
});

// New Site sits in the Journal directory for GMs, and the rulebook for GMs and
// for players the GM offers it to.
Hooks.on("renderJournalDirectory", (_directory, element) => {
	addNewSiteButton(element);
	addNewMythButton(element);
	addNewKnightButton(element);
	// A book kept here is offered to whoever may read it; with none, to whoever may set one up.
	if (hasRulebook() ? !canReadRulebook() : !canKeepRulebook()) return;
	addDirectoryButton(element, {
		className: "bastionland-rulebook",
		icon: "fa-solid fa-book",
		label: t("rulebook.open"),
		onClick: openRulebookOrSetup
	});
});

// Redrawn so the button follows the book being set, forgotten, or offered to players.
Hooks.on(RULEBOOK_HOOK, () => ui.journal?.render());

Hooks.on("renderSceneDirectory", (_directory, element) => addNewRealmButton(element));

// A Referee playing alone is told so over the players list, and how to let friends in.
Hooks.on("renderPlayers", (_players, element) => addSoloTag(element));

Hooks.on("renderRollTableDirectory", (_directory, element) => {
	if (!game.user.isGM) return;
	for (const { label, open, ...button } of REFEREE_TOOLS) addDirectoryButton(element, { ...button, label: t(label), onClick: () => open() });
});
