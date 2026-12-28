/**
 * The Realms a Referee has rolled while looking for one to keep, and a small
 * picture to tell each of them by. Rolling again would otherwise lose the
 * Realm before it for good, so each is kept while the window asking about them
 * is open, and any of them can be laid back on the map. Pure, so it can be
 * tested without Foundry.
 */
import { allHexes, hexCentre, hexIndex } from "./realm-geometry.js";
import { hexPath, tenth } from "./realm-map.js";

/** How many rolled Realms are kept to go back to. The oldest goes first. */
export const ROLLS_KEPT = 24;

/**
 * @typedef {object} RealmRolls
 * @property {import("./realm.js").Realm[]} realms In the order they came up.
 * @property {number} at      Which of them is on the map.
 * @property {number} had     How many at the head stood on the map before anything was rolled. These are never let go.
 * @property {number} dropped How many rolled Realms have been let go, so the ones left keep their numbers.
 */

/**
 * @param {import("./realm.js").Realm} realm What's on the map now.
 * @param {import("./realm.js").Realm[]} [had] What stood there before it was rolled, oldest first.
 * @returns {RealmRolls}
 */
export const startRolls = (realm, had = []) => ({ realms: [...had, realm], at: had.length, had: had.length, dropped: 0 });

/**
 * Another Realm rolled: it goes to the end and is the one on the map.
 * @param {RealmRolls} rolls
 * @param {import("./realm.js").Realm} realm
 * @param {number} [limit] How many rolled Realms to keep.
 * @returns {RealmRolls}
 */
export function addRoll(rolls, realm, limit = ROLLS_KEPT) {
	const realms = [...rolls.realms, realm];
	const over = Math.max(0, realms.length - rolls.had - Math.max(1, limit));
	realms.splice(rolls.had, over);
	return { ...rolls, realms, at: realms.length - 1, dropped: rolls.dropped + over };
}

/**
 * The Realm on the map as it stands now, such as with Myths settled since it was rolled.
 * @param {RealmRolls} rolls
 * @param {import("./realm.js").Realm} realm
 * @returns {RealmRolls}
 */
export const withShown = (rolls, realm) => ({ ...rolls, realms: rolls.realms.map((kept, index) => (index === rolls.at ? realm : kept)) });

/**
 * One of the Realms kept laid back on the map.
 * @param {RealmRolls} rolls
 * @param {number} index
 * @param {import("./realm.js").Realm} realm As it was laid, which may differ from how it was kept.
 * @returns {RealmRolls}
 */
export const turnTo = (rolls, index, realm) => withShown({ ...rolls, at: index }, realm);

/**
 * @param {RealmRolls} rolls
 * @param {number} index
 * @returns {{had: boolean, number: number}} Whether that Realm stood on the map before anything was rolled,
 *   and which roll it was otherwise, counted from 1.
 */
export const rollName = (rolls, index) => ({ had: index < rolls.had, number: index - rolls.had + rolls.dropped + 1 });

/**
 * A Realm small enough to stand in a row of them: each hex in its terrain's
 * colour, the rivers, and a dot for each Holding, the Seat of Power's in the
 * accent. Nothing hidden from the players is drawn, so it's safe played alone.
 * @param {import("./realm.js").Realm} realm
 * @param {object} g From realmGeometry.
 * @param {{paper: string, ink: string, accent: string, solid: string[]}} palette The Realm's colour set.
 * @returns {string} SVG markup, hidden from screen readers: what it stands in names it.
 */
export function realmSketch(realm, g, palette) {
	const r = g.radius;
	// One path to a colour, so a Realm is a dozen shapes rather than a hundred.
	const grounds = new Map();
	for (const hex of allHexes(g)) {
		const terrain = realm.terrain?.[hexIndex(g, hex)] ?? 0;
		const fill = palette.solid[terrain - 1] ?? palette.paper;
		grounds.set(fill, `${grounds.get(fill) ?? ""}${hexPath(g, hex)}`);
	}
	// Each ground is ruled in its own colour, which closes the hairline between hexes alike.
	const ground = [...grounds].map(([fill, d]) => `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="${tenth(r * 0.06)}"/>`);

	const rivers = (realm.rivers ?? []).filter((river) => river.length > 1).map((river) => {
		const course = river.map((hex) => hexCentre(g, hex)).map(({ x, y }) => `${tenth(x)},${tenth(y)}`).join(" ");
		return `<polyline points="${course}"/>`;
	});

	const holdings = (realm.holdings ?? []).map(({ hex, seat }) => {
		const { x, y } = hexCentre(g, hex);
		return `<circle cx="${tenth(x)}" cy="${tenth(y)}" r="${tenth(r * 0.5)}" fill="${seat ? palette.accent : palette.ink}"/>`;
	});

	return [
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tenth(g.width)} ${tenth(g.height)}" style="background: ${palette.paper}" aria-hidden="true" focusable="false">`,
		ground.join(""),
		rivers.length ? `<g fill="none" stroke="${palette.ink}" stroke-width="${tenth(r * 0.34)}" stroke-opacity="0.8" stroke-linecap="round" stroke-linejoin="round">${rivers.join("")}</g>` : "",
		holdings.length ? `<g stroke="${palette.paper}" stroke-width="${tenth(r * 0.16)}">${holdings.join("")}</g>` : "",
		"</svg>"
	].join("");
}
