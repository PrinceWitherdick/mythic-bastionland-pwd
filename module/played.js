import { SYSTEM_ID } from "./system-id.js";

/** Fired when something is played that somebody may be waiting for, as a lesson of the Tutorial is, with its kind and what is known of it. */
export const PLAYED_HOOK = `${SYSTEM_ID}.played`;

/**
 * Say that something was played. Safe where there are no Hooks, as in a test
 * of the action that calls it.
 * @param {string} kind e.g. "save".
 * @param {object} [detail] e.g. `{actor}`.
 */
export function played(kind, detail = {}) {
	globalThis.Hooks?.callAll?.(PLAYED_HOOK, kind, detail);
}
