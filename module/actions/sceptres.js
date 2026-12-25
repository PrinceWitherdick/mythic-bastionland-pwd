/**
 * The d6 Sceptres at the table (rules/sceptres.js): the world setting that
 * brings them in, the Referee's roll that gives one to a Knight, and what a
 * Sceptre wielded does for a Feat as it's performed. Off by default: they
 * follow a post on the blog of Chris McDowall, who made Mythic Bastionland.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { renderOpenWindows } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { SCEPTRES, SCEPTRES_SETTING, SCEPTRE_FLAG, sceptreFor, sceptreGives, sceptresWielded } from "../rules/sceptres.js";
import { creditedParagraphs } from "../rules/text.js";
import { SYSTEM_ID } from "../system-id.js";
import { inCompany, worldKnights } from "./knights.js";
import { addRefereeRoll } from "./referee-extras.js";

/** @returns {boolean} Whether the Sceptres are in use. */
export const sceptresOn = () => blogRuleOn(SCEPTRES_SETTING);

const SCEPTRE_ICON = "fa-solid fa-gavel";

/** Register the setting, and the Referee's roll that gives one. Called during init. */
export function registerSceptres() {
	// The sheet lists the Feats a Sceptre leaves them.
	registerBlogRule(SCEPTRES_SETTING, "sceptres.setting", () => renderOpenWindows("bastionland-sheet"));
	addRefereeRoll({ key: "sceptre", name: "sceptres.give.name", detail: "sceptres.give.detail", icon: SCEPTRE_ICON, shown: sceptresOn, run: giveSceptre });
}

/**
 * What the Sceptres somebody wields do for a Feat as they perform it: nothing
 * while the Sceptres aren't in use, when each is only a weapon.
 * @param {Actor|null|undefined} actor
 * @param {"smite"|"focus"|"deny"} feat
 * @returns {ReturnType<typeof sceptreGives>}
 */
export const sceptreFeat = (actor, feat) => (sceptresOn() ? sceptreGives(sceptresWielded(actor?.items), feat) : []);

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
		description: creditedParagraphs(t("sceptres.credit"), t(`sceptres.kinds.${sceptre.key}.text`), t("sceptres.barred", { feat: t(`feats.${sceptre.bars}.name`) }))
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
	const knight = await chooseOne(knights, { title: t("sceptres.give.name"), message: t("sceptres.give.whose"), icon: SCEPTRE_ICON, ok: t("sceptres.give.ok"), unchosen: true });
	if (!knight) return null;
	const roll = picked.key === "roll" ? await new Roll("1d6").evaluate() : null;
	const sceptre = roll ? sceptreFor(roll.total) : SCEPTRES.find((each) => each.key === picked.key);
	const [item] = await knight.createEmbeddedDocuments("Item", [sceptreItem(sceptre)]);
	await postCard(knight, "note", { icon: SCEPTRE_ICON, text: t("sceptres.give.given", { name: knight.name, sceptre: t(`sceptres.kinds.${sceptre.key}.name`) }) }, { rolls: roll ? [roll] : [] });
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
