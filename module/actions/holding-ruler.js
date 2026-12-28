import { inputDialog, wireSearchBox } from "../apps/ui.js";
import { findByRoll } from "../book-art/art-index.js";
import { t } from "../chat/cards.js";
import { spreads } from "../rules/book-art.js";
import { knightTypeKey, titleKnightType } from "../rules/creation.js";
import { isOwnRecord, refOf } from "../rules/knight-refs.js";
import { canHoldPost, domainRuledBy, holdingRef, holdingRulers, isVacant, parseHoldingRef, rulingKnightOf } from "../rules/dominion.js";
import { gloryWorthyOf } from "../rules/glory.js";
import { featureAt, holdingName } from "../rules/realm.js";
import { escapeHTML, searchable } from "../rules/text.js";
import { sharedOwnership } from "./belonging.js";
import { changeRuler, knightDomain, linkKnightDomain, worldDomains } from "./dominion.js";
import { createDomain, createVacantDomain, foundDomain } from "./found-domain.js";
import { realmHoldings } from "./homecoming.js";
import { knightIndex } from "./knight-index.js";
import { inCompany, worldKnights } from "./knights.js";
import { makeNpcKnight } from "./npc-knights.js";
import { timelineHoldingGranted } from "./timeline-events.js";
import { getRealm } from "./realm.js";

/**
 * Who rules a Holding (Dominion, p20), read and given from the hex it stands
 * in. A Knight rules a Holding through their Domain, which names the Holding
 * it rules. Any Knight of the book's table may be granted one: a Knight with
 * a Domain has it rule the Holding, a Knight of the world without one founds
 * one there, and a Knight met only in the book is made as an NPC Knight, in
 * the NPCs folder, with a Domain there ruling it. A Holding can have its Domain
 * before it has a ruler, and whoever is granted it then takes that Domain on.
 */

/** @returns {Actor[]} The world's Knights who could rule: knighted, so not Squires (p7), and alive. */
const rulingKnights = () => worldKnights(canHoldPost);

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

export { isVacant };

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
 * is given its own first, which no Knight rules until it's granted. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex The Holding's hex.
 * @returns {Promise<Actor|null>} The Domain, or null where there's no Holding on the map there.
 */
export async function openHoldingDomain(scene, hex) {
	if (!game.user.isGM) return null;
	const realm = scene ? getRealm(scene)?.realm : null;
	const holding = realm ? featureAt(realm, hex).holding : null;
	if (!holding?.id) return null;
	const domain = domainsRuling(scene, holding)[0]
		?? await createVacantDomain({ name: holdingName(holding, t), holding: holdingRef(scene.id, holding.id), seat: Boolean(holding.seat) });
	domain?.sheet.render({ force: true });
	return domain;
}

/**
 * @typedef {object} GrantChoice One Knight the Holding could be granted to.
 * @property {string} value  What the dialog's radio sends back.
 * @property {string} name
 * @property {string} mark   What stands beside a Knight of the book's list: their roll, or that the Referee wrote them.
 * @property {string} detail What there is to know of them, if anything.
 * @property {Actor|null} domain The Domain that would rule it, where one stands already.
 * @property {Actor|null} knight The world's Knight, where there is one.
 * @property {string|null} roll Their roll on the Knights table, or a written Knight's ref, for a Knight not yet made.
 * @property {boolean} checked
 * @property {string} search
 */

/**
 * The world's Knights in the order they're offered: the Company's first, then the Referee's, each by name.
 * @param {Actor[]} knights
 * @returns {Actor[]}
 */
const companyFirst = (knights) => [...knights].sort((a, b) => inCompany(b) - inCompany(a) || a.name.localeCompare(b.name));

/**
 * Everyone the Holding could be granted to, in two lists: the Knights already
 * in the world, the players' among them, and every Knight there is, the book's
 * 72 and then those the Referee wrote. One of the second already in the world
 * stays in it, and choosing them chooses the world's Knight, never a second one.
 * @param {object} data
 * @param {object|null} data.index The art index.
 * @param {object[]} [data.own] The Knights the Referee wrote, as ownKnightIndexEntries gives them.
 * @param {Actor[]} data.knights The world's Knights who could rule.
 * @param {Actor[]} data.domains The world's Domains.
 * @param {Actor[]} data.ruling The Domains ruling the Holding now.
 * @returns {{world: GrantChoice[], all: GrantChoice[]}}
 */
export function grantChoices({ index, knights, domains, ruling, own = [] }) {
	const rules = (domain) => Boolean(domain) && ruling.includes(domain);
	// What a Domain rules, said of its Knight: this Holding, or another; nothing without a Domain.
	const ruled = (domain) => (rules(domain) ? t("hexGm.ruler.rulesHere") : domain ? t("hexGm.ruler.hasDomain", { domain: domain.name }) : "");
	const inWorld = companyFirst(knights);

	const world = inWorld.map((knight) => {
		const domain = knightDomain(knight);
		const type = titleKnightType(knight.system);
		// A Knight still called by their page, such as The Moss Knight, isn't told twice.
		const typed = type && knightTypeKey(knight.name) !== knightTypeKey(type) ? t("hexGm.ruler.typed", { type }) : "";
		return {
			value: `knight:${knight.id}`,
			name: knight.name,
			mark: "",
			detail: [typed, ruled(domain) || t("hexGm.ruler.noDomain")].filter(Boolean).join(" "),
			domain,
			knight,
			roll: null,
			checked: rules(domain),
			search: searchable(`${knight.name} ${typed}`)
		};
	});

	const byType = new Map();
	for (const choice of world) {
		const type = knightTypeKey(choice.knight.system.knightType);
		if (type && !byType.has(type)) byType.set(type, choice);
	}

	/**
	 * A Knight of the book or the Referee's, whether or not they're in the world.
	 * @param {object|null} entry
	 * @param {string} roll Their roll, or a written Knight's ref.
	 * @param {string} name
	 * @param {string} mark
	 * @returns {GrantChoice}
	 */
	const fromPage = (entry, roll, name, mark) => {
		const made = entry?.name ? byType.get(knightTypeKey(entry.name)) ?? null : null;
		const row = { value: `book:${roll}`, name, mark };
		if (made) {
			const { knight, domain } = made;
			return { ...row, detail: t("hexGm.ruler.inWorld", { name: knight.name }), domain, knight, roll: null, checked: false, search: searchable(`${name} ${knight.name}`) };
		}
		// A Domain may already name the Knight as its ruler, without an actor for them.
		const domain = entry?.name ? domainRuledBy(domains, name) : null;
		return { ...row, detail: ruled(domain), domain, knight: null, roll, checked: rules(domain), search: searchable(name) };
	};

	const all = [
		...spreads().map(({ roll }) => {
			const entry = findByRoll(index?.knights, roll);
			return fromPage(entry, roll, entry?.name ?? t("chooser.unnamed", { roll }), roll);
		}),
		...own.map((entry) => fromPage(entry, refOf(entry), entry.name, t("hexGm.ruler.homebrew")))
	];

	// Whoever rules it now is chosen to start with, or else the first offered. One radio list, so only one of them is.
	const offered = [...world, ...all];
	const chosen = offered.find(({ checked }) => checked) ?? offered[0];
	for (const choice of offered) choice.checked = choice === chosen;
	return { world, all };
}

/**
 * The search over the grant's list: it hides the Knights it doesn't find, and
 * Enter in it doesn't grant the Holding to whoever happens to be chosen.
 * @param {HTMLElement|null|undefined} element The dialog.
 */
function wireGrantSearch(element) {
	wireSearchBox(element?.querySelector(".bastionland-grant__search"), element?.querySelector(".bastionland-grant__lists"), ".bastionland-grant__none");
}

/**
 * Ask which Knight a Holding is granted to, then make it theirs, and have any
 * other Domain given it give it up. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex The Holding's hex.
 * @returns {Promise<Actor|null>} The Domain that rules it now, or null if nothing was granted.
 */
export async function grantHolding(scene, hex) {
	if (!game.user.isGM) return null;
	const realm = scene ? getRealm(scene)?.realm : null;
	const holding = realm ? featureAt(realm, hex).holding : null;
	if (!holding?.id) return null;
	const before = rulersOf(scene, holding);
	const vacant = before.find(isVacant)?.domain ?? null;
	const index = await knightIndex();
	// knightIndex leaves out any written Knight sharing a book Knight's name.
	const own = (index.knights ?? []).filter(isOwnRecord);
	const choices = grantChoices({ index, own, knights: rulingKnights(), domains: worldDomains(), ruling: before.map(({ domain }) => domain) });
	const name = holdingName(holding, t);
	const data = await inputDialog({
		title: t("hexGm.ruler.grantTitle", { name }),
		icon: "fa-solid fa-chess-rook",
		template: "grant-holding",
		context: {
			intro: t("hexGm.ruler.grantIntro", { name: escapeHTML(name) }),
			// Said once over the list, not under every Knight in it.
			worldHint: choices.world.some(({ domain }) => !domain) ? t(vacant ? "hexGm.ruler.worldHintVacant" : "hexGm.ruler.worldHint", { domain: vacant?.name }) : "",
			...choices
		},
		ok: { label: t("hexGm.ruler.grant"), icon: "fa-solid fa-chess-rook" },
		render: (_event, dialog) => wireGrantSearch(dialog.element)
	});
	const chosen = [...choices.world, ...choices.all].find(({ value }) => value === data?.ruler);
	if (!chosen) return null;

	const ref = holdingRef(scene.id, holding.id);
	const seat = Boolean(holding.seat);
	// A Knight met only in the book is made first, to be the Domain's ruler: worthy of a Seat of Power where it's one (p6).
	const knight = chosen.knight ?? (chosen.roll ? await makeNpcKnight(chosen.roll, index, { glory: gloryWorthyOf(seat ? "seat" : "holding") }) : null);
	if (!knight) return null;
	let domain = chosen.domain;
	if (domain) {
		await domain.update({ "system.holding": ref, "system.seat": seat, ...(chosen.knight ? {} : { "system.ruler": knight.name }) });
		// A Domain that named a Knight of the book is theirs now they're made.
		if (!chosen.knight) await linkKnightDomain(knight, domain);
	} else if (vacant) {
		// The Holding's own Domain, with whatever was kept on it, is theirs, and seen by those who see them.
		await changeRuler(vacant, { name: knight.name, knight }, { "system.holding": ref, "system.seat": seat, ...sharedOwnership(vacant, knight) });
		domain = vacant;
	} else if (chosen.knight) domain = await foundDomain(knight, { holding: ref });
	else domain = await createDomain(knight, { name: holding.name || t("domain.newName", { knight: knight.name }), holding: ref, seat });
	// Founding a Domain lets the GM choose another Holding, or none: then this one stays with its rulers.
	if (domain?.system.holding !== ref) return null;
	// One Domain rules a Holding: any other given it gives it up.
	for (const { domain: other } of before) {
		if (other !== domain && parseHoldingRef(other.system.holding)) await other.update({ "system.holding": "" });
	}
	await timelineHoldingGranted(scene, holding, name, domain, knight);
	return domain;
}
