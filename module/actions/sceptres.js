/**
 * The d6 Sceptres at the table (rules/sceptres.js): the world setting that
 * brings them in, the Referee's roll that gives one to a Knight, and what a
 * Sceptre wielded does for a Feat as it's performed. Off by default: they
 * follow a post on the blog of Chris McDowall, who made Mythic Bastionland.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { postCard, t } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { SCEPTRES, SCEPTRE_FLAG, sceptreFor, sceptreGives, sceptresWielded } from "../rules/sceptres.js";
import { escapeHTML } from "../rules/text.js";
import { SYSTEM_ID } from "../system-id.js";
import { inCompany, worldKnights } from "./knights.js";
import { addRefereeRoll } from "./referee-extras.js";

/** The world setting that brings the Sceptres in. */
export const SCEPTRES_SETTING = "sceptres";

/** @returns {boolean} Whether the Sceptres are in use. */
export const sceptresOn = () => read(SCEPTRES_SETTING, false) === true;

const SCEPTRE_ICON = "fa-solid fa-gavel";

/** Register the setting, and the Referee's roll that gives one. Called during init. */
export function registerSceptres() {
	game.settings.register(SYSTEM_ID, SCEPTRES_SETTING, {
		name: "bastionland.sceptres.setting.name",
		hint: "bastionland.sceptres.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false
	});
	addRefereeRoll({ key: "sceptre", name: "sceptres.give.name", detail: "sceptres.give.detail", icon: SCEPTRE_ICON, shown: sceptresOn, run: giveSceptre });
}

/**
 * @param {Actor|null|undefined} actor
 * @returns {object[]} The Sceptres they wield, from SCEPTRES.
 */
export const wieldedSceptres = (actor) => sceptresWielded(actor?.items, SYSTEM_ID);

/**
 * What the Sceptres somebody wields do for a Feat as they perform it.
 * @param {Actor|null|undefined} actor
 * @param {"smite"|"focus"|"deny"} feat
 * @returns {string[]} As sceptreGives lists them.
 */
export const sceptreFeat = (actor, feat) => sceptreGives(wieldedSceptres(actor), feat);

/**
 * Item data for a Sceptre: a weapon with its dice, named and told in the world's words.
 * @param {object} sceptre From SCEPTRES.
 * @returns {object}
 */
export const sceptreItem = (sceptre) => ({
	type: "weapon",
	name: t(`sceptres.kinds.${sceptre.key}.name`),
	system: {
		...structuredClone(sceptre.system),
		equipped: false,
		description: `<p>${escapeHTML(t(`sceptres.kinds.${sceptre.key}.text`))}</p><p>${escapeHTML(t("sceptres.barred", { feat: t(`feats.${sceptre.bars}.name`) }))}</p><p><em>${escapeHTML(t("sceptres.credit"))}</em></p>`
	},
	flags: { [SYSTEM_ID]: { [SCEPTRE_FLAG]: sceptre.key } }
});

/**
 * Give a Knight a Sceptre: the Referee names one or has a d6 choose, then
 * says whose it is, and it's put among their weapons, not yet wielded. GMs only.
 * @returns {Promise<Item|null>} Null with a window closed, or while the Sceptres aren't in use.
 */
export async function giveSceptre() {
	if (!game.user.isGM || !sceptresOn()) return null;
	const picked = await chooseOne([
		{ key: "roll", name: t("sceptres.give.roll"), detail: t("sceptres.give.rollDetail") },
		...SCEPTRES.map((each) => ({ key: each.key, name: t(`sceptres.kinds.${each.key}.name`), detail: `${t(`sceptres.kinds.${each.key}.text`)} ${t("sceptres.barred", { feat: t(`feats.${each.bars}.name`) })}` }))
	], { title: t("sceptres.give.name"), message: t("sceptres.give.which"), icon: SCEPTRE_ICON, ok: t("sceptres.give.next"), full: true, unchosen: true });
	if (!picked) return null;
	const knights = worldKnights(inCompany);
	if (!knights.length) {
		ui.notifications.warn(t("sceptres.give.nobody"));
		return null;
	}
	const knight = await chooseOne(knights.map((actor) => ({ actor, name: actor.name })), { title: t("sceptres.give.name"), message: t("sceptres.give.whose"), icon: SCEPTRE_ICON, ok: t("sceptres.give.ok"), unchosen: true });
	if (!knight) return null;
	const roll = picked.key === "roll" ? await new Roll("1d6").evaluate() : null;
	const sceptre = roll ? sceptreFor(roll.total) : SCEPTRES.find((each) => each.key === picked.key);
	const [item] = await knight.actor.createEmbeddedDocuments("Item", [sceptreItem(sceptre)]);
	await postCard(knight.actor, "note", { icon: SCEPTRE_ICON, text: t("sceptres.give.given", { name: knight.actor.name, sceptre: t(`sceptres.kinds.${sceptre.key}.name`) }) }, { rolls: roll ? [roll] : [] });
	return item ?? null;
}

/**
 * Tell the table what a Sceptre makes of a Deny just performed: the
 * attacker's weapon destroyed, where the Attack was a melee one, or a Move
 * given at once.
 * @param {Actor} denier
 * @param {{melee?: boolean, attackerName?: string}} attack The Attack Denied.
 * @returns {Promise<string[]>} What was told.
 */
export async function tellSceptreDeny(denier, attack) {
	const told = sceptreFeat(denier, "deny").filter((gives) => gives !== "destroys" || attack?.melee);
	for (const gives of told) {
		await postCard(denier, "note", { icon: SCEPTRE_ICON, text: t(`sceptres.told.${gives}`, { name: denier.name, attacker: attack?.attackerName || t("sceptres.told.theAttacker") }) });
	}
	return told;
}
