import { loadArtIndex } from "../book-art/art-index.js";
import { ownedBy, postCard, registerCardButtons, t, warn } from "../chat/cards.js";
import { knightEntryByType } from "../rules/knight-tables.js";
import { passionCatchUp, passionDue, passionOn } from "../rules/passions.js";
import { SYSTEM_ID } from "../system-id.js";
import { sidesWithCompany, writableKnights } from "./knights.js";

/**
 * Passions offered as their moment comes (see rules/passions.js): from the
 * Referee's arrival card as the Company comes into a Myth's Hex (p92), and on
 * a card of its own as an ally is Mortally Wounded (p66). Always a button, never
 * done by itself, since only the table knows whether the moment counts.
 */

/** What marks the button on the card a Passion is offered on. */
const OFFER_SELECTOR = "[data-passion-offer]";

/** The world setup step giving Knights made before it what their Passion is offered on. */
export const PASSION_TRIGGERS_STEP = "passionTriggers";

/**
 * Those of these actors with a Passion worth offering now.
 * @param {Actor[]} actors
 * @param {string} trigger One of PASSION_TRIGGERS.
 * @returns {{actor: Actor, item: Item}[]}
 */
export const passionsDue = (actors, trigger) => actors
	.map((actor) => ({ actor, item: passionDue(actor, trigger) }))
	.filter(({ item }) => item);

/**
 * Indulge the Passion somebody was offered.
 * @param {string|null|undefined} uuid Whose.
 * @param {string} trigger One of PASSION_TRIGGERS.
 * @returns {Promise<boolean>} Whether SPI was restored.
 */
export async function indulgeOffered(uuid, trigger) {
	const actor = fromUuidSync(uuid ?? "");
	const item = passionOn(actor?.items?.contents, trigger);
	if (!item) {
		warn("passion.gone");
		return false;
	}
	// Fetched here, since recovery.js reaches back to Damage and the arrivals through what it imports.
	const { indulgePassion } = await import("./recovery.js");
	return indulgePassion(actor, item);
}

/**
 * Offer each Knight who saw an ally Mortally Wounded the SPI their Passion
 * restores for it (p66), on a card their player or the Referee presses. One
 * who isn't with the Company, such as an NPC Knight, is offered it on a card
 * only the Referee sees. A player taking the blow would see a whisper of their
 * own, so from them no such card is posted, and the Referee has the Passion's row.
 * @param {Actor} victim
 * @param {Actor[]} witnesses
 * @returns {Promise<void>}
 */
export async function offerWitnessed(victim, witnesses) {
	for (const { actor, item } of passionsDue(witnesses, "allyMortalWound")) {
		const known = sidesWithCompany(actor);
		if (!known && !game.user.isGM) continue;
		await postCard(actor, "note", {
			icon: "fa-solid fa-wine-glass",
			text: t("passion.offerMortalWound", { name: actor.name, victim: victim.name, passion: item.name }),
			action: { data: "passion-offer", icon: "fa-solid fa-wine-glass", label: t("passion.offerButton") }
		}, { mode: known ? "public" : "gm", flags: { [SYSTEM_ID]: { passionOffer: actor.uuid } } });
	}
}

/**
 * A world setup step. Knights made before a Passion could be offered get what
 * theirs is offered on, from their page.
 * @returns {Promise<void>}
 */
export async function fillPassionTriggers() {
	const index = await loadArtIndex().catch(() => null);
	if (!index) return;
	await Promise.all(writableKnights().map(async (actor) => {
		const entry = knightEntryByType(index, actor.system.knightType);
		const update = passionCatchUp(actor.items.contents, entry?.page, entry?.passion?.name);
		if (update) await actor.updateEmbeddedDocuments("Item", [update]).catch((error) => {
			console.error(`${SYSTEM_ID} | Couldn't set up ${actor.uuid}'s Passion`, error);
		});
	}));
}

/** Wire the card an ally's Mortal Wound posts. Called during init. */
export function registerPassionCards() {
	const offeredTo = (message) => message?.flags?.[SYSTEM_ID]?.passionOffer ?? "";
	registerCardButtons({
		selector: OFFER_SELECTOR,
		once: true,
		mayPress: (message, user) => Boolean(ownedBy(offeredTo(message), user)),
		handler: (_button, message) => indulgeOffered(offeredTo(message), "allyMortalWound")
	});
}
