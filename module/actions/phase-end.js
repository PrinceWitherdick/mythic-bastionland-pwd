import { hexLabel } from "./hex-names.js";
import { inputDialog } from "../apps/ui.js";
import { keyChoices, postCard, t } from "../chat/cards.js";
import { sparedBySquire } from "./blog-tables.js";
import { isNeedless } from "../rules/ability-uses.js";
import { likelyPhaseMode, morningHardships, PHASE_END_MODES, wildernessDue, wildernessTicked } from "../rules/phase-end.js";
import { HARDSHIPS, nextPhase, sameDay } from "../rules/time.js";
import { isPractice, practiceOf } from "../rules/tutorial.js";
import { isDying, slainUpdate } from "../rules/virtues.js";
import { phaseEndCalls } from "../rules/wilderness.js";
import { SYSTEM_ID } from "../system-id.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { announceFallenKnight, companionsOf, worldCompanions } from "./fallen.js";
import { causedBy } from "./ledger.js";
import { companyMovedThisNight } from "./night-travel.js";
import { wildernessByTheBook } from "./wilderness-table.js";
import { weatherIn } from "./referee-rolls.js";
import { daySkyTables } from "./sky-weather.js";
import { lostLine, rollVirtueLosses } from "./virtue-loss.js";
import { phaseRollAt } from "./phase-roll.js";
import { companySituation } from "./wilderness.js";
import { keptFromMe } from "./solo.js";
import { companyKnights, inCompany } from "./knights.js";
import { threadRollOffer } from "./holding-threads.js";

/**
 * The end of a Phase of the day (Travel, p18), asked in one window: how the
 * Company spent it, whether the Wilderness Roll follows, and as the Night ends,
 * what the Night cost each of them by Morning.
 */

/** The Knights deprived of essential needs last Morning, by id, so the next asks after them first. */
const DEPRIVED_SETTING = "deprived";

/**
 * Forget who went without, as a Night ends with nobody of the Company to ask
 * about or as weeks go by: last Morning's ticks are for the next Morning only. GMs only.
 * @returns {Promise<unknown>}
 */
export async function forgetDeprived() {
	if (!game.user.isGM || !(game.settings.get(SYSTEM_ID, DEPRIVED_SETTING) ?? []).length) return null;
	return game.settings.set(SYSTEM_ID, DEPRIVED_SETTING, []);
}

/** The Morning whose losses the Night's window already asked after and took, as its day on the calendar. */
const MORNING_SETTLED_SETTING = "morningSettled";

/**
 * Note that this Morning's sleep and supplies were asked after as the Night
 * ended, so the rules beside the map don't call for them again. GMs only.
 * @param {import("../rules/time.js").Calendar} morning The Morning the Night ends into.
 * @returns {Promise<unknown>}
 */
export async function markMorningSettled(morning) {
	if (!game.user.isGM) return null;
	return game.settings.set(SYSTEM_ID, MORNING_SETTLED_SETTING, { ...morning });
}

/**
 * @param {import("../rules/time.js").Calendar} calendar
 * @returns {boolean} Whether the end of the Night before this day already took what its Morning costs.
 */
export function morningSettled(calendar) {
	return sameDay(game.settings.get(SYSTEM_ID, MORNING_SETTLED_SETTING), calendar);
}

/** Register who went without last Morning, and the Morning last settled. Called during init. */
export function registerPhaseEndSettings() {
	game.settings.register(SYSTEM_ID, DEPRIVED_SETTING, { scope: "world", config: false, type: Array, default: [] });
	game.settings.register(SYSTEM_ID, MORNING_SETTLED_SETTING, { scope: "world", config: false, type: Object, default: null });
}

/**
 * @typedef {object} PhaseEnd What the Referee said of the Phase's end.
 * @property {string|null} mode One of PHASE_END_MODES, or null when nothing was asked.
 * @property {Scene|null} scene The Realm the Company stands in.
 * @property {boolean} wilderness Whether the Wilderness Roll follows.
 * @property {boolean} [rollFirst] Make the Wilderness Roll now and leave the Phase standing, for what it brings to be
 *   played out before the calendar moves.
 * @property {{col: number, row: number}|null} [thread] The Holding's hex where its Thread Roll follows, as a
 *   Morning ends there (actions/holding-threads.js).
 * @property {boolean} dire Whether the Night's weather was dire.
 * @property {{sky: object, weather: object, page: object}|null} sky The tables the new day's Sky and Weather are rolled on, as the Night ends, or null when they aren't.
 * @property {{actor: Actor, noSleep: boolean, deprived: boolean, companion: boolean, needless: boolean}[]} members Those Morning
 *   comes to, as the Night ends: the Company's Knights, and each one's steed and followers as `companion`. `needless` marks
 *   somebody who needs no food, warmth or sleep (p122).
 * @property {Actor[]} dying Those left Mortally Wounded and untended, who die of it.
 */

/**
 * Whether an unlinked Token could be somebody dying, read off its saved data so
 * a Token whose own actor the core hasn't made yet isn't made one for nothing:
 * one that changes nothing of its actor's Virtues and state is as they are.
 * @param {TokenDocument} token
 * @returns {boolean}
 */
function mayBeDying(token) {
	const own = token._source?.delta?.system;
	if (!token._source || (own && Object.keys(own).length)) return true;
	const base = token.baseActor?.system;
	return Boolean(base?.virtues && isDying(base));
}

/**
 * Everybody still Mortally Wounded: an hour without care is fatal (p8), and a
 * Phase is longer than that. The world's own, and anybody placed on any Scene,
 * in view or not, without an actor of their own. A Warband's Mortal Wound
 * routs it from the battle rather than leaving it dying (p11), so none is listed.
 * Nor is anybody of the practice ground's, whom no Phase of the campaign's kills.
 * @returns {Actor[]}
 */
function mortallyWounded() {
	const scenes = new Set([...(game.scenes ?? []), canvas?.scene].filter((scene) => scene && !isPractice(scene)));
	const loose = [...scenes].flatMap((scene) => [...(scene.tokens ?? [])]).filter((token) => !token.actorLink && mayBeDying(token)).map((token) => token.actor);
	// Exhausted at VIG 0 by Virtue Loss, somebody dying is still alive to die of it.
	return [...game.actors, ...loose].filter((actor) => actor?.system?.virtues && !isPractice(actor) && isDying(actor.system));
}

/**
 * The line saying what ending the Phase in this hex calls for.
 * @param {"none"|"omen"|"roll"} calls
 * @param {boolean} atBarrier
 * @returns {string}
 */
const wildernessLine = (calls, atBarrier) => t(`phaseEnd.wilderness.${atBarrier ? "barrier" : calls}`);

/**
 * @param {Actor[]} needless Those who need no food, warmth or sleep (p122).
 * @returns {string[]} The line naming them as losing nothing for the want of it, or no line.
 */
export const needlessLine = (needless) => (needless.length ? [t("phaseEnd.morning.rules.needless", { names: needless.map(({ name }) => name).join(", ") })] : []);

/**
 * @param {Actor[]} spared Squires hardened to Winter or to the night (rules/blog-tables.js).
 * @returns {string[]} A line for each hardship some of them are spared, naming them.
 */
export const sparedLines = (spared) => HARDSHIPS.flatMap(({ key }) => {
	const names = spared.filter((actor) => sparedBySquire(actor) === key).map(({ name }) => name);
	return names.length ? [t(`blogTables.squire.spared.${key}`, { names: names.join(", ") })] : [];
});

/**
 * The rules the Night's end follows, as the window lists them.
 * @param {object} options
 * @param {boolean} options.winter
 * @param {boolean} options.dire
 * @param {boolean} [options.companions] Whether steeds or followers are listed.
 * @param {Actor[]} [options.needless] Those listed who need no food, warmth or sleep (p122).
 * @param {Actor[]} [options.spared] Those listed whom one hardship never touches.
 * @returns {string[]}
 */
function morningRules({ winter, dire, companions = false, needless = [], spared = [] }) {
	return [
		t("phaseEnd.morning.rules.travel"),
		...(winter ? [t("phaseEnd.morning.rules.winter")] : []),
		...(dire ? [t("phaseEnd.morning.rules.dire")] : []),
		...(companions ? [t("phaseEnd.morning.rules.companions")] : []),
		t("phaseEnd.morning.rules.each"),
		...needlessLine(needless),
		...sparedLines(spared)
	];
}

/**
 * Played alone, a Myth's hex the Company hasn't found yet reads as any other
 * Wilderness: the roll then finds the Myth there.
 * @param {string} calls From phaseEndCalls.
 * @param {{myth?: {revealed?: boolean}|null}} situation
 * @returns {string} The calls the window's line tells of.
 */
const soloCalls = (calls, situation) => (calls === "omen" && !situation.myth?.revealed && keptFromMe() ? "roll" : calls);

/** The window's button that makes the roll and leaves the Phase standing. */
const ROLL_FIRST = "rollFirst";

/**
 * Not a submit button, so Enter still presses the one that moves time on.
 * @param {string} label
 * @returns {object} For DialogV2.
 */
const rollFirstButton = (label) => ({
	action: ROLL_FIRST,
	type: "button",
	label,
	icon: "fa-solid fa-tree",
	callback: (_event, button) => ({ ...new foundry.applications.ux.FormDataExtended(button.form).object, rollFirst: true })
});

/**
 * Stand the button that rolls first before the one that moves time on, and let
 * it be pressed only while the Phase was spent outdoors: indoors there's no roll.
 * @param {Event} _event
 * @param {{element: HTMLElement}} dialog
 */
function wireRollFirst(_event, dialog) {
	const button = dialog.element.querySelector(`button[data-action="${ROLL_FIRST}"]`);
	const form = button?.form;
	if (!form) return;
	button.parentElement.prepend(button);
	const sync = () => {
		button.disabled = form.elements.mode.value === "indoors";
	};
	form.addEventListener("change", sync);
	sync();
}

/**
 * @returns {Scene|null} The Tutorial's practice Realm while it's the one on the canvas, so a Phase ended there is
 *   its Company's, whose lessons play it. From anywhere else it's the campaign's (companyRealm).
 */
function practiceRealmShown() {
	const scene = globalThis.canvas?.scene;
	return practiceOf(scene)?.role === "realm" ? scene : null;
}

/**
 * Ask how the Phase ended. Nothing is asked where no Realm shows the Company
 * and no Night is ending, since there is nothing to say.
 * @param {import("../rules/time.js").Calendar} ending The Phase ending.
 * @param {object} [options]
 * @param {Scene|null} [options.scene] The Realm, when it's already known.
 * @param {string|null} [options.mode] How the Company spent it, when that's already known.
 * @param {boolean} [options.atBarrier] The Phase was wasted trying to cross a Barrier.
 * @param {string|null} [options.note] Said first, such as what turned the Company back.
 * @returns {Promise<PhaseEnd|null>} Null when the window was closed.
 */
export async function askPhaseEnd(ending, { scene = null, mode = null, atBarrier = false, note = null } = {}) {
	const standing = companySituation(scene ?? practiceRealmShown());
	const nightEnds = ending.phase === "night";
	const wounded = mortallyWounded();
	if (!standing && !nightEnds && !note && !wounded.length) return { mode: null, scene: null, wilderness: false, thread: null, dire: false, sky: null, members: [], dying: [] };

	// A Phase wasted at a Barrier was spent out at it, even setting out from a Holding (p18).
	const holding = Boolean(standing?.situation.holding) && !atBarrier;
	const calls = standing ? (atBarrier ? "roll" : phaseEndCalls(standing.situation)) : null;
	// A Phase wasted at a Barrier causes a roll of its own, whatever was rolled here before (p18).
	const canRollEarly = Boolean(calls) && calls !== "none" && !atBarrier;
	const rolled = canRollEarly ? phaseRollAt(standing.scene, standing.situation.hex, ending) : null;
	const movedTonight = nightEnds && companyMovedThisNight(ending);
	const likely = [mode, rolled?.mode].find((known) => PHASE_END_MODES.includes(known)) ?? likelyPhaseMode({ phase: ending.phase, holding, atBarrier, movedTonight });
	const dire = nightEnds && weatherIn(ending) === "dire";
	const winter = ending.season === "winter";
	// Each Knight on a row, their steed and followers under them: Winter and lost sleep reach them too (p18).
	const world = nightEnds ? worldCompanions({ players: false }) : [];
	const rows = (nightEnds ? companyKnights() : []).flatMap((actor) => {
		const included = inCompany(actor);
		return [{ actor, included, companion: false }, ...companionsOf(actor, { companions: world }).map((companion) => ({ actor: companion, included, companion: true }))];
	}).filter(({ actor }, index, all) => all.findIndex((row) => row.actor === actor) === index)
		.map((row) => ({ ...row, needless: isNeedless(row.actor), spared: sparedBySquire(row.actor) }));
	const deprived = new Set(game.settings.get(SYSTEM_ID, DEPRIVED_SETTING) ?? []);
	const phase = t(`time.phases.${ending.phase}`);
	const next = t(`time.phases.${nextPhase(ending).phase}`);
	const shownCalls = calls ? soloCalls(calls, standing.situation) : null;
	// The roll is the ending Phase's own (p18), so it can be made and played out before the calendar moves.
	const first = canRollEarly && !rolled ? t(`phaseEnd.rollFirst.${shownCalls}`, { phase }) : null;
	// Whose roll it is, or that it's made already and so starts unticked.
	const whose = rolled ? { roll: "made", omen: "omenMade" }[shownCalls] : "when";
	// As the Company breaks camp, the Referee rolls the day's Sky and Weather (p197), where Import PDF has read them.
	const sky = nightEnds ? await daySkyTables() : null;

	// In a Holding there's no Wilderness Roll: as a Morning ends there, its Thread may move on, where Threads are in use.
	const thread = holding ? threadRollOffer(standing.scene, standing.situation.hex, ending) : null;
	// Whether camping finds a Landmark is the Referee's own table's to say, where they have one.
	const ownTable = !wildernessByTheBook();
	const data = await inputDialog({
		title: t("phaseEnd.title", { phase }),
		icon: nightEnds ? "fa-solid fa-moon" : "fa-solid fa-sun",
		template: "phase-end",
		context: {
			note,
			where: standing ? t("phaseEnd.where", { hex: hexLabel(standing.situation.hex, standing.scene) }) : t("phaseEnd.nowhere"),
			spent: t("phaseEnd.spent", { phase }),
			modes: keyChoices(PHASE_END_MODES, "phaseEnd.modes", { chosen: likely })
				.map((choice) => (choice.key === "camp" && ownTable ? { ...choice, hint: t("phaseEnd.modes.camp.ownTable") } : choice)),
			wilderness: calls
				? {
					legend: t("phaseEnd.wilderness.legend", { phase }),
					line: wildernessLine(shownCalls, atBarrier),
					offered: calls !== "none",
					when: t(`phaseEnd.wilderness.${whose}`, { phase, next }),
					checked: wildernessTicked({ calls, mode: likely, atBarrier, omenShown: Boolean(rolled) })
				}
				: null,
			morning: nightEnds
				? {
					rules: morningRules({ winter, dire, companions: rows.some(({ companion }) => companion), needless: rows.filter(({ needless }) => needless).map(({ actor }) => actor), spared: rows.filter(({ spared }) => spared).map(({ actor }) => actor) }),
					members: rows.map(({ actor, included, companion, needless }, index) => ({ index, name: actor.name, included, companion, needless, deprived: !companion && deprived.has(actor.id) }))
				}
				: null,
			thread: Boolean(thread),
			sky: Boolean(sky),
			// Ticked, since the Phase outlasts the hour; unticked for anybody tended that the sheet doesn't show.
			dying: wounded.map((actor, index) => ({ index, name: actor.name }))
		},
		ok: {
			label: atBarrier ? t("realm.movement.wasted.waste", { phase }) : t("phaseEnd.ok", { next }),
			icon: "fa-solid fa-forward"
		},
		// Wide enough that no heading wraps, the longest naming the Afternoon.
		position: { width: 520 },
		classes: ["bastionland-phase-end-window"],
		...(first ? { buttons: [rollFirstButton(first)], render: wireRollFirst } : {})
	});
	if (!data) return null;

	const chosen = PHASE_END_MODES.includes(data.mode) ? data.mode : likely;
	return {
		mode: chosen,
		scene: standing?.scene ?? null,
		wilderness: Boolean(data.wilderness) && wildernessDue({ calls, mode: chosen, atBarrier }),
		rollFirst: Boolean(first && data.rollFirst) && wildernessDue({ calls, mode: chosen }),
		thread: data.thread ? thread : null,
		dire,
		sky: data.sky ? sky : null,
		members: rows.flatMap(({ actor, companion, needless, spared }, index) =>
			data[`include-${index}`] ? [{ actor, companion, needless, ...(spared ? { spared } : {}), noSleep: Boolean(data[`nosleep-${index}`]), deprived: !companion && Boolean(data[`deprived-${index}`]) }] : []
		),
		dying: wounded.filter((_actor, index) => data[`dying-${index}`])
	};
}

/**
 * Those left Mortally Wounded and untended through the Phase die of it (p8):
 * VIG 0 and Slain, on one card, and a played Knight's fall is announced as any other.
 * GMs only.
 * @param {Actor[]} dying
 * @returns {Promise<string[]>} Their names.
 */
export async function dieUntended(dying) {
	// Anybody slain since the window was answered has fallen already.
	dying = dying.filter((actor) => !actor.system.slain);
	if (!game.user.isGM || !dying.length) return [];
	// World actors and Tokens' own side by side, so each is written for itself.
	// A Knight with no Ultimate fate written dies with this one.
	await Promise.all(dying.map((actor) => actor.update(slainUpdate(actor, t("fallen.fateUntended")), causedBy("damage"))));
	const names = dying.map((actor) => actor.name);
	await postCard(null, "report", {
		title: t("phaseEnd.dying.title"),
		tagline: calendarLabel(getCalendar()),
		entries: names.map((name) => ({ name, lines: [t("phaseEnd.dying.line")] })),
		hint: t("phaseEnd.dying.hint")
	});
	for (const actor of dying) await announceFallenKnight(actor, "slain");
	return names;
}

/**
 * What the Night cost the Company by Morning (p18), rolled and taken on one
 * card: d6 SPI for travelling through it, d6 VIG for Winter outdoors, d6 CLA
 * without proper sleep, d6 VIG deprived of essential needs. Who went without
 * is remembered for the next Morning. GMs only.
 * @param {PhaseEnd} answers
 * @param {import("../rules/time.js").Calendar} ending The Night that ended.
 * @returns {Promise<{section: object, rolls: Roll[]}|null>} The new Phase card's section, or null if nobody lost anything.
 */
export async function takeMorningLosses({ mode, dire, members }, ending) {
	if (!game.user.isGM) return null;
	await game.settings.set(SYSTEM_ID, DEPRIVED_SETTING, members.filter(({ deprived, companion }) => deprived && !companion).map(({ actor }) => actor.id));
	const winter = ending.season === "winter";
	const rolls = [];
	const entries = [];
	const updates = [];
	for (const { actor, noSleep, deprived, companion = false, needless = false, spared = null } of members) {
		// Who died untended through the Night isn't there by Morning to lose more.
		if (actor.system.slain) continue;
		const kinds = morningHardships({ mode, winter, dire }, { noSleep, deprived, companion, needless, spared });
		if (!kinds.length) continue;
		const { update, taken } = await rollVirtueLosses(actor, kinds.map((kind) => ({ kind, virtue: HARDSHIPS.find(({ key }) => key === kind).virtue })));
		rolls.push(...taken.map(({ roll }) => roll));
		const lines = taken.map((loss) => t("phaseEnd.morning.line", { kind: t(`time.hardship.kinds.${loss.kind}.label`), lost: lostLine(loss) }));
		updates.push(actor.update(update, causedBy("hardship")));
		entries.push({ name: actor.name, lines });
	}
	if (!entries.length) return null;
	await Promise.all(updates);
	return { section: { title: t("phaseEnd.morning.title"), entries, hint: t("time.hardship.notDamage") }, rolls };
}
