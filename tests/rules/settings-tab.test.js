import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BLOG_POSTS } from "../../module/rules/blog-posts.js";
import { RELEASED_BLOG_RULES, SETTING_GROUPS, drawnGroups, foldsAfter, formatRange, groupKeys, groupOpen, groupsFor, offersMenu, offersSetting, pickSummary, settingRow, settingValue, wholeGroupKeys } from "../../module/rules/settings-tab.js";
import { WEATHER_PARTS } from "../../module/rules/weather.js";

describe("the Settings page's groups", () => {
	it("shows a player their own settings, and the Referee's to GMs alone", () => {
		expect(groupsFor(false).map((group) => group.id)).toEqual(["reading", "windows"]);
		expect(groupsFor(true).map((group) => group.id)).toEqual(["reading", "windows", "referee", "weather", "blog"]);
	});

	it("keeps what the Referee allows of Knights and their Squires side by side", () => {
		const { keys } = SETTING_GROUPS.find((group) => group.id === "referee");
		expect(keys.slice(keys.indexOf("duplicateKnights"), keys.indexOf("duplicateKnights") + 2)).toEqual(["duplicateKnights", "squiresAnyCompany"]);
		expect(offersSetting("squiresAnyCompany", true)).toBe(true);
		expect(offersSetting("squiresAnyCompany", false)).toBe(false);
	});

	it("offers each setting once", () => {
		const keys = SETTING_GROUPS.flatMap(groupKeys);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it("gathers the parts of the weather into one drop-down, each still offered to GMs alone", () => {
		const weather = SETTING_GROUPS.find((group) => group.id === "weather");
		expect(weather.keys).toEqual(["weatherButton", "weatherOnMap"]);
		expect(weather.picks.map((pick) => pick.id)).toEqual(["weatherParts"]);
		expect(weather.picks[0].keys).toEqual(WEATHER_PARTS.map((part) => part.setting));
		expect(offersSetting("weatherFxHail", true)).toBe(true);
		expect(offersSetting("weatherFxHail", false)).toBe(false);
	});

	it("lets a player change only what they are shown", () => {
		expect(offersSetting("textSize", false)).toBe(true);
		expect(offersSetting("colourScheme", false)).toBe(true);
		expect(offersSetting("restoreOpenSheets", false)).toBe(true);
		expect(offersSetting("phaseBannerShown", false)).toBe(true);
		expect(offersSetting("travelRulesShown", false)).toBe(true);
		expect(offersSetting("hexReadoutShown", false)).toBe(true);
		expect(offersSetting("visitedMarksShown", false)).toBe(true);
		expect(offersSetting("rulebookForPlayers", false)).toBe(false);
		expect(offersSetting("rulebookForPlayers", true)).toBe(true);
		expect(offersSetting("weatherButton", false)).toBe(false);
		expect(offersSetting("weatherButton", true)).toBe(true);
		expect(offersSetting("hexCoordinates", false)).toBe(false);
		expect(offersSetting("hexCoordinates", true)).toBe(true);
		// Settings the page doesn't offer can't be written from it, even by a GM.
		expect(offersSetting("calendar", true)).toBe(false);
		expect(offersMenu("welcome", false)).toBe(false);
		expect(offersMenu("welcome", true)).toBe(true);
		expect(offersMenu("realmAppearance", true)).toBe(true);
	});
});

describe("which groups are open", () => {
	const group = (id) => SETTING_GROUPS.find((each) => each.id === id);

	it("starts with Reading open and the rest shut", () => {
		expect(SETTING_GROUPS.filter((each) => groupOpen(each, {})).map((each) => each.id)).toEqual(["reading"]);
		expect(SETTING_GROUPS.filter((each) => groupOpen(each, null)).map((each) => each.id)).toEqual(["reading"]);
	});

	it("draws each as its reader left it", () => {
		const kept = { reading: false, blog: true };
		expect(SETTING_GROUPS.filter((each) => groupOpen(each, kept)).map((each) => each.id)).toEqual(["blog"]);
		// Anything kept that is no yes or no counts for nothing.
		expect(groupOpen(group("reading"), { reading: "no" })).toBe(true);
		expect(groupOpen(group("windows"), { windows: 1 })).toBe(false);
	});

	it("keeps a group folded or opened by hand, beside what was kept before", () => {
		expect(foldsAfter("reading", false, {})).toEqual({ reading: false });
		expect(foldsAfter("blog", true, { reading: false })).toEqual({ reading: false, blog: true });
		// Opened again, Reading is kept open rather than forgotten, so a later change of how it starts moves nobody's.
		expect(foldsAfter("reading", true, { reading: false })).toEqual({ reading: true });
	});

	it("keeps nothing where a group already stands so, or is none of the page's", () => {
		expect(foldsAfter("reading", true, {})).toBeNull();
		expect(foldsAfter("windows", false, undefined)).toBeNull();
		expect(foldsAfter("blog", true, { blog: true })).toBeNull();
		expect(foldsAfter("weatherParts", true, {})).toBeNull();
		expect(foldsAfter(undefined, true, {})).toBeNull();
	});

	it("drops a group the page no longer has", () => {
		expect(foldsAfter("windows", true, { gone: true, reading: false })).toEqual({ reading: false, windows: true });
	});
});

describe("formatRange", () => {
	it("shows as many decimals as the step", () => {
		expect(formatRange(1, 0.05)).toBe("1.00");
		expect(formatRange("1.25", 0.05)).toBe("1.25");
		expect(formatRange(1.5, 0.1)).toBe("1.5");
		expect(formatRange(3, 1)).toBe("3");
	});
});

describe("pickSummary", () => {
	it("reads all, some or none of a drop-down's boxes as ticked", () => {
		expect(pickSummary(7, 7)).toEqual({ key: "bastionland.settingsTab.pick.all", data: { count: 7, total: 7 } });
		expect(pickSummary(5, 7)).toEqual({ key: "bastionland.settingsTab.pick.some", data: { count: 5, total: 7 } });
		expect(pickSummary(0, 7)).toEqual({ key: "bastionland.settingsTab.pick.none", data: { count: 0, total: 7 } });
	});
});

describe("settingRow", () => {
	it("is nothing for a setting that isn't registered", () => {
		expect(settingRow("gone", undefined, true)).toBeNull();
	});

	it("makes a drop-down of a setting with choices, the current one picked", () => {
		const row = settingRow("contrast", { name: "n", hint: "h", choices: { normal: "a", high: "b" } }, "high");
		expect(row).toMatchObject({ key: "contrast", label: "n", hint: "h", isChoice: true });
		expect(row.choices).toEqual([{ value: "normal", label: "a", selected: false }, { value: "high", label: "b", selected: true }]);
	});

	it("matches a numbered choice to its string key", () => {
		const row = settingRow("n", { choices: { 1: "one", 2: "two" } }, 2);
		expect(row.choices.find((choice) => choice.selected)?.value).toBe("2");
	});

	it("makes a slider of a setting with a range, showing its value", () => {
		const range = { min: 0.9, max: 1.4, step: 0.05 };
		expect(settingRow("textSize", { range, default: 1 }, 1.2)).toMatchObject({ isRange: true, ...range, value: 1.2, display: "1.20" });
		// An unreadable value shows the default rather than nothing.
		expect(settingRow("textSize", { range, default: 1 }, "x")).toMatchObject({ value: 1, display: "1.00" });
	});

	it("makes a tick box of anything else", () => {
		expect(settingRow("noItalics", { name: "n" }, true)).toMatchObject({ isCheck: true, checked: true, hint: "" });
		expect(settingRow("noItalics", { name: "n" }, undefined)).toMatchObject({ isCheck: true, checked: false });
	});
});

describe("settingValue", () => {
	it("stores a tick box as true or false", () => {
		expect(settingValue({ type: Boolean }, 1)).toBe(true);
		expect(settingValue({ type: Boolean }, false)).toBe(false);
	});

	it("stores a slider as a number within its range", () => {
		const config = { type: Number, range: { min: 0.9, max: 1.4, step: 0.05 } };
		expect(settingValue(config, "1.25")).toBe(1.25);
		expect(settingValue(config, "9")).toBe(1.4);
		expect(settingValue(config, "0")).toBe(0.9);
		expect(settingValue(config, "much")).toBeUndefined();
	});

	it("takes only a choice the setting offers", () => {
		const config = { type: String, choices: { normal: "a", high: "b" } };
		expect(settingValue(config, "high")).toBe("high");
		expect(settingValue(config, "toString")).toBeUndefined();
		expect(settingValue(config, "loud")).toBeUndefined();
	});
});

describe("the rules from the author's blog", () => {
	const blog = SETTING_GROUPS.find((group) => group.id === "blog");

	it("are the Referee's alone, one by one or all together", () => {
		expect(offersSetting("blogLandmarks", true)).toBe(true);
		expect(offersSetting("blogLandmarks", false)).toBe(false);
		expect(wholeGroupKeys("blog", true)).toEqual(blog.keys);
		expect(wholeGroupKeys("blog", false)).toEqual([]);
	});

	it("have no group while they're kept out of sight, the released ones being the Referee's", () => {
		const hidden = drawnGroups(true, false);
		expect(hidden.map((group) => group.id)).toEqual(["reading", "windows", "referee", "weather"]);
		const shown = new Set(hidden.flatMap(groupKeys));
		expect(blog.keys.filter((key) => shown.has(key))).toEqual([...RELEASED_BLOG_RULES]);
		expect(drawnGroups(true, true)).toEqual(groupsFor(true));
		expect(drawnGroups(false, false)).toEqual(groupsFor(false));
	});

	it("are the only group turned on or off as a whole", () => {
		for (const id of ["reading", "windows", "referee", "weather", "none"]) expect(wholeGroupKeys(id, true)).toEqual([]);
	});

	it("all sit in one group: as many as there are settings marked (Blog)", () => {
		const named = [];
		const walk = (value) => {
			if (typeof value?.name === "string" && value.name.endsWith("(Blog)")) named.push(value.name);
			for (const each of Object.values(value ?? {})) if (each && typeof each === "object") walk(each);
		};
		walk(JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8")));
		expect(named).toContain("One-session Realms (Blog)");
		expect(blog.keys).toHaveLength(named.length);
	});

	it("each link the post they follow, as the wiki does for the released ones and its held-back page for the rest", () => {
		expect(Object.keys(BLOG_POSTS).sort()).toEqual([...blog.keys].sort());
		const page = (file) => readFileSync(join(import.meta.dirname, "../..", file), "utf8");
		const wiki = page("wiki/World-Settings-Reference.md");
		const heldBack = page("docs/unreleased/The-Blog-Rules.md");
		for (const [key, posts] of Object.entries(BLOG_POSTS)) {
			for (const { title, url } of posts) expect(RELEASED_BLOG_RULES.includes(key) ? wiki : heldBack).toContain(`[${title}](${url})`);
		}
	});

	it("are named in no released page while they're kept out of sight", () => {
		const lang = JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8"));
		const root = join(import.meta.dirname, "../..");
		const pages = ["README.md", ...readdirSync(join(root, "wiki")).filter((file) => file.endsWith(".md")).map((file) => `wiki/${file}`)];
		const named = pages.flatMap((file) => readFileSync(join(root, file), "utf8").match(/[^*|.]*\(Blog\)/g) ?? []);
		expect(new Set(named)).toEqual(new Set([lang.bastionland.blogLandmarks.setting.name]));
	});

	it("are each described in a line or two, with the rest left to the post and the wiki", () => {
		const hints = [];
		const walk = (value) => {
			if (typeof value?.name === "string" && value.name.endsWith("(Blog)")) hints.push(value.hint);
			for (const each of Object.values(value ?? {})) if (each && typeof each === "object") walk(each);
		};
		walk(JSON.parse(readFileSync(join(import.meta.dirname, "../../languages/en.json"), "utf8")));
		for (const hint of hints) expect(hint.split(/\s+/).length, hint).toBeLessThanOrEqual(35);
	});
});
