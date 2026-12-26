import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * The long tables from the author's blog at the table: who rolls a d66 as a
 * Season or an Age turns, how a death of old age is told, what a new Squire's
 * d6 and d12 put on them, and where the Referee finds each.
 */

let on;
let company;
let dice;

vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (on.includes(key) ? true : fallback) }));
vi.mock("../../module/actions/calendar.js", () => ({ calendarLabel: () => "now", getCalendar: () => ({}) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company) }));

// The buttons themselves have their own test; here only which entry was asked for them.
vi.mock("../../module/actions/between-events.js", () => ({ betweenButtons: (actor, table, d66) => [`${actor.name} ${table} ${d66}`], registerBetweenEvents: vi.fn() }));

const { postCard, registerCardButtons } = await import("../../module/chat/cards.js");
const { chooseCompany } = await import("../../module/actions/time.js");
const { betweenEvents, howTheyDied, registerBlogTables, rollHowTheyDied, rollSquireDetail, sparedBySquire } = await import("../../module/actions/blog-tables.js");
const { refereeButtons, refereeExtras, registerRefereeExtras, runRefereeExtra } = await import("../../module/actions/referee-extras.js");

beforeEach(() => {
	on = ["betweenEvents", "howTheyDied", "squireDetails"];
	company = [];
	dice = [];
	globalThis.game = { user: { isGM: true }, settings: { register: vi.fn() } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = dice.shift() ?? 3;
		}

		async evaluate() {
			return this;
		}
	};
	for (const mock of [postCard, chooseCompany, registerCardButtons]) vi.mocked(mock).mockClear();
	registerBlogTables();
});

afterEach(() => {
	for (const key of ["game", "Roll"]) delete globalThis[key];
});

describe("what befell each Knight between the Seasons or the Ages", () => {
	it("rolls a d66 for each of those ticked, and tells them on one card", async () => {
		company = [{ actor: { name: "Isolde" } }, { actor: { name: "Corvin" } }];
		dice = [4, 2, 6, 6];
		const entries = await betweenEvents("betweenSeasons");
		expect(entries).toEqual([
			{ name: "Isolde", lines: ['blogTables.d66 {"d66":42,"text":"blogTables.betweenSeasons.entries.42"}'], acts: ["Isolde betweenSeasons 42"] },
			{ name: "Corvin", lines: ['blogTables.d66 {"d66":66,"text":"blogTables.betweenSeasons.entries.66"}'], acts: ["Corvin betweenSeasons 66"] }
		]);
		const [, template, context, options] = vi.mocked(postCard).mock.calls[0];
		expect([template, context.title, options.rolls.length]).toEqual(["report", "blogTables.betweenSeasons.name", 4]);
		expect(context.hint).toContain("blogTables.credit");
		// An Age's turn reads its own table.
		dice = [1, 1];
		company = [{ actor: { name: "Isolde" } }];
		await expect(betweenEvents("betweenAges")).resolves.toEqual([{ name: "Isolde", lines: ['blogTables.d66 {"d66":11,"text":"blogTables.betweenAges.entries.11"}'], acts: ["Isolde betweenAges 11"] }]);
	});

	it("rolls nothing with nobody ticked, for a player, or while the tables aren't in use", async () => {
		company = null;
		await expect(betweenEvents("betweenSeasons")).resolves.toBeNull();
		company = [{ actor: { name: "Isolde" } }];
		game.user.isGM = false;
		await expect(betweenEvents("betweenSeasons")).resolves.toBeNull();
		game.user.isGM = true;
		on = [];
		await expect(betweenEvents("betweenSeasons")).resolves.toBeNull();
		expect(postCard).not.toHaveBeenCalled();
	});
});

describe("how somebody died of old age", () => {
	it("is a line for the turn's report, only where the world has the table", async () => {
		dice = [2, 5];
		const death = await howTheyDied();
		expect(death.line).toBe('blogTables.howTheyDied.line {"d66":25,"text":"blogTables.howTheyDied.entries.25"}');
		expect(death.rolls).toHaveLength(2);
		on = [];
		await expect(howTheyDied()).resolves.toBeNull();
	});

	it("is rolled for the Referee alone as one of their rolls", async () => {
		dice = [5, 3];
		await expect(rollHowTheyDied()).resolves.toEqual({ d66: 53 });
		const [, template, context, options] = vi.mocked(postCard).mock.calls[0];
		expect([template, context.d6, context.result, options.mode]).toEqual(["referee-roll", 53, "blogTables.howTheyDied.entries.53.", "gm"]);
	});
});

describe("something more about a new Squire", () => {
	const virtues = { vig: 7, cla: 9, spi: 14 };

	it("is written as an Ability, with what it has them carry", async () => {
		dice = [1, 7];
		const more = await rollSquireDetail(virtues);
		expect(more.line).toEqual({ label: 'blogTables.squire.rolled {"d6":1,"d12":7}', value: "blogTables.squire.sets.1.entries.7", text: true });
		expect(more.items.map(({ type, name }) => [type, name])).toEqual([["ability", "blogTables.squire.sets.1.title"], ["weapon", "blogTables.squire.items.1-7"]]);
		expect(more.items[1].system).toEqual({ damage: "2d8", slow: true, ranged: true, equipped: true });
		expect([more.virtues, more.ponyItems, more.flags]).toEqual([virtues, [], {}]);
	});

	it("raises a Virtue to its mark and never lowers one, gives a Feat, or has their pony trample", async () => {
		dice = [5, 2];
		expect((await rollSquireDetail(virtues)).virtues).toEqual({ vig: 12, cla: 9, spi: 14 });
		dice = [5, 4];
		expect((await rollSquireDetail(virtues)).virtues).toEqual(virtues);
		dice = [5, 7];
		expect((await rollSquireDetail(virtues)).flags).toEqual({ [SYSTEM_ID]: { squireFeat: "deny" } });
		dice = [4, 6];
		expect((await rollSquireDetail(virtues)).ponyItems).toEqual([{ type: "weapon", name: "blogTables.squire.trample", system: { damage: "d6", trample: true, equipped: true } }]);
	});

	it("has a beast or kin follow them, kin rolled as a Squire but with no weapon", async () => {
		dice = [4, 1];
		const hound = await rollSquireDetail(virtues);
		expect(hound.followers[0]).toMatchObject({ type: "npc", name: "blogTables.squire.beasts.hound.name", system: { virtues: { vig: { value: 5, max: 5 }, cla: { value: 7, max: 7 }, spi: { value: 6, max: 6 } }, guard: { value: 4, max: 4 } } });
		expect(hound.followers[0].items.map(({ name, system }) => [name, system.damage])).toEqual([["blogTables.squire.beasts.hound.attack", "d6"]]);
		dice = [4, 3, 6, 8, 11];
		const parent = await rollSquireDetail(virtues);
		expect(parent.followers[0].system).toMatchObject({ virtues: { vig: { max: 6 }, cla: { max: 8 }, spi: { max: 11 } }, guard: { max: 1 } });
		expect([parent.followers[0].items, parent.rolls.length, parent.followerLines[0].value]).toEqual([[], 5, parent.followers[0].name]);
	});

	it("marks the hardship their home hardened them to, and the Scar still to roll", async () => {
		dice = [3, 10];
		const { flags } = await rollSquireDetail(virtues);
		expect(flags).toEqual({ [SYSTEM_ID]: { squireSpares: "winter" } });
		expect(sparedBySquire({ flags })).toBe("winter");
		dice = [5, 12];
		expect((await rollSquireDetail(virtues)).scarDie).toBe(12);
		on = [];
		expect(sparedBySquire({ flags })).toBeNull();
	});

	it("is rolled only where the world has the table", async () => {
		on = [];
		await expect(rollSquireDetail(virtues)).resolves.toBeNull();
	});
});

describe("where the Referee finds them", () => {
	it("lists each among the Referee's rolls while its setting is on", () => {
		expect(refereeExtras().map(({ key }) => key)).toEqual(["betweenSeasons", "betweenAges", "howTheyDied"]);
		on = ["howTheyDied"];
		expect(refereeExtras().map(({ key }) => key)).toEqual(["howTheyDied"]);
		on = [];
		expect(refereeExtras()).toEqual([]);
	});

	it("gives a turn's card the button for its own table, and runs it from there", async () => {
		expect(refereeButtons(["betweenAges"])).toEqual([{ key: "betweenAges", icon: expect.any(String), label: "blogTables.betweenAges.name", hint: "blogTables.betweenAges.detail" }]);
		registerRefereeExtras();
		const { selector, gmOnly, handler } = vi.mocked(registerCardButtons).mock.calls[0][0];
		expect([selector, gmOnly]).toEqual(["[data-referee-action]", true]);
		company = [{ actor: { name: "Isolde" } }];
		await handler({ dataset: { refereeAction: "betweenAges" } });
		expect(vi.mocked(postCard).mock.calls[0][2].title).toBe("blogTables.betweenAges.name");
		// A card posted while the rule was on does nothing once it's off.
		on = [];
		expect(refereeButtons(["betweenAges"])).toEqual([]);
		await expect(runRefereeExtra("betweenAges")).resolves.toBeNull();
	});
});
