/**
 * What a hex keeps in a Scene flag, a record of a few fields: the Referee's
 * own (hex-lore.js) and what the players hold (hex-shared.js). A record has
 * its blank's fields always, and any other only while it says something, and
 * one that says nothing isn't kept. Pure, so it can be tested without Foundry.
 */

/** @returns {boolean} Whether a field says anything: some words, some entries in its list, or whatever else is there. */
const says = (value) => (Array.isArray(value) ? value.length > 0 : Boolean(value));

/**
 * @template {object} T
 * @param {T} record
 * @param {object} blank A record that says nothing, with the fields every record has.
 * @returns {T|null} The record without the other fields that say nothing, or null once none says anything.
 */
export function keptRecord(record, blank) {
	const fields = Object.entries(record).filter(([key, value]) => says(value) || Object.hasOwn(blank, key));
	return fields.some(([, value]) => says(value)) ? Object.fromEntries(fields) : null;
}

/**
 * Forget what a record says: all of it, or some of its fields.
 * @template {object} T
 * @param {T} record
 * @param {object} blank As keptRecord takes it.
 * @param {Record<string, boolean>} [parts] Which fields go; each does unless it's false here.
 * @returns {T|null} The record itself where none of those going says anything.
 */
export function forgetFields(record, blank, parts = {}) {
	const going = Object.keys(record).filter((field) => (parts[field] ?? true) && says(record[field]));
	if (!going.length) return record;
	return keptRecord({ ...record, ...Object.fromEntries(going.map((field) => [field, blank[field]])) }, blank);
}
