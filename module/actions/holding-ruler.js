import { t } from "../chat/cards.js";
import { holdingRef, holdingRulers, rulingKnightOf } from "../rules/dominion.js";
import { holdingName } from "../rules/realm.js";
import { worldDomains } from "./dominion.js";
import { createVacantDomain } from "./found-domain.js";
import { holdingAt } from "./holding-threads.js";
import { realmHoldings } from "./homecoming.js";
import { worldKnights } from "./knights.js";

/**
 * Who rules a Holding (Dominion, p20), read from the hex it stands in. A
 * Knight rules a Holding through their Domain, which names the Holding it
 * rules. A Holding can have its Domain before it has a ruler, who is named
 * with Pass On, on the Domain's own sheet.
 */

/**
 * The Domains ruling a Holding.
 * @param {Scene} scene
 * @param {{id: string|null}} holding
 * @returns {Actor[]} Empty for a Holding not yet on the map as a Tile.
 */
export const domainsRuling = (scene, holding) => (scene && holding?.id ? holdingRulers(realmHoldings(), worldDomains(), scene.id, holding.id) : []);

/**
 * The Domains ruling a Holding, each with the Knight ruling it.
 * @param {Scene} scene
 * @param {{id: string|null}} holding
 * @returns {{domain: Actor, knight: Actor|null}[]} Empty for a Holding not yet on the map as a Tile.
 */
export function rulersOf(scene, holding) {
	const domains = domainsRuling(scene, holding);
	// The ruler of record, fallen or not, until the Domain passes to somebody else.
	const knights = domains.length ? worldKnights() : [];
	return domains.map((domain) => ({ domain, knight: rulingKnightOf(domain, knights) }));
}

/** What, changed on a Domain, changes what the hex of its Holding says of who rules it. */
const RULER_CHANGES = Object.freeze(["name", "system.holding", "system.ruler"]);

/**
 * @param {Actor} actor
 * @param {object} [changes] As updateActor hands them; none for one made or deleted.
 * @returns {boolean} Whether who rules a Holding may read otherwise now.
 */
export const rulerChangeShows = (actor, changes) => actor?.type === "domain"
	&& (!changes || RULER_CHANGES.some((path) => foundry.utils.hasProperty(changes, path)));

/**
 * Open the sheet of the Domain ruling a Holding, where its arms, Council,
 * Court and Crises are kept. Any Holding may be a Domain (p20), so one without
 * is given its own first, which no Knight rules until it's passed on to one. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex The Holding's hex.
 * @returns {Promise<Actor|null>} The Domain, or null where there's no Holding on the map there.
 */
export async function openHoldingDomain(scene, hex) {
	if (!game.user.isGM) return null;
	const holding = holdingAt(scene, hex);
	if (!holding) return null;
	const domain = domainsRuling(scene, holding)[0]
		?? await createVacantDomain({ name: holdingName(holding, t), holding: holdingRef(scene.id, holding.id), seat: Boolean(holding.seat) });
	domain?.sheet.render({ force: true });
	return domain;
}
