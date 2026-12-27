import { forgetRecord } from "../rules/hex-lore.js";
import { forgetShared } from "../rules/hex-shared.js";
import { forgetVisits } from "../rules/journey.js";
import { writeHexFlags } from "./hex-flags.js";
import { editHexLore } from "./hex-lore.js";
import { editHexShared, getHexSharedRecord } from "./hex-shared.js";
import { editJourney } from "./journey.js";
import { timelineNoteForgotten } from "./timeline-events.js";

/**
 * Forget what's kept in a hex, in one write: the Company's visits, the
 * Referee's own record of it and what the players hold of it. A party note
 * forgotten comes off the Timeline too.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {Record<string, boolean>} [parts] Which go, by the names HEX_FORGET_PARTS gives them: each does unless it's false here.
 * @returns {Promise<boolean>} Whether anything went.
 */
export async function forgetHexParts(scene, hex, parts = {}) {
	const noted = parts.party !== false && Boolean(getHexSharedRecord(scene, hex)?.party);
	const forgot = await writeHexFlags(scene, [
		editJourney.change((journey) => (parts.visits === false ? journey : forgetVisits(journey, hex))),
		editHexLore.change((lore) => forgetRecord(lore, hex, parts)),
		editHexShared.change((shared) => forgetShared(shared, hex, parts))
	]);
	if (forgot && noted) await timelineNoteForgotten(scene, hex);
	return forgot;
}
