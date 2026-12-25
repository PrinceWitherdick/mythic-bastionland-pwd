/**
 * Rules for big Companies at the table (rules/gambit-limits.js): the world
 * settings for three of the levers in the author's post on Impairing, and for
 * the Rookie Knights of his post on big Companies. Each is off by default, and
 * none is the book's: they follow posts on the blog of Chris McDowall, who
 * made Mythic Bastionland.
 */
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { DEFAULT_START } from "../rules/creation.js";
import { ROOKIE_VIRTUES, gambitBar, gambitsElsewhere, onlyNaturalWeapons } from "../rules/gambit-limits.js";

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

/** Register the settings. Called during init. */
export function registerBigCompanies() {
	for (const key of BIG_COMPANY_SETTINGS) registerBlogRule(key, `bigCompanies.${key}`);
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
 * Which Gambits the limits in use bar on an Attack, as it stands now.
 * @param {import("../rules/attack.js").AttackState} attack
 * @param {import("../rules/attack.js").AttackState[]} others Every Attack card's state this user can see.
 * @returns {(key: string) => "oneEach"|"noStacking"|null} Why a Gambit is barred, if it is.
 */
export function gambitBars(attack, others) {
	const limits = { oneEach: rookieKnightsOn(), noStacking: noGambitStackingOn() };
	if (!limits.oneEach && !limits.noStacking) return () => null;
	const state = { standing: attack.gambits ?? [], elsewhere: limits.noStacking ? gambitsElsewhere(attack, others) : [] };
	return (key) => gambitBar(key, state, limits);
}

/**
 * Whether the Impair Gambit is beyond an Attack's foes for their weapons
 * being natural ones, where the world has that lever pulled.
 * @param {{free: boolean, weapons: {name?: string, trample?: boolean}[]}[]} foes As onlyNaturalWeapons takes them.
 * @returns {boolean}
 */
export const impairResisted = (foes) => naturalWeaponsResistOn() && onlyNaturalWeapons(foes);
