import {
	TUTORIAL_HOOK, forgetBook, lessonLastOpen, lessonMeans, markSteps, offerLessonUndo, progress, restartLesson, setLessonOpen, showStep
} from "../actions/tutorial.js";
import { t } from "../chat/cards.js";
import { ART_INDEX_HOOK } from "../book-art/art-index.js";
import { SEATS, currentStep, isLessonDone, lessonById, lessonLacks, lessonToOpen, lessonsFor, stepsDone } from "../rules/tutorial.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { askForGround, askForKit, hasGround, isBlankKnight, practiceActor, putAwayGround, readyKnight, setOutGround } from "../tutorial/ground.js";
import { tutorialOn } from "../tutorial/preview.js";
import { confirmDialog, singletonOpener } from "./ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The Tutorial: lessons down a rail, and the one being played beside it as
 * numbered steps. Each step says what to do with the real sheet, map or
 * Toolkit, and ticks itself when it's done (module/actions/tutorial.js). The
 * window stays small and out of the way: the playing happens elsewhere.
 */

/** The lesson of the players' the others send a learner to, to make their practice Knight. */
const MAKE_KNIGHT = "makeKnight";

/** What each thing a lesson can lack offers to put it right, by who is asking. */
const REMEDIES = Object.freeze({
	ground: (isGM) => [isGM ? "setOut" : "askGround"],
	kit: () => ["fetchKit"],
	field: () => ["setOutField"],
	knight: (_isGM, means) => (means.kit ? [...(means.book ? ["makeKnight"] : []), "readyKnight"] : ["fetchKit"]),
	book: (_isGM, means) => (means.kit ? ["readyKnight"] : []),
	referee: () => []
});

/** The remedies' buttons: their icon, and the words under `tutorial.remedies`. */
const REMEDY_ICONS = Object.freeze({
	setOut: "fa-flag",
	askGround: "fa-hand",
	fetchKit: "fa-chess-knight",
	makeKnight: "fa-chess-knight",
	readyKnight: "fa-wand-magic-sparkles",
	setOutField: "fa-flag"
});

/** How long the window waits for more news before it draws again. */
const REDRAW_MS = 50;

export class Tutorial extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		id: "bastionland-tutorial",
		classes: [SYSTEM_ID, "bastionland", "bastionland-tutorial-window", "bastionland-guide-dialog"],
		position: { width: 660, height: 600 },
		window: { title: "bastionland.tutorial.title", icon: "fa-solid fa-graduation-cap", resizable: true },
		actions: {
			lesson: Tutorial.#onLesson,
			showMe: Tutorial.#onShowMe,
			carryOn: Tutorial.#onCarryOn,
			skip: Tutorial.#onCarryOn,
			restart: Tutorial.#onRestart,
			next: Tutorial.#onLesson,
			remedy: Tutorial.#onRemedy,
			blankKnight: Tutorial.#onBlankKnight,
			putAway: Tutorial.#onPutAway
		}
	};

	static PARTS = {
		tutorial: { template: templatePath("apps/tutorial.hbs"), scrollable: [".bastionland-guide__rail", ".bastionland-guide__main"] }
	};

	/** The lesson a press of the rail asked for, until the window has drawn it. @type {string|null} */
	#turnTo = null;

	/** What redraws the window: progress, the ground, and the book being read. @type {[string, number][]} */
	#hooks = [];

	/** Whether something a button started is still under way, which holds the buttons still. */
	#busy = false;

	/** @returns {import("../rules/tutorial.js").Lesson[]} The lessons this user may play. */
	get #lessons() {
		return lessonsFor(game.user);
	}

	/**
	 * @returns {import("../rules/tutorial.js").Lesson|null} The lesson being read: the one just asked for, else the
	 *   one last open, which is kept with the user's progress, else the first they haven't finished.
	 */
	get #lesson() {
		return lessonToOpen(this.#lessons, progress(), this.#turnTo ?? lessonLastOpen());
	}

	/** @returns {import("../rules/tutorial.js").Step|null} The lesson's step still to do. */
	get #step() {
		const lesson = this.#lesson;
		return lesson ? currentStep(lesson, progress()) : null;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const lessons = this.#lessons;
		const made = progress();
		const lesson = this.#lesson;
		const means = await lessonMeans();
		this.#turnTo = null;
		// Its steps tick from here on, and it's the lesson the window opens at next time.
		setLessonOpen(lesson?.id ?? null);
		const putAway = game.user.isGM && hasGround();
		return Object.assign(context, {
			groups: SEATS
				.map((seat) => ({
					label: t(`tutorial.seats.${seat}`),
					lessons: lessons.filter((each) => each.seat === seat).map((each) => ({
						id: each.id,
						icon: each.icon,
						title: t(`tutorial.lessons.${each.id}.title`),
						active: each.id === lesson?.id,
						done: isLessonDone(each, made)
					}))
				}))
				.filter((group) => group.lessons.length),
			lesson: lesson ? this.#lessonContext(lesson, made, means) : null,
			busy: this.#busy,
			// Only a Referee can put the ground away, and only once it is out.
			putAway,
			// With neither button to offer, the window has no foot.
			foot: putAway || stepsDone(made, lesson?.id).length > 0
		});
	}

	/**
	 * @param {import("../rules/tutorial.js").Lesson} lesson
	 * @param {object} made This user's progress.
	 * @param {Awaited<ReturnType<typeof lessonMeans>>} means
	 * @returns {object} The lesson as the template draws it.
	 */
	#lessonContext(lesson, made, means) {
		const done = stepsDone(made, lesson.id);
		const current = currentStep(lesson, made);
		const lacks = current ? lessonLacks(lesson, means) : null;
		const index = this.#lessons.indexOf(lesson);
		const next = this.#lessons.slice(index + 1).find((each) => !isLessonDone(each, made)) ?? null;
		const words = (step, part) => t(`tutorial.lessons.${lesson.id}.steps.${step.id}.${part}`);
		return {
			id: lesson.id,
			title: t(`tutorial.lessons.${lesson.id}.title`),
			aim: t(`tutorial.lessons.${lesson.id}.aim`),
			pages: lesson.pages.length ? t("tutorial.pages", { pages: lesson.pages.map((page) => `p${page}`).join(", ") }) : null,
			lacks: lacks && {
				text: t(`tutorial.lacks.${lacks}.${game.user.isGM ? "referee" : "player"}`),
				remedies: REMEDIES[lacks](game.user.isGM, means).map((key) => ({ key, icon: REMEDY_ICONS[key], label: t(`tutorial.remedies.${key}`) }))
			},
			// Making a Knight wants an empty page: one made already can be had blank again.
			madeAlready: lesson.id === MAKE_KNIGHT && !lacks && means.knight && !done.includes("apply"),
			steps: lesson.steps.map((step, at) => ({
				id: step.id,
				number: at + 1,
				title: words(step, "title"),
				text: words(step, "text"),
				done: done.includes(step.id),
				current: step === current,
				canShow: Boolean(step.show),
				reading: !step.done
			})),
			begun: done.length > 0,
			finished: !current,
			next: next && { id: next.id, title: t(`tutorial.lessons.${next.id}.title`) }
		};
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Setting the ground out or putting it away tells of each document in turn, so they're drawn as one.
		const redraw = foundry.utils.debounce(() => this.rendered && this.render(), REDRAW_MS);
		// The book brought in, its Knights are there to choose from.
		const reread = () => {
			forgetBook();
			redraw();
		};
		this.#hooks = [[TUTORIAL_HOOK, Hooks.on(TUTORIAL_HOOK, redraw)], [ART_INDEX_HOOK, Hooks.on(ART_INDEX_HOOK, reread)]];
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
		this.#hooks = [];
		// Shut, no lesson is open, so nothing played ticks a step.
		setLessonOpen(null);
	}

	/**
	 * Do something a button asked for, holding the buttons still meanwhile.
	 * @param {() => Promise<unknown>} work
	 */
	async #doing(work) {
		if (this.#busy) return;
		this.#busy = true;
		await this.render();
		try {
			await work();
		} catch (error) {
			console.error(`${SYSTEM_ID} | The Tutorial couldn't do that`, error);
		} finally {
			this.#busy = false;
		}
		if (this.rendered) await this.render();
	}

	/**
	 * @this {Tutorial}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onLesson(_event, target) {
		if (!lessonById(target.dataset.lesson)) return;
		this.#turnTo = target.dataset.lesson;
		this.render();
	}

	/** @this {Tutorial} */
	static async #onShowMe() {
		const step = this.#step;
		if (step) await showStep(step);
	}

	/**
	 * A step read, or one skipped: either way it's done with.
	 * @this {Tutorial}
	 */
	static async #onCarryOn() {
		const step = this.#step;
		if (step) await markSteps(this.#lesson.id, [step.id]);
	}

	/** @this {Tutorial} */
	static async #onRestart() {
		const lesson = this.#lesson;
		if (lesson) await this.#doing(() => restartLesson(lesson.id));
	}

	/**
	 * Put right what the lesson lacks.
	 * @this {Tutorial}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onRemedy(_event, target) {
		const remedy = target.dataset.remedy;
		if (remedy === "makeKnight") {
			this.#turnTo = MAKE_KNIGHT;
			return this.render();
		}
		return this.#doing(async () => {
			if (remedy === "setOut") await setOutGround();
			else if (remedy === "askGround") await askForGround();
			// The field is stood with the rest of a Referee's kit, where a ground set out before it had one lacks it.
			else if (remedy === "fetchKit" || remedy === "setOutField") await askForKit("kit");
			else if (remedy === "readyKnight") await readyKnight(practiceActor("knight"));
		});
	}

	/**
	 * A blank practice Knight again, to make from the first.
	 * @this {Tutorial}
	 */
	static async #onBlankKnight() {
		const knight = practiceActor("knight");
		if (knight && !isBlankKnight(knight)) {
			const sure = await confirmDialog({
				title: t("tutorial.blankKnight.title"),
				icon: "fa-solid fa-chess-knight",
				message: t("tutorial.blankKnight.confirm", { name: foundry.utils.escapeHTML(knight.name) })
			});
			if (!sure) return;
		}
		await this.#doing(async () => {
			if (await askForKit("blank")) await restartLesson(MAKE_KNIGHT);
		});
	}

	/** @this {Tutorial} */
	static async #onPutAway() {
		if (!(await confirmPutAway())) return;
		await this.#doing(async () => {
			await offerLessonUndo();
			await putAwayGround();
		});
	}
}

/** @returns {Promise<boolean>} Whether the Referee is sure the practice ground is to be deleted. */
const confirmPutAway = () => confirmDialog({
	title: t("tutorial.ground.putAwayTitle"),
	icon: "fa-solid fa-flag",
	message: t("tutorial.ground.putAwayConfirm")
});

/** Offer a Referee the one thing still to do with a practice ground left out in a world without the Tutorial. */
async function offerPutAway() {
	if (await confirmPutAway()) await putAwayGround();
}

const openOnce = singletonOpener(Tutorial);

/**
 * Open the Tutorial, or bring it forward. Every way in comes through here, so a
 * macro or card left from when the world had the Tutorial says that it hasn't now,
 * and offers its Referee to put away a practice ground left out since.
 * @returns {Tutorial|null}
 */
export function openTutorial() {
	if (tutorialOn()) return openOnce();
	ui.notifications.info(t("tutorial.notReady"));
	if (game.user.isGM && hasGround()) offerPutAway();
	return null;
}
