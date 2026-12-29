import { sameHex } from "../rules/realm-geometry.js";
import { samePhase } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { getCalendar } from "./calendar.js";
import { companyRecord, keepCompanyRecord } from "./practice-record.js";

/**
 * The Wilderness Roll already made for a Phase that hasn't ended yet (p18), kept
 * so the Phase's end doesn't start with another ticked.
 */

/**
 * The hex whose Wilderness Roll was made before its Phase ended: a Myth's Omen
 * shown as the Company came in (p27), a roll the Referee made by hand for the
 * Company's hex, or one the Phase's end window made and stayed in the Phase for.
 * A PhaseRoll, or null.
 */
export const OMEN_ENTERED_SETTING = "omenEntered";

/**
 * @typedef {object} PhaseRoll
 * @property {import("../rules/time.js").Calendar} when
 * @property {string} scene
 * @property {{col: number, row: number}} hex
 * @property {boolean} omen Whether it showed an Omen.
 * @property {"travel"|"camp"|null} [mode] How the Company spent the Phase, where the Referee said.
 * @property {boolean} [ended] The Phase's end made it: all that's left of the Phase is what it brought.
 */

/** Register the roll already made for this Phase. Called during init. */
export function registerOmenEntered() {
	game.settings.register(SYSTEM_ID, OMEN_ENTERED_SETTING, { scope: "world", config: false, type: Object, default: null });
}

/**
 * @param {import("../rules/time.js").Calendar} [when] This Phase, by default.
 * @param {Scene|null} [scene] A Realm, where it may be the practice ground's, whose rolls are kept apart.
 * @returns {PhaseRoll|null} The roll already made in this Phase, wherever it was made, or null.
 */
export function phaseRoll(when = getCalendar(), scene = null) {
	const said = companyRecord(scene, OMEN_ENTERED_SETTING);
	return said && samePhase(said.when, when) ? said : null;
}

/**
 * @param {Scene|null|undefined} scene
 * @param {{col: number, row: number}|null|undefined} hex
 * @param {import("../rules/time.js").Calendar} [when] This Phase, by default.
 * @returns {PhaseRoll|null} The roll already made for this hex in this Phase, or null.
 */
export function phaseRollAt(scene, hex, when = getCalendar()) {
	if (!scene || !hex) return null;
	const said = phaseRoll(when, scene);
	return said && said.scene === scene.id && sameHex(said.hex, hex) ? said : null;
}

/**
 * Keep that this Phase's Wilderness Roll was made for the Company's hex before
 * the Phase ended, and whether it showed an Omen. What was already kept for this
 * hex and Phase stays where a later roll there doesn't say: an Omen met stays
 * met, whatever the later roll shows. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {object} [roll]
 * @param {import("../rules/time.js").Calendar} [roll.when] The Phase they came in, this one by default.
 * @param {boolean} [roll.omen] It showed an Omen, which may keep a camp from sleeping (p18).
 * @param {"travel"|"camp"|null} [roll.mode] How the Company spent the Phase, where the Referee said.
 * @param {boolean} [roll.ended] The Phase's end made it.
 * @returns {Promise<unknown>}
 */
export function markOmenOnEntering(scene, hex, { when = getCalendar(), omen = false, mode = null, ended = false } = {}) {
	const before = phaseRollAt(scene, hex, when);
	return keepCompanyRecord(scene, OMEN_ENTERED_SETTING, {
		when: { ...when },
		scene: scene.id,
		hex: { col: hex.col, row: hex.row },
		omen: omen || Boolean(before?.omen),
		mode: mode ?? before?.mode ?? null,
		ended: ended || Boolean(before?.ended)
	});
}
