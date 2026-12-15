import { confirmDialog } from "../apps/ui.js";
import { loadArtIndex } from "../book-art/art-index.js";
import { postCard, t } from "../chat/cards.js";
import { CITY_OMEN_COUNT, cityOmen, cityQuestOver, cityQuestWorthiness } from "../rules/city-quest.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The City Quest (p172). A Company worthy of it meets an Omen of the City
 * where the Wilderness Roll would give a random Myth's Omen. The world
 * remembers which Omens of the City the Company has encountered.
 */

const CITY_QUEST_SETTING = "cityQuest";

/** Whether the Company is worthy of the City Quest as the Referee has set it, or "auto" to leave it to its Knights. */
const CITY_QUEST_WORTHY_SETTING = "cityQuestWorthy";

/** Called on every client whenever the Omens of the City seen change. */
export const CITY_QUEST_HOOK = `${SYSTEM_ID}.cityQuestChanged`;

/** Register the City Quest's progress. Called during init. */
export function registerCityQuestSetting() {
	game.settings.register(SYSTEM_ID, CITY_QUEST_SETTING, {
		scope: "world",
		config: false,
		type: Object,
		default: { seen: [] },
		onChange: () => Hooks.callAll(CITY_QUEST_HOOK)
	});
	// Set in the City Quest's part of the Referee Toolkit's Myths page.
	game.settings.register(SYSTEM_ID, CITY_QUEST_WORTHY_SETTING, {
		scope: "world",
		config: false,
		type: String,
		default: "auto",
		onChange: () => Hooks.callAll(CITY_QUEST_HOOK)
	});
}

/** @returns {"auto"|"worthy"|"unworthy"} Whether the Referee has said the Company is worthy of the City Quest, or left it to its Knights. */
export const cityQuestSetWorthy = () => cityQuestWorthiness(game.settings.get(SYSTEM_ID, CITY_QUEST_WORTHY_SETTING));

/**
 * Say whether the Company is worthy of the City Quest, so a Wilderness Roll of
 * 1 brings an Omen of the City, or leave it to its Knights. GMs only.
 * @param {string} worthiness One of CITY_QUEST_WORTHINESS.
 * @returns {Promise<boolean>} Whether it was written.
 */
export async function setCityQuestWorthy(worthiness) {
	if (!game.user.isGM) return false;
	const set = cityQuestWorthiness(worthiness);
	if (set === cityQuestSetWorthy()) return false;
	await game.settings.set(SYSTEM_ID, CITY_QUEST_WORTHY_SETTING, set);
	return true;
}

/** @returns {number[]} The Omens of the City encountered, in the order they came. */
export function cityOmensSeen() {
	const seen = game.settings.get(SYSTEM_ID, CITY_QUEST_SETTING)?.seen;
	return Array.isArray(seen) ? seen.filter((omen) => Number.isInteger(omen) && omen >= 1 && omen <= CITY_OMEN_COUNT) : [];
}

/**
 * Roll the next Omen of the City: d12 plus the Omens already encountered, the
 * next one down the list for a duplicate, and 24 at most. Only GMs see the
 * card. GMs only.
 * @returns {Promise<{omen: number, ends: boolean}|null>}
 */
export async function rollCityOmen() {
	if (!game.user.isGM) return null;
	if (cityQuestOver(cityOmensSeen())) {
		ui.notifications.info(t("cityQuest.over"));
		return null;
	}
	const drawn = await drawCityOmen();
	if (!drawn) return null;
	await postCityOmen(drawn);
	return { omen: drawn.omen, ends: drawn.ends };
}

/**
 * Roll the next Omen of the City and keep it as encountered, with no card yet,
 * so a Wilderness Roll with more than one result reads it as seen before its
 * next. GMs only.
 * @returns {Promise<{roll: Roll, omen: number, ends: boolean, before: number}|null>} Null where the quest
 *   is over. `before` is how many had been encountered.
 */
export async function drawCityOmen() {
	if (!game.user.isGM) return null;
	const seen = cityOmensSeen();
	if (cityQuestOver(seen)) return null;
	const roll = await new Roll("1d12").evaluate();
	const { omen, ends } = cityOmen(roll.total, seen);
	if (omen === null) return null;
	await game.settings.set(SYSTEM_ID, CITY_QUEST_SETTING, { seen: [...seen, omen] });
	return { roll, omen, ends, before: seen.length };
}

/**
 * The card for an Omen of the City drawCityOmen rolled.
 * @param {{roll: Roll, omen: number, ends: boolean, before: number}} drawn
 * @returns {Promise<unknown>}
 */
export async function postCityOmen({ roll, omen, ends, before }) {
	const index = await loadArtIndex();
	return postCard(null, "omen", {
		title: t("cityQuest.title"),
		tagline: t("cityQuest.rolled", { roll: roll.total, count: before }),
		omen: t("cityQuest.omen", { omen, count: CITY_OMEN_COUNT }),
		text: index?.cityQuest?.omens?.[omen - 1] ?? null,
		hint: ends ? t("cityQuest.ends") : null
	}, { rolls: [roll], mode: "gm" });
}

/**
 * Forget every Omen of the City encountered, for a new Company. GMs only.
 * @returns {Promise<boolean>} Whether it was reset.
 */
export async function resetCityQuest() {
	if (!game.user.isGM) return false;
	const confirmed = await confirmDialog({ title: t("cityQuest.resetTitle"), icon: "fa-solid fa-city", message: t("cityQuest.resetConfirm") });
	if (!confirmed) return false;
	await game.settings.set(SYSTEM_ID, CITY_QUEST_SETTING, { seen: [] });
	return true;
}
