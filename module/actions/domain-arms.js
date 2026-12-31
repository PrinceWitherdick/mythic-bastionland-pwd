import { inputDialog } from "../apps/ui.js";
import { canBrowseFiles, pickImageInto } from "../book-art/files.js";
import { t } from "../chat/cards.js";
import { domainArms, rulingKnightOf } from "../rules/dominion.js";
import { seenOrChosen, worldKnights } from "./knights.js";
import { isKnight } from "../rules/knight-types.js";
import { ARMS_PATHS } from "../rules/squires.js";

/**
 * @param {Actor} domain
 * @returns {Actor|null} The Knight ruling it: linked to it, or bearing its ruler's name.
 */
export const domainRuler = (domain) => rulingKnightOf(domain, worldKnights());

/**
 * @param {Actor} domain
 * @returns {Actor|null} The Knight whose arms it was set to show, if they're still about.
 */
function armsKnight(domain) {
	const knight = domain.system.armsKnight ? fromUuidSync(domain.system.armsKnight) : null;
	return knight?.documentName === "Actor" && isKnight(knight) ? knight : null;
}

/**
 * @param {object} changes A Knight's update.
 * @returns {boolean} Whether it can change which arms a Domain shows: their painting, their shield's shape, which Domain they rule, or their name.
 */
export function knightChangesArms(changes) {
	return "name" in changes || [...ARMS_PATHS, "system.domain"].some((path) => foundry.utils.hasProperty(changes, path));
}

/**
 * What a Domain's sheet shows at its head, ready for the template.
 * @param {Actor} domain
 * @returns {{picture: string}|{heraldry: string, shape: string, bearer: string, tooltip: string}}
 */
export function domainArmsView(domain) {
	const shown = domainArms({ arms: domain.system.arms, img: domain.img }, { ruler: domainRuler(domain), knight: armsKnight(domain) });
	if (shown.picture) return { ...shown, tooltip: t("domain.arms.picture.tooltip") };
	let tooltip = t("domain.arms.noRuler");
	if (shown.bearer) tooltip = t(shown.heraldry ? "domain.arms.of" : "domain.arms.unpainted", { name: shown.bearer });
	return { ...shown, tooltip };
}

/**
 * Ask what a Domain should show at the head of its sheet: its ruler's arms,
 * another Knight's, or a picture of the user's choosing. A user who may
 * not browse files isn't offered a new picture, though one already shown stays.
 * @param {Actor} domain
 */
export async function chooseDomainArms(domain) {
	const ruler = domainRuler(domain);
	const chosen = armsKnight(domain);
	const others = worldKnights((knight) => knight !== ruler).filter(seenOrChosen((knight) => knight === chosen))
		.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	const { arms } = domain.system;
	const browse = canBrowseFiles();
	const data = await inputDialog({
		title: t("domain.arms.title", { name: domain.name }),
		icon: "fa-solid fa-shield-halved",
		template: "domain-arms",
		context: {
			arms: { ruler: arms === "ruler" || (arms === "knight" && !chosen), knight: arms === "knight" && Boolean(chosen), picture: arms === "picture" },
			rulerDetail: ruler ? t("domain.arms.ruler.detail", { name: ruler.name }) : t("domain.arms.ruler.none"),
			knights: others.map((knight) => ({ uuid: knight.uuid, name: knight.name, selected: knight === chosen, painted: Boolean(knight.system.heraldry) }))
		},
		ok: { label: t("domain.arms.ok"), icon: "fa-solid fa-check" },
		render: (_event, dialog) => {
			// A picture already shown can be kept by a user who can't choose another.
			if (!browse && arms !== "picture") dropPictureChoice(dialog.element);
			// Picking a Knight from the list means showing their arms.
			const radio = dialog.element.querySelector("input[name='arms'][value='knight']");
			dialog.element.querySelector("select[name='knight']")?.addEventListener("change", () => {
				if (radio) radio.checked = true;
			});
		}
	});
	if (!data) return;

	if (data.arms === "picture") {
		// Kept as it is by a user who can't choose another.
		if (browse) pickImageInto(domain, "img", "image", { "system.arms": "picture" });
		return;
	}
	if (data.arms === "knight" && data.knight) {
		await domain.update({ "system.arms": "knight", "system.armsKnight": data.knight });
		return;
	}
	await domain.update({ "system.arms": "ruler" });
}

/**
 * Take the picture choice out of the arms window, for a user who can't open the FilePicker.
 * @param {HTMLElement} element The window.
 */
function dropPictureChoice(element) {
	element.querySelector("input[name='arms'][value='picture']")?.closest("label")?.remove();
}
