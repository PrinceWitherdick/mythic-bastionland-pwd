import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the Time page shows for the rules from the author's blog, each behind
 * its own world setting: which month the Season has reached, and the buttons
 * for Feast Pursuits, the Knightly Grind and Raider Mode.
 */

let months;
let events;
let on;

vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ age: 1, year: 1, season: "harvest", day: 1, phase: "morning" }), setCalendar: vi.fn() }));
vi.mock("../../module/apps/ui.js", () => ({ waitDialog: vi.fn() }));
vi.mock("../../module/actions/glory.js", () => ({ awardGlory: vi.fn() }));
vi.mock("../../module/actions/landmarks.js", () => ({ offCourseNow: () => null, rollTravellingBlind: vi.fn() }));
vi.mock("../../module/actions/off-course.js", () => ({ clearOffCourse: vi.fn() }));
vi.mock("../../module/actions/season-events.js", () => ({
	eventLabel: (key) => key,
	markSeasonEvent: vi.fn(),
	monthNamesOn: () => months,
	seasonEventsNow: () => ({ events, next: null }),
	stageLabel: () => ""
}));
vi.mock("../../module/actions/time.js", () => ({ advancePhase: vi.fn(), announcePhase: vi.fn(), journeyToDistantRealm: vi.fn(), turnAge: vi.fn(), turnSeason: vi.fn(), weeksPass: vi.fn() }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/apps/SessionEnd.js", () => ({ openSessionEnd: vi.fn() }));

const { TIME_ACTIONS, timeContext } = await import("../../module/apps/time-controls.js");
const { addRefereeRoll } = await import("../../module/actions/referee-extras.js");

/** Each rule's button, registered in another order than the page shows them in. */
const raiderTools = vi.fn(async () => "asked");
for (const [key, timePage] of [["feastPursuits", 3], ["raiderTools", 2], ["knightlyGrind", 1]]) {
	addRefereeRoll({ key, at: { timePage }, name: `${key}.name`, detail: `${key}.detail`, icon: `icon-${key}`, listed: false, shown: () => on.includes(key), run: key === "raiderTools" ? raiderTools : vi.fn() });
}

const event = (key, stage, passed) => ({ key, stage, passed, icon: "", next: false, collection: stage === "ends" });

beforeEach(() => {
	months = true;
	on = [];
	events = [event("feastOfTheStars", "begins", false), event("eldermass", "middle", false), event("tithe", "ends", false)];
	globalThis.game = { user: { isGM: true } };
});

afterEach(() => {
	delete globalThis.game;
});

describe("the month a Season has reached", () => {
	const month = () => timeContext().seasonEvents.month;

	it("is its first until an event has come to pass, then the one its last event fell in", () => {
		expect(month()).toBe('time.months.now {"month":"time.months.harvest.begins"}');
		events[0].passed = true;
		expect(month()).toBe('time.months.now {"month":"time.months.harvest.begins"}');
		events[1].passed = true;
		expect(month()).toBe('time.months.now {"month":"time.months.harvest.middle"}');
	});

	it("isn't said while the months aren't named, or to a player", () => {
		months = false;
		expect(timeContext().seasonEvents).not.toHaveProperty("month");
		months = true;
		expect(timeContext({ referee: false }).seasonEvents).toBeNull();
	});
});

describe("the Time page's buttons for the blog's rules", () => {
	it("are each shown only while their own setting is on", () => {
		expect(timeContext().seasonEvents.extras).toEqual([]);
		on = ["feastPursuits", "knightlyGrind"];
		expect(timeContext().seasonEvents.extras).toEqual([
			{ key: "knightlyGrind", icon: "icon-knightlyGrind", label: "knightlyGrind.name", hint: "knightlyGrind.detail" },
			{ key: "feastPursuits", icon: "icon-feastPursuits", label: "feastPursuits.name", hint: "feastPursuits.detail" }
		]);
	});

	it("each do what their own rule does, and nothing once it's off", async () => {
		const press = () => TIME_ACTIONS.refereeExtra({}, { dataset: { extra: "raiderTools" } });
		on = ["raiderTools"];
		await expect(press()).resolves.toBe("asked");
		on = [];
		await expect(press()).resolves.toBeNull();
		expect(raiderTools).toHaveBeenCalledOnce();
	});
});
