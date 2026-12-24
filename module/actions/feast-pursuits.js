/**
 * Feast Pursuits at the table (rules/feast-pursuits.js): the world setting
 * that brings them in, and the roll itself, each Knight's pursuit chosen in
 * the window that asks who takes part. Off by default, as they aren't the
 * book's: they follow a post on the blog of Chris McDowall, who made Mythic
 * Bastionland.
 */
import { renderOpenWindows } from "../apps/ui.js";
import { postCard, registerCardButtons, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { FEAST_PURSUITS, FEAST_PURSUITS_SETTING, feastOutcome } from "../rules/feast-pursuits.js";
import { SYSTEM_ID } from "../system-id.js";
import { updateActors } from "./actor-updates.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { causedBy } from "./ledger.js";
import { evaluateSave } from "./saves.js";
import { chooseCompany } from "./time.js";
import { rollVirtueLosses } from "./virtue-loss.js";

export { FEAST_PURSUITS_SETTING };

/** @returns {boolean} Whether Feast Pursuits are in use. */
export const feastPursuitsOn = () => read(FEAST_PURSUITS_SETTING, false) === true;

/** Register the setting. Called during init. */
export function registerFeastPursuits() {
	game.settings.register(SYSTEM_ID, FEAST_PURSUITS_SETTING, {
		name: "bastionland.feastPursuits.setting.name",
		hint: "bastionland.feastPursuits.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		onChange: () => renderOpenWindows("bastionland-gm-toolkit")
	});
	// The button a feast's or a mass's own card carries for the Referee (actions/season-events.js).
	registerCardButtons({ selector: "[data-feast-pursuits]", gmOnly: true, handler: () => feastPursuits() });
}

/**
 * Ask what each of the Company gave the feast to, roll a d6 for each, and tell
 * the table how it went on one card. Taking Mirth too far costs a d12 from
 * each Virtue, taken here, and each Save a result calls for is rolled and
 * told beside it. The one Save made unseen, for a Charm that went well, goes
 * to the Referees alone on a card of its own. GMs only.
 * @returns {Promise<{name: string, lines: string[]}[]|null>} The card's entries, or null if nobody took part.
 */
export async function feastPursuits() {
	if (!game.user.isGM) return null;
	const company = await chooseCompany({
		title: t("feastPursuits.title"),
		icon: "fa-solid fa-champagne-glasses",
		intro: t("feastPursuits.intro"),
		ok: t("feastPursuits.roll"),
		pursuits: [...FEAST_PURSUITS]
	});
	const guests = (company ?? []).filter(({ pursuit }) => FEAST_PURSUITS.includes(pursuit));
	if (!guests.length) {
		if (company) ui.notifications.info(t("feastPursuits.nobody"));
		return null;
	}
	const rolls = [];
	const entries = [];
	const updates = [];
	const unseen = { rolls: [], entries: [] };
	for (const { actor, pursuit } of guests) {
		const roll = await new Roll("1d6").evaluate();
		rolls.push(roll);
		const { result, losses, save } = feastOutcome(pursuit, roll.total);
		const lines = [t("feastPursuits.line", { pursuit: t(`time.pursuits.${pursuit}.label`), d6: roll.total, result: t(`feastPursuits.results.${pursuit}.${result}`) })];
		if (losses.length) {
			const { update, taken } = await rollVirtueLosses(actor, losses);
			rolls.push(...taken.map((loss) => loss.roll));
			lines.push(...taken.map(({ virtue, roll: lost, from, to }) => t("time.hardship.lost", { amount: lost.total, virtue: t(`virtues.${virtue}.abbr`), from, to })));
			if (taken.length) updates.push([actor, update]);
		}
		// Somebody with no Virtues to Save with, as a guest written in by hand may be, makes none.
		if (save && typeof actor.system.virtues?.[save.virtue]?.value === "number") {
			const made = await evaluateSave(actor, save.virtue);
			const said = t(`feastPursuits.saves.${pursuit}.${result}.${made.passed ? "passed" : "failed"}`, { virtue: t(`virtues.${save.virtue}.abbr`), total: made.roll.total, target: made.value });
			if (save.secret) {
				unseen.rolls.push(made.roll);
				unseen.entries.push({ name: actor.name, lines: [said] });
			} else {
				rolls.push(made.roll);
				lines.push(said);
			}
		}
		entries.push({ name: actor.name, lines });
	}
	if (updates.length) await updateActors(updates, causedBy("feast"));
	const tagline = calendarLabel(getCalendar());
	await postCard(null, "report", { title: t("feastPursuits.title"), tagline, entries, hint: t("feastPursuits.hint") }, { rolls });
	if (unseen.entries.length) {
		await postCard(null, "report", { title: t("feastPursuits.unseen.title"), tagline, entries: unseen.entries, hint: t("feastPursuits.unseen.hint") }, { rolls: unseen.rolls, mode: "gm" });
	}
	return entries;
}
