import { hotbarMacro } from "./hotbar-macro.js";
import { macroIconPath } from "../rules/macro-icons.js";

/**
 * A Draw Straws macro on each GM's hotbar, starting a draw among the Company's
 * Knights. Only the Referee starts one, so players are given neither the macro
 * nor a slot for it.
 */

/** The world setup step that gives a world the macro. */
export const STRAWS_MACRO_STEP = "drawStrawsMacro";

const { seed: seedStrawsMacro, ensure: ensureStrawsHotbar } = hotbarMacro({
	macroFlag: "drawStrawsMacro",
	hotbarFlag: "drawStrawsHotbar",
	nameKey: "straws.title",
	img: macroIconPath("draw-straws"),
	command: "game.system.api.drawStraws();"
});

export { seedStrawsMacro, ensureStrawsHotbar };
