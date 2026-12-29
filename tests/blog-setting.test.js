import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTING_GROUPS } from "../module/rules/settings-tab.js";
import { SYSTEM_ID } from "../module/system-id.js";

/** The settings behind the rules from the author's blog: what switching one draws again, and the flags that count only while its rule is in use. */

let on;

vi.mock("../module/apps/ui.js", () => ({ renderOpenWindows: vi.fn() }));
vi.mock("../module/client-settings.js", () => ({ read: (key, fallback) => (on.includes(key) ? true : fallback) }));

const { renderOpenWindows } = await import("../module/apps/ui.js");
const { BLOG_PREVIEW_SETTING, blogRulesShown, registerBlogPreview, registerBlogRule, ruleFlag } = await import("../module/blog-setting.js");

let registered;

beforeEach(() => {
	on = [];
	registered = {};
	vi.useFakeTimers();
	vi.mocked(renderOpenWindows).mockClear();
	globalThis.game = { settings: { register: (_scope, key, config) => { registered[key] = config; } } };
});

afterEach(() => {
	vi.useRealTimers();
	delete globalThis.game;
});

describe("the hidden setting the rules wait on", () => {
	it("is the world's, off until turned on, in no settings window, and reloads every page", () => {
		registerBlogPreview();
		expect(registered[BLOG_PREVIEW_SETTING]).toMatchObject({ scope: "world", config: false, default: false });
		expect(blogRulesShown()).toBe(false);
		on = [BLOG_PREVIEW_SETTING];
		expect(blogRulesShown()).toBe(true);
		const debouncedReload = vi.fn();
		vi.stubGlobal("foundry", { utils: { debouncedReload } });
		registered[BLOG_PREVIEW_SETTING].onChange(true);
		expect(debouncedReload).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});

	it("keeps every rule but the released ones from being registered until it's on", () => {
		const { keys } = SETTING_GROUPS.find(({ id }) => id === "blog");
		for (const key of keys) registerBlogRule(key, key);
		expect(Object.keys(registered)).toEqual(["blogLandmarks"]);
		on = [BLOG_PREVIEW_SETTING];
		for (const key of keys) registerBlogRule(key, key);
		expect(Object.keys(registered).sort()).toEqual([...keys].sort());
	});

	it("is turned on by the line its own file gives", () => {
		const source = readFileSync(join(import.meta.dirname, "../module/blog-setting.js"), "utf8");
		expect(source).toContain(`game.settings.set("${SYSTEM_ID}", "${BLOG_PREVIEW_SETTING}", true)`);
	});
});

describe("switching a rule", () => {
	beforeEach(() => {
		on = [BLOG_PREVIEW_SETTING];
	});

	it("draws the windows it shows in again, once for however many are switched together", () => {
		registerBlogRule("one", "one", { windows: ["sheet"] });
		registerBlogRule("two", "two", { windows: ["toolkit", "sheet"] });
		for (const key of ["one", "two"]) registered[key].onChange(true);
		expect(renderOpenWindows).not.toHaveBeenCalled();
		vi.runAllTimers();
		expect(vi.mocked(renderOpenWindows).mock.calls).toEqual([["sheet", "toolkit"]]);
		registered.one.onChange(false);
		vi.runAllTimers();
		expect(vi.mocked(renderOpenWindows).mock.calls[1]).toEqual(["sheet"]);
	});

	it("does at once whatever else the rule asks, and draws nothing where it shows in no window", () => {
		const onChange = vi.fn();
		registerBlogRule("three", "three", { onChange });
		registered.three.onChange(true);
		expect(onChange).toHaveBeenCalledWith(true);
		vi.runAllTimers();
		expect(renderOpenWindows).not.toHaveBeenCalled();
	});
});

describe("a rule's flag on somebody", () => {
	it("counts only while the rule is in use", () => {
		const actor = { flags: { [SYSTEM_ID]: { kept: "sea" } } };
		expect(ruleFlag("one", actor, "kept")).toBeNull();
		on = ["one"];
		expect(ruleFlag("one", actor, "kept")).toBe("sea");
		expect([ruleFlag("one", actor, "other"), ruleFlag("one", null, "kept")]).toEqual([null, null]);
	});
});
