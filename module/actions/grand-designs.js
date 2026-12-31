import { confirmDelete, inputDialog } from "../apps/ui.js";
import { t } from "../chat/cards.js";
import { deletionUpdate } from "../compat.js";
import { DESIGN_SCALES, designDone, designReady, grandDesigns, newDesign } from "../rules/grand-designs.js";
import { escapeHTML } from "../rules/text.js";
import { laterYearOfAge, seasonKey } from "../rules/time.js";
import { getCalendar } from "./calendar.js";
import { timelineDesignBegun, timelineDesignForgotten } from "./timeline-events.js";

/**
 * A Domain's Grand Designs (p21), begun and struck off. What's being built can
 * be written as it's begun, or on the sheet afterwards, as any field is.
 */

/**
 * @param {import("../rules/grand-designs.js").GrandDesign} design
 * @param {import("../rules/time.js").Calendar} calendar Now.
 * @returns {string} When it will be done, as "Ready by Harvest, Age 1".
 */
export function designReadyLine(design, calendar) {
	const ready = designReady(design);
	return t(laterYearOfAge(ready, calendar) ? "domain.designs.readyByNext" : "domain.designs.readyBy", { season: t(`time.seasons.${ready.season}`), age: ready.age });
}

/**
 * Ask what the Domain is creating and how big a work it is, then begin it. Each
 * size says when it would be ready if begun now.
 * @param {Actor} domain
 * @returns {Promise<string|null>} The work's id, or null where none was begun.
 */
export async function askForDesign(domain) {
	if (!domain?.isOwner) return null;
	const calendar = getCalendar();
	const answers = await inputDialog({
		title: t("domain.designs.add"),
		icon: "fa-solid fa-compass-drafting",
		template: "grand-design",
		context: {
			scales: DESIGN_SCALES.map((scale) => ({
				id: scale,
				name: t(`domain.designs.scales.${scale}.label`),
				detail: t("domain.designs.scaleDetail", {
					hint: t(`domain.designs.scales.${scale}.hint`),
					ready: designReadyLine(newDesign(scale, calendar, 0), calendar)
				})
			}))
		},
		ok: { label: t("domain.designs.begin") }
	});
	return answers ? beginDesign(domain, answers.scale, answers.what) : null;
}

/**
 * Begin a work, now, and write it on the Domain's Timeline thread.
 * @param {Actor} domain
 * @param {string} scale One of DESIGN_SCALES.
 * @param {string} [what] What's being built, if that's known yet.
 * @returns {Promise<string|null>} The work's id, or null for a scale the book doesn't give.
 */
export async function beginDesign(domain, scale, what = "") {
	const design = newDesign(scale, getCalendar(), Date.now(), what);
	if (!design) return null;
	const id = foundry.utils.randomID();
	await domain.update({ [`system.designs.${id}`]: design });
	await timelineDesignBegun(domain, id, design);
	return id;
}

/**
 * Ask, then strike a work off. One struck off in the Season it was begun, before it was
 * done, was most likely a slip, so its row comes off the Timeline too; any
 * other stays, since a work abandoned or finished is still the Domain's story.
 * @param {Actor} domain
 * @param {string} id
 * @returns {Promise<string|null>} The work's id, or null where it's gone already or was kept.
 */
export async function strikeOffDesign(domain, id) {
	const design = grandDesigns(domain.system.designs).find((each) => each.id === id);
	if (!design) return null;
	const sure = await confirmDelete({
		title: t("domain.designs.removeTitle"),
		message: escapeHTML(t("domain.designs.removeConfirm", { what: design.what || t(`domain.designs.scales.${design.scale}.label`) }))
	});
	if (!sure) return null;
	const calendar = getCalendar();
	await domain.update(deletionUpdate(`system.designs.${id}`));
	if (!designDone(design, calendar) && seasonKey(design.started) === seasonKey(calendar)) await timelineDesignForgotten(domain, id);
	return id;
}
