/**
 * Mythic Rivers at the table (rules/mythic-rivers.js): the world setting that
 * brings them in, and the three things it adds to the Referee's rolls: River
 * Travel, River Crossing, and a Rough Crossing, which takes its VIG from
 * whoever makes it and says where the river carries those it sweeps away. Off
 * by default: it follows a post on the blog of Chris McDowall, who made
 * Mythic Bastionland.
 */
import { postCard, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { RIVER_FOLLOW_ON, ROUGH_CROSSING_AGAIN, ROUGH_CROSSING_LOSS, readRiver, roughCrossing, sweptAway } from "../rules/mythic-rivers.js";
import { SYSTEM_ID } from "../system-id.js";
import { updateActors } from "./actor-updates.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { causedBy } from "./ledger.js";
import { addRefereeRoll } from "./referee-extras.js";
import { chooseCompany } from "./time.js";

/** The world setting that brings Mythic Rivers in. */
export const MYTHIC_RIVERS_SETTING = "mythicRivers";

/** @returns {boolean} Whether Mythic Rivers are in use. */
export const mythicRiversOn = () => read(MYTHIC_RIVERS_SETTING, false) === true;

const RIVER_ICON = "fa-solid fa-water";

/** Register the setting, and its three rolls among the Referee's. Called during init. */
export function registerMythicRivers() {
	game.settings.register(SYSTEM_ID, MYTHIC_RIVERS_SETTING, {
		name: "bastionland.mythicRivers.setting.name",
		hint: "bastionland.mythicRivers.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false
	});
	for (const [key, run] of [["riverTravel", rollRiverTravel], ["riverCrossing", rollRiverCrossing], ["roughCrossing", makeRoughCrossing]]) {
		addRefereeRoll({ key, name: `mythicRivers.${key}.name`, detail: `mythicRivers.${key}.detail`, icon: RIVER_ICON, shown: mythicRiversOn, run });
	}
}

const d6 = () => new Roll("1d6").evaluate();

/**
 * Post one of the river's rolls as the Referee's other tables are posted.
 * @param {string} key Whose words head the card: "riverTravel" or "riverCrossing".
 * @param {Roll[]} rolls The first is the one the card shows.
 * @param {string} result
 * @returns {Promise<unknown>}
 */
const postRiverRoll = (key, rolls, result) => postCard(null, "referee-roll", {
	name: t(`mythicRivers.${key}.name`),
	page: null,
	d6: rolls[0].total,
	hint: `${t(`mythicRivers.${key}.hint`)} ${t("mythicRivers.credit")}`,
	result
}, { rolls });

/**
 * Roll River Travel as a Company sets out to cruise a small or wild river,
 * and whichever table a bad roll goes on to. GMs only.
 * @returns {Promise<{d6: number, result: string, then: string|null}|null>}
 */
export async function rollRiverTravel() {
	if (!game.user.isGM || !mythicRiversOn()) return null;
	const roll = await d6();
	const result = readRiver("travel", roll.total);
	const rolls = [roll];
	const said = [t(`mythicRivers.tables.travel.${result}`)];
	let then = null;
	const next = RIVER_FOLLOW_ON[result];
	if (next) {
		const second = await d6();
		rolls.push(second);
		then = readRiver(next, second.total);
		said.push(t("mythicRivers.rolled", { d6: second.total, text: t(`mythicRivers.tables.${next}.${then}`) }));
	}
	await postRiverRoll("riverTravel", rolls, said.join(" "));
	return { d6: roll.total, result, then };
}

/**
 * Roll River Crossing where the Company knows of no crossing. GMs only.
 * @returns {Promise<{d6: number, result: string}|null>}
 */
export async function rollRiverCrossing() {
	if (!game.user.isGM || !mythicRiversOn()) return null;
	const roll = await d6();
	const result = readRiver("crossing", roll.total);
	await postRiverRoll("riverCrossing", [roll], t(`mythicRivers.tables.crossing.${result}`));
	return { d6: roll.total, result };
}

/**
 * Where the river carries somebody it swept away, and what its mercy leaves
 * them, each rolled as it's asked for.
 * @returns {Promise<{rolls: Roll[], lines: string[]}>}
 */
async function sweep() {
	const rolls = [];
	const rolled = async () => {
		const roll = await d6();
		rolls.push(roll);
		return roll.total;
	};
	const how = readRiver("swept", await rolled());
	const { hexes, mercy } = sweptAway(how);
	const lines = [hexes === 1 ? t("mythicRivers.swept.near") : t("mythicRivers.swept.far", { hexes: await rolled() })];
	if (mercy) {
		const left = readRiver("mercy", await rolled());
		lines.push(left === "wakes" ? t("mythicRivers.mercy.wakes", { phases: await rolled() }) : t(`mythicRivers.mercy.${left}`));
	}
	return { rolls, lines };
}

/**
 * A Rough Crossing: the Referee says who makes it, steeds and followers
 * among them, and each loses a d6 of VIG, a 6 rolled again and added.
 * Whoever that leaves at VIG 0 is swept away, and the card says where the
 * river leaves them. GMs only.
 * @returns {Promise<{name: string, lines: string[]}[]|null>} The card's entries, or null with nobody ticked.
 */
export async function makeRoughCrossing() {
	if (!game.user.isGM || !mythicRiversOn()) return null;
	const title = t("mythicRivers.roughCrossing.name");
	const company = await chooseCompany({ title, icon: RIVER_ICON, intro: t("mythicRivers.roughCrossing.intro"), ok: t("mythicRivers.roughCrossing.roll"), companions: true });
	if (!company?.length) return null;
	const rolls = [];
	const entries = [];
	const updates = [];
	for (const { actor } of company) {
		const vig = actor.system.virtues?.vig?.value;
		if (typeof vig !== "number") continue;
		const dice = [];
		// A 6 is rolled again, and again: stopped long before the dice could run on for ever.
		do {
			const roll = await new Roll(ROUGH_CROSSING_LOSS).evaluate();
			rolls.push(roll);
			dice.push(roll.total);
		} while (dice.at(-1) === ROUGH_CROSSING_AGAIN && dice.length < 20);
		const { loss, to, swept } = roughCrossing(dice, vig);
		updates.push([actor, { "system.virtues.vig.value": to }]);
		const lines = [t("time.hardship.lost", { amount: loss, virtue: t("virtues.vig.abbr"), from: vig, to })];
		if (dice.length > 1) lines.push(t("mythicRivers.roughCrossing.again", { dice: dice.join(" + ") }));
		if (swept) {
			const carried = await sweep();
			rolls.push(...carried.rolls);
			lines.push(t("mythicRivers.swept.away"), ...carried.lines);
		}
		entries.push({ name: actor.name, lines });
	}
	if (!entries.length) return null;
	await updateActors(updates, causedBy("hardship"));
	await postCard(null, "report", { title, tagline: calendarLabel(getCalendar()), entries, hint: `${t("mythicRivers.roughCrossing.hint")} ${t("mythicRivers.credit")}` }, { rolls });
	return entries;
}
