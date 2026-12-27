import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { TUTORIAL_PREVIEW_SETTING, registerTutorialPreview, tutorialOn } from "../../module/tutorial/preview.js";
import { ensureTutorialHotbar } from "../../module/actions/tutorial-macro.js";

const root = join(import.meta.dirname, "..", "..");

/** The settings registered, and what each is set to. */
let configs;
let values;

beforeEach(() => {
	configs = {};
	values = {};
	vi.stubGlobal("game", {
		settings: {
			register: (_namespace, key, config) => { configs[key] = config; values[key] = config.default; },
			get: (_namespace, key) => values[key]
		}
	});
	registerTutorialPreview();
});

afterEach(() => vi.unstubAllGlobals());

describe("the Tutorial's hidden setting", () => {
	it("is the world's, off until turned on, and in no settings window", () => {
		expect(configs[TUTORIAL_PREVIEW_SETTING]).toMatchObject({ scope: "world", config: false, default: false });
		expect(tutorialOn()).toBe(false);
		values[TUTORIAL_PREVIEW_SETTING] = true;
		expect(tutorialOn()).toBe(true);
	});

	it("reloads every page as it's turned on or off", () => {
		const debouncedReload = vi.fn();
		vi.stubGlobal("foundry", { utils: { debouncedReload } });
		configs[TUTORIAL_PREVIEW_SETTING].onChange(true);
		expect(debouncedReload).toHaveBeenCalledOnce();
	});

	it("puts the macro on nobody's hotbar until it's on", async () => {
		const macro = { id: "m", canExecute: true, getFlag: (_scope, flag) => flag === "tutorialMacro" };
		game.macros = { find: (test) => [macro].find(test) };
		game.user = { isGM: false, hotbar: {}, getFlag: () => undefined, setFlag: vi.fn(), assignHotbarMacro: vi.fn() };
		await ensureTutorialHotbar();
		expect(game.user.assignHotbarMacro).not.toHaveBeenCalled();
		// Nor is anybody marked as given it, so it still comes once it's on.
		expect(game.user.setFlag).not.toHaveBeenCalled();
		values[TUTORIAL_PREVIEW_SETTING] = true;
		await ensureTutorialHotbar();
		expect(game.user.assignHotbarMacro).toHaveBeenCalledWith(macro, 1);
	});

	it("is waited on by the macro's setup step and by what listens for play", () => {
		const entry = readFileSync(join(root, "mythic-bastionland.js"), "utf8");
		expect(entry).toContain("run: () => (tutorialOn() ? seedTutorialMacro() : false)");
		expect(entry).toContain("if (tutorialOn()) listenForPlay();");
	});

	it("keeps the Tutorial out of the Welcome until it's on", () => {
		const hb = Handlebars.create();
		for (const name of ["localize", "checked", "disabled", "selected"]) hb.registerHelper(name, (key) => (name === "localize" ? key : ""));
		hb.registerHelper("helperMissing", () => "");
		const draw = hb.compile(readFileSync(join(root, "templates/apps/welcome.hbs"), "utf8"));
		expect(draw({ company: {}, tutorial: false }).toLowerCase()).not.toContain("tutorial");
		const on = draw({ company: {}, tutorial: true });
		expect(on).toContain('data-action="tutorial"');
		expect(on).toContain("bastionland.welcome.where.tutorial.text");
	});

	it(`is turned on by the line its own file gives, for ${SYSTEM_ID}`, () => {
		const source = readFileSync(join(root, "module/tutorial/preview.js"), "utf8");
		expect(source).toContain(`game.settings.set("${SYSTEM_ID}", "${TUTORIAL_PREVIEW_SETTING}", true)`);
	});
});
