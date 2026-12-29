/**
 * What a Knight still lacks before they're finished being made (p6, p7): who
 * they are, their Ability and Passion, and a roll on the table from their page.
 * The chooser gives the first three and leaves the table, which sits on the
 * Property page where a new player doesn't think to look. Their sheet lists
 * these under its header until each is done. Plain data and functions, so they
 * can be tested without Foundry.
 */
import { titleKnightType } from "./creation.js";
import { tableUnrolled } from "./knight-tables.js";

/**
 * @typedef {object} ToDoStep One thing left to do, and the sheet action that does it.
 * @property {"knight"|"knighted"|"ability"|"passion"|"table"} key
 * @property {string} action     A KnightSheet action.
 * @property {string} [type]     The Item type `createItem` makes.
 * @property {string} [name]     The table's name.
 * @property {string[]} [columns] The table's columns still to roll.
 */

/**
 * A Knight who isn't known as any Knight yet has only that to do, since
 * choosing one brings their Ability, Passion and table with it. A Squire has
 * nothing to do until Knighted (p7), and a Raider (rules/raiders.js) takes no
 * Knight's page, so nothing of one is left for them.
 * @param {{isSquire?: boolean, knightType?: string, bookTable?: object|null}} knight Their system data.
 * @param {object} [has]
 * @param {number} [has.abilities] How many Abilities they hold.
 * @param {number} [has.passions]  How many Passions.
 * @param {boolean} [has.knighting] They're a Squire just Knighted, still to choose the Knight they became.
 * @param {boolean} [has.raider] They were made a Raider.
 * @returns {ToDoStep[]} In the order to do them.
 */
export function knightToDo({ isSquire = false, knightType = "", bookTable = null } = {}, { abilities = 0, passions = 0, knighting = false, raider = false } = {}) {
	if (isSquire || raider) return [];
	if (!titleKnightType({ knightType })) {
		return [knighting ? { key: "knighted", action: "chooseKnighted" } : { key: "knight", action: "chooseKnight" }];
	}
	const steps = [];
	if (!abilities) steps.push({ key: "ability", action: "createItem", type: "ability" });
	if (!passions) steps.push({ key: "passion", action: "createItem", type: "passion" });
	const columns = tableUnrolled(bookTable);
	if (columns.length) steps.push({ key: "table", action: "openKnightTable", name: bookTable.name, columns });
	return steps;
}
