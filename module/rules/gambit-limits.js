/**
 * Limits on Gambits for big Companies, where four or more Knights' dice can
 * lock a foe down turn after turn. None is the book's: they follow two posts
 * on the blog of the game's author (bastionland.com), "Impairing Impairing"
 * (2025), whose levers may be pulled alone or together, and "Big Companies"
 * (2026), whose Rookie Knights are frailer Knights with fewer Gambits flying.
 *
 *   No Gambit Stacking   a foe is the target of each kind of Gambit once a turn
 *   Natural weapons      claws, bites and tramples can't be Impaired by the Gambit
 *   A second attack      a lone great foe with a single attack is given another, weaker one
 *   Uncertain initiative in a plain fight each Knight Saves CLA or misses the first turn
 *   Rookie Knights       Virtues on 2d6 (a Raider's too), and one Gambit at each foe from any one Attack
 *
 * Bolster is never limited, and nor is Move, which is done to nobody. Pure,
 * so it can be tested without Foundry.
 */

/** The Gambits no limit touches: Bolster by the posts' own word, and Move, which targets nobody. */
export const UNLIMITED_GAMBITS = Object.freeze(["bolster", "move"]);

/** What a Rookie Knight rolls for each Virtue, in place of a Young Knight's d12+d6. */
export const ROOKIE_VIRTUES = "2d6";

/**
 * Whether a limit in use keeps a Gambit from being declared on an Attack.
 * @param {string} key The Gambit.
 * @param {object} state
 * @param {{key: string}[]} [state.standing] The Gambits standing on this Attack's card.
 * @param {string[]} [state.elsewhere] The kinds declared at the same foes on other Attacks this turn.
 * @param {object} [limits]
 * @param {boolean} [limits.oneEach] One Gambit at each foe from any one Attack (Rookie Knights).
 * @param {boolean} [limits.noStacking] Each kind of Gambit at a foe once a turn.
 * @returns {boolean}
 */
export function gambitBar(key, { standing = [], elsewhere = [] } = {}, { oneEach = false, noStacking = false } = {}) {
	if (UNLIMITED_GAMBITS.includes(key)) return false;
	if (oneEach && standing.some((gambit) => !UNLIMITED_GAMBITS.includes(gambit.key))) return true;
	return noStacking && (standing.some((gambit) => gambit.key === key) || elsewhere.includes(key));
}

/**
 * The kinds of Gambit already declared at an Attack's foes on other Attacks
 * of the same round of the same Combat.
 * @param {{place?: {combat: string, round: number}|null, targets: {uuid: string}[]}} attack
 * @param {{place?: {combat: string, round: number}|null, targets: {uuid: string}[], gambits: {key: string}[]}[]} others
 *   Every other Attack card's state.
 * @returns {string[]}
 */
export function gambitsElsewhere(attack, others) {
	if (!attack.place || !attack.targets?.length) return [];
	const foes = new Set(attack.targets.map(({ uuid }) => uuid));
	return [...new Set(others
		.filter((other) => other !== attack && other.place?.combat === attack.place.combat && other.place.round === attack.place.round)
		.filter((other) => (other.targets ?? []).some(({ uuid }) => foes.has(uuid)))
		.flatMap((other) => (other.gambits ?? []).map((gambit) => gambit.key)))];
}

/** What a natural weapon is called, as the book's stat blocks name them: a part of the body, or what it does. */
const NATURAL_NAME = /\b(?:bite|bites|jaws?|maw|teeth|fangs?|claws?|talons?|horns?|antlers?|tusks?|gore|hoo(?:f|ves)|kick|sting|stinger|tail|beak|peck|tentacles?|trample|slam|fists?|pincers?|mandibles?)\b/i;

/**
 * @param {{name?: string, trample?: boolean}} weapon
 * @returns {boolean} Whether it's a natural weapon: a steed's trample, or one named for a part of the body.
 */
export const isNaturalWeapon = (weapon) => Boolean(weapon?.trample) || NATURAL_NAME.test(String(weapon?.name ?? ""));

/** The second attack a lone great foe is given: a slam on a d8, or whatever is weaker than what they have. */
export const SLAM_DIE = 8;

/**
 * @param {number[]} faces The dice of the one attack they have.
 * @returns {string} The die of a second, weaker than the first wherever a die is.
 */
export function secondAttackDie(faces) {
	const best = Math.max(0, ...faces);
	if (faces.length > 1 || best > SLAM_DIE) return `d${SLAM_DIE}`;
	return `d${[6, 4].find((die) => die < best) ?? 4}`;
}

/**
 * @param {{free: boolean, weapons: {name?: string, trample?: boolean}[]}[]} foes Each foe an Attack is at:
 *   whether their sheet says they fight all at once, as claws and teeth do, and what they fight with.
 * @returns {boolean} Whether none of them has a weapon the Impair Gambit could take, natural ones being beyond it.
 *   False with no foe to judge by, or for one with nothing to fight with.
 */
export function onlyNaturalWeapons(foes) {
	if (!foes.length) return false;
	return foes.every((foe) => foe.weapons.length > 0 && (foe.free || foe.weapons.every(isNaturalWeapon)));
}
