/**
 * The world setting that brings in the six Landmarks from Chris McDowall's blog
 * post More Landmarks: rolled into new Realms and offered in the Referee's
 * pickers while it's on. Landmarks already placed stay either way. Off by
 * default, as they aren't the book's.
 */
import { renderOpenWindows } from "../apps/ui.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { offeredLandmarkTypes } from "../rules/realm.js";

export const BLOG_LANDMARKS_SETTING = "blogLandmarks";

/** @returns {boolean} Whether the blog's Landmarks are rolled and offered. */
export const blogLandmarksOn = () => blogRuleOn(BLOG_LANDMARKS_SETTING);

/** @returns {string[]} The kinds of Landmark the Referee's pickers offer now. */
export const offeredLandmarks = () => offeredLandmarkTypes(blogLandmarksOn());

/** The windows whose pickers offer Landmarks, redrawn when the setting changes. */
const LANDMARK_PICKERS = Object.freeze(["bastionland-realm-panel-window", "bastionland-realm-drawing", "bastionland-hex-editor-window"]);

/** Register the setting. Called during init. */
export function registerBlogLandmarks() {
	registerBlogRule(BLOG_LANDMARKS_SETTING, "blogLandmarks.setting", () => {
		renderOpenWindows(...LANDMARK_PICKERS);
		globalThis.canvas?.realm?.redrawTool?.();
	});
}
