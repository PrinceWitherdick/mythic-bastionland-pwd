/**
 * The long tables from the author's blog at the table (rules/blog-tables.js):
 * the world settings that bring each in, the d66 every Knight rolls as a
 * Season or an Age turns, the d66 that says how somebody died of old age, and
 * the d6 and d12 that say something more about a new Squire. Each is off by
 * default: they follow posts on the blog of Chris McDowall, who made Mythic
 * Bastionland, and their entries are his words.
 */
import { postCard, t } from "../chat/cards.js";
import { blogRuleOn, registerBlogRule, ruleFlag } from "../blog-setting.js";
import { SQUIRE_FEAT_FLAG, SQUIRE_SPARES_FLAG, d66, squireDetail } from "../rules/blog-tables.js";
import { rollKnightName } from "../rules/knight-names.js";
import { companionActorData } from "../rules/property.js";
import { SQUIRE_GUARD, SQUIRE_VIRTUE_ROLL } from "../rules/squires.js";
import { VIRTUES } from "../rules/virtues.js";
import { isKnight } from "../rules/knight-types.js";
import { creditedParagraphs } from "../rules/text.js";
import { SYSTEM_ID } from "../system-id.js";
import { betweenButtons, registerBetweenEvents } from "./between-events.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { addRefereeRoll } from "./referee-extras.js";
import { chooseCompany } from "./time.js";

/** The world settings that bring each table in. */
export const BETWEEN_EVENTS_SETTING = "betweenEvents";
export const HOW_THEY_DIED_SETTING = "howTheyDied";
export const SQUIRE_DETAILS_SETTING = "squireDetails";

/** @returns {boolean} Whether each Knight rolls for what befell them as a Season or an Age turns. */
export const betweenEventsOn = () => blogRuleOn(BETWEEN_EVENTS_SETTING);

/** @returns {boolean} Whether a death of old age says how they died. */
export const howTheyDiedOn = () => blogRuleOn(HOW_THEY_DIED_SETTING);

/** @returns {boolean} Whether a new Squire rolls for something more about them. */
export const squireDetailsOn = () => blogRuleOn(SQUIRE_DETAILS_SETTING);

/**
 * @param {Actor|null|undefined} actor
 * @returns {string|null} The hardship their home as a Squire hardened them to, while the world has such Squires.
 */
export const sparedBySquire = (actor) => ruleFlag(SQUIRE_DETAILS_SETTING, actor, SQUIRE_SPARES_FLAG);

const BETWEEN_ICON = "fa-solid fa-hourglass-half";
const DEATH_ICON = "fa-solid fa-skull";

/** Register the settings, and what each adds to the Referee's rolls. Called during init. */
export function registerBlogTables() {
	for (const key of [BETWEEN_EVENTS_SETTING, HOW_THEY_DIED_SETTING, SQUIRE_DETAILS_SETTING]) registerBlogRule(key, `blogTables.settings.${key}`);
	for (const [table, card] of [["betweenSeasons", "seasonCard"], ["betweenAges", "ageCard"]]) {
		addRefereeRoll({ key: table, at: { [card]: 1 }, name: `blogTables.${table}.name`, detail: `blogTables.${table}.detail`, icon: BETWEEN_ICON, shown: betweenEventsOn, run: () => betweenEvents(table) });
	}
	registerBetweenEvents();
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
 * d66 for each, and tell the table on one card. The roll takes nothing off a
 * sheet: what an entry leaves behind that a sheet or the Realm can hold is a
 * button under it (actions/between-events.js), and the rest is the table's. GMs only.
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
		entries.push({ name: actor.name, lines: [t("blogTables.d66", { d66: rolled.d66, text: rolled.text })], acts: betweenButtons(actor, table, rolled.d66) });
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
 * @property {object[]} followers NPC data for a beast or kin who came with them.
 * @property {{label: string, value: string, text: boolean}[]} followerLines What the card says of those rolled.
 * @property {number|null} scarDie The die for a Scar they have already, to roll once they're made.
 */

/**
 * The beast or the kin a new Squire's entry has beside them, as an NPC. Kin
 * are rolled as a Squire is (p7), but carry no weapon, nor ride.
 * @param {ReturnType<typeof squireDetail>} detail
 * @param {string} text The entry, for the NPC's notes.
 * @param {Roll[]} rolls Where any dice thrown for them go.
 * @returns {Promise<object|null>}
 */
async function squireFollower({ beast, kin }, text, rolls) {
	const notes = [text, t("blogTables.credit")];
	if (beast) {
		const name = t(`blogTables.squire.beasts.${beast.key}.name`);
		return companionActorData({ name, stats: beast.stats, armour: 0, attacks: [{ name: t(`blogTables.squire.beasts.${beast.key}.attack`), damage: beast.attack }], notes });
	}
	if (!kin) return null;
	const stats = { guard: SQUIRE_GUARD };
	for (const key of VIRTUES) {
		const roll = await new Roll(SQUIRE_VIRTUE_ROLL).evaluate();
		rolls.push(roll);
		stats[key] = roll.total;
	}
	return companionActorData({ name: t(`blogTables.squire.kin.${kin}`, { name: rollKnightName(Math.random, []) }), stats, armour: 0, notes });
}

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
	const items = [{ type: "ability", name: title, system: { description: creditedParagraphs(t("blogTables.credit"), text) } }];
	if (detail.item) items.push({ type: detail.item.type, name: t(`blogTables.squire.items.${detail.set}-${detail.entry}`), system: { ...structuredClone(detail.item.system), equipped: true } });
	const follower = await squireFollower(detail, text, rolls);
	// Raised to the mark, never lowered to it.
	const raised = detail.virtue ? { ...virtues, [detail.virtue.key]: Math.max(virtues[detail.virtue.key] ?? 0, detail.virtue.to) } : { ...virtues };
	return {
		rolls,
		line: { label: t("blogTables.squire.rolled", { d6: detail.set, d12: detail.entry }), value: text, text: true },
		virtues: raised,
		items,
		ponyItems: detail.ponyTrample ? [{ type: "weapon", name: t("blogTables.squire.trample"), system: { damage: detail.ponyTrample, trample: true, equipped: true } }] : [],
		flags: detail.feat || detail.spares
			? { [SYSTEM_ID]: { ...(detail.feat ? { [SQUIRE_FEAT_FLAG]: detail.feat } : {}), ...(detail.spares ? { [SQUIRE_SPARES_FLAG]: detail.spares } : {}) } }
			: {},
		followers: follower ? [follower] : [],
		followerLines: follower ? [{ label: t("blogTables.squire.follower"), value: follower.name, text: true }] : [],
		scarDie: detail.scarDie
	};
}
