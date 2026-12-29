/**
 * Who the Referee Toolkit's Company page lists, worked out from the Company's
 * Knights and Squires. It reads only what's on them, so it can be tested
 * without Foundry; the sheet finds their steeds and followers and puts words
 * to it.
 */
import { changesFlag } from "../compat.js";
import { changesNaming } from "./squires.js";

const byName = (a, b) => a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid);

/**
 * The Company a band each: every living Knight in name order, their Squire
 * beside them, and after them any living Squire of the Company who has no
 * Knight among those, such as one whose Knight has fallen. A Slain Knight has
 * no band, as the Company is counted when it's mustered; a Slain Squire stays
 * with the Knight they served until let go.
 * @param {Actor[]} company The Company's Knights and Squires.
 * @param {(knight: Actor) => Actor|null} squireOf The Squire who still serves a Knight, living or Slain, whoever plays them.
 * @returns {{lead: Actor, squire: Actor|null}[]} `lead` is the Knight, or a Squire with no Knight on the page.
 */
export function companyRoster(company, squireOf) {
	const living = company.filter((actor) => !actor.system.slain).sort(byName);
	const knights = living.filter((actor) => !actor.system.isSquire).map((lead) => ({ lead, squire: squireOf(lead) }));
	const served = new Set(knights.map(({ squire }) => squire?.uuid));
	const alone = living.filter((actor) => actor.system.isSquire && !served.has(actor.uuid));
	return [...knights, ...alone.map((lead) => ({ lead, squire: null }))];
}

/** What an actor's `system` holds that the page shows, beyond what a glance at them does. */
const SHOWN_SYSTEM = Object.freeze(["glory", "slain", "squire", "serves", "isSquire", "knightType"]);

/**
 * @param {object} changes From `updateActor`, to somebody the page shows or might.
 * @param {string[]} flags The system's flags the page reads, such as whom a follower follows.
 * @returns {boolean} Whether it changed who the page lists or what it says of them, besides their scores:
 *   their name, picture or players, their Glory, whether they live, and whom they serve.
 */
export const changesRoster = (changes, flags = []) => changesNaming(changes)
	|| SHOWN_SYSTEM.some((key) => key in (changes.system ?? {}))
	|| changesFlag(changes, ...flags);
