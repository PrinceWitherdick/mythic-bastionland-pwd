/**
 * The long tables from the author's blog at the table (rules/blog-tables.js):
 * the world settings that bring each in, the d66 every Knight rolls as a
 * Season or an Age turns, the d66 that says how somebody died of old age, and
 * the d6 and d12 that say something more about a new Squire. Each is off by
 * default: they follow posts on the blog of Chris McDowall, who made Mythic
 * Bastionland, and their entries are his words.
 */
import { postCard, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { SQUIRE_FEAT_FLAG, d66, squireDetail } from "../rules/blog-tables.js";
import { isKnight } from "../rules/knight-types.js";
import { escapeHTML } from "../rules/text.js";
import { SYSTEM_ID } from "../system-id.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { addRefereeRoll } from "./referee-extras.js";
import { chooseCompany } from "./time.js";

/** The world settings that bring each table in. */
export const BETWEEN_EVENTS_SETTING = "betweenEvents";
export const HOW_THEY_DIED_SETTING = "howTheyDied";
export const SQUIRE_DETAILS_SETTING = "squireDetails";

const on = (setting) => read(setting, false) === true;

/** @returns {boolean} Whether each Knight rolls for what befell them as a Season or an Age turns. */
export const betweenEventsOn = () => on(BETWEEN_EVENTS_SETTING);

/** @returns {boolean} Whether a death of old age says how they died. */
export const howTheyDiedOn = () => on(HOW_THEY_DIED_SETTING);

/** @returns {boolean} Whether a new Squire rolls for something more about them. */
export const squireDetailsOn = () => on(SQUIRE_DETAILS_SETTING);

const BETWEEN_ICON = "fa-solid fa-hourglass-half";
const DEATH_ICON = "fa-solid fa-skull";

/** Register the settings, and what each adds to the Referee's rolls. Called during init. */
export function registerBlogTables() {
	for (const key of [BETWEEN_EVENTS_SETTING, HOW_THEY_DIED_SETTING, SQUIRE_DETAILS_SETTING]) {
		game.settings.register(SYSTEM_ID, key, {
			name: `bastionland.blogTables.settings.${key}.name`,
			hint: `bastionland.blogTables.settings.${key}.hint`,
			scope: "world",
			config: true,
			type: Boolean,
			default: false
		});
	}
	for (const table of ["betweenSeasons", "betweenAges"]) {
		addRefereeRoll({ key: table, name: `blogTables.${table}.name`, detail: `blogTables.${table}.detail`, icon: BETWEEN_ICON, shown: betweenEventsOn, run: () => betweenEvents(table) });
	}
	addRefereeRoll({ key: "howTheyDied", name: "blogTables.howTheyDied.name", detail: "blogTables.howTheyDied.detail", icon: DEATH_ICON, shown: howTheyDiedOn, run: rollHowTheyDied });
}

/**
 * Roll a d66 on one of the tables: two d6, the first the tens.
 * @param {string} table One of D66_TABLES.
 * @returns {Promise<{rolls: Roll[], d66: number, text: string}>}
 */
async function rollD66(table) {
	const rolls = [await new Roll("1d6").evaluate(), await new Roll("1d6").evaluate()];
	const result = d66(rolls[0].total, rolls[1].total);
	return { rolls, d66: result, text: t(`blogTables.${table}.entries.${result}`) };
}

/**
 * Ask who rolls for what befell them as the Season or the Age turned, roll a
 * d66 for each, and tell the table on one card. Nothing is taken off a sheet:
 * what an entry calls for is the table's to roll. GMs only.
 * @param {"betweenSeasons"|"betweenAges"} table
 * @returns {Promise<{name: string, lines: string[]}[]|null>} The card's entries; null with nobody ticked, or while the tables aren't in use.
 */
export async function betweenEvents(table) {
	if (!game.user.isGM || !betweenEventsOn()) return null;
	const title = t(`blogTables.${table}.name`);
	const company = await chooseCompany({ title, icon: BETWEEN_ICON, intro: t("blogTables.between.intro"), ok: t("blogTables.between.roll"), include: isKnight });
	if (!company?.length) return null;
	const rolls = [];
	const entries = [];
	for (const { actor } of company) {
		const rolled = await rollD66(table);
		rolls.push(...rolled.rolls);
		entries.push({ name: actor.name, lines: [t("blogTables.d66", { d66: rolled.d66, text: rolled.text })] });
	}
	await postCard(null, "report", {
		title,
		tagline: calendarLabel(getCalendar()),
		entries,
		hint: `${t("blogTables.between.hint", { span: t(`blogTables.between.spans.${table}`) })} ${t("blogTables.credit")}`
	}, { rolls });
	return entries;
}

/**
 * How somebody who has just died of old age met their end, for the line that
 * says they died.
 * @returns {Promise<{line: string, rolls: Roll[]}|null>} Null while the table isn't in use.
 */
export async function howTheyDied() {
	if (!howTheyDiedOn()) return null;
	const rolled = await rollD66("howTheyDied");
	return { line: t("blogTables.howTheyDied.line", { d66: rolled.d66, text: rolled.text }), rolls: rolled.rolls };
}

/**
 * Roll How Did They Die? for the Referee alone, as one of the Referee's rolls. GMs only.
 * @returns {Promise<{d66: number}|null>}
 */
export async function rollHowTheyDied() {
	if (!game.user.isGM || !howTheyDiedOn()) return null;
	const rolled = await rollD66("howTheyDied");
	await postCard(null, "referee-roll", {
		name: t("blogTables.howTheyDied.name"),
		page: null,
		d6: rolled.d66,
		hint: `${t("blogTables.howTheyDied.cardHint")} ${t("blogTables.credit")}`,
		result: `${rolled.text}.`
	}, { rolls: rolled.rolls, mode: "gm" });
	return { d66: rolled.d66 };
}

/**
 * @typedef {object} SquireMore What a new Squire's d6 and d12 add to them.
 * @property {Roll[]} rolls
 * @property {{label: string, value: string, text: boolean}} line For the card that says they were taken, marked as words rather than a score.
 * @property {Record<string, number>} virtues Their Virtues, with any the entry raises.
 * @property {object[]} items The Ability that says it, and anything it has them carry.
 * @property {object[]} ponyItems What it gives their pony.
 * @property {object} flags Actor flags it sets.
 */

/**
 * Roll something more about a new Squire, and work out what it puts on their sheet.
 * @param {Record<string, number>} virtues Their Virtues as rolled.
 * @returns {Promise<SquireMore|null>} Null while the table isn't in use.
 */
export async function rollSquireDetail(virtues) {
	if (!squireDetailsOn()) return null;
	const rolls = [await new Roll("1d6").evaluate(), await new Roll("1d12").evaluate()];
	const detail = squireDetail(rolls[0].total, rolls[1].total);
	const title = t(`blogTables.squire.sets.${detail.set}.title`);
	const text = t(`blogTables.squire.sets.${detail.set}.entries.${detail.entry}`);
	const items = [{ type: "ability", name: title, system: { description: `<p>${escapeHTML(text)}</p><p><em>${escapeHTML(t("blogTables.credit"))}</em></p>` } }];
	if (detail.item) items.push({ type: detail.item.type, name: t(`blogTables.squire.items.${detail.set}-${detail.entry}`), system: { ...structuredClone(detail.item.system), equipped: true } });
	// Raised to the mark, never lowered to it.
	const raised = detail.virtue ? { ...virtues, [detail.virtue.key]: Math.max(virtues[detail.virtue.key] ?? 0, detail.virtue.to) } : { ...virtues };
	return {
		rolls,
		line: { label: t("blogTables.squire.rolled", { d6: detail.set, d12: detail.entry }), value: text, text: true },
		virtues: raised,
		items,
		ponyItems: detail.ponyTrample ? [{ type: "weapon", name: t("blogTables.squire.trample"), system: { damage: detail.ponyTrample, trample: true, equipped: true } }] : [],
		flags: detail.feat ? { [SYSTEM_ID]: { [SQUIRE_FEAT_FLAG]: detail.feat } } : {}
	};
}
