/**
 * What an optional rule adds to the Referee's rolls: a line in the Referee
 * Rolls window, and for some a button on a card that calls for it, such as a
 * Season's turn, or on the Toolkit's Time page. Each rule registers its own as
 * the system starts, and is offered only while its world setting is on, so
 * nothing that offers them needs to know the rules themselves.
 */
import { registerCardButtons, t } from "../chat/cards.js";

/**
 * @typedef {object} RefereeExtra
 * @property {string} key
 * @property {string} name   Its name, as a key below `bastionland.`.
 * @property {string} detail What it does, as a key below `bastionland.`.
 * @property {string} icon   On its button.
 * @property {boolean} [listed] False for one offered only by a button, never in the Referee Rolls window.
 * @property {Record<string, number>} [at] Where else it's a button, of REFEREE_PLACES, each with its place in the order there.
 * @property {() => boolean} shown Whether its rule is in use.
 * @property {() => Promise<unknown>} run What choosing it does.
 */

/**
 * Where a roll can be a button: beside the Season's events on the Time page, and
 * on the cards of a feast or a mass, of a Season's turn, and of an Age's.
 */
export const REFEREE_PLACES = Object.freeze(["timePage", "feastCard", "seasonCard", "ageCard"]);

/** @type {Map<string, RefereeExtra>} By key. */
const extras = new Map();

/**
 * Add a roll to those the Referee is offered. One of the same key replaces the one before.
 * @param {RefereeExtra} extra
 */
export function addRefereeRoll(extra) {
	extras.set(extra.key, Object.freeze({ ...extra }));
}

/** @returns {RefereeExtra[]} Those whose rule is in use now, in the order they were added. */
export const refereeExtras = () => [...extras.values()].filter((extra) => extra.shown());

/**
 * The buttons a card or a page carries for the Referee.
 * @param {string} place One of REFEREE_PLACES.
 * @returns {{key: string, icon: string, label: string, hint: string}[]} Only those whose rule is in use.
 */
export const refereeButtons = (place) => refereeExtras()
	.filter(({ at }) => at?.[place])
	.sort((one, other) => one.at[place] - other.at[place])
	.map(({ key, icon, name, detail }) => ({ key, icon, label: t(name), hint: t(detail) }));

/**
 * Run one of the extras, if its rule is still in use.
 * @param {string} key
 * @returns {Promise<unknown>} Null for one that isn't offered.
 */
export function runRefereeExtra(key) {
	const extra = extras.get(key);
	return extra?.shown() ? extra.run() : Promise.resolve(null);
}

/** Listen for the Referee's buttons on cards. Called during init. */
export function registerRefereeExtras() {
	registerCardButtons({ selector: "[data-referee-action]", gmOnly: true, handler: (button) => runRefereeExtra(button.dataset.refereeAction) });
}
