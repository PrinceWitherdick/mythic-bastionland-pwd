import { chooseOne } from "../apps/actor-pick.js";
import { postCard, t } from "../chat/cards.js";
import { isKnight, isNpcKnight } from "../rules/knight-types.js";
import { GLORY_AWARDS, changeGlory } from "../rules/glory.js";
import { calendarLabel, getCalendar } from "./calendar.js";
import { causedBy } from "./ledger.js";
import { companyKnights, worldKnights } from "./knights.js";
import { chooseCompany } from "./time.js";
import { timelineGloryAwarded, timelineRank } from "./timeline-events.js";

/**
 * Lines for a report card saying how a Knight's Glory changed.
 * @param {ReturnType<typeof changeGlory>} change
 * @returns {string[]}
 */
export function gloryLines(change) {
	const lines = [t("time.glory", { from: change.from, to: change.to })];
	if (change.rank) lines.push(t("glory.rank", { rank: t(`rank.${change.rank}`) }));
	return lines;
}

/**
 * Write a Rank a Glory change reached on the Knight's Timeline thread,
 * however the Glory came: a Rank fallen to is no milestone reached.
 * @param {Actor} actor
 * @param {ReturnType<typeof changeGlory>} change
 * @param {{when?: string}} [options] The Season it was reached in, when it isn't now.
 * @returns {Promise<unknown>|null}
 */
export const recordRankReached = (actor, change, options) => (change.rank && change.to > change.from ? timelineRank(actor, change.rank, options) : null);

/**
 * Change one Knight's Glory, unless they are a Squire, who can't gain it.
 * @param {Actor} actor
 * @param {number} amount
 * @returns {Promise<string[]>} Lines for a report card.
 */
export async function adjustGlory(actor, amount) {
	if (!actor.system.gainsGlory) return [t("glory.squire")];
	const change = changeGlory(actor.system.glory, amount);
	if (change.to !== actor.system.glory) await actor.update({ "system.glory": change.to }, causedBy("glory"));
	await recordRankReached(actor, change);
	return gloryLines(change);
}

/**
 * Award 1 Glory by other means (p6): to every Knight who played a part in a
 * Myth resolved, to the winner of a tournament, or to every Knight on the
 * victorious side of a battle remembered in history. GMs only.
 * @param {string} key One of GLORY_AWARDS.
 * @returns {Promise<object[]|null>} The report's entries.
 */
export async function awardGlory(key) {
	return (await awardGloryTo(key))?.entries ?? null;
}

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} Whether they can gain Glory at all, as a Squire can't (p7).
 */
export const gainsGlory = (actor) => Boolean(actor?.system?.gainsGlory);

/**
 * @param {Actor} actor
 * @returns {boolean} Whether a tournament or battle can give them Glory: alive, and no Squire (p7).
 */
const winsGlory = (actor) => !actor.system?.slain && gainsGlory(actor);

/**
 * @param {Actor} actor
 * @returns {boolean} Whether this is a Knight who can gain Glory, as a battle's victors are listed.
 */
const gloryKnight = (actor) => isKnight(actor) && gainsGlory(actor);

/** @returns {Actor[]} The Referee's NPC Knights who could win Glory, listed after the Company's. */
const npcKnightsForGlory = () => worldKnights((actor) => isNpcKnight(actor) && winsGlory(actor));

/**
 * A tournament has one winner (p6): ask which Knight, of the Company or the
 * Referee's, with none chosen to start with.
 * @param {string} title
 * @param {string} key
 * @returns {Promise<{actor: Actor}[]|null>} The winner, none where there's no Knight to win, or null if closed.
 */
async function chooseWinner(title, key) {
	const knights = [...companyKnights().filter(winsGlory), ...npcKnightsForGlory()];
	if (!knights.length) return [];
	const winner = await chooseOne(knights.map((actor) => ({
		actor,
		name: actor.name,
		detail: t(isNpcKnight(actor) ? "glory.awards.npcKnightDetail" : "glory.awards.knightDetail", { rank: t(`rank.${actor.system.rank}`), glory: actor.system.glory })
	})), { title, message: t(`glory.awards.${key}.intro`), icon: "fa-solid fa-crown", ok: t("glory.award"), unchosen: true });
	return winner ? [{ actor: winner.actor }] : null;
}

/**
 * Award 1 Glory as awardGlory does, saying who to. A tournament asks for its
 * one winner; a battle ticks the Company's Knights riding with it, and lists
 * the Referee's NPC Knights after them, unticked (p6).
 * @param {string} key One of GLORY_AWARDS.
 * @param {object} [options]
 * @param {(knights: Actor[]) => Promise<boolean>} [options.mayGive] Asked once they're chosen, just before
 *   it's given: false gives none, as where another Referee gave it while the window was open.
 * @returns {Promise<{knights: Actor[], entries: object[]}|null>} Null if nobody was given it.
 */
export async function awardGloryTo(key, { mayGive } = {}) {
	if (!game.user.isGM || !GLORY_AWARDS.includes(key)) return null;
	const title = t(`glory.awards.${key}.label`);
	const company = key === "tournament" ? await chooseWinner(title, key) : await chooseCompany({
		title,
		icon: "fa-solid fa-crown",
		intro: t(`glory.awards.${key}.intro`),
		ok: t("glory.award"),
		...(key === "battle" ? { later: npcKnightsForGlory(), include: gloryKnight } : { include: isKnight })
	});
	if (!company) return null;
	if (!company.length) {
		ui.notifications.info(t("glory.nobody"));
		return null;
	}
	if (mayGive && !(await mayGive(company.map(({ actor }) => actor)))) return null;

	const entries = await Promise.all(company.map(async ({ actor }) => ({ name: actor.name, lines: await adjustGlory(actor, 1) })));
	await Promise.all([
		timelineGloryAwarded(key, company.map(({ actor }, index) => ({ actor, lines: entries[index].lines }))),
		postCard(null, "report", { title, tagline: calendarLabel(getCalendar()), entries, hint: t(`glory.awards.${key}.hint`) })
	]);
	return { knights: company.map(({ actor }) => actor), entries };
}

/**
 * Offer to take back the 1 Glory an award gave, as when a Myth is marked
 * unresolved again. Those given it are listed ticked, and closing the question
 * takes nothing back. GMs only.
 * @param {string} key One of GLORY_AWARDS.
 * @param {Actor[]} given Those it was given to.
 * @returns {Promise<Actor[]>} Those it was taken back from.
 */
export async function takeBackGlory(key, given) {
	const living = given.filter(gainsGlory);
	if (!game.user.isGM || !GLORY_AWARDS.includes(key) || !living.length) return [];
	const company = await chooseCompany({
		title: t("glory.takeBack.title"),
		icon: "fa-solid fa-crown",
		intro: t("glory.takeBack.intro", { award: t(`glory.awards.${key}.label`) }),
		ok: t("glory.takeBack.ok"),
		present: living,
		include: isKnight,
		onlyGiven: true
	});
	if (!company?.length) return [];
	const entries = await Promise.all(company.map(async ({ actor }) => ({ name: actor.name, lines: await adjustGlory(actor, -1) })));
	await postCard(null, "report", { title: t("glory.takeBack.card"), tagline: calendarLabel(getCalendar()), entries });
	return company.map(({ actor }) => actor);
}
