/**
 * Drawing straws: the Knights are called on in a random order, each pulls one
 * straw from the cup, and whoever pulls the short one is stuck with whatever
 * the table agreed on. The draw ends there, so those not yet called never pull.
 *
 * No straw is short until it is pulled. A pull is short one time in as many as
 * there are straws left, which gives every Knight the same chance as hiding one
 * short straw among them beforehand would, and leaves nothing in the world's
 * data for a player to look up. Pure, so it can be tested without Foundry.
 */

/**
 * The sizes the screen draws to, each as a share of the cup's height, so the
 * whole scene grows and shrinks as one.
 *
 * A straw rests with `showing` of its length above the cup's lip. Pulled up
 * `take` further it is taken; let go short of that it drops back. `take` is
 * less than the length a short straw hides in the cup, so a short one never
 * shows its foot while it can still be put back.
 */
export const STRAW_SIZES = Object.freeze({
	ear: 0.46,
	showing: 0.58,
	long: 1.2,
	short: 0.86,
	take: 0.2
});

/**
 * @typedef {object} Drawer
 * @property {string} actorId
 * @property {string} name
 * @property {string} img
 */

/**
 * @typedef {object} Draw
 * @property {string} id                 Tells one draw from the next.
 * @property {Drawer[]} order            The Knights, in the order they are called on.
 * @property {number} turn               Whose turn it is, in `order`.
 * @property {(null|{by: number, short: boolean})[]} straws Each straw: null while it is in the cup,
 *   else who pulled it, as a place in `order`, and whether it was the short one.
 * @property {boolean} ended             Whether the short straw has been pulled.
 */

/**
 * @template T
 * @param {T[]} list
 * @param {() => number} random
 * @returns {T[]} The list in a random order.
 */
export function shuffled(list, random = Math.random) {
	const out = [...list];
	for (let index = out.length - 1; index > 0; index--) {
		const other = Math.floor(random() * (index + 1));
		[out[index], out[other]] = [out[other], out[index]];
	}
	return out;
}

/**
 * @param {Drawer[]} knights Who takes part: two or more.
 * @param {object} options
 * @param {string} options.id
 * @param {() => number} [options.random]
 * @returns {Draw|null} A new draw, or null with fewer than two to draw.
 */
export function newDraw(knights, { id, random = Math.random }) {
	if (!Array.isArray(knights) || knights.length < 2) return null;
	const order = shuffled(knights, random).map(({ actorId, name, img }) => ({ actorId, name, img }));
	return { id, order, turn: 0, straws: order.map(() => null), ended: false };
}

/**
 * @param {unknown} value What the world keeps.
 * @returns {Draw|null} It, if it is a draw.
 */
export function asDraw(value) {
	const draw = /** @type {Draw} */ (value);
	if (!draw || typeof draw.id !== "string" || !Array.isArray(draw.order) || !Array.isArray(draw.straws)) return null;
	if (draw.order.length < 2 || draw.straws.length !== draw.order.length || !Number.isInteger(draw.turn)) return null;
	return draw;
}

/** @returns {number} How many straws are still in the cup. */
export const strawsLeft = (draw) => draw.straws.filter((straw) => !straw).length;

/** @returns {Drawer|null} Whose turn it is, or null once the draw has ended. */
export const drawerNow = (draw) => (draw.ended ? null : draw.order[draw.turn] ?? null);

/** @returns {Drawer|null} Who pulled the short straw, or null while nobody has. */
export function shortDrawer(draw) {
	const straw = draw.straws.find((pulled) => pulled?.short);
	return straw ? draw.order[straw.by] ?? null : null;
}

/**
 * The straws out of the cup, in the order they were pulled.
 * @param {Draw} draw
 * @returns {{slot: number, short: boolean, drawer: Drawer}[]}
 */
export function pulledStraws(draw) {
	return draw.straws
		.map((straw, slot) => (straw ? { slot, short: straw.short, by: straw.by } : null))
		.filter(Boolean)
		.sort((a, b) => a.by - b.by)
		.map(({ slot, short, by }) => ({ slot, short, drawer: draw.order[by] }));
}

/**
 * Whoever's turn it is pulls a straw.
 * @param {Draw} draw
 * @param {number} slot Which straw.
 * @param {() => number} [random]
 * @returns {Draw|null} The draw afterwards, or null if that straw can't be pulled.
 */
export function pull(draw, slot, random = Math.random) {
	if (draw.ended || !Number.isInteger(slot) || slot < 0 || slot >= draw.straws.length || draw.straws[slot]) return null;
	const left = strawsLeft(draw);
	// The last straw is always the short one.
	const short = left === 1 || random() < 1 / left;
	const straws = draw.straws.map((straw, index) => (index === slot ? { by: draw.turn, short } : straw));
	return { ...draw, straws, turn: short ? draw.turn : draw.turn + 1, ended: short };
}

/**
 * @param {Draw} draw
 * @param {object} who
 * @param {boolean} who.isGM
 * @param {(actorId: string) => boolean} who.owns Whether they own that Knight.
 * @returns {boolean} Whether they may pull a straw now: the Referee for anyone, a player for their own Knight on its turn.
 */
export function mayPull(draw, { isGM, owns }) {
	const drawer = drawerNow(draw);
	if (!drawer) return false;
	return Boolean(isGM) || Boolean(owns(drawer.actorId));
}

/** The widest a straw at either end of the cup leans, in degrees, for so many straws. */
const widestLean = (count) => Math.min(30, Math.max(14, 8 + 3 * count));

/**
 * Where each straw stands in the cup's mouth and how it leans, as a fan: the
 * straws keep their places as others are pulled from between them.
 * @param {number} count How many straws the draw began with.
 * @returns {{across: number, lean: number, flip: boolean}[]} For each straw: how far across the mouth it
 *   stands, from 0 at the left to 1; its lean in degrees, leftward below zero; and whether its ear nods left.
 */
export function strawLayout(count) {
	const widest = widestLean(count);
	return Array.from({ length: count }, (_, index) => {
		const across = count === 1 ? 0.5 : index / (count - 1);
		// A little unevenness, the same every time, so the fan doesn't look ruled.
		const sway = (((index * 37) % 7) - 3) * 0.6;
		return { across, lean: Number(((across - 0.5) * 2 * widest + sway).toFixed(2)), flip: across < 0.5 };
	});
}

/**
 * @param {number} lift How far a straw has been pulled up, as a share of the cup's height.
 * @returns {boolean} Whether that takes it.
 */
export const isTaken = (lift) => lift >= STRAW_SIZES.take;

/** How far past its own length a taken straw comes up, so its foot stands clear of the lip. */
const CLEAR = 0.04;

/**
 * @param {boolean} short Whether it is the short straw.
 * @returns {number} How far a taken straw has to come up to stand clear of the cup.
 */
export const clearLift = (short) => (short ? STRAW_SIZES.short : STRAW_SIZES.long) - STRAW_SIZES.showing + CLEAR;
