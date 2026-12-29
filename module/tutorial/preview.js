import { read } from "../client-settings.js";
import { registerPreviewSetting } from "../preview-setting.js";

/**
 * The Tutorial isn't finished, so it's kept out of sight until it is: no macro,
 * no button on the Welcome, no card in a new world's chat, and no window. Only
 * a world where this hidden setting is on has it. A Referee turns it on from
 * the browser's console, and everybody's page reloads:
 *
 *   game.settings.set("mythic-bastionland-pwd", "tutorialPreview", true)
 *
 * What the practice ground made in such a world is still passed by as practice
 * with the setting off, so isPractice (rules/tutorial.js) never asks this.
 */
export const TUTORIAL_PREVIEW_SETTING = "tutorialPreview";

/** @returns {boolean} Whether this world has the unfinished Tutorial. */
export const tutorialOn = () => read(TUTORIAL_PREVIEW_SETTING, false) === true;

/** Called during init. */
export const registerTutorialPreview = () => registerPreviewSetting(TUTORIAL_PREVIEW_SETTING);
