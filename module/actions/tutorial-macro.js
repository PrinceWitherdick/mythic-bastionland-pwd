import { hotbarMacro } from "./hotbar-macro.js";
import { macroIconPath } from "../rules/macro-icons.js";
import { tutorialOn } from "../tutorial/preview.js";

/**
 * A Tutorial macro on everybody's hotbar, opening the lessons. It takes the
 * first empty slot, so nobody's bar is put in a new order for it. Only in a
 * world that has the Tutorial (tutorial/preview.js).
 */

/** The world setup step that gives a world the macro. */
export const TUTORIAL_MACRO_STEP = "tutorialMacro";

const { seed: seedTutorialMacro, ensure: ensureTutorialHotbar } = hotbarMacro({
	macroFlag: "tutorialMacro",
	hotbarFlag: "tutorialHotbar",
	nameKey: "tutorial.macro.name",
	img: macroIconPath("tutorial"),
	command: "game.system.api.openTutorial();",
	ownership: () => ({ default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }),
	everyone: true,
	wanted: tutorialOn
});

export { seedTutorialMacro, ensureTutorialHotbar };
