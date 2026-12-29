/**
 * Rules for big Companies at the table (rules/gambit-limits.js): the world
 * settings for three of the levers in the author's post on Impairing, and for
 * the Rookie Knights of his post on big Companies. Each is off by default, and
 * none is the book's: they follow posts on the blog of Chris McDowall, who
 * made Mythic Bastionland.
 */
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { t } from "../chat/cards.js";
import { parseDice } from "../rules/attack.js";
import { DEFAULT_START } from "../rules/creation.js";
import { ROOKIE_VIRTUES, gambitBar, gambitsElsewhere, onlyNaturalWeapons, secondAttackDie } from "../rules/gambit-limits.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";

/** The world settings, each a lever of its own. */
export const NO_GAMBIT_STACKING_SETTING = "noGambitStacking";
export const NATURAL_WEAPONS_SETTING = "naturalWeaponsResist";
export const UNCERTAIN_INITIATIVE_SETTING = "uncertainInitiative";
export const ROOKIE_KNIGHTS_SETTING = "rookieKnights";

const BIG_COMPANY_SETTINGS = Object.freeze([NO_GAMBIT_STACKING_SETTING, NATURAL_WEAPONS_SETTING, UNCERTAIN_INITIATIVE_SETTING, ROOKIE_KNIGHTS_SETTING]);

/** @returns {boolean} Whether a foe is the target of each kind of Gambit once a turn. */
export const noGambitStackingOn = () => blogRuleOn(NO_GAMBIT_STACKING_SETTING);

/** @returns {boolean} Whether natural weapons are beyond the Impair Gambit. */
export const naturalWeaponsResistOn = () => blogRuleOn(NATURAL_WEAPONS_SETTING);

/** @returns {boolean} Whether each Knight Saves or misses the first turn of a plain fight. */
export const uncertainInitiativeOn = () => blogRuleOn(UNCERTAIN_INITIATIVE_SETTING);

/** @returns {boolean} Whether new Knights are Rookie Knights. */
export const rookieKnightsOn = () => blogRuleOn(ROOKIE_KNIGHTS_SETTING);

/** Register the settings, and what one adds to an NPC's sheet menu. Called during init. */
export function registerBigCompanies() {
	for (const key of BIG_COMPANY_SETTINGS) registerBlogRule(key, `bigCompanies.${key}`);
	addActorMenuEntry((actor) => (game.user.isGM && naturalWeaponsResistOn() && onlyAttack(actor)
		? { action: "bastionlandSecondAttack", icon: "fa-solid fa-burst", label: "bastionland.bigCompanies.secondAttack.button", onClick: () => giveSecondAttack(actor) }
		: null));
}

/**
 * @param {Actor} actor
 * @returns {Item|null} The one attack an individual foe has, or null where they have none, or more than one, or are a Warband.
 */
function onlyAttack(actor) {
	if (actor?.type !== "npc" || actor.system?.scale === "warband") return null;
	const attacks = [...(actor.items ?? [])].filter((item) => item.type === "weapon" && parseDice(item.system.damage).length);
	return attacks.length === 1 ? attacks[0] : null;
}

/**
 * Give a lone great foe the second, weaker attack the author's post advises,
 * so one Impair or Deny doesn't leave them with nothing. GMs only.
 * @param {Actor} actor
 * @returns {Promise<Item|null>} Null where they have none to be weaker than, or another already.
 */
export async function giveSecondAttack(actor) {
	const first = game.user.isGM ? onlyAttack(actor) : null;
	if (!first) return null;
	const damage = secondAttackDie(parseDice(first.system.damage));
	const [made] = await actor.createEmbeddedDocuments("Item", [{ type: "weapon", name: t("bigCompanies.secondAttack.name"), system: { damage, equipped: true } }]);
	ui.notifications.info(t("bigCompanies.secondAttack.given", { name: actor.name, damage }));
	return made ?? null;
}

/**
 * The dice a new Knight rolls: a Rookie Knight's Virtues come on 2d6 where a
 * Young Knight's would come on d12+d6. Any other Start is as the book has it.
 * @template {{key: string, virtues: string}} T
 * @param {T} start From STARTS.
 * @returns {T}
 */
export const rookieStart = (start) => (rookieKnightsOn() && start?.key === DEFAULT_START ? { ...start, virtues: ROOKIE_VIRTUES } : start);

/**
 * What somebody fights with, as onlyNaturalWeapons takes it.
 * @param {Actor} foe
 * @returns {{free: boolean, weapons: {name: string, trample: boolean}[]}}
 */
const fightsWith = (foe) => ({
	free: foe.system?.wields === "free",
	weapons: [...(foe.items ?? [])]
		.filter((item) => item.system?.equipped && parseDice(item.system.damage).length)
		.map((item) => ({ name: item.name, trample: Boolean(item.system.trample) }))
});

/**
 * Take the Gambits the limits in use keep off an Attack out of those it could
 * be offered, as it stands now.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {string[]} offered The Gambits it would be offered with no limit.
 * @param {object} around
 * @param {Actor[]} around.foes Whom it's aimed at.
 * @param {() => import("../rules/attack.js").AttackState[]} around.others Reads every Attack card's state this user can
 *   see, asked only where a limit needs them.
 * @returns {{offered: string[], note: string}} Those left, and what to say of the rest: blank where no limit took any.
 */
export function limitGambits(attack, offered, { foes, others }) {
	const limits = { oneEach: rookieKnightsOn(), noStacking: noGambitStackingOn() };
	const state = { standing: attack.gambits ?? [], elsewhere: limits.noStacking ? gambitsElsewhere(attack, others()) : [] };
	const barred = offered.filter((key) => gambitBar(key, state, limits));
	const resisted = naturalWeaponsResistOn() && onlyNaturalWeapons(foes.map(fightsWith));
	return {
		offered: offered.filter((key) => !barred.includes(key) && !(key === "impair" && resisted)),
		note: [
			barred.length ? t("bigCompanies.notOffered", { gambits: barred.map((key) => t(`gambits.names.${key}`)).join(", ") }) : null,
			resisted ? t("bigCompanies.naturalNote") : null
		].filter(Boolean).join(" ")
	};
}
