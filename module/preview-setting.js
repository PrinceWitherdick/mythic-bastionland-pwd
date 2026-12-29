import { SYSTEM_ID } from "./system-id.js";

/**
 * Register the hidden world setting that shows something not finished yet. It's
 * in no settings window, since it isn't for a Referee to come across, and
 * turning it reloads everybody's page, as what it shows is set up while the
 * world loads. Called during init.
 * @param {string} key
 */
export const registerPreviewSetting = (key) => game.settings.register(SYSTEM_ID, key, {
	scope: "world",
	config: false,
	type: Boolean,
	default: false,
	onChange: () => foundry.utils.debouncedReload()
});
