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

/**
 * @template T
 * @param {Record<string, T>} hexes A store's records, by hexKey.
 * @param {string} key
 * @param {T|null} record Null to keep none for the hex.
 * @returns {Record<string, T>} The records with that one kept in the hex's place.
 */
export function withKeyedRecord(hexes, key, record) {
	const next = { ...hexes };
	if (record) next[key] = record;
	else delete next[key];
	return next;
}

/**
 * @template {{pictures?: object[]}} T
 * @param {T} record
 * @param {object} blank As keptRecord takes it.
 * @param {(pictures: object[]) => object[]} change Gives back the list it was handed where nothing changes.
 * @returns {T|null} The record itself where its pictures stay as they are.
 */
export function withPicturesChanged(record, blank, change) {
	const kept = record.pictures ?? [];
	const pictures = change(kept);
	return pictures === kept ? record : keptRecord({ ...record, pictures }, blank);
}
