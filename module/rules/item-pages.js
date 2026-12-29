/**
 * The pages an item's window is split into, on the rail down its left side.
 * What the thing is and does each time it's used comes first. A Passion and a
 * Scar have too little to them for a rail.
 */

/** Each page's icon on the rail. Names live under `bastionland.item.pages`. */
const ICONS = Object.freeze({
	attack: "fa-khanda",
	special: "fa-star",
	armour: "fa-shield-halved",
	use: "fa-hand-sparkles",
	uses: "fa-hourglass-half",
	dice: "fa-dice-d20",
	powers: "fa-hand-sparkles",
	stance: "fa-person-running",
	stock: "fa-coins",
	effects: "fa-bolt",
	description: "fa-scroll"
});

/** Each type's pages, in the rail's order. */
const PAGES = Object.freeze({
	weapon: ["attack", "special", "stock", "effects", "description"],
	armour: ["armour", "attack", "stock", "effects", "description"],
	gear: ["use", "stock", "effects", "description"],
	ability: ["uses", "attack", "dice", "powers", "stance", "description"]
});

/**
 * An item's pages, with the one to show marked.
 * @param {string} type The item's type.
 * @param {string|null} [shown] The page last chosen; the first is shown where there is none, or the type hasn't it.
 * @returns {{key: string, icon: string, active: boolean}[]} Empty for a type whose window is one page.
 */
export function itemPages(type, shown = null) {
	const keys = PAGES[type] ?? [];
	const active = keys.includes(shown) ? shown : keys[0];
	return keys.map((key) => ({ key, icon: ICONS[key], active: key === active }));
}
