/**
 * What an optional rule adds to the Referee's rolls: a line in the Referee
 * Rolls window, and for some a button on a card that calls for it, such as a
 * Season's turn. Each rule registers its own as the system starts, and is
 * offered only while its world setting is on, so the windows that list them
 * needn't know any of them.
 */
import { registerCardButtons, t } from "../chat/cards.js";

/**
 * @typedef {object} RefereeExtra
 * @property {string} key
 * @property {string} name   Its name, as a key below `bastionland.`.
 * @property {string} detail What it does, as a key below `bastionland.`.
 * @property {string} icon   On its card button.
 * @property {() => boolean} shown Whether its rule is in use.
 * @property {() => Promise<unknown>} run What choosing it does.
 */

/** @type {RefereeExtra[]} */
const extras = [];

/**
 * Add a roll to those the Referee is offered. One of the same key replaces the one before.
 * @param {RefereeExtra} extra
 */
export function addRefereeRoll(extra) {
	const at = extras.findIndex((each) => each.key === extra.key);
	if (at >= 0) extras.splice(at, 1, Object.freeze({ ...extra }));
	else extras.push(Object.freeze({ ...extra }));
}

/** @returns {RefereeExtra[]} Those whose rule is in use now, in the order they were added. */
export const refereeExtras = () => extras.filter((extra) => extra.shown());

/**
 * The buttons a card carries for the Referee, of the extras named.
 * @param {string[]} keys
 * @returns {{key: string, icon: string, label: string, hint: string}[]} Only those whose rule is in use.
 */
export const refereeCardActions = (keys) => refereeExtras()
	.filter((extra) => keys.includes(extra.key))
	.map(({ key, icon, name, detail }) => ({ key, icon, label: t(name), hint: t(detail) }));

/**
 * Run one of the extras, if its rule is still in use.
 * @param {string} key
 * @returns {Promise<unknown>} Null for one that isn't offered.
 */
export function runRefereeExtra(key) {
	const extra = refereeExtras().find((each) => each.key === key);
	return extra ? extra.run() : Promise.resolve(null);
}

/** Listen for the Referee's buttons on cards. Called during init. */
export function registerRefereeExtras() {
	registerCardButtons({ selector: "[data-referee-action]", gmOnly: true, handler: (button) => runRefereeExtra(button.dataset.refereeAction) });
}
