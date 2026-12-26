/**
 * Mythic Rivers at the table (rules/mythic-rivers.js): the world setting that
 * brings them in, and the three things it adds to the Referee's rolls: River
 * Travel, River Crossing, and a Rough Crossing, which takes its VIG from
 * whoever makes it and says where the river carries those it sweeps away. Off
 * by default: it follows a post on the blog of Chris McDowall, who made
 * Mythic Bastionland.
 */
import { inputDialog } from "../apps/ui.js";
import { playsActor, postCard, registerCardButtons, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { RIVER_KEEPS, ROUGH_CROSSING_AGAIN, ROUGH_CROSSING_LOSS, readBoat, readRiver, roughCrossing, sweptAway } from "../rules/mythic-rivers.js";
import { isNaturalWeapon } from "../rules/gambit-limits.js";
import { slainUpdate } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { updateActors } from "./actor-updates.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { announceFallenKnight } from "./fallen.js";
import { causedBy } from "./ledger.js";
import { addRefereeRoll } from "./referee-extras.js";
import { chooseCompany } from "./time.js";
import { lostLine } from "./virtue-loss.js";

/** The world setting that brings Mythic Rivers in. */
export const MYTHIC_RIVERS_SETTING = "mythicRivers";

/** @returns {boolean} Whether Mythic Rivers are in use. */
export const mythicRiversOn = () => blogRuleOn(MYTHIC_RIVERS_SETTING);

const RIVER_ICON = "fa-solid fa-water";

/** Whether the Company's boat is holed and not yet mended. Kept out of the settings window. */
export const BOAT_HOLED_SETTING = "riverBoatHoled";

const boatHoled = () => read(BOAT_HOLED_SETTING, false) === true;

/** Note whether the boat is holed, where that's news. */
const setBoatHoled = async (holed) => (boatHoled() === holed ? holed : game.settings.set(SYSTEM_ID, BOAT_HOLED_SETTING, holed));

/** What marks the Referee's buttons on a river's card, and the button of somebody it washed up. */
const RIVER_SELECTOR = "[data-river]";
const KEPT_SELECTOR = "[data-river-kept]";

/** What each of the Referee's buttons does. Each returns something truthy once done. */
const RIVER_ACTS = {
	again: { icon: "fa-solid fa-rotate-right", run: () => rollRiverTravel({ again: true }) },
	rough: { icon: RIVER_ICON, run: () => makeRoughCrossing() },
	mended: { icon: "fa-solid fa-hammer", run: () => setBoatHoled(false).then(() => postCard(null, "note", { icon: "fa-solid fa-hammer", text: t("mythicRivers.acts.isMended") })) }
};

/** @returns {{data: string, act: string, icon: string, label: string}} One of RIVER_ACTS as a card's button. */
const riverAct = (act) => ({ data: "river", act, icon: RIVER_ACTS[act].icon, label: t(`mythicRivers.acts.${act}`) });

/** Register the setting, its three rolls among the Referee's, and their cards' buttons. Called during init. */
export function registerMythicRivers() {
	registerBlogRule(MYTHIC_RIVERS_SETTING, "mythicRivers.setting");
	game.settings.register(SYSTEM_ID, BOAT_HOLED_SETTING, { scope: "world", config: false, type: Boolean, default: false });
	registerCardButtons({ selector: RIVER_SELECTOR, gmOnly: true, once: true, handler: (button) => RIVER_ACTS[button.dataset.river]?.run() });
	registerCardButtons({
		selector: KEPT_SELECTOR,
		once: true,
		mayPress: playsActor,
		handler: (button) => riverKeeps(fromUuidSync(button.dataset.actActor))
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
 * @param {string[]} [acts] Keys of RIVER_ACTS the card offers the Referee.
 * @returns {Promise<unknown>}
 */
const postRiverRoll = (key, rolls, result, acts = []) => postCard(null, "referee-roll", {
	name: t(`mythicRivers.${key}.name`),
	page: null,
	d6: rolls[0].total,
	hint: `${t(`mythicRivers.${key}.hint`)} ${t("mythicRivers.credit")}`,
	result,
	...(acts.length ? { acts: acts.map(riverAct) } : {})
}, { rolls });

/**
 * Roll River Travel as a Company sets out to cruise a small or wild river,
 * and whichever table a bad roll goes on to. A boat holed is remembered till
 * it's mended or wrecked. GMs only.
 * @param {{again?: boolean}} [options] Whether they try the whole distance after a dangerous stretch.
 * @returns {Promise<{d6: number, result: string, then: string|null}|null>}
 */
export async function rollRiverTravel({ again = false } = {}) {
	if (!game.user.isGM || !mythicRiversOn()) return null;
	const roll = await d6();
	const result = readRiver("travel", roll.total);
	const rolls = [roll];
	const said = [t(`mythicRivers.tables.travel.${result}`)];
	let then = null;
	// A Boat Disaster and a Boat Problem each have a table of their own.
	if (result !== "kind") {
		const second = await d6();
		rolls.push(second);
		const boat = readBoat(result, second.total, { holed: boatHoled(), again });
		then = boat.result;
		said.push(t(boat.worse ? "mythicRivers.rolledWorse" : "mythicRivers.rolled", { d6: second.total, text: t(`mythicRivers.tables.${result}.${then}`) }));
	}
	if (then === "damaged") await setBoatHoled(true);
	if (then === "destroyed") await setBoatHoled(false);
	const acts = [then === "dangerous" && !again ? "again" : null, then === "destroyed" ? "rough" : null, boatHoled() ? "mended" : null].filter(Boolean);
	await postRiverRoll("riverTravel", rolls, said.join(" "), acts);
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
	await postRiverRoll("riverCrossing", [roll], t(`mythicRivers.tables.crossing.${result}`), result === "safe" ? [] : ["rough"]);
	return { d6: roll.total, result };
}

/**
 * Where the river carries somebody it swept away, and what its mercy leaves
 * them, each rolled as it's asked for.
 * @returns {Promise<{rolls: Roll[], lines: string[], left: string|null}>} `left` is what its mercy came to, where that was asked.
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
	let left = null;
	if (mercy) {
		left = readRiver("mercy", await rolled());
		lines.push(left === "wakes" ? t("mythicRivers.mercy.wakes", { phases: await rolled() }) : t(`mythicRivers.mercy.${left}`));
	}
	return { rolls, lines, left };
}

/** What somebody carries that a river could keep. */
const CARRIED = Object.freeze(["weapon", "armour", "gear"]);

/**
 * What a river could take off somebody: not the claws, teeth or trample of a
 * steed or beast, which its sheet keeps as weapons.
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
const carriedBy = (actor) => [...(actor?.items ?? [])].filter((item) => CARRIED.includes(item.type)
	&& !(actor.type === "npc" && item.type === "weapon" && isNaturalWeapon({ name: item.name, trample: item.system?.trample })));

/**
 * Roll a d6 for each thing of note somebody the river washed up was carrying,
 * once it's said which those are: on a 1 to 3 the river keeps it, and it goes
 * from their sheet.
 * @param {Actor|null} actor
 * @returns {Promise<{name: string, kept: boolean}[]|null>} Null with the window closed or nothing ticked.
 */
export async function riverKeeps(actor) {
	const things = carriedBy(actor);
	if (!things.length) {
		if (actor) await postCard(actor, "note", { icon: RIVER_ICON, text: t("mythicRivers.kept.nothing", { name: actor.name }) });
		return actor ? [] : null;
	}
	const title = t("mythicRivers.kept.title");
	const data = await inputDialog({
		title,
		icon: RIVER_ICON,
		template: "river-kept",
		context: { intro: t("mythicRivers.kept.intro", { name: actor.name }), legend: t("mythicRivers.kept.legend"), things: things.map((item) => ({ id: item.id, name: item.name, ticked: true })) },
		ok: { label: t("mythicRivers.kept.roll"), icon: "fa-solid fa-dice" }
	});
	const noted = data ? things.filter((item) => data[item.id]) : [];
	if (!noted.length) return null;
	const rolls = await Promise.all(noted.map(() => d6()));
	const washed = noted.map((item, index) => ({ name: item.name, d6: rolls[index].total, kept: rolls[index].total <= RIVER_KEEPS }));
	const gone = noted.filter((_item, index) => washed[index].kept).map((item) => item.id);
	if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone, causedBy("hardship"));
	await postCard(actor, "report", {
		title,
		tagline: actor.name,
		entries: washed.map(({ name, d6: rolled, kept }) => ({ name, lines: [t(kept ? "mythicRivers.kept.lost" : "mythicRivers.kept.found", { d6: rolled })] }))
	}, { rolls });
	return washed;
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
	const drowned = [];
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
		let update = { "system.virtues.vig.value": to };
		let acts = [];
		const lines = [lostLine({ virtue: "vig", amount: loss, from: vig, to })];
		if (dice.length > 1) lines.push(t("mythicRivers.roughCrossing.again", { dice: dice.join(" + ") }));
		if (swept) {
			const carried = await sweep();
			rolls.push(...carried.rolls);
			lines.push(t("mythicRivers.swept.away"), ...carried.lines);
			// The river has had them, or some of what they carried.
			if (carried.left === "dead") {
				update = slainUpdate(actor, t("mythicRivers.mercy.fate"));
				drowned.push(actor);
			}
			if (carried.left === "wakes" && (actor.type !== "npc" || carriedBy(actor).length)) acts = [{ data: "river-kept", act: "", actor: actor.uuid, icon: "fa-solid fa-dice", label: t("mythicRivers.kept.button") }];
		}
		updates.push([actor, update]);
		entries.push({ name: actor.name, lines, ...(acts.length ? { acts } : {}) });
	}
	if (!entries.length) return null;
	await updateActors(updates, causedBy("hardship"));
	await postCard(null, "report", { title, tagline: calendarLabel(getCalendar()), entries, hint: `${t("mythicRivers.roughCrossing.hint")} ${t("mythicRivers.credit")}` }, { rolls });
	for (const actor of drowned) await announceFallenKnight(actor, "slain");
	return entries;
}
