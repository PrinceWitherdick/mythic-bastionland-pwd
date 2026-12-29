/**
 * The Settings page on the Knight sheet and the GM Toolkit, after the
 * Preferences tab on Stonetop's sheets.
 *
 * The page stores nothing of its own. Each control writes the setting that
 * Foundry's own settings window writes, so the two never disagree, and each
 * row's label, hint, choices and range are read from the setting's
 * registration rather than written out a second time. What is decided here is
 * which settings the page offers, in what order, and to whom.
 *
 * The keys are quoted in full, not built, so a search for a setting's key
 * finds every place that reads it.
 */

/** The page's id, on the rail and in the sheet's tab group. */
export const SETTINGS_TAB = "settings";

/** The hidden setting that keeps which groups a person has open, in their browser. */
export const SETTINGS_FOLDS = "settingsFolds";

/**
 * The groups, in the order the page draws them.
 *
 * `gmOnly` groups are drawn for GMs alone, and their settings are refused to
 * anyone else. `picks` gather tick boxes that belong together into one
 * drop-down of tick boxes under the group's rows, so a long run of them
 * doesn't fill the page. `menus` are registered settings windows, offered as
 * buttons under the rest. A `note` is a line under the heading, and
 * `notesTable` marks one that says the group is for the whole table, so its
 * rows needn't each say it. A group marked `all` holds tick boxes only, and can
 * be turned on or off as a whole.
 *
 * Each group folds under its heading. One marked `open` is drawn open until
 * its reader folds it, and the rest shut until opened; see groupOpen.
 */
export const SETTING_GROUPS = Object.freeze([
	{
		id: "reading",
		title: "bastionland.settingsTab.groups.reading",
		// Text size first: it's the one most often looked for.
		keys: ["textSize", "colourScheme", "contrast", "typeface", "noItalics", "reduceMotion", "keywordTips"],
		// What most come to the page for, and the one group everybody has.
		open: true
	},
	{
		id: "windows",
		title: "bastionland.settingsTab.groups.windows",
		keys: ["artPreviews", "restoreOpenSheets", "phaseBannerShown", "pauseRules", "travelRulesShown", "hexReadoutShown", "visitedMarksShown", "combatRing", "showTours"],
		menus: ["visitedMarks"]
	},
	{
		id: "referee",
		title: "bastionland.settingsTab.groups.referee",
		keys: ["soloPlay", "duplicateKnights", "squiresAnyCompany", "hexLorePrompt", "hexLoreFirstArrival", "hexJournals", "siteJournals", "hexCoordinates", "direWeather", "rulebookForPlayers", "attackFx", "showTimeline"],
		menus: ["wildernessTables", "realmAppearance", "welcome"],
		gmOnly: true
	},
	{
		id: "weather",
		title: "bastionland.settingsTab.groups.weather",
		// FXMaster's weather: the banner's button, the whole of it, then each part in one drop-down.
		keys: ["weatherButton", "weatherOnMap"],
		picks: [{
			id: "weatherParts",
			label: "bastionland.settingsTab.picks.weatherParts.name",
			hint: "bastionland.settingsTab.picks.weatherParts.hint",
			keys: ["weatherFxClouds", "weatherFxFog", "weatherFxRain", "weatherFxHail", "weatherFxSnow", "weatherFxSnowstorm", "weatherFxStormTint"]
		}],
		gmOnly: true
	},
	{
		// The rules from the author's blog, none of them the book's: every "(Blog)" setting, and no other.
		// Last on the page, after everything that is the book's or the system's own.
		id: "blog",
		title: "bastionland.settingsTab.groups.blog",
		note: "bastionland.settingsTab.blogNote",
		notesTable: true,
		keys: ["oneSessionRealms", "blogLandmarks", "mythicRivers", "holdingThreads", "feastPursuits", "monthNames", "betweenEvents", "howTheyDied", "seerbones", "squireDetails", "strangeKnights", "raiderMode", "sceptres", "knightlyGrind", "rookieKnights", "noGambitStacking", "naturalWeaponsResist", "uncertainInitiative"],
		all: true,
		gmOnly: true
	}
]);

/**
 * The blog's rules a release already has. The rest wait on the hidden setting
 * in module/blog-setting.js.
 */
export const RELEASED_BLOG_RULES = Object.freeze(["blogLandmarks"]);

/**
 * @param {boolean} isGM
 * @returns {typeof SETTING_GROUPS[number][]} The groups this person is offered.
 */
export const groupsFor = (isGM) => SETTING_GROUPS.filter((group) => isGM || !group.gmOnly);

/**
 * The groups as the page draws them. While the blog's rules are kept out of
 * sight they have no group, and those already released are the Referee's, last
 * among their rows.
 * @param {boolean} isGM
 * @param {boolean} blogRules Whether the world has the rules that aren't released yet.
 * @returns {typeof SETTING_GROUPS[number][]}
 */
export const drawnGroups = (isGM, blogRules) => (blogRules ? groupsFor(isGM) : groupsFor(isGM)
	.filter((group) => group.id !== "blog")
	.map((group) => (group.id === "referee" ? { ...group, keys: [...group.keys, ...RELEASED_BLOG_RULES] } : group)));

/**
 * Whether a group is drawn open: as its reader left it, or as the group starts
 * for one who has never folded or opened it.
 * @param {{id: string, open?: boolean}} group
 * @param {Record<string, boolean>|null|undefined} kept What's kept under SETTINGS_FOLDS, by group id.
 * @returns {boolean}
 */
export const groupOpen = (group, kept) => (typeof kept?.[group.id] === "boolean" ? kept[group.id] : Boolean(group.open));

/**
 * What to keep once a group is folded or opened by hand, or null where that
 * is how it already stands, or it is no group of the page's.
 * @param {string} id
 * @param {boolean} open
 * @param {Record<string, boolean>|null|undefined} kept
 * @returns {Record<string, boolean>|null}
 */
export function foldsAfter(id, open, kept) {
	const group = SETTING_GROUPS.find((each) => each.id === id);
	if (!group || groupOpen(group, kept) === Boolean(open)) return null;
	// Only the page's own groups are carried on, so one since removed is dropped.
	const known = Object.fromEntries(SETTING_GROUPS.filter((each) => typeof kept?.[each.id] === "boolean").map((each) => [each.id, kept[each.id]]));
	return { ...known, [id]: Boolean(open) };
}

/**
 * @param {typeof SETTING_GROUPS[number]} group
 * @returns {string[]} Every setting the group offers, its rows' and its drop-downs'.
 */
export const groupKeys = (group) => [...group.keys, ...(group.picks ?? []).flatMap((pick) => pick.keys)];

/**
 * @param {string} id
 * @param {boolean} isGM
 * @returns {string[]} The settings this person may turn on or off together, none for a group that isn't changed as a whole.
 */
export const wholeGroupKeys = (id, isGM) => {
	const group = groupsFor(isGM).find((each) => each.id === id && each.all);
	return group ? groupKeys(group) : [];
};

/**
 * @param {string} key
 * @param {boolean} isGM
 * @returns {boolean} Whether this person may change the setting from the page.
 *   Controls say which setting they write in a data attribute, so without this
 *   any element that grew one could write any setting, the world's included.
 */
export const offersSetting = (key, isGM) => groupsFor(isGM).some((group) => groupKeys(group).includes(key));

/**
 * @param {string} id
 * @param {boolean} isGM
 * @returns {boolean} Whether this person may open the settings window from the page.
 */
export const offersMenu = (id, isGM) => groupsFor(isGM).some((group) => group.menus?.includes(id));

/**
 * A slider's value as its readout shows it, with as many decimals as its step,
 * so the number doesn't jump a character wider as the handle moves.
 * @param {number|string} value
 * @param {number} [step]
 * @returns {string}
 */
export function formatRange(value, step = 1) {
	const decimals = String(step).split(".")[1]?.length ?? 0;
	return Number(value).toFixed(decimals);
}

/**
 * What a drop-down of tick boxes reads while it's shut: how many are ticked.
 * @param {number} ticked
 * @param {number} total
 * @returns {{key: string, data: {count: number, total: number}}} A string to localize with its data.
 */
export function pickSummary(ticked, total) {
	const data = { count: ticked, total };
	if (ticked >= total) return { key: "bastionland.settingsTab.pick.all", data };
	if (ticked <= 0) return { key: "bastionland.settingsTab.pick.none", data };
	return { key: "bastionland.settingsTab.pick.some", data };
}

/**
 * One setting as the page draws it, or null when it isn't registered.
 *
 * The control follows the registration the way Foundry's settings window
 * does: choices make a drop-down, a range makes a slider, and anything else is
 * a tick box. Labels are left as the registration's keys for the template to
 * localize.
 * @param {string} key
 * @param {{name?: string, hint?: string, choices?: object, range?: {min: number, max: number, step: number}, default?: unknown}|undefined} config
 * @param {unknown} value The setting's current value.
 * @returns {object|null}
 */
export function settingRow(key, config, value) {
	if (!config) return null;
	const row = { key, label: config.name ?? key, hint: config.hint ?? "" };
	if (config.choices) {
		return {
			...row,
			isChoice: true,
			// Choice keys are strings whatever the setting's type, so both sides are compared as strings.
			choices: Object.entries(config.choices).map(([choice, label]) => ({ value: choice, label, selected: String(value) === choice }))
		};
	}
	if (config.range) {
		const { min, max, step } = config.range;
		const number = Number(value);
		const current = Number.isFinite(number) ? number : Number(config.default) || 0;
		return { ...row, isRange: true, min, max, step, value: current, display: formatRange(current, step) };
	}
	return { ...row, isCheck: true, checked: Boolean(value) };
}

/**
 * A control's value as its setting stores it. Controls hand back strings, and
 * a setting stores what it's given, so a Number setting written from a slider
 * would otherwise come back as text.
 * @param {{type?: Function, choices?: object, range?: {min: number, max: number}}} config
 * @param {unknown} raw A tick box's `checked`, or any other control's `value`.
 * @returns {unknown} Undefined for a value the setting can't take.
 */
export function settingValue(config, raw) {
	if (config.type === Boolean) return Boolean(raw);
	if (config.type === Number) {
		const number = Number(raw);
		if (!Number.isFinite(number)) return undefined;
		return config.range ? Math.min(config.range.max, Math.max(config.range.min, number)) : number;
	}
	const text = String(raw);
	if (config.choices && !Object.hasOwn(config.choices, text)) return undefined;
	return text;
}
