import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { lessonById } from "../../module/rules/tutorial.js";

let made;
let means;
/** The lesson last open, as the user keeps it. */
let last;

vi.mock("../../module/actions/tutorial.js", () => ({
	TUTORIAL_HOOK: "tutorial",
	forgetBook: vi.fn(),
	lessonLastOpen: vi.fn(() => last),
	lessonMeans: vi.fn(async () => means),
	markSteps: vi.fn(async (lessonId, stepIds) => { made = { ...made, [lessonId]: [...(made[lessonId] ?? []), ...stepIds] }; }),
	offerLessonUndo: vi.fn(async () => false),
	progress: vi.fn(() => made),
	restartLesson: vi.fn(async (lessonId) => { const { [lessonId]: _gone, ...rest } = made; made = rest; }),
	setLessonOpen: vi.fn((id) => { if (id) last = id; }),
	showStep: vi.fn(async () => true)
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/book-art/art-index.js", () => ({ ART_INDEX_HOOK: "artIndex" }));
vi.mock("../../module/tutorial/ground.js", () => ({
	askForGround: vi.fn(async () => ({})),
	askForKit: vi.fn(async () => true),
	hasGround: vi.fn(() => true),
	isBlankKnight: vi.fn((actor) => Boolean(actor?.blank)),
	practiceActor: vi.fn(() => ({ name: "Ana's <Knight>", blank: false })),
	putAwayGround: vi.fn(async () => true),
	readyKnight: vi.fn(async () => true),
	setOutGround: vi.fn(async () => true)
}));
vi.mock("../../module/tutorial/preview.js", () => ({ tutorialOn: vi.fn(() => true) }));
vi.mock("../../module/apps/ui.js", () => ({
	confirmDialog: vi.fn(async () => true),
	singletonOpener: (AppClass) => () => {
		const app = new AppClass();
		app.render({ force: true });
		return app;
	}
}));

const play = await import("../../module/actions/tutorial.js");
const ground = await import("../../module/tutorial/ground.js");
const { confirmDialog } = await import("../../module/apps/ui.js");
const { tutorialOn } = await import("../../module/tutorial/preview.js");

let Tutorial;
let openTutorial;
let hooks;

/** Press one of the window's buttons. */
const press = (app, action, dataset = {}) => Tutorial.DEFAULT_OPTIONS.actions[action].call(app, {}, { dataset });

/** The window's context, as its template is given it. */
const context = (app) => app._prepareContext({});

beforeAll(async () => {
	globalThis.foundry = {
		applications: {
			api: {
				ApplicationV2: class {
					rendered = true;

					render = vi.fn(async () => this);

					async _prepareContext() {
						return {};
					}

					async _onFirstRender() {}

					_onClose() {}
				},
				HandlebarsApplicationMixin: (Base) => class extends Base {}
			}
		},
		utils: {
			// As Foundry's: the last call of a run, once the wait is over.
			debounce: (work, wait) => {
				let timer;
				return (...args) => {
					clearTimeout(timer);
					timer = setTimeout(() => work(...args), wait);
				};
			},
			escapeHTML: (text) => text.replaceAll("<", "&lt;").replaceAll(">", "&gt;")
		}
	};
	({ Tutorial, openTutorial } = await import("../../module/apps/Tutorial.js"));
});

beforeEach(() => {
	made = {};
	last = null;
	means = { ground: true, kit: true, knight: true, book: true, referee: true };
	hooks = {};
	globalThis.game = { user: { isGM: false } };
	globalThis.Hooks = { on: vi.fn((name, fn) => { hooks[name] = fn; return name; }), off: vi.fn() };
});

afterEach(() => {
	for (const key of ["game", "Hooks"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("the Tutorial window", () => {
	it("is a parchment window that can be resized, with the guide's rail", () => {
		const { classes, window, id } = Tutorial.DEFAULT_OPTIONS;
		expect(id).toBe("bastionland-tutorial");
		expect(window.resizable).toBe(true);
		expect(classes).toEqual(expect.arrayContaining(["bastionland", "bastionland-tutorial-window", "bastionland-guide-dialog"]));
	});

	it("shows a player their own lessons, and a Referee both seats'", async () => {
		const mine = await context(new Tutorial());
		expect(mine.groups.map((group) => group.label)).toEqual(["tutorial.seats.player"]);
		expect(mine.groups[0].lessons.map((lesson) => lesson.id)).toEqual(["makeKnight", "sheet", "combat", "travel"]);
		game.user.isGM = true;
		const both = await context(new Tutorial());
		expect(both.groups.map((group) => group.label)).toEqual(["tutorial.seats.player", "tutorial.seats.referee"]);
	});

	it("marks the lessons finished and the one open, and says which is open so its steps tick", async () => {
		made = { makeKnight: lessonById("makeKnight").steps.map((step) => step.id) };
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "sheet" });
		const shown = await context(app);
		expect(shown.lesson.id).toBe("sheet");
		expect(shown.groups[0].lessons.find((lesson) => lesson.id === "makeKnight").done).toBe(true);
		expect(shown.groups[0].lessons.find((lesson) => lesson.id === "sheet").active).toBe(true);
		expect(play.setLessonOpen).toHaveBeenLastCalledWith("sheet");
	});

	it("opens on the lesson last open, kept from an earlier session, over the first not finished", async () => {
		last = "travel";
		const app = new Tutorial();
		expect((await context(app)).lesson.id).toBe("travel");
		// A press of the rail outranks it, and becomes the one kept.
		await press(app, "lesson", { lesson: "combat" });
		expect((await context(app)).lesson.id).toBe("combat");
		expect(last).toBe("combat");
		// A window opened afresh, as after a reload, is there too.
		expect((await context(new Tutorial())).lesson.id).toBe("combat");
		// A lesson that isn't theirs to play, as the Referee's kept for somebody now a player, is passed over.
		last = "toolkit";
		expect((await context(new Tutorial())).lesson.id).toBe("makeKnight");
	});

	it("draws a lesson's steps: those done, the one being played, and whether it's only to be read", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "combat" });
		made = { combat: ["yard", "target", "attack"] };
		const { lesson, foot } = await context(app);
		expect(lesson.steps.filter((step) => step.done).map((step) => step.id)).toEqual(["yard", "target", "attack"]);
		const current = lesson.steps.find((step) => step.current);
		expect(current).toMatchObject({ id: "card", number: 4, reading: true, canShow: true });
		expect(lesson.steps.find((step) => step.id === "apply")).toMatchObject({ current: false, done: false, reading: false });
		expect(lesson.pages).toContain("p8, p10");
		expect(lesson.begun).toBe(true);
		// Begun, it can be started again, so the window has a foot.
		expect(foot).toBe(true);
	});

	it("has no foot with nothing to offer there, and offers Put Away only to a Referee with the ground out", async () => {
		const app = new Tutorial();
		expect(await context(app)).toMatchObject({ foot: false, putAway: false });
		game.user.isGM = true;
		expect(await context(app)).toMatchObject({ foot: true, putAway: true });
		ground.hasGround.mockReturnValue(false);
		expect(await context(app)).toMatchObject({ foot: false, putAway: false });
		ground.hasGround.mockReturnValue(true);
	});

	it("says what a lesson lacks, and offers each seat what puts it right", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "sheet" });
		means = { ground: false };
		expect((await context(app)).lesson.lacks).toEqual({ text: "tutorial.lacks.ground.player", remedies: [expect.objectContaining({ key: "askGround" })] });
		game.user.isGM = true;
		expect((await context(app)).lesson.lacks.remedies.map((remedy) => remedy.key)).toEqual(["setOut"]);
		expect((await context(app)).lesson.lacks.text).toBe("tutorial.lacks.ground.referee");

		// An empty page of a Knight: make them in the first lesson, where the book allows, or take one ready.
		means = { ground: true, kit: true, knight: false, book: true };
		expect((await context(app)).lesson.lacks.remedies.map((remedy) => remedy.key)).toEqual(["makeKnight", "readyKnight"]);
		means = { ground: true, kit: true, knight: false, book: false };
		expect((await context(app)).lesson.lacks.remedies.map((remedy) => remedy.key)).toEqual(["readyKnight"]);
		// No Knight at all, as for somebody who came after the ground was set out.
		means = { ground: true, kit: false, knight: false, book: true };
		expect((await context(app)).lesson.lacks.remedies.map((remedy) => remedy.key)).toEqual(["fetchKit"]);
	});

	it("lacks nothing once a lesson is finished, whatever has gone since", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "sheet" });
		made = { sheet: lessonById("sheet").steps.map((step) => step.id) };
		means = { ground: false };
		const { lesson } = await context(app);
		expect(lesson.lacks).toBeNull();
		expect(lesson.finished).toBe(true);
		// The next one down the rail still to play.
		expect(lesson.next).toMatchObject({ id: "combat" });
	});

	it("offers a blank Knight again where Making a Knight finds one already made", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "makeKnight" });
		expect((await context(app)).lesson.madeAlready).toBe(true);
		made = { makeKnight: ["apply"] };
		expect((await context(app)).lesson.madeAlready).toBe(false);
		made = {};
		means = { ...means, knight: false };
		expect((await context(app)).lesson.madeAlready).toBe(false);
	});
});

describe("the Tutorial's buttons", () => {
	it("shows the step being played, and carries on from one read or skipped", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "sheet" });
		await press(app, "showMe");
		expect(play.showStep).toHaveBeenCalledWith(lessonById("sheet").steps[0]);
		await press(app, "carryOn");
		expect(play.markSteps).toHaveBeenCalledWith("sheet", ["open"]);
		await press(app, "carryOn");
		expect(play.markSteps).toHaveBeenLastCalledWith("sheet", ["save"]);
	});

	it("turns to another lesson, and to none it doesn't know", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "travel" });
		expect((await context(app)).lesson.id).toBe("travel");
		await press(app, "lesson", { lesson: "nonsense" });
		expect((await context(app)).lesson.id).toBe("travel");
	});

	it("starts the open lesson again", async () => {
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "combat" });
		await press(app, "restart");
		expect(play.restartLesson).toHaveBeenCalledWith("combat");
	});

	it("offers the field to a ground set out without one", async () => {
		game.user.isGM = true;
		means = { ground: true, kit: true, knight: true, field: false, book: true, referee: true };
		const app = new Tutorial();
		await press(app, "lesson", { lesson: "warfare" });
		expect((await context(app)).lesson.lacks.remedies.map(({ key }) => key)).toEqual(["setOutField"]);
		await press(app, "remedy", { remedy: "setOutField" });
		expect(ground.askForKit).toHaveBeenCalledWith("kit");
	});

	it("puts right what a lesson lacks", async () => {
		const app = new Tutorial();
		await press(app, "remedy", { remedy: "setOut" });
		expect(ground.setOutGround).toHaveBeenCalled();
		await press(app, "remedy", { remedy: "askGround" });
		expect(ground.askForGround).toHaveBeenCalled();
		await press(app, "remedy", { remedy: "fetchKit" });
		expect(ground.askForKit).toHaveBeenCalledWith("kit");
		await press(app, "remedy", { remedy: "readyKnight" });
		expect(ground.readyKnight).toHaveBeenCalledWith(ground.practiceActor.mock.results.at(-1).value);
		await press(app, "remedy", { remedy: "makeKnight" });
		expect((await context(app)).lesson.id).toBe("makeKnight");
	});

	it("asks before a made Knight is deleted for a blank one, then plays the lesson from the first", async () => {
		const app = new Tutorial();
		confirmDialog.mockResolvedValueOnce(false);
		await press(app, "blankKnight");
		expect(ground.askForKit).not.toHaveBeenCalled();
		// The Knight's name is the learner's own words, so it's made safe to show.
		expect(confirmDialog.mock.calls[0][0].message).toContain("&lt;Knight&gt;");
		await press(app, "blankKnight");
		expect(ground.askForKit).toHaveBeenCalledWith("blank");
		expect(play.restartLesson).toHaveBeenCalledWith("makeKnight");
	});

	it("asks before the ground is put away, and offers back time a lesson moved first", async () => {
		const app = new Tutorial();
		confirmDialog.mockResolvedValueOnce(false);
		await press(app, "putAway");
		expect(ground.putAwayGround).not.toHaveBeenCalled();
		await press(app, "putAway");
		expect(play.offerLessonUndo.mock.invocationCallOrder[0]).toBeLessThan(ground.putAwayGround.mock.invocationCallOrder[0]);
	});

	it("goes on if something a button started fails", async () => {
		const app = new Tutorial();
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		ground.setOutGround.mockRejectedValueOnce(new Error("no"));
		await press(app, "remedy", { remedy: "setOut" });
		expect(logged).toHaveBeenCalled();
		expect((await context(app)).busy).toBe(false);
		logged.mockRestore();
	});
});

describe("the Tutorial open and shut", () => {
	it("doesn't open in a world without it, and says why", () => {
		tutorialOn.mockReturnValueOnce(false);
		const info = vi.fn();
		vi.stubGlobal("ui", { notifications: { info } });
		expect(openTutorial()).toBeNull();
		expect(info).toHaveBeenCalledWith("tutorial.notReady");
		// A practice ground left out is the Referee's to put away.
		expect(confirmDialog).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it("offers a Referee to put away a practice ground left out in a world without it, and asks first", async () => {
		vi.stubGlobal("ui", { notifications: { info: vi.fn() } });
		game.user.isGM = true;
		tutorialOn.mockReturnValue(false);
		try {
			confirmDialog.mockResolvedValueOnce(false);
			expect(openTutorial()).toBeNull();
			await new Promise((resolve) => { setTimeout(resolve); });
			expect(confirmDialog).toHaveBeenCalledTimes(1);
			expect(ground.putAwayGround).not.toHaveBeenCalled();
			openTutorial();
			await vi.waitFor(() => expect(ground.putAwayGround).toHaveBeenCalledTimes(1));
			// With no ground out there's nothing to ask.
			ground.hasGround.mockReturnValueOnce(false);
			openTutorial();
			expect(confirmDialog).toHaveBeenCalledTimes(2);
		} finally {
			tutorialOn.mockReturnValue(true);
			vi.unstubAllGlobals();
		}
	});

	it("redraws once for a run of news, of progress or the book brought in, and stops when shut", async () => {
		vi.useFakeTimers();
		const app = openTutorial();
		await app._onFirstRender({}, {});
		expect(Object.keys(hooks).sort()).toEqual(["artIndex", "tutorial"]);
		app.render.mockClear();
		hooks.tutorial();
		hooks.artIndex();
		expect(app.render).not.toHaveBeenCalled();
		vi.runAllTimers();
		expect(app.render).toHaveBeenCalledTimes(1);
		hooks.tutorial();
		vi.runAllTimers();
		expect(app.render).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
		expect(play.forgetBook).toHaveBeenCalledTimes(1);
		app._onClose({});
		expect(Hooks.off).toHaveBeenCalledTimes(2);
		// Shut, no lesson is open, so nothing played ticks a step.
		expect(play.setLessonOpen).toHaveBeenLastCalledWith(null);
	});
});
