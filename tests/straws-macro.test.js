import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STRAWS_MACRO_STEP, ensureStrawsHotbar, seedStrawsMacro } from "../module/actions/straws-macro.js";
import { macroIconPath } from "../module/rules/macro-icons.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { fileFor } from "./repo-files.js";

const IMAGE = macroIconPath("draw-straws");
const COMMAND = "game.system.api.drawStraws();";

/** A world as the Draw Straws macro sees it. */
function installWorld({ isGM = true, macro = null, hotbar = {} } = {}) {
	const create = vi.fn();
	const assign = vi.fn();
	const setFlag = vi.fn();
	globalThis.game = {
		user: { isGM, hotbar, assignHotbarMacro: assign, setFlag, getFlag: () => false },
		macros: { find: (test) => [macro].filter(Boolean).find(test) },
		i18n: { localize: (key) => key }
	};
	globalThis.CONFIG = { Macro: { documentClass: { create } } };
	return { create, assign, setFlag };
}

const worldMacro = () => ({
	id: "straws", command: COMMAND, img: IMAGE, canExecute: true, update: vi.fn(),
	getFlag: (scope, key) => scope === SYSTEM_ID && (key === "givenImg" ? IMAGE : key === "drawStrawsMacro")
});

afterEach(() => {
	for (const key of ["game", "CONFIG"]) delete globalThis[key];
});

describe("the Draw Straws macro", () => {
	it("is made once for a world, left to the Referee", async () => {
		const { create } = installWorld();
		await seedStrawsMacro();
		expect(create).toHaveBeenCalledOnce();
		const [data] = create.mock.calls[0];
		expect(data).toMatchObject({
			name: "bastionland.straws.title",
			type: "script",
			img: IMAGE,
			command: COMMAND,
			flags: { [SYSTEM_ID]: { drawStrawsMacro: true, givenImg: IMAGE } }
		});
		// No ownership of its own, so players can't run it.
		expect(data).not.toHaveProperty("ownership");
		expect(STRAWS_MACRO_STEP).toBe("drawStrawsMacro");
	});

	it("takes the first empty slot on a GM's hotbar", async () => {
		const macro = worldMacro();
		const { assign, setFlag } = installWorld({ macro, hotbar: { 1: "toolkit", 2: "rulebook" } });
		await ensureStrawsHotbar();
		expect(assign).toHaveBeenCalledWith(macro, 3);
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, "drawStrawsHotbar", true);
	});

	it("gives a player no slot for it", async () => {
		const { assign, setFlag } = installWorld({ isGM: false, macro: worldMacro() });
		await ensureStrawsHotbar();
		expect(assign).not.toHaveBeenCalled();
		expect(setFlag).not.toHaveBeenCalled();
	});

	it("has a spare in the macros compendium that does the same", () => {
		const spare = JSON.parse(readFileSync(fileFor("packs/src/macros/draw-straws.json"), "utf8"));
		expect(spare).toMatchObject({ command: COMMAND, img: IMAGE, flags: { [SYSTEM_ID]: { drawStrawsMacro: true } } });
		// Left to GMs, as the world's own is.
		expect(spare.ownership).toEqual({ default: 0 });
	});
});
