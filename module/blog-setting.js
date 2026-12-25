/**
 * The world settings behind the optional rules from the blog of Chris
 * McDowall, who made Mythic Bastionland. None of them is the book's, so each
 * is a switch of its own, off until the Referee turns it on. Each is listed in
 * the Settings tab's blog group too (rules/settings-tab.js).
 */
import { read } from "./client-settings.js";
import { SYSTEM_ID } from "./system-id.js";

/**
 * @param {string} key The rule's setting.
 * @returns {boolean} Whether the rule is in use.
 */
export const blogRuleOn = (key) => read(key, false) === true;

/**
 * Register a rule's setting. Called during init.
 * @param {string} key
 * @param {string} words Where its `name` and `hint` are, below `bastionland.`.
 * @param {(on: boolean) => void} [onChange]
 */
export function registerBlogRule(key, words, onChange) {
	game.settings.register(SYSTEM_ID, key, {
		name: `bastionland.${words}.name`,
		hint: `bastionland.${words}.hint`,
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		...(onChange ? { onChange } : {})
	});
}
