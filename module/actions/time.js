import { selectedActors } from "../canvas/selected.js";
import { chooseDialog, inputDialog } from "../apps/ui.js";
import { chooseActor } from "../apps/actor-pick.js";
import { postCard, t } from "../chat/cards.js";
import { AGES } from "../config.js";
import { changeGlory } from "../rules/glory.js";
import { doomedBy, isScarPending, scarForRoll } from "../rules/scars.js";
import { loadArtIndex, mythEntry } from "../book-art/art-index.js";
import { resolvedMyths } from "../rules/gm-toolkit.js";
import { crisisRollsDue, dramaRollsDue } from "../rules/season-log.js";
import { emptySeats } from "../rules/dominion.js";
import { designDone, grandDesigns } from "../rules/grand-designs.js";
import {
	AGE_PURSUITS,
	AGING_VIRTUE_ROLL,
	HARDSHIPS,
	hardshipReaches,
	OLD_AGE_LOSS,
	PHASE_ICONS,
	SEASON_ICONS,
	SEASON_PURSUITS,
	afterOldAge,
	agedScore,
	agingSteps,
	olderAge,
	legacyGlory,
	pursuitsFor,
	nextAge,
	nextDay,
	nextPhase,
	nextSeason,
	seasonKey
} from "../rules/time.js";
import { updateActors } from "./actor-updates.js";
import { causedBy } from "./ledger.js";
import { getMythNotes } from "./myth-notes.js";
import { getRealm } from "./realm.js";
import { mythKeptFromMe } from "./solo.js";
import { VIRTUES, downBy, fullVirtues, lowVirtues, needsRest, slainUpdate } from "../rules/virtues.js";
import { restedActorUpdate, swornToQuest } from "../rules/stances.js";
import { calendarLabel, getCalendar, setCalendar } from "./calendar.js";
import { tasksDueNotices } from "./council-tasks.js";
import { tableRenewalNotices } from "./knight-tables.js";
import { settleDomains, worldDomains } from "./dominion.js";
import { seatCircle } from "./court.js";
import { collectionEntry, markCollection, markSeasonEvent, seasonEventsNow } from "./season-events.js";
import { recordSeasonTurn } from "./season-log.js";
import { timelineAged, timelineSeasonTurn } from "./timeline-events.js";
import { adjustGlory, gloryLines, recordRankReached } from "./glory.js";
import { settleScars } from "./scars.js";
import { knightSquire } from "./squires.js";
import { chooseSuccessor, heirOf } from "./succession.js";
import { burnMorningAfflictions, sufferMorningAfflictions } from "./afflictions.js";
import { companySituation, omenMetThisPhase, wildernessRoll } from "./wilderness.js";
import { askPhaseEnd, dieUntended, forgetDeprived, hardshipsSpared, markMorningSettled, sparedLines, takeMorningLosses } from "./phase-end.js";
import { seenAtHolding, threadRoll } from "./holding-threads.js";
import { followPursuits, makingsFor } from "./pursuits.js";
import { markLongAbsences } from "./homecoming.js";
import { lostLine, rollVirtueLosses } from "./virtue-loss.js";
import { direWeatherRisk, forgetWeatherRun, rollRefereeTable } from "./referee-rolls.js";
import { betweenEventsOn, howTheyDied } from "./blog-tables.js";
import { AGED_FROM_FLAG } from "../rules/between-events.js";
import { SYSTEM_ID } from "../system-id.js";
import { refereeButtons } from "./referee-extras.js";
import { rollSkyAndWeather } from "./sky-weather.js";
import { atMercyOfWeather } from "../rules/referee-rolls.js";
import { isCampaignRealm } from "../rules/realm-documents.js";
import { showedOmen } from "../rules/wilderness.js";
import { isKnight } from "../rules/knight-types.js";
import { escapeHTML } from "../rules/text.js";
import { oncePerKey } from "../rules/queue.js";
import { companyKnights, inCompany, ofCompanyKind, playerCharacter } from "./knights.js";
import { announceFallenKnight, companionsOf, worldCompanions } from "./fallen.js";
import { captureAdvance } from "./time-capture.js";

/**
 * Ask who takes part in something the Company does together. Those given as
 * present and every Knight or Squire whose Token is selected are listed ticked,
 * then every other, ticked when they ride with the Company. NPCs and NPC
 * Knights are listed only when given. Players see only the characters they
 * own, since those are all they can change, unless the whole Company is
 * wanted, as for a Remedy everybody present shares. The Slain take no part, so a Season
 * that restores Virtues doesn't raise them. With pursuits, each picks one too,
 * and says beside it what a pursuit that makes something made (p17); a Squire
 * isn't offered those only a Knight can follow. As an Age turns, each who has a
 * stage of life to grow into is ticked to grow older. With companions, each
 * Knight's steed and followers are listed after them, ticked as they are.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.icon
 * @param {string} options.intro
 * @param {string} options.ok
 * @param {Actor[]} [options.present]
 * @param {Actor[]} [options.later] Listed unticked after the Company's Knights, such as the Referee's NPC Knights.
 * @param {(actor: Actor) => boolean} [options.include] Who may be offered at all, of everybody
 *   listed above: isKnight for Knights alone, gainsGlory (actions/glory.js) for those who can gain Glory.
 * @param {string[]} [options.pursuits]
 * @param {boolean} [options.aging] Ask who grows a stage older, as an Age turns.
 * @param {boolean} [options.onlyGiven] List only those given, not the selected Tokens or the world's Knights.
 * @param {boolean} [options.companions] List each Knight's steed and followers too, from companionsOf, even those
 *   of a Knight `include` leaves out, as one who needs no sleep rides a steed that does (p122).
 * @param {boolean} [options.wholeCompany] Show a player the Company's Knights, and those given, that they don't own too.
 * @param {boolean} [options.everybody] Give back everybody listed, not only those ticked: a new Age is everybody's,
 *   taking part or not (p17).
 * @returns {Promise<{actor: Actor, included: boolean, pursuit: string|null, making: string|null, older: boolean}[]|null>}
 *   Those ticked, or null if closed. `making` is one of the pursuit's PURSUIT_MAKINGS, or null where not said yet.
 */
export async function chooseCompany({ title, icon, intro, ok, present = [], later = [], pursuits = [], include = () => true, aging = false, onlyGiven = false, companions = false, wholeCompany = false, everybody = false }) {
	const candidates = [];
	// Everybody weighed, those `include` leaves out among them, whose steeds and followers may still be listed.
	const weighed = [];
	const seen = new Set();
	const add = (actor, included, given = false) => {
		if (!actor?.system?.virtues || actor.system.slain || seen.has(actor.uuid)) return;
		if (!given && !ofCompanyKind(actor)) return;
		// Another player's Knight is offered only while they ride with the Company, not every Knight in the world.
		if (!game.user.isGM && !actor.isOwner && !(wholeCompany && (given || inCompany(actor)))) return;
		seen.add(actor.uuid);
		weighed.push({ actor, included });
		if (include(actor)) candidates.push({ actor, included });
	};
	const selected = onlyGiven ? [] : selectedActors();
	for (const actor of present) add(actor, true, true);
	for (const actor of selected) add(actor, true);
	if (!onlyGiven) for (const actor of companyKnights()) add(actor, inCompany(actor));
	for (const actor of later) add(actor, false, true);
	if (companions) {
		const world = worldCompanions({ players: false });
		for (const { actor, included } of weighed.filter(({ actor }) => isKnight(actor))) {
			for (const companion of companionsOf(actor, { companions: world })) add(companion, included, true);
		}
	}

	// What each pursuit offered could make for this member, shown under the pursuit picked.
	const makingsOf = (actor) => pursuits.flatMap((pursuit) => makingsFor(pursuit, actor).map((making) => ({
		value: making,
		pursuit,
		label: t(`time.pursuitMakes.${pursuit}.${making}`)
	})));
	const members = candidates.map(({ actor, included }, index) => {
		const older = aging ? olderAge(actor.system.age) : null;
		return {
			index,
			name: actor.name,
			included,
			pursuits: pursuitsFor(pursuits, actor.system).map((key) => ({ key, label: t(`time.pursuits.${key}.label`) })),
			makings: makingsOf(actor),
			older: older ? t("time.aging.grows", { age: t(`age.${older}`) }) : null
		};
	});
	const data = await inputDialog({
		title,
		icon,
		template: "company",
		context: {
			intro,
			members,
			pursuits: pursuits.map((key) => ({ key, label: t(`time.pursuits.${key}.label`), hint: t(`time.pursuits.${key}.hint`) }))
		},
		ok: { label: ok },
		render: members.some(({ makings }) => makings.length) ? (_event, dialog) => watchMakings(dialog) : undefined
	});
	if (!data) return null;

	return candidates
		.map(({ actor }, index) => ({ actor, included: Boolean(data[`include-${index}`]), pursuit: data[`pursuit-${index}`], making: data[`making-${index}`], older: data[`older-${index}`] }))
		.filter(({ included }) => included || everybody)
		.map(({ actor, included, pursuit, making, older }) => {
			const picked = pursuitsFor(pursuits, actor.system).includes(pursuit) ? pursuit : null;
			return { actor, included, pursuit: picked, making: makingsFor(picked, actor).includes(making) ? making : null, older: Boolean(aging && older) };
		});
}

/**
 * Show what a row's pursuit could make only once one that makes something is
 * picked, offering only its own outcomes.
 * @param {foundry.applications.api.DialogV2} dialog
 */
function watchMakings(dialog) {
	const form = dialog.element.querySelector("form");
	if (!form) return;
	const update = (row) => {
		const pursuit = row.querySelector("[name^='pursuit-']")?.value ?? "";
		const select = row.querySelector("[data-making]");
		if (!select) return;
		let any = false;
		for (const option of select.querySelectorAll("option[data-pursuit]")) {
			option.hidden = option.disabled = option.dataset.pursuit !== pursuit;
			any ||= !option.hidden;
		}
		if (select.selectedOptions[0]?.disabled) select.value = "";
		select.hidden = !any;
	};
	const rows = form.querySelectorAll(".bastionland-company__member");
	for (const row of rows) update(row);
	form.addEventListener("change", (event) => {
		const row = event.target.closest?.(".bastionland-company__member");
		if (row && event.target.name?.startsWith("pursuit-")) update(row);
	});
}

/**
 * Settle every Scar whose GD increase comes with the next Season.
 * @param {Actor} actor
 * @param {string} ended The Season that ended, from seasonKey: the Timeline has them settled as it turned.
 * @returns {Promise<{rolls: Roll[], lines: string[], guardMax: number}>}
 */
async function settleSeasonScars(actor, ended) {
	const due = actor.items.filter((item) => item.type === "scar" && isScarPending(item.system) && scarForRoll(item.system.roll)?.bySeason);
	const guardMax = actor.system.guard?.max ?? 0;
	if (!due.length) return { rolls: [], lines: [], guardMax };
	return settleScars(actor, due, guardMax, { when: ended });
}

/**
 * What a new Season gives anybody it restores: every Virtue back (p9), and the
 * moment of peace that months on bring, GD full and Fatigue gone.
 * @param {Actor} actor
 * @returns {object} The update.
 */
const seasonRest = (actor) => ({ ...restedActorUpdate(actor), ...fullVirtues(actor.system) });

/**
 * Raise GD max where a Scar the Season settled has raised it, and GD with it
 * where the update fills GD up.
 * @param {object} update Changed in place.
 * @param {{max: number}|undefined} guard Their GD before.
 * @param {number} guardMax The max once Scars are settled.
 */
function raiseScarGuard(update, guard, guardMax) {
	if (!guard || guardMax === guard.max) return;
	update["system.guard.max"] = guardMax;
	if ("system.guard.value" in update) update["system.guard.value"] = guardMax;
}

/**
 * Settle somebody's Scars due by the next Season (settleSeasonScars) into
 * their Season's update, report lines and rolls. With none due, nothing changes.
 * @param {Actor} actor
 * @param {string} ended The Season that ended, from seasonKey.
 * @param {object} update Changed in place.
 * @param {{rolls: Roll[], lines: string[]}} into Changed in place.
 * @returns {Promise<void>}
 */
async function takeSeasonScars(actor, ended, update, { rolls, lines }) {
	const scars = await settleSeasonScars(actor, ended);
	if (!scars.lines.length) return;
	rolls.push(...scars.rolls);
	lines.push(...scars.lines);
	raiseScarGuard(update, actor.system.guard, scars.guardMax);
}

/**
 * Succession (Between Ages, p17): a Knight names their successor, and a
 * successor who is still a Squire may be Knighted.
 * @param {Actor} knight
 * @returns {Promise<string[]>} Lines for the Age's card.
 */
async function establishSuccessor(knight) {
	// The Age's row on their thread says who they named.
	const heir = await chooseSuccessor(knight, { record: false });
	if (!heir) return [t("successor.unnamed")];
	const lines = [t("successor.named", { name: heir.name })];
	if (heir.system.isSquire && heir.isOwner && (await knightSquire(heir))) lines.push(t("successor.knighted", { name: heir.name }));
	return lines;
}

/**
 * Legacy (Between Ages, p17): a Knight's successor gains half of their current
 * Glory. A Knight who hasn't named one, or whose successor is Slain, is asked
 * to name one. A Squire gains no Glory (p7), so a successor still a Squire is
 * offered Knighting first, and without it the Legacy is lost.
 * @param {Actor} knight
 * @param {number} glory Theirs, with the new Age's Glory counted.
 * @returns {Promise<string[]>} Lines for the Age's card.
 */
async function bequeathGlory(knight, glory) {
	// heirOf passes over a Slain successor, who is asked about again.
	const heir = heirOf(knight) ?? await chooseSuccessor(knight, { record: false });
	if (!heir) return [t("successor.noLegacy")];
	const amount = legacyGlory(glory);
	const lines = [];
	if (amount && heir.system.isSquire) {
		const note = t("successor.legacySquire", { name: escapeHTML(heir.name), amount });
		if (!(heir.isOwner && (await knightSquire(heir, { note })))) return [t("successor.legacyLost", { name: heir.name, amount })];
		lines.push(t("successor.knighted", { name: heir.name }));
	}
	lines.push(t("successor.legacy", { name: heir.name, amount }));
	if (amount) lines.push(...(await adjustGlory(heir, amount)).map((line) => t("successor.heirLine", { name: heir.name, line })));
	return lines;
}

/**
 * What passes for each member of the Company as the Season or Age turns:
 * Virtues restored and Scars due by the next Season settled, and for a new Age
 * 1 Glory, d12 VIG lost by the Old, and a successor named or given a Legacy.
 * @param {{actor: Actor, pursuit: string|null}[]} company
 * @param {object} options
 * @param {boolean} options.newAge
 * @param {import("../rules/time.js").Calendar} options.before The Season that ended, whose Doom lifts.
 * @returns {Promise<{rolls: Roll[], entries: {name: string, actorId: string, pursuit: string|null, lines: string[]}[]}>}
 *   An entry for each of the Company, in its order. Its lines are what befell them beyond the Virtues
 *   every turn restores, which closeSeason says on the report.
 */
export async function passTime(company, { newAge, before }) {
	// The calendar has already moved on: what the turn brings goes on the Timeline beside the turn's own row.
	const ended = seasonKey(before);
	const rolls = [];
	const entries = [];
	const updates = [];
	const successions = [];
	const legacies = [];
	const ranks = [];
	// Those the Age's turn takes to VIG 0, who die peacefully (p17).
	const peaceful = [];
	for (const { actor, pursuit } of company) {
		const { system } = actor;
		// Months on, a Mortal Wound has long since been tended (p8): the Season restores them like anybody.
		const update = { ...seasonRest(actor), ...(system.mortalWound ? { "system.mortalWound": false } : {}) };
		const lines = [];
		// Doom lasts the Season it was taken in.
		if (doomedBy(actor.items, before)) lines.push(t("time.doomLifts"));

		if (newAge && gainsAgeGlory(actor)) ranks.push([actor, takeAgeGlory(actor, update, lines)]);
		if (newAge && system.age === "old") {
			const toll = await rollOldAge(actor);
			rolls.push(toll.roll);
			update["system.virtues.vig.max"] = toll.max;
			update["system.virtues.vig.value"] = toll.max;
			lines.push(...toll.lines);
			if (toll.diesPeacefully) {
				Object.assign(update, toll.died);
				peaceful.push(actor);
			}
		}

		await takeSeasonScars(actor, ended, update, { rolls, lines });

		if (newAge && pursuit === "succession") successions.push({ actor, lines });
		if (newAge && pursuit === "legacy") legacies.push({ actor, glory: update["system.glory"] ?? system.glory, lines });

		updates.push([actor, update]);
		entries.push({ name: actor.name, actorId: actor.id, pursuit: pursuit ? t(`time.pursuits.${pursuit}.label`) : null, lines });
	}
	await updateActors(updates, causedBy(newAge ? "age" : "season"));
	// Written once the Glory is, as adjustGlory does, which the Age's turn doesn't go through.
	await Promise.all(ranks.map(([actor, change]) => recordRankReached(actor, change, { when: ended })));
	// After the Company's own updates, so a successor who is also in the Company
	// keeps both what the Season restored and what Knighting or a Legacy gave them.
	for (const { actor, lines } of successions) lines.push(...(await establishSuccessor(actor)));
	for (const { actor, glory, lines } of legacies) lines.push(...(await bequeathGlory(actor, glory)));
	// A played Knight's player carries on some other way, as from any death (p8).
	for (const actor of peaceful) await announceFallenKnight(actor, "slain");
	return { rolls, entries };
}

/**
 * What dying peacefully of old age writes on somebody (p17): Slain at VIG 0,
 * and for a Knight with no Ultimate fate yet, that one.
 * @param {Actor} actor
 * @returns {object}
 */
const diedOfAge = (actor) => slainUpdate(actor, t("time.fateOldAge"));

/**
 * The d12 VIG the Old lose as an Age ends (p17), rolled for somebody.
 * @param {Actor} actor
 * @returns {Promise<{roll: Roll, max: number, diesPeacefully: boolean, lines: string[], died: object}>}
 *   Their VIG max after it, the report's lines, and what dying of it writes, empty if they live.
 */
async function rollOldAge(actor) {
	const roll = await new Roll(OLD_AGE_LOSS).evaluate();
	const from = actor.system.virtues.vig.max;
	const { max, diesPeacefully } = afterOldAge(from, roll.total);
	// How they died, where the world has that table (actions/blog-tables.js).
	const death = diesPeacefully ? await howTheyDied() : null;
	return {
		roll,
		max,
		diesPeacefully,
		lines: [t("time.oldAge", { amount: roll.total, from, to: max }), ...(diesPeacefully ? [t("time.diesPeacefully"), ...(death ? [death.line] : [])] : [])],
		died: diesPeacefully ? diedOfAge(actor) : {}
	};
}

/**
 * Whether skipping to a new Season restores somebody (p9): anybody outside the
 * Company, the world's NPCs and every Knight left unticked, a player's among
 * them, short of their max in a Virtue or GD, or Fatigued. Only aging
 * (othersOfAge) is kept to those the Referee plays. The dead and the dying are
 * left as they are, and so is a structure, whose GD comes back by repair (p11).
 * @param {Actor} actor
 * @param {Set<Actor>} company Those passTime has restored already.
 * @returns {boolean}
 */
function restoredBySeason(actor, company) {
	const virtues = actor.system?.virtues;
	if (!virtues || actor.type === "structure" || company.has(actor) || !actor.isOwner || downBy(actor.system)) return false;
	if (virtues.vig.value <= 0) return false;
	return lowVirtues(actor.system).length > 0 || needsRest(actor.system, { sworn: swornToQuest(actor) });
}

/**
 * Restore everybody the Season restores (p9) besides the Company. As an Age
 * turns, the Old among them are restored with their old age's toll instead, in
 * the one write (npcsOldAge). A Mutilation is got by as the Season turns for
 * whoever bears it, ticked or not (p9), so it's settled here too. And all
 * Knights gain 1 Glory at a new Age (p6, p17), not only those ticked: every
 * living Knight left unticked, of the Company or the Referee's, gains it here.
 * Squires gain none (p7).
 * @param {Set<Actor>} company Those passTime has restored already.
 * @param {boolean} newAge
 * @param {string} ended The Season that ended, from seasonKey.
 * @returns {Promise<{rolls: Roll[], entries: {name: string, actorId: string, pursuit: null, lines: string[]}[]}>}
 *   An entry for each whose Scars were settled or who gained the Age's Glory, for the Season's report.
 */
async function restoreOthers(company, newAge, ended) {
	const aging = new Set(newAge ? oldOthers(company) : []);
	const updates = [];
	const rolls = [];
	const entries = [];
	const ranks = [];
	for (const actor of game.actors) {
		if (company.has(actor) || !actor.isOwner || actor.system?.slain) continue;
		const update = restoredBySeason(actor, company) && !aging.has(actor) ? seasonRest(actor) : {};
		const lines = [];
		if (newAge && gainsAgeGlory(actor)) ranks.push([actor, takeAgeGlory(actor, update, lines)]);
		await takeSeasonScars(actor, ended, update, { rolls, lines });
		if (lines.length) entries.push({ name: actor.name, actorId: actor.id, pursuit: null, lines });
		if (Object.keys(update).length) updates.push([actor, update]);
	}
	await updateActors(updates, causedBy(newAge ? "age" : "season"));
	// Written once the Glory is, as passTime does for the Company.
	await Promise.all(ranks.map(([actor, change]) => recordRankReached(actor, change, { when: ended })));
	return { rolls, entries };
}

/**
 * @param {Actor} actor
 * @returns {boolean} Whether a new Age gives them 1 Glory (p6, p17): any Knight, of the
 *   Company or the Referee's, who gains Glory, so not a Squire. The Slain are passed over before.
 */
const gainsAgeGlory = (actor) => isKnight(actor) && Boolean(actor.system?.gainsGlory) && Number.isInteger(actor.system.glory);

/**
 * The new Age's 1 Glory, written into a Season's update and report lines.
 * @param {Actor} actor
 * @param {object} update Changed in place.
 * @param {string[]} lines Changed in place.
 * @returns {object} The Glory's change, for recordRankReached once it's written.
 */
function takeAgeGlory(actor, update, lines) {
	const change = changeGlory(actor.system.glory, 1);
	update["system.glory"] = change.to;
	lines.push(...gloryLines(change));
	return change;
}

/**
 * Move on to the next Phase and post it (p18). The Referee first says how the
 * Phase that ends was spent, in one window: the Wilderness Roll follows from
 * it, and as the Night ends, what the Night cost each of the Company. Then the
 * new Phase begins, with its weather where the lands are at its mercy. The roll
 * can be made first, the Phase standing till what it brings is played out. GMs only.
 * @param {object} [known] What's already known of the Phase's end, for askPhaseEnd.
 * @returns {Promise<import("../rules/time.js").Calendar|null>} Null when the window was closed, or the Phase still stands.
 */
export async function advancePhase(known = {}) {
	if (!game.user.isGM) return null;
	// One Phase ends at a time: a Barrier's window and Next Phase open together would both move the calendar on.
	return endingPhase("phase", () => endPhase(known), () => {
		ui.notifications.info(t("phaseEnd.alreadyOpen"));
		return null;
	});
}

/** Held while a Phase's end window is open or its Phase is still being moved on. */
const endingPhase = oncePerKey();

/**
 * The Wilderness Roll of the Phase ending, whether the calendar moves on after it or not.
 * @param {import("../rules/time.js").Calendar} ending
 * @param {{scene: Scene|null, mode: string|null}} answers From askPhaseEnd.
 * @param {object} more What else wildernessRoll is told.
 * @returns {Promise<object|null>} The outcome.
 */
const rollAtPhaseEnd = (ending, { scene, mode }, more) => wildernessRoll({ scene, phase: ending.phase, mode: mode === "camp" ? "camp" : "travel", ...more });

/**
 * The work of advancePhase, once it's sure no other Phase is ending.
 * @param {object} known
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
async function endPhase(known) {
	const ending = getCalendar();
	const answers = await askPhaseEnd(ending, known);
	if (!answers) return null;
	// Rolled first, the Phase stands till what it brought is played out, so there's no advance to take back.
	if (answers.rollFirst) {
		await rollAtPhaseEnd(ending, answers, { stay: true });
		return null;
	}
	// From here on, all it writes is noted, so the Referee can take it back.
	return captureAdvance("phase", () => phaseEnds(ending, answers, known));
}

/**
 * A Phase's end once its window is answered: its Wilderness Roll, the calendar
 * moved on, what the Night cost, and the new Phase's card and weather.
 * @param {import("../rules/time.js").Calendar} ending
 * @param {object} answers From askPhaseEnd.
 * @param {object} known
 * @returns {Promise<import("../rules/time.js").Calendar>}
 */
async function phaseEnds(ending, answers, known) {
	// Rolled while the Phase it ends is still the Phase, so a Curse it finds blinds the one after.
	const met = answers.wilderness
		? await rollAtPhaseEnd(ending, answers, { atBarrier: Boolean(known.atBarrier) })
		: null;
	// A Morning ended in a Holding moves its Thread on, or doesn't, as the Phase's own roll; with no roll made,
	// the Company is still noted as there, so its days away are counted from when it leaves.
	if (answers.thread) await threadRoll(answers.scene, answers.thread, ending);
	else if (answers.scene && !known.atBarrier) await seenAtHolding(answers.scene, companySituation(answers.scene)?.situation.hex ?? null, ending);
	// A hostile Omen in the night keeps those camping from proper sleep (p18), met as the Phase ends or
	// on a roll made for the camp's hex earlier in the Night, whatever another made as it ends shows.
	const metOmen = showedOmen(met) || omenMetThisPhase(ending);
	if (await omenBrokeSleep(ending, answers, metOmen)) answers.members = answers.members.map((member) => ({ ...member, noSleep: true }));
	const calendar = nextPhase(getCalendar());
	// Before the Morning comes, so the rules beside the map are drawn knowing its losses were asked after here.
	if (ending.phase === "night" && answers.members.length) await markMorningSettled(calendar);
	await setCalendar(calendar);
	// Nobody lies untended through a Phase and lives (p8). They die as it ends, so the new Phase takes nothing more from them.
	if (answers.dying?.length) await dieUntended(answers.dying);
	// Each morning, a daily affliction takes its toll.
	const afflicted = calendar.phase === "morning" ? await sufferMorningAfflictions() : null;
	// What the Night cost and the Morning's afflictions go on the new Phase's own card, not cards of their own.
	const befell = [answers.members.length ? await takeMorningLosses(answers, ending) : null, afflicted?.section ? afflicted : null].filter(Boolean);
	// A Night with nobody of the Company to ask about leaves nobody Deprived for the next.
	if (ending.phase === "night" && !answers.members.length) await forgetDeprived();
	await announcePhase(calendar, { sections: befell.map(({ section }) => section), rolls: befell.flatMap(({ rolls }) => rolls) });
	// What a daily affliction burns as Damage comes after, on Damage cards of its own.
	if (afflicted) await burnMorningAfflictions(afflicted.sufferers);
	// The new day's Sky and Weather, rolled as the Company breaks camp (p197).
	if (answers.sky) await rollSkyAndWeather(answers.sky);
	await phaseWeather(calendar);
	return calendar;
}

/**
 * Whether the Omen a night's camping met kept the Company from sleeping (p18):
 * a hostile Omen does, and only the Referee can say whether this one was.
 * @param {import("../rules/time.js").Calendar} ending
 * @param {{mode: string|null, members: {noSleep: boolean}[]}} answers From askPhaseEnd.
 * @param {boolean} metOmen The Night's Wilderness Roll showed an Omen.
 * @returns {Promise<boolean>}
 */
async function omenBrokeSleep(ending, answers, metOmen) {
	if (ending.phase !== "night" || answers.mode !== "camp" || !metOmen) return false;
	if (answers.members.every((member) => member.noSleep)) return false;
	const choice = await chooseDialog({
		title: t("phaseEnd.hostileOmen.title"),
		icon: "fa-solid fa-campground",
		message: t("phaseEnd.hostileOmen.text"),
		buttons: [
			{ action: "hostile", label: t("phaseEnd.hostileOmen.hostile"), icon: "fa-solid fa-bed-pulse" },
			{ action: "calm", label: t("phaseEnd.hostileOmen.calm"), icon: "fa-solid fa-bed", default: true }
		]
	});
	return choice === "hostile";
}

/**
 * Where dire weather rules the land, it's rolled for as each Phase begins
 * (p18). The Company in a Holding is indoors, and one on no Realm is on no
 * land the world's setting speaks for, so neither rolls.
 * @param {import("../rules/time.js").Calendar} calendar The Phase beginning.
 * @returns {Promise<object|null>} What the weather table gave, or null when it wasn't rolled.
 */
async function phaseWeather(calendar) {
	if (!atMercyOfWeather(direWeatherRisk(), calendar.season)) return null;
	const standing = companySituation();
	if (!standing || standing.situation.holding) return null;
	return rollRefereeTable("weather");
}

/**
 * Which cadences of a Knight's table (knight-tables.js) come round again as
 * time moves on: Night brings round a table rolled each night, and Morning a
 * new Day's; Weeks passing end on a Morning after a Night; and a Season comes
 * round with its own tables and a new Day's, since it begins on one.
 */
const RENEWALS = Object.freeze({
	night: ["night"],
	morning: ["day"],
	weeks: ["night", "day"],
	season: ["season", "day"]
});

/**
 * Tell the table the Day has moved into a Phase, on a card painted in that
 * Phase's light, with any Council task whose time has come (p20) and any
 * Knight's table that comes round with it, and what befell the Company as the
 * Phase began.
 * @param {import("../rules/time.js").Calendar} calendar
 * @param {object} [befell]
 * @param {{title: string, entries: object[], hint?: string}[]} [befell.sections]
 * @param {Roll[]} [befell.rolls]
 */
export function announcePhase(calendar, { sections = [], rolls = [] } = {}) {
	return postCard(null, "report", {
		sections,
		tone: calendar.phase,
		icon: PHASE_ICONS[calendar.phase],
		title: t(`time.phases.${calendar.phase}`),
		tagline: calendarLabel(calendar),
		due: [...tasksDueNotices(calendar), ...tableRenewalNotices(RENEWALS[calendar.phase] ?? [])],
		hint: t(`time.phaseHints.${calendar.phase}`),
		// The Referee's Undo, shown while the advance that posted it can be taken back; set by hand, there's none.
		undo: true
	}, { rolls });
}

/**
 * Turn the Season or the Age: the Company takes part, then every Domain due
 * for misrule falls into it. GMs only.
 * @param {object} options
 * @param {boolean} options.newAge
 * @param {(calendar: object) => object} options.next  Moves the calendar on.
 * @param {string} options.label  Path below `bastionland.` naming the turn.
 * @param {string} options.icon
 * @param {string[]} options.pursuits
 * @param {(before: object, after: object) => string} options.intro
 * @param {(after: object) => string} options.turned The report's title.
 * @param {string} options.kind  How the Season ends, one of SEASON_TURNS in rules/season-log.js.
 * @param {string} [options.note] Said on the report before anything else.
 * @param {boolean} [options.weather] Roll the new Morning's weather where it's due, here in this Realm.
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
async function turnTime({ newAge, next, label, icon, pursuits, intro, turned, kind, note = null, weather = true }) {
	if (!game.user.isGM) return null;
	const before = getCalendar();
	const after = next(before);
	const listed = await chooseCompany({ title: t(label), icon, intro: intro(before, after), ok: t(label), pursuits, include: isKnight, aging: newAge, everybody: true });
	if (!listed) return null;
	const company = listed.filter(({ included }) => included);
	// Those left out of the turn still grow older where they're ticked to as an Age turns.
	const leftOut = listed.filter(({ included }) => !included);
	// From here on, all it writes is noted, so the Referee can take it back.
	return captureAdvance(kind, () => timeTurns({ newAge, before, after, company, leftOut, kind, turned, note, weather }));
}

/**
 * The Season or the Age turning, once the Company is chosen.
 * @param {object} turn
 * @returns {Promise<import("../rules/time.js").Calendar>}
 */
async function timeTurns({ newAge, before, after, company, leftOut, kind, turned, note, weather }) {
	await setCalendar(after);
	// A ruler away from their Holding as the Season turns returns from a long absence (p20).
	await markLongAbsences();
	const { rolls, entries } = await passTime(company, { newAge, before });
	const ticked = new Set(company.map(({ actor }) => actor));
	const ended = seasonKey(before);
	const others = await restoreOthers(ticked, newAge, ended);
	// What a Pilgrimage, Service, Courtesy or Duty made goes on the report with the rest (p17, p192).
	await followPursuits(company, entries, seasonName(after));
	// Every Season ends with the Realm's collection (p17), whether the Age turns with it or not.
	const collection = await markCollection(ended, before.season);
	const { entries: domains, fell } = await settleDomains(ended);
	await closeSeason(after, ended, { kind, title: turned(after), note, rolls: [...rolls, ...others.rolls], collection: collection ? collectionEntry(collection) : null, knights: entries, others: others.entries, domains });
	// In misrule Knights leave (p20): the Referee unticks those of its Circle who ride away.
	for (const domain of fell) {
		if (domain.system.council.circle.length) await seatCircle(domain, { intro: t("domain.misruleLeave", { name: domain.name }) });
	}
	// Asked about on their own row already, ticked to take part or not, so not asked about again with the NPCs.
	if (newAge) await growOlder([...company, ...leftOut].filter(({ older }) => older).map(({ actor }) => actor), ticked, new Set(leftOut.map(({ actor }) => actor)));
	await timeSkipped(after, { weather });
	return after;
}

/**
 * Weeks or more have gone by: a run of Looming weather is broken, last Night's
 * Deprived ticks are forgotten, and the Morning time lands on rolls its Dire
 * Weather where the lands are at its mercy, as any Phase does (p18).
 * @param {import("../rules/time.js").Calendar} calendar The Morning landed on.
 * @param {object} [options]
 * @param {boolean} [options.weather] Roll that Morning's weather here and now.
 * @returns {Promise<void>}
 */
async function timeSkipped(calendar, { weather = true } = {}) {
	await Promise.all([forgetWeatherRun(), forgetDeprived()]);
	if (weather) await phaseWeather(calendar);
}

/**
 * The Season, or the Age, has turned: post its report, keep it in the Season
 * log, and write it on the Timeline. The report and the log say each Knight's
 * Virtues were restored; the Timeline keeps only what else befell them.
 * @param {import("../rules/time.js").Calendar} after The Season begun.
 * @param {string} ended The Season that ended, from seasonKey.
 * @param {object} turn
 * @param {string} turn.kind One of SEASON_TURNS in rules/season-log.js.
 * @param {string} turn.title
 * @param {string|null} [turn.note] Said on the report before anything else.
 * @param {Roll[]} [turn.rolls]
 * @param {{name: string, lines: string[]}|null} [turn.collection] The Realm's collection, from collectionEntry.
 * @param {object[]} turn.knights The Company's entries, from passTime.
 * @param {object[]} [turn.others] Anybody else the turn settled Scars for, from restoreOthers.
 * @param {{domainId: string, lines: string[]}[]} turn.domains From settleDomains.
 */
export async function closeSeason(after, ended, { kind, title, note = null, rolls = [], collection = null, knights, others = [], domains }) {
	const restored = t("time.restored");
	const entries = [...(collection ? [collection] : []), ...knights.map((entry) => ({ ...entry, lines: [restored, ...entry.lines] })), ...others, ...domains];
	await Promise.all([
		announceSeason(after, { title, entries, note, kind }, { rolls }),
		recordSeasonTurn(ended, { kind, title, entries, note }),
		timelineSeasonTurn(ended, { kind, title, note, collection, knights: [...knights, ...others], domains })
	]);
}

/**
 * Everybody in the world who isn't one of the players' own or in the Company
 * as time turns: the NPCs, and the Knights the Referee plays. Not the dead.
 * @param {Set<Actor>} company
 * @returns {Actor[]}
 */
const othersOfAge = (company) => game.actors.filter((actor) => actor.system?.virtues && actor.isOwner && !actor.system.slain
	&& !company.has(actor) && !playerCharacter(actor));

/**
 * @param {Set<Actor>} company
 * @returns {Actor[]} Those of othersOfAge given an Age of Old.
 */
const oldOthers = (company) => othersOfAge(company).filter((actor) => actor.system.age === "old");

/**
 * The Old lose d12 VIG as each Age ends, and a quiet death comes to any it
 * takes to VIG 0 (p17): every NPC in the world given an Age of Old, and every
 * Old Knight the Referee plays, on one card. The Company's own Old are taken
 * care of as the Age turns for them. The Season's restoring (restoreOthers) is
 * written with the toll, so each is written once.
 * @param {Set<Actor>} company
 * @returns {Promise<object[]>} The card's entries.
 */
async function npcsOldAge(company) {
	const old = oldOthers(company);
	if (!old.length) return [];
	const rolls = [];
	const entries = [];
	const updates = [];
	for (const actor of old) {
		const { roll, max, lines, died } = await rollOldAge(actor);
		rolls.push(roll);
		const restored = restoredBySeason(actor, company) ? seasonRest(actor) : {};
		const vig = restored["system.virtues.vig.value"] ?? actor.system.virtues.vig.value;
		updates.push({ _id: actor.id, ...restored, "system.virtues.vig.max": max, "system.virtues.vig.value": Math.min(vig, max), ...died });
		entries.push({ name: actor.name, lines });
	}
	// Every one a world actor, so one write takes them all.
	await Actor.updateDocuments(updates, causedBy("age"));
	await postCard(null, "report", { title: t("time.aging.oldNpcs"), tagline: calendarLabel(getCalendar()), entries }, { rolls });
	return entries;
}

/**
 * A new Age of the world (p17): those ticked to grow a stage older, Young to
 * Mature or Mature to Old, reroll their Virtues for it, whether or not they
 * took part in the turn. Anybody else in the world given an Age is asked about
 * afterwards, ticked, only where there is somebody.
 * @param {Actor[]} actors Those who grow older, as ticked on their rows when the Age turned.
 * @param {Set<Actor>} company Everybody in the Company, whom the Age's turn has seen to already.
 * @param {Set<Actor>} asked Those left out of the turn whose rows already asked, so they aren't asked about again.
 */
async function growOlder(actors, company, asked) {
	await npcsOldAge(company);
	const npcs = othersOfAge(company).filter((actor) => olderAge(actor.system.age) && !asked.has(actor));
	// Ticked, since some twenty years have gone by for them too (p203). The Referee unticks any who stay as they were.
	const others = npcs.length
		? await chooseCompany({
			title: t("time.aging.title"),
			icon: "fa-solid fa-hourglass-half",
			intro: t("time.aging.newAgeOthers"),
			ok: t("time.aging.roll"),
			present: npcs,
			onlyGiven: true
		})
		: [];
	const grown = [];
	for (const actor of [...actors, ...(others ?? []).map(({ actor }) => actor)]) {
		const age = olderAge(actor.system.age);
		if (age) grown.push({ actor, age, aged: await agedByRoll(actor, age) });
	}
	if (!grown.length) return;
	await updateActors(grown.map(({ actor, aged }) => [actor, aged.update]), causedBy("aging"));
	// One card at a time, so they stand in the order they were listed.
	for (const { actor, age, aged } of grown) await tellAging(actor, age, aged);
}

/**
 * Every Realm's resolved Myths but the Tutorial's practice Realm's, each owed a new Myth in its place now the
 * Season has turned (p27). Played alone, one the Company never met has no
 * name to give, as on the Toolkit: read off the whole Realm, since a Myth not
 * yet met keeps no roll to match its note by.
 * @returns {Promise<{scene: string, id: string|null, number: number, name: string}[]>}
 */
async function mythsToReplace() {
	const waiting = game.scenes.filter(isCampaignRealm)
		.flatMap((scene) => resolvedMyths(getRealm(scene).realm, getMythNotes(scene)).map((myth) => ({ scene, myth })));
	if (!waiting.length) return [];
	const index = await loadArtIndex();
	return waiting.map(({ scene, myth }) => ({
		scene: scene.id,
		id: myth.id ?? null,
		number: myth.number,
		name: mythKeptFromMe(myth, scene) ? t("solo.unknownMyth") : mythEntry(index, myth).name
	}));
}

/**
 * @param {Actor[]} domains
 * @param {import("../rules/time.js").Calendar} calendar Now.
 * @returns {string[]} One line naming every Domain's Grand Designs that are done, or none.
 */
function designsDoneNotices(domains, calendar) {
	const works = domains.flatMap((domain) => grandDesigns(domain.system.designs)
		.filter((design) => designDone(design, calendar))
		.map((design) => `${design.what || t(`domain.designs.scales.${design.scale}.label`)} (${domain.name})`));
	return works.length ? [t("time.due.designs", { works: works.join(", ") })] : [];
}

/**
 * @param {Actor[]} domains
 * @returns {string[]} A line for each Domain with a seat on its Council that must be filled standing empty.
 */
function emptySeatNotices(domains) {
	return domains.flatMap((domain) => {
		const seats = emptySeats(domain.system.council).map((seat) => t(`domain.council.${seat}.label`));
		return seats.length ? [t("time.due.emptySeats", { domain: domain.name, seats: seats.join(", ") })] : [];
	});
}

/**
 * Tell the table a new Season has begun, on a card painted in the Season's
 * colours, with what passed as it turned and what's due now it has: the
 * Crisis Roll and Drama in Court for every Domain (p20–21), any Council task
 * the Season has finished (p20), each resolved Myth's replacement (p27), and
 * every Knight's table that comes round with it.
 * @param {import("../rules/time.js").Calendar} calendar The new Season.
 * @param {object} report
 * @param {string} report.title
 * @param {object[]} report.entries
 * @param {string|null} [report.note]
 * @param {object} [options] For postCard.
 */
export async function announceSeason(calendar, { title, entries, note = null, kind = null }, options) {
	const domains = worldDomains();
	const due = crisisRollsDue(domains, calendar);
	const drama = dramaRollsDue(domains, calendar);
	// Council tasks whose Phase, Week or Season is up wait to be settled (p20).
	const tasks = tasksDueNotices(calendar);
	const myths = await mythsToReplace();
	const turnActions = refereeButtons(kind === "age" ? "ageCard" : "seasonCard");
	return postCard(null, "report", {
		tone: calendar.season,
		icon: SEASON_ICONS[calendar.season],
		title,
		tagline: calendarLabel(calendar),
		entries,
		due: [
			...(due.length ? [t("time.due.crisis", { domains: due.map((domain) => domain.name).join(", ") })] : []),
			...(drama.length ? [t("time.due.drama", { domains: drama.map((domain) => domain.name).join(", ") })] : []),
			...(myths.length ? [t("time.due.myths", { myths: myths.map((myth) => myth.name).join(", ") })] : []),
			// Seats left empty, which invite trouble (p204).
			...emptySeatNotices(domains),
			// Works whose time has come (p21), until they're struck off.
			...designsDoneNotices(domains, calendar),
			...tasks,
			...tableRenewalNotices(RENEWALS.season)
		],
		replaceMyths: myths.map((myth) => ({ ...myth, label: t("time.due.replaceMyth", { myth: myth.name }) })),
		hint: [note, t("time.unresolvedHint")].filter(Boolean).join(" "),
		undo: true,
		// What an optional rule has each Knight roll as the Season or the Age turns (actions/referee-extras.js).
		...(turnActions.length ? { refereeActions: turnActions } : {})
	}, options);
}

/**
 * @param {import("../rules/time.js").Calendar} calendar
 * @returns {string} Its Season's name, such as "Winter".
 */
const seasonName = (calendar) => t(`time.seasons.${calendar.season}`);

/**
 * Turn the Season (Between Seasons, p17): each Knight taking part has their
 * Virtues restored and chooses a pursuit. GMs only.
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
export function turnSeason() {
	return turnTime({
		newAge: false,
		next: nextSeason,
		kind: "season",
		label: "time.banner.months",
		icon: "fa-solid fa-leaf",
		pursuits: SEASON_PURSUITS,
		intro: (before, after) => t("time.seasonIntro", { season: seasonName(before), next: seasonName(after) }),
		turned: (after) => t("time.seasonTurned", { season: seasonName(after) })
	});
}

/**
 * Turn the Age (Between Ages, p17): each Knight taking part has their Virtues
 * restored, gains 1 Glory and chooses a pursuit, and the Old lose d12 VIG.
 * The new Age begins in Spring. GMs only.
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
export function turnAge() {
	return turnTime({
		newAge: true,
		next: nextAge,
		kind: "age",
		label: "time.banner.year",
		icon: "fa-solid fa-hourglass-end",
		pursuits: AGE_PURSUITS,
		intro: (_before, after) => t("time.ageIntro", { age: after.age }),
		turned: (after) => t("time.ageTurned", { age: after.age })
	});
}

/**
 * Advancing Time's Weeks step (p17): on to the Season's next event that
 * matters. The next of the Season's events comes to pass and a new
 * Morning dawns on it. The Realm's collection ends the Season, so reaching that
 * turns the Season instead. No Phase card is posted, since the event's own card
 * tells the table where the Company now stands. GMs only.
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
export async function weeksPass() {
	if (!game.user.isGM) return null;
	const calendar = getCalendar();
	const { next } = seasonEventsNow(calendar);
	if (!next) {
		ui.notifications.info(t("time.events.nothingLeft", { season: seasonName(calendar) }));
		return null;
	}
	if (next.collection) return turnSeason();

	// All it writes is noted, so the Referee can take it back.
	return captureAdvance("weeks", async () => {
		const after = nextDay(calendar);
		// The event's card is the only one the weeks post, so it says what falls due on the Morning they end on:
		// a Council task set for a Week (p20), and a Knight's table rolled again each Night or Day.
		const due = [...tasksDueNotices(after), ...tableRenewalNotices(RENEWALS.weeks)];
		if (!(await markSeasonEvent(next.key, { weeks: true, due }))) return null;
		await setCalendar(after);
		// Weeks away from their Holding make a ruler's return a long absence (p20).
		await markLongAbsences();
		await timeSkipped(after);
		return after;
	});
}

/**
 * Journey to a distant Realm (Distant Realms, p14), which normally sees the
 * Company arrive in the next Season. The Season turns as it does between
 * Seasons, but nobody chooses a pursuit, since the Knights are on the road
 * rather than guarding the Realm. If another Realm Scene is chosen as the
 * destination, it becomes the active Scene. GMs only.
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
export async function journeyToDistantRealm() {
	if (!game.user.isGM) return null;
	const realms = game.scenes.filter((scene) => isCampaignRealm(scene) && !scene.active);
	let destination = null;
	if (realms.length) {
		// One of many, so a radio list with one button. "Elsewhere" is never a Scene, so it travels without one.
		const elsewhere = { name: t("time.distant.elsewhere") };
		const choice = await chooseActor([...realms, elsewhere], {
			title: t("time.distant.title"),
			icon: "fa-solid fa-route",
			message: t("time.distant.where")
		});
		if (!choice) return null;
		destination = choice === elsewhere ? null : choice;
	}

	// The Season's turn and the arrival after it are noted as one advance, so one Undo takes back both.
	return captureAdvance("distant", () => journeyTo(destination));
}

/**
 * The journey once its destination is chosen, if there was one to choose.
 * @param {Scene|null} destination
 * @returns {Promise<import("../rules/time.js").Calendar|null>}
 */
async function journeyTo(destination) {
	// The Company dialog escapes its intro itself.
	const where = destination?.name ?? t("time.distant.aDistantRealm");
	const after = await turnTime({
		newAge: false,
		next: nextSeason,
		kind: "distant",
		label: "time.distant.title",
		icon: "fa-solid fa-route",
		pursuits: [],
		intro: (_before, next) => t("time.distant.intro", { realm: where, season: seasonName(next) }),
		turned: (next) => t("time.distant.arrived", { season: seasonName(next) }),
		note: t("time.distant.note", { realm: where }),
		// Rolled once the Company stands in the Realm it travelled to.
		weather: false
	});
	// Gone to another Realm, every ruler riding with the Company is away from their Holding, even
	// one who set out from its hex, and comes home from a long absence (p20).
	if (!after) return null;
	await markLongAbsences({ leaving: true });
	if (destination) await destination.activate();
	await phaseWeather(after);
	return after;
}

/**
 * Virtue Loss from hardship on the road (Travel, p18): everybody ticked loses
 * d6 from the Virtue it costs. GMs only.
 * @param {string} key One of HARDSHIPS.
 * @returns {Promise<object[]|null>}
 */
export async function sufferHardship(key) {
	if (!game.user.isGM) return null;
	const hardship = HARDSHIPS.find((candidate) => candidate.key === key);
	if (!hardship) return null;

	const name = t(`time.hardship.kinds.${key}.label`);
	// Somebody who needs no food, warmth or sleep isn't listed for the want of them, and is named as left out (p122).
	// Nor is a Squire whose home hardened them to it, where the world has such Squires.
	const reaches = (actor) => hardshipReaches(key, { spared: hardshipsSpared(actor) });
	const left = companyKnights().filter((actor) => inCompany(actor) && !reaches(actor));
	// Winter's cold and lost sleep reach a Knight's steed and followers too (p18), listed under the Knight.
	const company = await chooseCompany({
		title: name,
		icon: "fa-solid fa-person-hiking",
		intro: [
			t(`time.hardship.kinds.${key}.hint`),
			t("time.hardship.intro"),
			...sparedLines(left, [key])
		].join(" "),
		ok: t("time.hardship.roll"),
		include: reaches,
		companions: hardship.anybody
	});
	if (!company) return null;
	if (!company.length) {
		ui.notifications.info(t("time.hardship.none"));
		return null;
	}
	return hardshipFor(hardship, company.map(({ actor }) => actor));
}

/**
 * Everybody given loses d6 from one Virtue, told on one card. What a hardship
 * of the road costs (p17), and what pushing through a Hazard costs as well
 * (p14), which is no hardship of the book's own list.
 * @param {Actor[]} actors
 * @param {string} virtue One of VIRTUES.
 * @param {object} words
 * @param {string} words.title Heads the card.
 * @returns {Promise<object[]>} The card's entries.
 */
export async function virtueLoss(actors, virtue, { title }) {
	const rolls = [];
	const entries = [];
	const updates = [];
	for (const actor of actors) {
		const { update, taken } = await rollVirtueLosses(actor, [{ virtue }]);
		if (!taken.length) continue;
		const [loss] = taken;
		rolls.push(loss.roll);
		updates.push([actor, update]);
		entries.push({ name: actor.name, lines: [lostLine(loss)] });
	}
	await updateActors(updates, causedBy("hardship"));
	await postCard(null, "report", { title, tagline: calendarLabel(getCalendar()), entries, hint: t("time.hardship.notDamage") }, { rolls });
	return entries;
}

/**
 * The d6 one of the book's own hardships costs (p17).
 * @param {{key: string, virtue: string}} hardship From HARDSHIPS.
 * @param {Actor[]} actors
 * @returns {Promise<object[]>} The card's entries, headed by the hardship's own name.
 */
export const hardshipFor = (hardship, actors) =>
	virtueLoss(actors, hardship.virtue, { title: t(`time.hardship.kinds.${hardship.key}.label`) });

/**
 * Change a character's Age. Growing Mature or Old offers a fresh d12+d6 for
 * each Virtue, the higher kept by the Mature and the lower by the Old.
 * @param {Actor} actor
 * @param {string} age One of AGES.
 */
export async function changeAge(actor, age) {
	if (!AGES.includes(age) || age === actor.system.age) return null;
	const steps = agingSteps(actor.system.age, age);
	if (!steps.length) return actor.update({ "system.age": age });

	const choice = await chooseDialog({
		title: t("time.aging.title"),
		icon: "fa-solid fa-hourglass-half",
		message: t("time.aging.intro", { name: escapeHTML(actor.name), age: t(`age.${age}`) }),
		buttons: [
			{ action: "roll", label: t("time.aging.roll"), icon: "fa-solid fa-dice", default: true },
			{ action: "skip", label: t("time.aging.skip"), icon: "fa-solid fa-forward" }
		]
	});
	if (choice === "skip") return skipAging(actor, age);
	if (choice !== "roll") return null;
	return rollAging(actor, age);
}

/**
 * Who somebody was before they grew older, kept only where the world rolls on
 * Between the Ages, one of whose entries has them stay as they were.
 * @param {Actor} actor As they still are.
 * @param {string} to The Age they grow into.
 * @returns {object} To spread into the update that makes them older.
 */
const agedFrom = (actor, to) => (betweenEventsOn()
	? { [`flags.${SYSTEM_ID}.${AGED_FROM_FLAG}`]: { from: actor.system.age, to, age: getCalendar().age, virtues: Object.fromEntries(VIRTUES.map((key) => [key, { value: actor.system.virtues[key].value, max: actor.system.virtues[key].max }])) } }
	: {});

/**
 * Grow a character older with their Virtues as they are. Their thread still
 * says they aged, with no rolls under it.
 * @param {Actor} actor
 * @param {string} age One of AGES, older than theirs.
 * @returns {Promise<Actor>}
 */
async function skipAging(actor, age) {
	await actor.update({ "system.age": age, ...agedFrom(actor, age) }, causedBy("aging"));
	await timelineAged(actor, age);
	return actor;
}

/**
 * Roll what growing older makes of a character: each Virtue on d12+d6 for each
 * Age they grow into. Nothing is written.
 * @param {Actor} actor
 * @param {string} age One of AGES, older than theirs.
 * @returns {Promise<{update: object, scores: Record<string, {value: number, max: number}>, steps: string[], rolls: Roll[], lines: object[]}>}
 */
async function agedByRoll(actor, age) {
	const steps = agingSteps(actor.system.age, age);
	const scores = Object.fromEntries(VIRTUES.map((key) => [key, { value: actor.system.virtues[key].value, max: actor.system.virtues[key].max }]));
	const rolls = [];
	const lines = [];
	for (const step of steps) {
		for (const key of VIRTUES) {
			const roll = await new Roll(AGING_VIRTUE_ROLL).evaluate();
			rolls.push(roll);
			const aged = agedScore(scores[key], roll.total, step);
			lines.push({
				label: t("time.aging.line", { age: t(`age.${step}`), virtue: t(`virtues.${key}.abbr`) }),
				value: t("time.aging.value", { rolled: roll.total, from: scores[key].max, to: aged.max }),
				text: true
			});
			scores[key] = aged;
		}
	}

	const update = { "system.age": age, ...agedFrom(actor, age) };
	for (const key of VIRTUES) {
		update[`system.virtues.${key}.max`] = scores[key].max;
		update[`system.virtues.${key}.value`] = scores[key].value;
	}
	return { update, scores, steps, rolls, lines };
}

/**
 * Tell the table, and their thread, how a character has grown older.
 * @param {Actor} actor
 * @param {string} age What they are now.
 * @param {Awaited<ReturnType<typeof agedByRoll>>} aged
 * @returns {Promise<unknown>}
 */
function tellAging(actor, age, { steps, rolls, lines }) {
	return Promise.all([
		timelineAged(actor, age, lines.map(({ label, value }) => `${label}: ${value}`)),
		postCard(actor, "creation", {
			title: t("time.aging.title"),
			tagline: steps.map((step) => t(`time.aging.${step}`)).join(" · "),
			lines
		}, { rolls })
	]);
}

/**
 * Grow a character older, rerolling their Virtues, and tell the table on one card.
 * @param {Actor} actor
 * @param {string} age One of AGES, older than theirs.
 * @returns {Promise<Record<string, {value: number, max: number}>>} Their Virtues now.
 */
export async function rollAging(actor, age) {
	const aged = await agedByRoll(actor, age);
	await actor.update(aged.update, causedBy("aging"));
	await tellAging(actor, age, aged);
	return aged.scores;
}
