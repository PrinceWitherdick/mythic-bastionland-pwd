import { getCalendar } from "../actions/calendar.js";
import { crisisRoll, worldDomains } from "../actions/dominion.js";
import { awardGlory } from "../actions/glory.js";
import { threadsUnderWay } from "../actions/holding-threads.js";
import { isRealmScene } from "../actions/realm.js";
import { rollRefereeTable } from "../actions/referee-rolls.js";
import { endTheSession, getSessionEnd } from "../actions/session-end.js";
import { THREADS_CHANGED_HOOK, leaveOpen, openThreads } from "../actions/threads.js";
import { t } from "../chat/cards.js";
import { GLORY_BUTTONS } from "../rules/glory.js";
import { crisisRollsDue } from "../rules/season-log.js";
import { offeredStep, passageStep, TIME_STEPS, timeStep, turnsSeasonOrAge } from "../rules/session-end.js";
import { SITUATION_KIND, situationsOf } from "../rules/threads.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SESSION_END_ID } from "../window-ids.js";
import { timelineShown } from "./timeline-ui.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Ending a Session (Refereeing p16), as one window walking the book's
 * procedure: how much time passes (with the Passage of Time die for a group
 * that can't decide), what became of anything left unresolved, the Glory the
 * session was worth, any Crisis Roll still owed, what the players plan next,
 * and a line for the Season's notes. The rolls it makes are the Referee's own
 * (rules/referee-rolls.js), so they post the same cards they always did; the
 * window only puts them in the order the book does. Only GMs may open it.
 */
export class SessionEnd extends HandlebarsApplicationMixin(ApplicationV2) {
	static DEFAULT_OPTIONS = {
		// One window at a time, so ending the session twice at once isn't possible.
		id: SESSION_END_ID,
		classes: [SYSTEM_ID, "bastionland", "bastionland-dialog", "bastionland-session-end-window"],
		position: { width: 520, height: 720 },
		window: { title: "bastionland.sessionEnd.title", icon: "fa-solid fa-book-open", resizable: true },
		actions: {
			pickStep: SessionEnd.#onPickStep,
			rollPassage: SessionEnd.#onRollPassage,
			addSituation: SessionEnd.#onAddSituation,
			rollSituation: SessionEnd.#onRollSituation,
			dropSituation: SessionEnd.#onDropSituation,
			award: SessionEnd.#onAward,
			crisisRoll: SessionEnd.#onCrisisRoll,
			finish: SessionEnd.#onFinish
		}
	};

	static PARTS = {
		session: { template: templatePath("apps/session-end.hbs"), scrollable: [".bastionland-session-end__body"] }
	};

	/** How much time passes, one of TIME_STEPS, or null until it's settled. */
	#step = null;

	/** @type {{d6: number, result: string}|null} The Passage of Time roll made here, while there is one. */
	#passage = null;

	/** @type {"season"|"age"|null} A turn this session's roll puts at the end of the next one. */
	#promised = null;

	/**
	 * @type {Map<string, {d6: number, result: string}>} The Unresolved Situations roll made here for each situation
	 *   left open on the Toolkit (p17), by its id there.
	 */
	#rolls = new Map();

	/** @type {Set<string>} The situations left out of this session's rolls, by id; they stay on the Toolkit's list. */
	#leftOut = new Set();

	/** The hook that draws the window again once what's left open changes, while it's open. */
	#threadsHook = null;

	/** @type {{key: string, names: string}[]} The Glory awarded from this window, and to whom. */
	#glory = [];

	/** What the players plan for next session (p16), and the Referee's line for the Season's notes. */
	#plans = "";
	#recap = "";

	/** Whether the recap goes on the Timeline too, which everyone reads, as well as in the Season's notes. */
	#shareRecap = true;

	/** Whether the table's card tells what became of the situations, which are the Referee's own until they say. */
	#shareSituations = false;

	/** Why a step is offered before one is picked: "promised", or null. */
	#offered = null;

	/** Whether the offer has been made, so the window only makes it as it opens. */
	#considered = false;

	/**
	 * Offer the step last session's roll already calls for, once, before the
	 * Referee has touched the row. The book has the group discuss it, so nothing
	 * is offered when nothing points at a turn.
	 */
	#offer() {
		if (this.#considered) return;
		this.#considered = true;
		const { step, reason } = offeredStep({ promised: getSessionEnd().promised });
		this.#step = step;
		this.#offered = reason;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		this.#offer();

		return Object.assign(context, {
			notice: this.#offered ? t(`sessionEnd.notices.${this.#offered}`) : null,
			steps: TIME_STEPS.map(({ key }) => ({
				key,
				label: t(`sessionEnd.time.steps.${key}.label`),
				hint: t(`sessionEnd.time.steps.${key}.hint`),
				active: key === this.#step
			})),
			passage: this.#passage
				? t("sessionEnd.time.rolled", {
					d6: this.#passage.d6,
					result: t(`refereeRolls.tables.passage.results.${this.#passage.result}`)
				})
				: null,
			// Only a Season or an Age turning leaves a situation to change.
			turning: turnsSeasonOrAge(this.#step),
			situations: this.#listed().map((situation) => ({
				...situation,
				label: situation.name,
				text: situation.result ? t(`refereeRolls.tables.unresolved.results.${situation.result}`) : null
			})),
			shareSituations: this.#shareSituations,
			awards: GLORY_BUTTONS.map((key) => ({
				key,
				label: t(`glory.awards.${key}.label`),
				hint: t(`glory.awards.${key}.hint`),
				awarded: this.#glory.filter((award) => award.key === key).map((award) => award.names)
			})),
			crises: crisisRollsDue(worldDomains(), getCalendar()).map((domain) => ({ id: domain.id, name: domain.name })),
			// Holdings' Threads under way, where the world has them (actions/holding-threads.js): the Realm on the canvas, or else the first there is.
			courtThreads: threadsUnderWay([canvas?.scene, ...(game.scenes ?? [])].find((scene) => isRealmScene(scene)) ?? null)
				.map((thread) => ({ name: thread.name, said: t("sessionEnd.threads.line", thread) })),
			plans: this.#plans,
			recap: this.#recap,
			shareRecap: this.#shareRecap,
			// A world with the Timeline turned off has nowhere to write the recap.
			timeline: timelineShown(),
			ready: Boolean(timeStep(this.#step))
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		const root = this.element;
		// Kept as they're typed, so a roll or an award redrawing the window doesn't take the words away.
		root.querySelector("[name=plans]")?.addEventListener("input", (event) => { this.#plans = event.target.value; });
		root.querySelector("[name=recap]")?.addEventListener("input", (event) => { this.#recap = event.target.value; });
		root.querySelector("[name=shareRecap]")?.addEventListener("change", (event) => { this.#shareRecap = event.target.checked; });
		root.querySelector("[name=shareSituations]")?.addEventListener("change", (event) => { this.#shareSituations = event.target.checked; });
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// Settled, renamed or added on the Toolkit, or by another Referee, while the window stands open.
		this.#threadsHook ??= Hooks.on(THREADS_CHANGED_HOOK, () => this.rendered && this.render());
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		if (this.#threadsHook !== null) Hooks.off(THREADS_CHANGED_HOOK, this.#threadsHook);
		this.#threadsHook = null;
	}

	/**
	 * The situations the window lists: those left open on the Toolkit now, by the name kept there, less
	 * any left out here, each with the roll made for it here.
	 * @returns {{id: string, name: string, d6: number|null, result: string|null}[]}
	 */
	#listed() {
		return situationsOf(openThreads())
			.filter(({ id }) => !this.#leftOut.has(id))
			.map(({ id, name }) => ({ id, name, d6: null, result: null, ...this.#rolls.get(id) }));
	}

	/**
	 * @param {HTMLElement} node Anything inside a situation's row.
	 * @returns {object|undefined} That situation.
	 */
	#row(node) {
		const id = node.closest("[data-situation-id]")?.dataset.situationId;
		return this.#listed().find((situation) => situation.id === id);
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/** @this {SessionEnd} */
	static #onPickStep(_event, target) {
		const { step } = target.dataset;
		if (!timeStep(step)) return;
		// A step picked over the one a Passage of Time roll chose overrides that roll, so
		// the turn it promised for next session isn't owed any more.
		if (step !== this.#step) this.#promised = null;
		this.#step = step;
		// Once the Referee has chosen, the line saying what was offered has had its say.
		this.#offered = null;
		return this.render();
	}

	/**
	 * Roll Passage of Time (p17) for a group that can't decide, and let the die
	 * choose the step. A 2-3 leaves the turn to the end of the next session, which
	 * the window remembers for next time rather than acting on now.
	 * @this {SessionEnd}
	 */
	static async #onRollPassage() {
		const rolled = await rollRefereeTable("passage");
		if (!rolled) return;
		const { step, promised } = passageStep(rolled.result);
		this.#passage = { d6: rolled.d6, result: rolled.result };
		this.#step = step;
		this.#promised = promised;
		this.#offered = null;
		return this.render();
	}

	/**
	 * Name a situation nobody has settled. It's kept with what's left open on the Toolkit, so it is
	 * here again by name the next time a Season turns.
	 * @this {SessionEnd}
	 */
	static async #onAddSituation() {
		const id = await leaveOpen({ kind: SITUATION_KIND, kinds: [SITUATION_KIND] });
		if (!id) return;
		this.#leftOut.delete(id);
		return this.render();
	}

	/** @this {SessionEnd} */
	static async #onRollSituation(_event, target) {
		const situation = this.#row(target);
		if (!situation) return;
		// The situations are the Referee's own until they tick to share them.
		const rolled = await rollRefereeTable("unresolved", this.#shareSituations ? {} : { mode: "gm" });
		if (!rolled) return;
		this.#rolls.set(situation.id, { d6: rolled.d6, result: rolled.result });
		return this.render();
	}

	/** @this {SessionEnd} */
	static #onDropSituation(_event, target) {
		const situation = this.#row(target);
		if (!situation) return;
		this.#leftOut.add(situation.id);
		return this.render();
	}

	/** @this {SessionEnd} */
	static async #onAward(_event, target) {
		const { award } = target.dataset;
		if (!GLORY_BUTTONS.includes(award)) return;
		const entries = await awardGlory(award);
		if (!entries?.length) return;
		this.#glory.push({ key: award, names: entries.map((entry) => entry.name).join(", ") });
		return this.render();
	}

	/** @this {SessionEnd} */
	static async #onCrisisRoll(_event, target) {
		const domain = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (domain?.type !== "domain") return;
		await crisisRoll(domain);
		return this.render();
	}

	/**
	 * End the session, and close the window once it has: what it gathered is
	 * spent, and a new session ends in a window of its own. A step the Referee
	 * turned away from leaves the window standing, with everything still in it.
	 * @this {SessionEnd}
	 */
	static async #onFinish(_event, target) {
		if (!timeStep(this.#step)) {
			ui.notifications.warn(t("sessionEnd.needStep"));
			return;
		}
		target.disabled = true;
		try {
			const ended = await endTheSession({
				step: this.#step,
				passed: t(`sessionEnd.time.steps.${this.#step}.card`),
				situations: this.#listed().filter((situation) => situation.result),
				shareSituations: this.#shareSituations,
				glory: this.#glory.map(({ key, names }) => t("sessionEnd.glory.awarded", { award: t(`glory.awards.${key}.label`), names })),
				plans: this.#plans,
				recap: this.#recap,
				shareRecap: this.#shareRecap && timelineShown(),
				promised: this.#promised
			});
			if (ended) return this.close();
		} finally {
			if (this.rendered) target.disabled = false;
		}
	}
}

/**
 * Walk the end of a session. GMs only; one window, brought forward if it's
 * already open, so a session is only ended once.
 * @returns {SessionEnd|null}
 */
export function openSessionEnd() {
	if (!game.user.isGM) return null;
	const app = foundry.applications.instances.get(SESSION_END_ID) ?? new SessionEnd();
	app.render({ force: true });
	return app;
}
