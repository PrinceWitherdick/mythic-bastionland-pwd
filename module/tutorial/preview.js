import { read } from "../client-settings.js";
import { SYSTEM_ID } from "../system-id.js";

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

/** Called during init. In no settings window, since it isn't for a Referee to come across. */
export function registerTutorialPreview() {
	game.settings.register(SYSTEM_ID, TUTORIAL_PREVIEW_SETTING, {
		scope: "world",
		config: false,
		type: Boolean,
		default: false,
		// The macro is made, and play listened for, as the world loads.
		onChange: () => foundry.utils.debouncedReload()
	});
}
