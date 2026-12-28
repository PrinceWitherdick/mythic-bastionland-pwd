import { inputDialog } from "../apps/ui.js";
import { t } from "../chat/cards.js";
import { courtKnight, courtMembers } from "../rules/court.js";
import { canHoldPost, holdingRef, holdingRulers, isSameName, isVacant, parseHoldingRef, rulingKnightOf } from "../rules/dominion.js";
import { holdingName } from "../rules/realm.js";
import { escapeHTML } from "../rules/text.js";
import { addCourtMember } from "./court.js";
import { changeRuler, linkKnightDomain, worldDomains } from "./dominion.js";
import { FOUNDED_OPTION, holdingOptions, openToFound, realmHoldings } from "./homecoming.js";
import { realmSeats } from "../rules/realm.js";
import { getRealm } from "./realm.js";
import { companyTokenHex } from "./company.js";
import { sameHex } from "../rules/realm-geometry.js";
import { inCompany, playersOf, seenOrChosen, worldKnights } from "./knights.js";
import { timelineFounded } from "./timeline-events.js";
import { domainOwnership, handedOn, shareMade, sharedOwnership } from "./belonging.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { gmAsker } from "../gm-asker.js";
import { registerQuery } from "../queries.js";
import { isKnight } from "../rules/knight-types.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Founding a Knight's Domain (Dominion, p20): which Holding it rules, what it's
 * called, and which of the other Knights sit in its Circle. A Ruler Start (p6),
 * where one Knight rules and the rest sit in their Circle, founds one as the
 * Realm is made, once there are Knights to rule it. A Courtier Start seats the
 * Knights at the Court of the Seat of Power.
 */

/**
 * @param {string} ref From holdingRef.
 * @returns {object|null} The Holding it names, on its Realm.
 */
function holdingAt(ref) {
	const parsed = parseHoldingRef(ref);
	const scene = parsed ? game.scenes.get(parsed.sceneId) : null;
	return scene ? getRealm(scene)?.realm.holdings.find((holding) => holding.id === parsed.holdingId) ?? null : null;
}

/**
 * The Domain standing ready at a Holding with nobody to rule it, as the
 * Referee makes one from the map (holding-ruler.js openHoldingDomain).
 * @param {string} ref From holdingRef.
 * @returns {Actor|null}
 */
function vacantDomainAt(ref) {
	const parsed = parseHoldingRef(ref);
	if (!parsed) return null;
	const knights = worldKnights();
	return holdingRulers(realmHoldings(), worldDomains(), parsed.sceneId, parsed.holdingId)
		.find((domain) => isVacant({ domain, knight: rulingKnightOf(domain, knights) })) ?? null;
}

/**
 * Put a Knight in charge of a Domain that stood ready, keeping its arms,
 * Council, Court and Crises, with these Knights joining its Circle. GMs only.
 * @param {Actor} domain
 * @param {Actor} knight
 * @param {object} details
 * @param {string} details.name A new name for it, or "" to keep its own.
 * @param {string} details.holding From holdingRef.
 * @param {boolean} details.seat Whether that Holding is a Seat of Power.
 * @param {string[]} details.circle The ids of the Knights joining its Circle.
 * @returns {Promise<Actor>}
 */
async function takeVacantDomain(domain, knight, { name, holding, seat, circle }) {
	const seated = circle.map((id) => game.actors.get(id)).filter(Boolean);
	// Its new ruler no longer sits in its Circle, which sits alongside them (p20).
	const sits = [...new Set([...(domain.system.council?.circle ?? []), ...circle])].filter((entry) => entry !== knight.id && !isSameName(entry, knight.name));
	await changeRuler(domain, { name: knight.name, knight }, {
		...(name ? { name } : {}),
		"system.holding": holding,
		"system.seat": seat,
		"system.council.circle": sits,
		...sharedOwnership(domain, { ownership: domainOwnership(knight, seated) })
	});
	await timelineFounded(knight, domain, game.scenes?.get(parseHoldingRef(holding)?.sceneId) ?? null);
	return domain;
}

/** The query a player sends to found their Domain at a Holding whose Domain stands ready, which only a GM can hand over. */
const TAKE_VACANT_QUERY = `${SYSTEM_ID}.takeVacantDomain`;

/**
 * A player's Knight put in charge of a Domain that stood ready, by the GM who
 * was asked: only a Knight the asker owns, and only one open to founding.
 * @param {{knightId?: string, holding?: string, name?: string, circle?: string[]}} data
 * @param {object} context
 * @returns {Promise<string|false>} The Domain's id, or false where it wasn't handed over.
 */
export async function onTakeVacantQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	const knight = game.actors.get(String(data?.knightId ?? ""));
	if (!asker || !isKnight(knight) || !canHoldPost(knight) || !knight.testUserPermission(asker, "OWNER")) return false;
	const holding = String(data?.holding ?? "");
	const ruled = holdingAt(holding);
	const domain = ruled ? vacantDomainAt(holding) : null;
	if (!domain || !openToFound(domain)) return false;
	const circle = (Array.isArray(data?.circle) ? data.circle : []).map(String).filter((id) => {
		const other = game.actors.get(id);
		return isKnight(other) && canHoldPost(other);
	});
	await takeVacantDomain(domain, knight, { name: String(data?.name ?? "").trim(), holding, seat: Boolean(ruled.seat), circle });
	return domain.id;
}

/** Answer players founding a Domain where one stands ready. Called during init. */
export function registerFounding() {
	registerQuery(TAKE_VACANT_QUERY, onTakeVacantQuery);
}

/**
 * Ask which Holding a Knight's new Domain rules and who sits in its Circle,
 * then found it beside them in the Actors directory and make it theirs. Where
 * the Holding has a Domain nobody rules yet, that one is theirs instead, with
 * whatever the Referee kept on it.
 * @param {Actor} knight
 * @param {object} [options]
 * @param {string} [options.holding] The Holding offered first, from holdingRef.
 * @param {Actor[]} [options.circle] The Knights ticked for the Circle to start with.
 * @returns {Promise<Actor|null>} The Domain, or null if the window was closed.
 */
export async function foundDomain(knight, { holding = "", circle = [] } = {}) {
	if (!game.user.can("ACTOR_CREATE")) {
		ui.notifications.warn(t("domain.cantCreate"));
		return null;
	}
	// The Circle seats Knights who could hold a post: knighted and alive (p7, p20).
	const others = worldKnights((actor) => actor !== knight && canHoldPost(actor)).filter(seenOrChosen((actor) => circle.includes(actor)));
	const data = await inputDialog({
		title: t("domain.founding.title"),
		icon: "fa-solid fa-chess-rook",
		template: "found-domain",
		context: {
			intro: t("domain.founding.intro", { name: escapeHTML(knight.name) }),
			holdings: holdingOptions(holding),
			namePlaceholder: t("domain.newName", { knight: knight.name }),
			circle: others.map((actor) => ({ id: actor.id, name: actor.name, checked: circle.includes(actor) }))
		},
		ok: { label: t("domain.founding.ok"), icon: "fa-solid fa-chess-rook" }
	});
	if (!data) return null;

	const choice = foundry.utils.expandObject(data);
	const ruled = holdingAt(choice.holding);
	const seated = others.filter((actor) => choice.circle?.[actor.id]).map((actor) => actor.id);
	const written = String(choice.name ?? "").trim();
	const vacant = ruled ? vacantDomainAt(choice.holding) : null;
	if (vacant) {
		if (game.user.isGM) return takeVacantDomain(vacant, knight, { name: written, holding: choice.holding, seat: Boolean(ruled.seat), circle: seated });
		const id = await askActiveGMOrWarn(
			TAKE_VACANT_QUERY,
			{ knightId: knight.id, holding: choice.holding, name: written, circle: seated },
			`Couldn't take on the Domain at ${choice.holding}`,
			{ absent: "domain.vacantNeedsReferee", refused: "domain.vacantRefused", data: { name: holdingName(ruled, t) } }
		);
		return id ? game.actors.get(id) ?? null : null;
	}
	const name = written || ruled?.name || t("domain.newName", { knight: knight.name });
	return createDomain(knight, { name, holding: ruled ? choice.holding : "", seat: Boolean(ruled?.seat), circle: seated });
}

/**
 * Make a Knight's Domain beside them in the Actors directory, and make it theirs.
 * @param {Actor} knight
 * @param {object} details
 * @param {string} details.name
 * @param {string} [details.holding] The Holding it rules, from holdingRef.
 * @param {boolean} [details.seat] Whether that Holding is a Seat of Power.
 * @param {string[]} [details.circle] The ids of the Knights in its Circle.
 * @returns {Promise<Actor|null>}
 */
export async function createDomain(knight, { name, holding = "", seat = false, circle = [] }) {
	// Players who can see the Knight can see their Domain, and those whose Knights sit in its Circle look on.
	// Only a GM may hand ownership to others, so a player gives it what everybody has of the Knight, and asks
	// the Referee for the rest once it's made.
	const seated = circle.map((id) => game.actors.get(id)).filter(Boolean);
	const ownership = handedOn(domainOwnership(knight, seated));
	const domain = await Actor.implementation.create({
		name,
		type: "domain",
		folder: knight.folder?.id ?? null,
		system: { ruler: knight.name, holding, seat, council: { circle } },
		...(ownership ? { ownership } : {})
	}, { [FOUNDED_OPTION]: true });
	if (!domain) return null;
	await linkKnightDomain(knight, domain);
	await shareMade([domain], knight);
	await timelineFounded(knight, domain, game.scenes?.get(parseHoldingRef(holding)?.sceneId) ?? null);
	return domain;
}

/**
 * Make a Domain for a Holding nobody the Company knows of rules yet, the
 * Referee's to run until a Knight is granted it.
 * @param {object} details
 * @param {string} details.name
 * @param {string} details.holding The Holding it rules, from holdingRef.
 * @param {boolean} [details.seat] Whether that Holding is a Seat of Power.
 * @param {Record<string, number>} [details.ownership] Who may look at it; nobody but the Referee where left out.
 * @returns {Promise<Actor|null>}
 */
export async function createVacantDomain({ name, holding, seat = false, ownership }) {
	return await Actor.implementation.create({
		name,
		type: "domain",
		system: { ruler: "", holding, seat },
		...(ownership ? { ownership } : {})
	}) ?? null;
}

/**
 * Ruler (p6): one Knight holds a Holding with the rest of the Company in their
 * Circle. Once the Realm is made, ask which of the players' Knights rules, then found
 * their Domain with a Holding of this Realm offered and the others seated in
 * the Circle. Nothing is asked before there are Knights to ask about.
 * @param {Scene} scene The Realm just made.
 * @returns {Promise<Actor|null>} The Domain, or null where none was founded.
 */
export async function offerRulerDomain(scene) {
	const knights = startKnights();
	if (!knights.length) return null;
	const data = await inputDialog({
		title: t("company.starts.ruler.domainTitle"),
		icon: "fa-solid fa-chess-rook",
		template: "who-rules",
		context: {
			intro: t("company.starts.ruler.domainQuestion"),
			knights: knights.map(({ id, name }) => ({ id, name }))
		},
		ok: { label: t("company.starts.ruler.domainOk") }
	});
	// Left for later, or closed, nobody rules yet.
	const ruler = knights.find((knight) => knight.id === data?.ruler);
	if (!ruler) return null;
	// The Holding the Company was put down in, as the Referee was asked to; failing that any will do, so the
	// first that isn't the Seat of Power, which is under a wicked influence.
	const holdings = getRealm(scene)?.realm.holdings.filter((holding) => holding.id) ?? [];
	const standing = companyTokenHex(scene);
	const first = holdings.find((holding) => standing && sameHex(holding.hex, standing))
		?? holdings.find((holding) => !holding.seat) ?? holdings[0] ?? null;
	const domain = await foundDomain(ruler, {
		holding: first ? holdingRef(scene.id, first.id) : "",
		circle: knights.filter((knight) => knight !== ruler)
	});
	domain?.sheet.render({ force: true });
	return domain;
}

/**
 * Whoever plays a Knight can look at the Court they sit in, but the Seat's
 * Domain stays the Referee's to run.
 * @param {Actor[]} knights
 * @returns {Record<string, number>}
 */
const courtiersLook = (knights) => ({ default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, ...lookFor({ ownership: {} }, knights) });

/**
 * @param {Scene} scene
 * @returns {object|null} The Realm's Seat of Power, once it's on the map as a Tile.
 */
export const seatOfPower = (scene) => realmSeats(getRealm(scene)?.realm).find((holding) => holding.id) ?? null;

/**
 * @param {object} seat
 * @returns {string} What the Seat is called, as its Domain is.
 */
export const seatName = (seat) => seat.name || t("company.starts.courtier.seatDomain");

/**
 * Courtier (p6): the Knights hold places at the Seat of Power's Court. They
 * join the Court of the Domain ruling the Seat as Courtiers, and where no
 * Domain rules it yet, one is made for it, ruled by nobody of the Company.
 * Nothing is done before there are Knights, or on a Realm with no Seat.
 * @param {Scene} scene The Realm just made.
 * @returns {Promise<Actor|null>} The Seat's Domain, or null where nobody was seated.
 */
export async function seatCourtiers(scene) {
	const seat = seatOfPower(scene);
	const knights = startKnights();
	if (!seat || !knights.length) return null;
	const holding = holdingRef(scene.id, seat.id);
	const ruling = holdingRulers(realmHoldings(), worldDomains(), scene.id, seat.id)[0];
	const domain = ruling ?? await createVacantDomain({ name: seatName(seat), holding, seat: true, ownership: courtiersLook(knights) });
	if (!domain) return null;
	// Each is seated as their Knight, so one renamed since is still known and not seated twice.
	const everyKnight = worldKnights();
	const sitting = new Set(courtMembers(domain.system.court).map((member) => courtKnight(member, everyKnight)?.id));
	const newcomers = knights.filter((knight) => !sitting.has(knight.id));
	const note = t("company.starts.courtier.courtNote");
	for (const knight of newcomers) await addCourtMember(domain, "courtier", { name: knight.name, note, knight: knight.id });
	// A Domain that already ruled the Seat lets its new Courtiers' players look at it too.
	if (ruling) {
		const look = lookFor(domain, newcomers);
		if (Object.keys(look).length) await domain.update({ ownership: look });
	}
	ui.notifications.info(t(newcomers.length ? "company.starts.courtier.seated" : "company.starts.courtier.allSeated", { domain: domain.name }));
	return domain;
}

/**
 * @returns {Actor[]} Who a Start seats or offers to rule: the players' Knights who can hold a post,
 *   or every Knight who can where no player has one.
 */
function startKnights() {
	const players = worldKnights((actor) => inCompany(actor) && canHoldPost(actor));
	return players.length ? players : worldKnights(canHoldPost);
}

/**
 * @param {{ownership?: Record<string, number>}} domain
 * @param {Actor[]} knights
 * @returns {Record<string, number>} An Observer's look for each of these Knights' players who can't see the Domain yet.
 */
function lookFor(domain, knights) {
	const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const level = (user) => domain.ownership?.[user] ?? domain.ownership?.default ?? 0;
	return Object.fromEntries(knights.flatMap(playersOf).filter((user) => level(user) < OBSERVER).map((user) => [user, OBSERVER]));
}
