/**
 * The Knightly Grind at the table (rules/knightly-grind.js): the world setting
 * that brings it in, the Referee's call for a Burden or a Landmark's toll, and
 * the costly actions a Knight can pay a Virtue for, offered in their sheet's
 * menu. A Curse's or a Ruin's toll is offered where the Landmark is found too
 * (actions/landmarks.js). Of the costly actions, Exert ticks Strong Gambits in
 * their next Attack window, Rally lifts Fatigue from the ally named, through
 * the Referee where they aren't the Knight's own, and Commune names the Seer
 * who knighted them. Off by default: it follows a post on the blog of Chris
 * McDowall, who made Mythic Bastionland, and who calls it mostly untested.
 */
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { gmAsker } from "../gm-asker.js";
import { registerQuery } from "../queries.js";
import { chooseOne } from "../apps/actor-pick.js";
import { renderOpenWindows } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import { isKnight } from "../rules/knight-types.js";
import { BURDENS, COSTLY_ACTIONS, EXERT_FLAG, GRIND_LOSS, LANDMARK_TOLLS, costlyFails, landmarkToll } from "../rules/knightly-grind.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";
import { SYSTEM_ID } from "../system-id.js";
import { inCompany, worldKnights } from "./knights.js";
import { causedBy } from "./ledger.js";
import { addRefereeRoll } from "./referee-extras.js";
import { chooseCompany, virtueLoss } from "./time.js";
import { rollVirtueLosses } from "./virtue-loss.js";

/** The world setting that brings the Knightly Grind in. */
export const KNIGHTLY_GRIND_SETTING = "knightlyGrind";

/** @returns {boolean} Whether the Knightly Grind is in use. */
export const knightlyGrindOn = () => blogRuleOn(KNIGHTLY_GRIND_SETTING);

export const GRIND_ICON = "fa-solid fa-weight-hanging";

/** The query a player's Rally sends, so the Referee lifts Fatigue from an ally the player doesn't own. */
const RALLY_QUERY = `${SYSTEM_ID}.grindRally`;

/** @returns {string} A Virtue as a line names it, such as VIG. */
const abbr = (virtue) => t(`virtues.${virtue}.abbr`);

/**
 * Register the setting, the Time page's button for calling on it, and the
 * costly actions in the menu of a Knight's sheet, each there while it's on.
 * Called during init.
 */
export function registerKnightlyGrind() {
	registerBlogRule(KNIGHTLY_GRIND_SETTING, "knightlyGrind.setting", () => renderOpenWindows("bastionland-gm-toolkit", "bastionland-sheet"));
	registerQuery(RALLY_QUERY, onRallyQuery);
	addRefereeRoll({ key: "knightlyGrind", name: "knightlyGrind.title", detail: "knightlyGrind.buttonHint", icon: GRIND_ICON, listed: false, shown: knightlyGrindOn, run: callTheGrind });
	addActorMenuEntry((actor) => (knightlyGrindOn() && isKnight(actor)
		? { action: "bastionlandCostlyAction", icon: GRIND_ICON, label: "bastionland.knightlyGrind.costly.menu", onClick: () => costlyAction(actor) }
		: null));
}

/**
 * Call on a Burden, or take a Curse's or a Ruin's toll: the Referee says which,
 * then who suffers it, and each loses a d6 from its Virtue on one card. GMs only.
 * @returns {Promise<object[]|null>} The card's entries, or null if a window was closed.
 */
export async function callTheGrind() {
	if (!game.user.isGM) return null;
	const said = (kind, { key, virtue }) => ({
		key,
		virtue,
		name: t(`knightlyGrind.${kind}.${key}.name`),
		detail: t(`knightlyGrind.${kind}.${key}.detail`, { virtue: abbr(virtue) })
	});
	const picked = await chooseOne([...BURDENS.map((each) => said("burdens", each)), ...LANDMARK_TOLLS.map((each) => said("tolls", each))], {
		title: t("knightlyGrind.title"),
		message: t("knightlyGrind.which"),
		intro: t("knightlyGrind.intro"),
		icon: GRIND_ICON,
		ok: t("knightlyGrind.choose"),
		full: true,
		unchosen: true
	});
	return picked ? suffer(picked) : null;
}

/**
 * Ask who suffers what the Referee called on, and take its d6 from each on one card.
 * @param {{name: string, detail: string, virtue: string}} called
 * @returns {Promise<object[]|null>} The card's entries, or null if the window was closed.
 */
async function suffer(called) {
	const company = await chooseCompany({ title: called.name, icon: GRIND_ICON, intro: `${called.detail} ${t("time.hardship.intro")}`, ok: t("time.hardship.roll") });
	if (!company?.length) return null;
	return virtueLoss(company.map(({ actor }) => actor), called.virtue, { title: called.name });
}

/**
 * Take the toll of a Curse or a Ruin the Company has found, from the card or
 * the page that found it: the Referee says who suffers it. GMs only.
 * @param {string|null|undefined} type The Landmark's type. Unknown, as on a card that names no hex, the Referee is asked what weighs on them.
 * @returns {Promise<object[]|null>} The card's entries; null for a Landmark that takes no toll, or with a window closed.
 */
export async function takeLandmarkToll(type) {
	if (!game.user.isGM || !knightlyGrindOn()) return null;
	if (!type) return callTheGrind();
	const toll = landmarkToll(type);
	if (!toll) return null;
	const virtue = abbr(toll.virtue);
	return suffer({ virtue: toll.virtue, name: t(`knightlyGrind.tolls.${toll.key}.name`), detail: t(`knightlyGrind.tolls.${toll.key}.detail`, { virtue }) });
}

/** @returns {Actor[]} The Knights of the Company who are Fatigued, whom a Rally could lift it from. */
const fatiguedAllies = (actor) => worldKnights(inCompany).filter((other) => other.uuid !== actor.uuid && other.system?.fatigued && !other.system.slain);

/**
 * Lift Fatigue from an ally a Rally was paid for: at once where they're this
 * user's own, and through the Referee where they aren't.
 * @param {Actor} actor Who Rallied.
 * @param {Actor} ally
 * @returns {Promise<boolean>} Whether it was lifted.
 */
async function liftFatigue(actor, ally) {
	if (ally.isOwner) {
		await ally.update({ "system.fatigued": false }, causedBy("ability"));
		return true;
	}
	return Boolean(await askActiveGMOrWarn(RALLY_QUERY, { actorUuid: actor.uuid, allyUuid: ally.uuid }, `Couldn't lift Fatigue from ${ally.name}`, {
		absent: "knightlyGrind.costly.rallyNeedsReferee",
		data: { name: ally.name }
	}));
}

/**
 * A player's Rally, carried out by the GM who was asked: only while the Grind
 * is in use, for a Knight the asker owns, and for a Fatigued Knight of the Company.
 * @param {{actorUuid?: string, allyUuid?: string}} data
 * @param {object} context
 * @returns {Promise<boolean>} Whether the ally's Fatigue was lifted.
 */
export async function onRallyQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker || !knightlyGrindOn()) return false;
	const actor = fromUuidSync(String(data?.actorUuid ?? ""));
	if (actor?.documentName !== "Actor" || !isKnight(actor) || !actor.testUserPermission(asker, "OWNER")) return false;
	const ally = fatiguedAllies(actor).find((other) => other.uuid === data?.allyUuid);
	if (!ally) return false;
	await ally.update({ "system.fatigued": false }, causedBy("ability"));
	return true;
}

/**
 * A Knight pays a d6 of a Virtue for something more: asked which, they lose
 * it, and a card tells the table what it buys, or that it failed for leaving
 * the Virtue at 0.
 * @param {Actor} actor A Knight this user owns.
 * @returns {Promise<{key: string, failed: boolean}|null>} Null if the window was closed, or they've no such Virtue.
 */
export async function costlyAction(actor) {
	if (!knightlyGrindOn() || !actor?.isOwner) return null;
	const picked = await chooseOne(COSTLY_ACTIONS.map(({ key, virtue }) => ({
		key,
		virtue,
		name: t(`knightlyGrind.costly.kinds.${key}.name`),
		detail: t(`knightlyGrind.costly.kinds.${key}.detail`, { virtue: abbr(virtue) })
	})), {
		title: t("knightlyGrind.costly.title", { name: actor.name }),
		message: t("knightlyGrind.costly.which"),
		intro: t("knightlyGrind.costly.intro"),
		icon: GRIND_ICON,
		ok: t("knightlyGrind.costly.pay"),
		full: true,
		unchosen: true
	});
	if (!picked) return null;
	// Who a Rally is for is said before it's paid for, so one with nobody to lift it from costs nothing.
	let ally = null;
	if (picked.key === "rally") {
		const allies = fatiguedAllies(actor);
		if (!allies.length) {
			ui.notifications.warn(t("knightlyGrind.costly.rallyNobody", { name: actor.name }));
			return null;
		}
		ally = (await chooseOne(allies.map((other) => ({ other, name: other.name })), {
			title: picked.name,
			message: t("knightlyGrind.costly.rallyWho"),
			icon: GRIND_ICON,
			ok: t("knightlyGrind.costly.pay")
		}))?.other;
		if (!ally) return null;
	}
	const { update, taken } = await rollVirtueLosses(actor, [{ virtue: picked.virtue, dice: GRIND_LOSS }]);
	if (!taken.length) return null;
	const [{ roll, from, to }] = taken;
	const failed = costlyFails(to);
	// Exerted, the Strong Gambits box of their next Attack window comes ticked (actions/attack.js).
	if (picked.key === "exert" && !failed) update[`flags.${SYSTEM_ID}.${EXERT_FLAG}`] = true;
	await actor.update(update, causedBy("ability"));
	const paid = t("knightlyGrind.costly.paid", { name: actor.name, action: picked.name, amount: roll.total, virtue: abbr(picked.virtue), from, to });
	await postCard(actor, "note", { icon: GRIND_ICON, text: `${paid} ${failed ? t("knightlyGrind.costly.fails", { virtue: abbr(picked.virtue) }) : await costlyDone(actor, picked.key, ally)}` }, { rolls: [roll] });
	return { key: picked.key, failed };
}

/**
 * Carry out what a costly action bought, as far as a sheet can, and say it.
 * @param {Actor} actor
 * @param {string} key One of COSTLY_ACTIONS' keys.
 * @param {Actor|null} ally Who a Rally is for.
 * @returns {Promise<string>} What the card says came of it.
 */
async function costlyDone(actor, key, ally) {
	if (key === "rally" && ally) return t((await liftFatigue(actor, ally)) ? "knightlyGrind.costly.rallied" : "knightlyGrind.costly.rallyTold", { name: ally.name });
	// The Seer who knighted them is one they know.
	const seer = key === "commune" ? String(actor.system.seer ?? "").trim() : "";
	return seer ? t("knightlyGrind.costly.communeSeer", { seer }) : t(`knightlyGrind.costly.kinds.${key}.done`);
}
