import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import { AGES, ARMOUR_KINDS, DERIVED_CONDITIONS, FEATS, GAMBITS, LINKED_ACTORS, MARKED_CONDITIONS, NPC_SCALES, PROPERTY_TYPES } from "../module/config.js";
import { BOOK_TEXT_KIND, CITY_QUEST_KIND, KINDS, PROBLEM_REASONS, RULES_KIND, SPARK_KIND } from "../module/rules/book-art.js";
import { OUTCOMES as SEERBONES_OUTCOMES } from "../module/rules/seerbones.js";
import { RULE_PAGES } from "../module/rules/rule-pages.js";
import { STANDARD_KIT, STARTS } from "../module/rules/creation.js";
import { GLORY_AWARDS, RANKS } from "../module/rules/glory.js";
import { DIVISIONS, PAINT_TOOLS, TINCTURES } from "../module/rules/heraldry.js";
import { CHARGE_GROUPS } from "../module/rules/heraldry-charges.js";
import { SHIELD_SHAPES } from "../module/rules/shield-shapes.js";
import { SQUIRE_EQUIPMENT } from "../module/rules/squires.js";
import { HOLDING_STYLES, LANDMARK_TYPES, LANDMARK_VARIANTS, REALM_BRUSHES, REALM_PROBLEMS, REALM_TOOLS, RIVER_SHAPES, TERRAIN } from "../module/rules/realm.js";
import { BARE_MAP, MAP_ROLES } from "../module/rules/realm-map.js";
import { REALM_PALETTES, REALM_SKINS, TERRAIN_FITS } from "../module/rules/realm-skins.js";
import { SETUP_PARTS } from "../module/rules/realm-setup.js";
import { BARRIER_STATES, FEATURE_KINDS } from "../module/rules/realm-edits.js";
import { BOOK_LAYOUT, DIRECTIONS, REALM_LAYOUTS } from "../module/rules/realm-geometry.js";
import { ATTACK_REFUSALS, HARM_BARS, SET_ASIDE_REASONS, STRONG_GAMBITS } from "../module/rules/attack.js";
import { DRIFT_SIDES, LUCK_ODDS, REFEREE_TABLES } from "../module/rules/referee-rolls.js";
import { TIME_STEPS } from "../module/rules/session-end.js";
import { SPARK_PAGES } from "../module/rules/spark-tables.js";
import { ENTRANCE_KINDS, POINT_KINDS, ROUTE_KINDS, SITE_MODES, SITE_PRESETS, SITE_STEPS, STEP_ROLLS, STEP_STATES } from "../module/rules/sites.js";
import { GOODS_KIND, GOODS_KINDS, RARITIES } from "../module/rules/arms-and-goods.js";
import { COLLECTION_RESULTS, COUNCIL_SEATS, CRISES, CRISIS_RESULTS, DRAMA_RESULTS } from "../module/rules/dominion.js";
import { COURT_ROLES } from "../module/rules/court.js";
import { TASK_OUTCOMES, TASK_RISKS, TASK_SCOPES } from "../module/rules/council-tasks.js";
import { FOLK_SOURCES, SEARCH_AIMS } from "../module/rules/exploration.js";
import { FALLEN_PATHS } from "../module/rules/fallen.js";
import { UPKEEP_STRAINS, WARBAND_ORIGINS } from "../module/rules/warbands.js";
import { KIND_GROUPS, TIMELINE_SOURCES, TRACK_KINDS } from "../module/rules/timeline.js";
import { LANDMARK_EFFECTS, OFF_COURSE_SHOWN } from "../module/rules/landmarks.js";
import { EVENT_KEYS, EVENT_STAGES, MIDPOINT_STAGE } from "../module/rules/season-events.js";
import { AGE_PURSUITS, HARDSHIPS, PHASES, SEASON_PURSUITS, SEASONS } from "../module/rules/time.js";
import { MOVE_PROBLEMS } from "../module/rules/realm-movement.js";
import { GROUP_ORDER, MORALE_BREAKS, MORALE_TRIGGERS } from "../module/rules/morale.js";
import { DUEL_KINDS } from "../module/rules/duel.js";
import { WILDERNESS_MODES, WILDERNESS_RESULTS } from "../module/rules/wilderness.js";
import { WILDERNESS_BRINGS, WILDERNESS_ROLLS, WILDERNESS_ROW_MODES } from "../module/rules/wilderness-table.js";
import { SCARS } from "../module/rules/scars.js";
import { STRUCTURE_KINDS } from "../module/rules/structures.js";
import { COMPANY_STARTS } from "../module/rules/company.js";
import { HEX_PROMPT_MODES } from "../module/rules/hex-lore.js";
import { TOOLKIT_TABS } from "../module/rules/gm-toolkit.js";
import { KNIGHTHOOD_SECTIONS } from "../module/rules/knighthood.js";
import { DRAWING_RULES } from "../module/rules/realm-drawing.js";
import { TRAVEL_GROUPS, TRAVEL_RULES, TRAVEL_SIDES } from "../module/rules/travel-rules.js";
import { JOURNEY_KINDS, TRAVELS_FILTERS, TRAVELS_GROUPS, TRAVELS_SORTS, TRAVELS_VIEWS } from "../module/rules/travels.js";
import { LEGEND_KINDS } from "../module/rules/travels-chart.js";
import { VIRTUES } from "../module/rules/virtues.js";
import { withBookText } from "../module/rules/book-text.js";

const root = join(import.meta.dirname, "..");
const systemManifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
// As the world lays it: each key the book fills shows its fallback until Import PDF has read the book.
const lang = withBookText(JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")));

/** @returns {string[]} Every file under `dir` with the given extension. */
function walk(dir, extension) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return walk(path, extension);
		return extname(entry.name) === extension ? [path] : [];
	});
}

const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
const templates = walk(join(root, "templates"), ".hbs");
const scripts = [...walk(join(root, "module"), ".js"), join(root, "mythic-bastionland.js")];

/** @returns {string[]} Keys for each part of each entry, such as "npc.scales.warband.label". */
const partsOf = (prefix, keys, parts) => keys.flatMap((key) => parts.map((part) => `${prefix}.${key}.${part}`));

describe("templates", () => {
	it.each(templates.map((file) => [relative(root, file), file]))("%s compiles", (_name, file) => {
		expect(() => Handlebars.precompile(readFileSync(file, "utf8"))).not.toThrow();
	});
});

describe("localization", () => {
	// Full keys quoted in templates, such as localize "bastionland.oath.line1".
	const templateKeys = templates.flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(/["'](bastionland\.[\w.]+)["']/g)].map((match) => match[1]));

	// Keys passed to the t/localize/format shorthands, which add the prefix, and
	// full keys quoted in scripts, such as a setting's name.
	const scriptKeys = scripts.flatMap((file) => {
		const source = readFileSync(file, "utf8");
		return [
			...[...source.matchAll(/\b(?:t|localize|format|(?<!\.)warn)\(\s*"([\w.]+)"/g)].map((match) => `bastionland.${match[1]}`),
			...[...source.matchAll(/["'](bastionland\.[\w.]+)["']/g)].map((match) => match[1])
		];
	});

	// Keys built at runtime from the rule tables.
	const builtKeys = [
		...VIRTUES.flatMap((key) => ["abbr", "tail", "label", "hint"].map((part) => `virtues.${key}.${part}`)),
		...VIRTUES.map((key) => `recovery.${key}`),
		...AGES.map((key) => `age.${key}`),
		...RANKS.map((rank) => `rank.${rank.key}`),
		...RANKS.map((rank) => `rank.worthy.${rank.key}`),
		...partsOf("glory.awards", GLORY_AWARDS, ["label", "intro", "hint"]),
		...partsOf("heraldry.tinctures", TINCTURES.map(({ key }) => key), ["label", "hint"]),
		...PAINT_TOOLS.map((tool) => `heraldry.tools.${tool}`),
		...DIVISIONS.map(({ key }) => `heraldry.divisions.${key}`),
		...CHARGE_GROUPS.map((group) => `heraldry.charges.groups.${group}`),
		...partsOf("heraldry.shapes", SHIELD_SHAPES.map(({ name }) => name), ["label", "hint"]),
		...SQUIRE_EQUIPMENT.map(({ key }) => `squire.equipment.${key}`),
		...partsOf("conditions", [...MARKED_CONDITIONS, ...DERIVED_CONDITIONS], ["label", "hint"]),
		...LINKED_ACTORS.map(({ label }) => label),
		...partsOf("feats", FEATS.map((feat) => feat.key), ["name", "tagline", "summary", "use"]),
		...GAMBITS.flatMap((key) => [`gambits.${key}`, `gambits.names.${key}`]),
		...STRONG_GAMBITS.map((key) => `attack.strong.${key}`),
		...SET_ASIDE_REASONS.map((key) => `attack.setAside.${key}`),
		...ATTACK_REFUSALS.map((key) => `attack.refusals.${key}`),
		...HARM_BARS.map((key) => `attack.barred.${key}`),
		...MORALE_TRIGGERS.map((key) => `morale.triggers.${key}`),
		...partsOf("duel.kinds", DUEL_KINDS, ["label", "hint"]),
		...partsOf("morale.group.orders", GROUP_ORDER, ["label", "hint"]),
		...partsOf("morale.broke", MORALE_BREAKS, ["label", "hint", "hintOne", "did", "didOne"]),
		...REFEREE_TABLES.flatMap(({ key, results }) => [
			`refereeRolls.tables.${key}.name`,
			`refereeRolls.tables.${key}.hint`,
			...results.map((result) => `refereeRolls.tables.${key}.results.${result}`)
		]),
		...DRIFT_SIDES.map((side) => `refereeRolls.sides.${side}`),
		...LUCK_ODDS.map(({ key }) => `refereeRolls.odds.${key}`),
		...partsOf("sessionEnd.time.steps", TIME_STEPS.map(({ key }) => key), ["label", "hint", "card"]),
		"sessionEnd.notices.promised",
		...SPARK_PAGES.map(({ key }) => `spark.pages.${key}`),
		...partsOf("sites.modes", SITE_MODES, ["label", "hint", "help"]),
		...partsOf("sites.points", POINT_KINDS, ["label", "plural", "hint", "placeholder"]),
		...partsOf("sites.routes", ROUTE_KINDS, ["label", "plural", "hint", "to"]),
		...partsOf("sites.entrances", ENTRANCE_KINDS, ["label", "plural", "hint", "placeholder"]),
		...partsOf("sites.steps", SITE_STEPS, ["label", "hint"]),
		...Object.keys(STEP_ROLLS).map((step) => `sites.steps.${step}.roll`),
		...STEP_STATES.map((state) => `sites.steps.states.${state}`),
		...Object.keys(STEP_ROLLS).map((group) => `sites.rules.${group}`),
		...SITE_PRESETS.map(({ key }) => `sites.presets.${key}`),
		`bookArt.kinds.${SPARK_KIND}`,
		`bookArt.kinds.${GOODS_KIND}`,
		`bookArt.kinds.${CITY_QUEST_KIND}`,
		`bookArt.kinds.${RULES_KIND}`,
		`bookArt.kinds.${BOOK_TEXT_KIND}`,
		...Object.keys(RULE_PAGES).map((key) => `bookArt.rulePages.${key}`),
		"bookArt.readingRules",
		"bookArt.report.rulesRead",
		...["omens", "cast"].map((part) => `bookArt.cityQuestParts.${part}`),
		...GOODS_KINDS.map((kind) => `goods.folders.${kind}`),
		...RARITIES.map((rarity) => `goods.rarities.${rarity}`),
		...partsOf("domain.council", COUNCIL_SEATS, ["label", "hint"]),
		...partsOf("domain.crises", CRISES, ["name", "flavour", "resolution"]),
		...CRISIS_RESULTS.map((result) => `domain.results.crisis.${result}`),
		...COLLECTION_RESULTS.map((result) => `domain.results.collections.${result}`),
		...DRAMA_RESULTS.map((result) => `domain.results.drama.${result}`),
		...PHASES.flatMap((key) => [`time.phases.${key}`, `time.phaseHints.${key}`]),
		...SEASONS.map((key) => `time.seasons.${key}`),
		...partsOf("time.pursuits", [...SEASON_PURSUITS, ...AGE_PURSUITS], ["label", "hint"]),
		...partsOf("time.hardship.kinds", HARDSHIPS.map(({ key }) => key), ["label", "hint"]),
		...partsOf("time.events.kinds", [...EVENT_KEYS], ["label", "text", "prompt"]),
		// The middle of a Season takes the book's own Midspring, Midharvest, Midwinter instead.
		...EVENT_STAGES.filter((stage) => stage !== MIDPOINT_STAGE).map((stage) => `time.events.stages.${stage}`),
		...SEASONS.map((season) => `time.seasonMidpoints.${season}`),
		...SEASONS.map((season) => `time.seasonBynames.${season}`),
		// Every Landmark says what it is; only the ones that ask something have an offer to press.
		...Object.keys(LANDMARK_EFFECTS).map((type) => `realm.landmarks.effects.${type}.text`),
		...Object.entries(LANDMARK_EFFECTS).filter(([, effect]) => effect.offer).map(([type]) => `realm.landmarks.effects.${type}.offer`),
		...Object.entries(LANDMARK_EFFECTS).filter(([, effect]) => effect.also).map(([type]) => `realm.landmarks.effects.${type}.also`),
		// A lapsed Curse is let go without a word, so it has no line of its own.
		...OFF_COURSE_SHOWN.map((state) => `realm.landmarks.offCourse.${state}`),
		...partsOf("domain.court.roles", [...COURT_ROLES], ["one", "hint", "notePlaceholder"]),
		...partsOf("domain.tasks.scopes", [...TASK_SCOPES], ["label", "takes", "took"]),
		...partsOf("domain.tasks.outcomes", [...TASK_OUTCOMES], ["label", "hint"]),
		// A Save names the Virtue it's rolled in, so the Virtues share one line between them.
		...TASK_RISKS.filter((risk) => !VIRTUES.includes(risk)).map((risk) => `domain.tasks.risks.${risk}`),
		...["save", "saveAlone"].map((key) => `domain.tasks.risks.${key}`),
		...AGES.filter((key) => key !== "young").map((key) => `time.aging.${key}`),
		...partsOf("scars", SCARS.map((scar) => scar.key), ["name", "flavour", "effect"]),
		...SCARS.filter((scar) => scar.detail).flatMap((scar) => [1, 2, 3, 4, 5, 6].map((n) => `scars.${scar.key}.detail.${n}`)),
		...ARMOUR_KINDS.map((key) => `item.kinds.${key}`),
		...["hefty", "long", "slow", "heftyMounted", "ranged", "blast", "ignoresArmour", "trample"].map((key) => `item.${key}`),
		...["unharmed", "none", "evaded", "scar", "wounded", "mortal", "slain", "destroyed"].map((key) => `damage.outcomes.${key}`),
		...["mortal", "slain"].map((key) => `damage.warbandOutcomes.${key}`),
		...["evaded", "destroyed"].map((key) => `damage.structureOutcomes.${key}`),
		...partsOf("damage.harm", ["warband", "structure"], ["label", "hint"]),
		...partsOf("npc.scales", NPC_SCALES, ["label", "hint"]),
		...partsOf("structure.kinds", STRUCTURE_KINDS, ["label", "hint"]),
		...partsOf("npc.warband", ["routed", "surrendered", "broken", "wipedOut"], ["label", "hint"]),
		...KINDS.map((kind) => `bookArt.kinds.${kind}`),
		...PROBLEM_REASONS.map((reason) => `bookArt.report.reasons.${reason}`),
		...partsOf("chooser.starts", STARTS.map((start) => start.key), ["label", "summary"]),
		...STANDARD_KIT.map((item) => `chooser.kit.${item.key}`),
		...TERRAIN.map((key) => `realm.terrain.${key}`),
		...HOLDING_STYLES.map((key) => `realm.holdings.${key}`),
		...LANDMARK_TYPES.map((key) => `realm.landmarks.${key}`),
		// Each sort of Grotto, Fountain and Willow has a name and a note of its own.
		...Object.entries(LANDMARK_VARIANTS).flatMap(([type, variants]) => partsOf(`realm.landmarks.variants.${type}`, [...variants], ["label", "text"])),
		...["bone", "shell", "acorn", "ring", "die"].flatMap((piece) => [`seerbones.pieces.${piece}`, `seerbones.thePieces.${piece}`]),
		...SEERBONES_OUTCOMES.map((outcome) => `seerbones.outcomes.${outcome}`),
		...["won", "card"].flatMap((group) => ["killer", "most", "last", "gaveUp"].map((how) => `seerbones.${group}.${how}`)),
		...["hands", "handWords", "pickHand"].flatMap((group) => ["left", "right"].map((hand) => `seerbones.${group}.${hand}`)),
		...partsOf("seerbones.games", ["hunter", "apprentice"], ["name", "detail", "rules"]),
		...["killer", "deal", "hide", "pick"].map((phase) => `seerbones.turn.${phase}.theirs`),
		...["killer.yours", "deal.yours", "hide.yours.hunter", "hide.yours.apprentice", "pick.yours.hunter", "pick.yours.apprentice"].map((key) => `seerbones.turn.${key}`),
		...partsOf("seerbones.cast.moves", ["referee", "clarity"], ["name", "detail"]),
		"blogLandmarks.setting.name",
		"blogLandmarks.setting.hint",
		...COMPANY_STARTS.flatMap((start) => [`company.starts.${start}.name`, `company.starts.${start}.hint`]),
		"company.begins",
		...COMPANY_STARTS.map((start) => `company.choose.${start}`),
		"hexLore.settings.prompt.name",
		"hexLore.settings.prompt.hint",
		...HEX_PROMPT_MODES.map((mode) => `hexLore.settings.prompt.modes.${mode}`),
		...TOOLKIT_TABS.map((tab) => `gmToolkit.tabs.${tab}`),
		...KNIGHTHOOD_SECTIONS.map(({ label }) => label),
		...["once", "many"].map((count) => `gmToolkit.visits.${count}`),
		...MOVE_PROBLEMS.map((key) => `realm.movement.${key}`),
		...REALM_TOOLS.map((tool) => `realm.tools.${tool}`),
		...REALM_BRUSHES.map((brush) => `realm.brushes.${brush}`),
		...REALM_BRUSHES.map((brush) => `realm.panel.hints.${brush}`),
		...["soloLocked", "besideSolo"].map((key) => `realm.panel.hints.${key}`),
		...["map", ...SETUP_PARTS].map((part) => `realm.setup.parts.${part}`),
		...["cols", "rows", "cluster", "lakes"].map((field) => `realm.setup.fields.${field}`),
		...["rivers", "holdings", "myths", "landmarks", "barriers"].map((part) => `realm.setup.notes.${part}`),
		...partsOf("realm.picture.roles", MAP_ROLES, ["label", "hint"]),
		...["first", "second", "adjust"].map((step) => `realm.picture.lineUp.${step}`),
		...["steps.mark", "steps.slide", "steps.only", "hint", "clicks", "clicksHint", "noClicks", "fit", "fitHint", "keep", "keepHint"].map((label) => `realm.picture.slide.${label}`),
		"realm.picture.bare.slideHint",
		...[...REALM_LAYOUTS, BARE_MAP].map((key) => `realm.picture.layouts.${key}`),
		...[...REALM_LAYOUTS.filter((key) => key !== BOOK_LAYOUT), BARE_MAP].map((key) => `realm.picture.layouts.names.${key}`),
		...partsOf("realm.look.skins", REALM_SKINS, ["label", "hint"]),
		...REALM_PALETTES.map(({ key }) => `realm.look.palettes.${key}`),
		// Why a look's colours can't be deepened (deepening in realm-skins.js).
		"realm.look.deepen.dark",
		"realm.look.deepen.full",
		...RIVER_SHAPES.map((shape) => `realm.look.rivers.${shape}`),
		...TERRAIN_FITS.map((fit) => `realm.look.fits.${fit}`),
		...REALM_PROBLEMS.map((reason) => `realm.problems.${reason}`),
		...WILDERNESS_MODES.map((mode) => `realm.wilderness.modes.${mode}`),
		...["rolls", "dice"].flatMap((group) => WILDERNESS_ROLLS.map((key) => `realm.wilderness.table.${group}.${key}`)),
		...WILDERNESS_BRINGS.map((key) => `realm.wilderness.table.brings.${key}`),
		...WILDERNESS_ROW_MODES.map((key) => `realm.wilderness.table.when.${key}`),
		...WILDERNESS_ROW_MODES.filter((key) => key !== "any").map((key) => `realm.wilderness.table.only.${key}`),
		...["nowhere", "clear", "doubled", "beyond"].map((key) => `realm.wilderness.table.notes.${key}`),
		...["mainAlone", "mainElse"].map((key) => `realm.wilderness.table.${key}`),
		...WILDERNESS_RESULTS.map((result) => `realm.wilderness.results.${result}`),
		...["none", ...FEATURE_KINDS].map((kind) => `realm.panel.kinds.${kind}`),
		...BARRIER_STATES.map((state) => `realm.panel.barrier.${state}`),
		...DIRECTIONS.map((direction) => `realm.directions.${direction}`),
		...DRAWING_RULES.map((group) => `realmDrawing.groups.${group.key}`),
		...DRAWING_RULES.flatMap((group) => group.sections.flatMap(({ key, lines = [] }) => [
			"text",
			...lines.flatMap((line) => [`lines.${line}.label`, `lines.${line}.text`])
		].map((part) => `realmDrawing.sections.${key}.${part}`))),
		...["intro", "credit", "bookCredit", "inspectHint", "more"].map((key) => `realmDrawing.${key}`),
		...["terrain", "barriers", "river", "rivers", "riverNone", "holdings", "seat", "seatNone", "seatMany", "myths", "landmark"].map((key) => `realmDrawing.tally.${key}`),
		...["fold", "unfold", "page", "hardship"].map((key) => `travelRules.${key}`),
		"rulebook.openPage",
		...TRAVEL_SIDES.flatMap((side) => [`travelRules.titles.${side}`, `travelRules.credits.${side}`]),
		...TRAVEL_GROUPS.map((group) => `travelRules.groups.${group}`),
		...TRAVELS_VIEWS.map((key) => `travels.views.${key}`),
		...["all", ...TRAVELS_FILTERS].map((key) => `travels.filters.${key}`),
		...TRAVELS_SORTS.map((key) => `travels.sort.${key}`),
		...TRAVELS_GROUPS.map((key) => `travels.group.${key}`),
		...["holdings", "myths", "landmarks", "other", "otherHint", "ofNote", "ofNoteHint", "heardOf", "heardOfHint", "wilderness"].map((key) => `travels.sections.${key}`),
		"travels.more.all", "travels.more.fewer",
		...["all", ...JOURNEY_KINDS].map((key) => `travels.journey.kinds.${key}`),
		...["lead", "to", "fresh", "freshAll", "each"].map((key) => `travels.journey.run.${key}`),
		...["reached", "reachedOne", "told", "met", "metOne", "noted", "notedOne"].map((key) => `travels.journey.tally.${key}`),
		"travels.journey.earlier",
		...LEGEND_KINDS.map((kind) => `travels.chart.key.${kind}`),
		...["arrivedFirst", "arrived", "told", "toldGM", "met", "noted"].map((key) => `travels.journey.${key}`),
		// Built with a GM twin by forReader in actions/travels.js.
		"travels.detail.empty", "travels.detail.emptyGM",
		...FALLEN_PATHS.map((path) => `fallen.paths.${path}`),
		...partsOf("warband.origins", [...WARBAND_ORIGINS], ["label", "hint", "text"]),
		...partsOf("warband.upkeep.strains", [...UPKEEP_STRAINS], ["label", "text"]),
		...partsOf("explore.folklore.sources", [...FOLK_SOURCES], ["label", "hint"]),
		...partsOf("explore.search.aims", [...SEARCH_AIMS], ["label", "hint"]),
		...TRAVEL_RULES.flatMap(({ sections }) => sections.flatMap(({ key, intro, lines = [], rows = [], note, roll, act }) => [
			"text",
			...(intro ? [] : ["heading"]),
			...lines.flatMap((line) => [`lines.${line}.label`, `lines.${line}.text`]),
			...rows.map((row) => `rows.${row}`),
			...(note ? ["note"] : []),
			...(roll ? ["roll"] : []),
			...(act ? ["act"] : [])
		].map((part) => `travelRules.sections.${key}.${part}`))),
		...TIMELINE_SOURCES.map((source) => `timeline.sources.${source}`),
		...Object.keys(KIND_GROUPS).map((group) => `timeline.kinds.${group}`),
		...TRACK_KINDS.map((kind) => `timeline.threads.${kind}`)
	].map((key) => `bastionland.${key}`);

	const typeKeys = [
		...Object.keys(systemManifest.documentTypes.Actor).map((type) => `TYPES.Actor.${type}`),
		...Object.keys(systemManifest.documentTypes.Item).map((type) => `TYPES.Item.${type}`),
		...Object.keys(systemManifest.documentTypes.JournalEntryPage).map((type) => `TYPES.JournalEntryPage.${type}`),
		...PROPERTY_TYPES.map((type) => `TYPES.Item.${type}`)
	];

	it.each([...new Set([...templateKeys, ...scriptKeys, ...builtKeys, ...typeKeys])])("%s exists", (key) => {
		expect(typeof lookup(key)).toBe("string");
	});
});

describe("text that keeps its line breaks", () => {
	// Foundry v13 compiles templates without preventIndent, so a partial called on a line
	// of its own has that line's indent put before every line it prints, inside a note
	// typed with line breaks as well, and inside a textarea's value. Each such partial is called with {{~> }} instead.
	const KEEPS_BREAKS = ["bastionland-travels-journey__note", "bastionland-travels-hex__note", "bastionland-card__prose", "<textarea"];
	const main = readFileSync(join(root, "mythic-bastionland.js"), "utf8");
	const registered = new Map([...main.matchAll(/"(bastionland\.[\w-]+)": templatePath\("([^"]+)"\)/g)]
		.map(([, name, path]) => [join(root, "templates", path), name]));
	const sources = new Map(templates.map((file) => [file, readFileSync(file, "utf8")]));
	// Every partial by the name it's called by: a registered one by its own, and a file's inline ones by file#name.
	const partials = new Map();
	for (const [file, source] of sources) {
		if (registered.has(file)) partials.set(registered.get(file), { file, source });
		for (const [, name, body] of source.matchAll(/\{\{#\*inline\s+"([^"]+)"\s*\}\}([\s\S]*?)\{\{\/inline\}\}/g)) partials.set(`${file}#${name}`, { file, source: body });
	}
	/** What a call names, in the file it's made in: a quoted name is registered, a bare one is that file's inline partial. */
	const resolve = (file, [, quoted, bare]) => quoted ?? `${file}#${bare}`;
	const CALL = /\{\{~?>\s*(?:"([^"]+)"|([\w-]+))/g;
	const keeps = new Set();
	for (let grew = true; grew;) {
		grew = false;
		for (const [name, { file, source }] of partials) {
			if (keeps.has(name)) continue;
			if (KEEPS_BREAKS.some((style) => source.includes(style)) || [...source.matchAll(CALL)].some((call) => keeps.has(resolve(file, call)))) {
				keeps.add(name);
				grew = true;
			}
		}
	}

	it("finds the partials that print it", () => {
		expect(keeps).toContain("bastionland.travels-list");
		expect(keeps).toContain("bastionland.hex-gm");
		expect(keeps).toContain("bastionland.travels-hex-detail");
	});

	it("follows a file's inline partials", () => {
		const list = join(root, "templates", "apps", "parts", "travels-list.hbs");
		expect(partials.has(`${list}#travels-section`)).toBe(true);
		expect(resolve(list, [..."{{> travels-section rows=ofNote}}".matchAll(CALL)][0])).toBe(`${list}#travels-section`);
	});

	it.each(templates.map((file) => [relative(root, file), file]))("%s calls none of them on a line of its own", (_name, file) => {
		const standalone = sources.get(file).split(/\r?\n/)
			.map((line) => /^\s*\{\{>\s*(?:"([^"]+)"|([\w-]+))[^}]*\}\}\s*$/.exec(line))
			.filter((call) => call && keeps.has(resolve(file, call)))
			.map(([line]) => line.trim());
		expect(standalone).toEqual([]);
	});
});
