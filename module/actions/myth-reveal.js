import { confirmDialog } from "../apps/ui.js";
import { t } from "../chat/cards.js";
import { setRevealed } from "../rules/realm-edits.js";
import { escapeHTML } from "../rules/text.js";
import { editRealmByHand, isRealmScene } from "./realm.js";

/**
 * Show a Myth on the players' map, or hide it from them again, once the
 * Referee has said they're sure: a Myth seen can't be unseen. Players see it
 * there by its number alone. It's done as asked, not turned about, so a Myth
 * revealed elsewhere while the question stood open isn't hidden by the answer.
 * On the map's Undo. GMs only.
 * @param {Scene} scene The Realm it's in.
 * @param {object} myth As the Realm keeps it.
 * @param {string} name The Myth's name, for the question.
 * @returns {Promise<boolean>} Whether the Referee went ahead.
 */
export async function askRevealMyth(scene, myth, name) {
	if (!game.user.isGM || !isRealmScene(scene) || !myth?.hex) return false;
	const reveal = !myth.revealed;
	const words = (part) => t(`gmToolkit.myths.${reveal ? "reveal" : "hide"}.${part}`, { number: myth.number, name: escapeHTML(name) });
	const icon = reveal ? "fa-solid fa-eye" : "fa-solid fa-eye-slash";
	const sure = await confirmDialog({ title: words("title"), icon, message: words("confirm"), yes: { label: words("yes"), icon } });
	if (!sure) return false;
	await editRealmByHand(scene, (realm) => {
		// By its Tile, as it may have been moved or renumbered while the question stood open.
		const now = realm.myths.find((other) => (myth.id ? other.id === myth.id : other.number === myth.number));
		return now && now.revealed !== reveal ? setRevealed(realm, now.hex, reveal) : realm;
	});
	return true;
}
