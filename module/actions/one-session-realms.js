/**
 * The world setting that offers Realms for a single session, from Chris
 * McDowall's blog post Mythic One-Shots, in the New Realm window
 * (rules/realm-setup.js). A Realm already made stays as it is either way. Off
 * by default, as they aren't the book's.
 */
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";

export const ONE_SESSION_REALMS_SETTING = "oneSessionRealms";

/** @returns {boolean} Whether New Realm offers the Realms for one session. */
export const oneSessionRealmsOn = () => blogRuleOn(ONE_SESSION_REALMS_SETTING);

/** Register the setting. Called during init. */
export const registerOneSessionRealms = () => registerBlogRule(ONE_SESSION_REALMS_SETTING, "oneSessionRealms.setting");
