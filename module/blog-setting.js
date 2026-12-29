/**
 * The world settings behind the optional rules from the blog of Chris
 * McDowall, who made Mythic Bastionland. None of them is the book's, so each
 * is a switch of its own, off until the Referee turns it on. Each is listed in
 * the Settings tab's blog group too (rules/settings-tab.js).
 */
import { renderOpenWindows } from "./apps/ui.js";
import { read } from "./client-settings.js";
import { RELEASED_BLOG_RULES } from "./rules/settings-tab.js";
import { SYSTEM_ID } from "./system-id.js";

/**
 * The blog's rules are still being tried, so they're kept out of sight until
 * they're ready: only a world where this hidden setting is on has them. A
 * Referee turns it on from the browser's console, and everybody's page reloads:
 *
 *   game.settings.set("mythic-bastionland-pwd", "blogRulesPreview", true)
 *
 * With it off, a rule's own setting isn't registered. So it's in no settings
 * window and reads as off, while what the world had chosen stays stored for
 * when it's on again. Those already released (RELEASED_BLOG_RULES) never wait.
 */
export const BLOG_PREVIEW_SETTING = "blogRulesPreview";

/** @returns {boolean} Whether this world has the blog's rules that aren't released yet. */
export const blogRulesShown = () => read(BLOG_PREVIEW_SETTING, false) === true;

/** Called during init, before any rule's own setting is registered. In no settings window, since it isn't for a Referee to come across. */
export function registerBlogPreview() {
	game.settings.register(SYSTEM_ID, BLOG_PREVIEW_SETTING, {
		scope: "world",
		config: false,
		type: Boolean,
		default: false,
		// The rules' settings are registered as the world loads.
		onChange: () => foundry.utils.debouncedReload()
	});
}

/**
 * @param {string} key The rule's setting.
 * @returns {boolean} Whether the rule is in use.
 */
export const blogRuleOn = (key) => read(key, false) === true;

/**
 * @param {string} key The rule's setting.
 * @param {Actor|null|undefined} actor
 * @param {string} flag What the rule keeps on them.
 * @returns {unknown} The flag, or null while the rule isn't in use, when nobody is what it made them.
 */
export const ruleFlag = (key, actor, flag) => (blogRuleOn(key) ? actor?.flags?.[SYSTEM_ID]?.[flag] ?? null : null);

/** How long to wait for another rule to be switched before drawing windows again: the Settings tab can switch every one at once. */
const REDRAW_MS = 50;

/** The classes of the windows waiting to be drawn again. */
const stale = new Set();

/** Draw again, once, every open window the rules just switched show in. */
function redrawSoon(classNames) {
	if (!stale.size) {
		setTimeout(() => {
			const now = [...stale];
			stale.clear();
			renderOpenWindows(...now);
		}, REDRAW_MS);
	}
	for (const name of classNames) stale.add(name);
}

/**
 * Register a rule's setting, unless it's one still kept out of sight. Called during init.
 * @param {string} key
 * @param {string} words Where its `name` and `hint` are, below `bastionland.`.
 * @param {object} [options]
 * @param {readonly string[]} [options.windows] The classes of the windows it shows in, drawn again as it's switched.
 * @param {(on: boolean) => void} [options.onChange] Anything else to do then.
 */
export function registerBlogRule(key, words, { windows = [], onChange } = {}) {
	if (!RELEASED_BLOG_RULES.includes(key) && !blogRulesShown()) return;
	game.settings.register(SYSTEM_ID, key, {
		name: `bastionland.${words}.name`,
		hint: `bastionland.${words}.hint`,
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		onChange: (on) => {
			if (windows.length) redrawSoon(windows);
			onChange?.(on);
		}
	});
}
