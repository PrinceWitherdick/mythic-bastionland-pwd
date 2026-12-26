/**
 * A Holding's Local Mood, rolled as the Company comes to it (p18), and kept in
 * its hex until it's rolled again, so a Referee who stops in the middle of a
 * visit finds it in the Lay of the Land rather than back up the chat log. What
 * a woe turns out to be is the Referee's to write in their notes there.
 */
import { featureAt } from "../rules/realm.js";
import { keepHexMood } from "./hex-lore.js";
import { getRealm, sceneGeometry } from "./realm.js";
import { rollRefereeTable } from "./referee-rolls.js";
import { findCompany } from "./wilderness.js";

/**
 * Roll the Local Mood, and keep it in the hex where a Holding stands there.
 * @param {Scene|null|undefined} scene
 * @param {{col: number, row: number}|null|undefined} hex
 * @returns {Promise<{d6: number, result: string}|null>}
 */
export async function rollLocalMood(scene, hex) {
	const rolled = await rollRefereeTable("mood");
	const entry = rolled && hex && game.user.isGM ? getRealm(scene) : null;
	if (entry && featureAt(entry.realm, hex).holding) await keepHexMood(scene, hex, rolled);
	return rolled;
}

/**
 * Roll the Local Mood of wherever the Company stands, from the rules beside the map.
 * @param {Scene|null|undefined} scene
 * @returns {Promise<{d6: number, result: string}|null>}
 */
export function rollCompanyMood(scene) {
	const here = getRealm(scene) ? findCompany(scene, sceneGeometry(scene), { selected: false }).hex : null;
	return rollLocalMood(scene, here);
}
