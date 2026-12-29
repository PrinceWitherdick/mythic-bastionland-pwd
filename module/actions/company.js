import { UNDOES_MOVE } from "../canvas/undone-moves.js";
import { t } from "../chat/cards.js";
import { companyStart } from "../rules/company.js";
import { COMPANY_IMAGE } from "../rules/company-icons.js";
import { hexAt, hexTopLeft } from "../rules/realm-geometry.js";
import { SYSTEM_ID } from "../system-id.js";
import { getRealm, isRealmScene, sceneGeometry } from "./realm.js";

/** The Token flag that marks the one Token standing for the whole Company (p7). */
export const COMPANY_FLAG = "company";

/** The Scene flag keeping the picture chosen for a Company that the Referee hasn't placed yet. */
export const COMPANY_IMG_FLAG = "companyImg";

/** The Scene flag keeping the hex the Company stood in, so a Token deleted by mistake can be put back. */
export const COMPANY_LAST_HEX_FLAG = "companyLastHex";

/** The Scene flag on a Realm made with the Company left off it, so the Referee isn't offered to place them. */
export const NO_COMPANY_FLAG = "noCompany";

/**
 * The Token standing for the Company on a Realm.
 * @param {Scene|null} scene
 * @returns {TokenDocument|null}
 */
export function findCompanyToken(scene) {
	return scene?.tokens?.find((token) => token.getFlag(SYSTEM_ID, COMPANY_FLAG)) ?? null;
}

/**
 * The picture a Company carries on a Realm: the one chosen when the Realm was
 * made, or the icon a Company carries when nothing was chosen.
 * @param {Scene|null} scene
 * @returns {string}
 */
export function companyPicture(scene) {
	return scene?.getFlag?.(SYSTEM_ID, COMPANY_IMG_FLAG) || COMPANY_IMAGE;
}

/**
 * An update option on the Company's Token moved only because the hexes under
 * it were laid out another way: it is still in the same hex, so it has gone
 * nowhere, arrived nowhere, and crossed no Barrier.
 */
export const NOT_A_MOVE = "bastionlandNotAMove";

/**
 * An update option marking a move the Company didn't choose, such as a drift
 * when travelling blind: it still goes where it's put, but nothing that asks
 * about a move the Company makes asks about this one.
 */
const FORCED_MOVE = "bastionlandForced";

/**
 * @param {object} [operation] The update that moved a Token.
 * @returns {boolean} Whether the move was one the Company didn't choose.
 */
export const forcedMove = (operation) => Boolean(operation?.[FORCED_MOVE]);

/**
 * An update option marking a move that puts the Company back in the hex it
 * never left, as where it circles back travelling blind or dire weather kept
 * it there: being there again is no new visit.
 */
const RETURNED = "bastionlandReturned";

/**
 * @param {object} [operation] The update that moved a Token.
 * @returns {boolean} Whether the move put the Company back in the hex it never left.
 */
export const returnedMove = (operation) => Boolean(operation?.[RETURNED]);

/**
 * Whether a Token's move took it anywhere: not a move taken back, nor one
 * standing it again where the hexes were laid out anew.
 * @param {object|undefined} movement As the moveToken hook gives it.
 * @param {object|undefined} operation
 * @returns {boolean}
 */
export const wentSomewhere = (movement, operation) => movement?.method !== "undo" && !operation?.[NOT_A_MOVE];

/**
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @returns {{x: number, y: number}} Where a Token stands to fill the hex, in whole pixels.
 */
function tokenSpot(g, hex) {
	const { x, y } = hexTopLeft(g, hex);
	return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Stand the Company's Token in its hex again after that hex has moved, when
 * its Realm's hexes are laid out another way. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} hex Where it stood before.
 * @returns {Promise<void>}
 */
export async function restandCompany(scene, hex) {
	const token = findCompanyToken(scene);
	if (!game.user.isGM || !token || !hex || !isRealmScene(scene)) return;
	await token.update(tokenSpot(sceneGeometry(scene), hex), {
		animate: false,
		[NOT_A_MOVE]: true,
		movement: { [token.id]: { constrainOptions: { ignoreWalls: true } } }
	});
}

/**
 * The hex the Company stands in, from its own Token.
 * @param {Scene|null} scene
 * @returns {{col: number, row: number}|null} Null when there's no Company Token, or it's off the map.
 */
export function companyTokenHex(scene) {
	const token = findCompanyToken(scene);
	if (!token || !isRealmScene(scene)) return null;
	return hexAt(sceneGeometry(scene), token.getCenterPoint());
}

/**
 * The hex the Company stood in when its Token went, kept on the Scene.
 * @param {Scene|null} scene
 * @returns {{col: number, row: number}|null}
 */
export function lastCompanyHex(scene) {
	const hex = scene?.getFlag?.(SYSTEM_ID, COMPANY_LAST_HEX_FLAG);
	return Number.isInteger(hex?.col) && Number.isInteger(hex?.row) ? { col: hex.col, row: hex.row } : null;
}

/**
 * Keep where the Company stood, and what it carried, against the Token being
 * deleted. Written as the Token goes, so putting them back needs nothing else.
 * @param {Scene} scene
 * @param {TokenDocument} token The Token on its way out.
 * @returns {Promise<void>}
 */
export async function rememberCompany(scene, token) {
	if (!game.user.isGM || !isRealmScene(scene)) return;
	const hex = hexAt(sceneGeometry(scene), token.getCenterPoint());
	const img = token.texture?.src;
	await scene.update({
		[`flags.${SYSTEM_ID}.${COMPANY_LAST_HEX_FLAG}`]: hex,
		...(img ? { [`flags.${SYSTEM_ID}.${COMPANY_IMG_FLAG}`]: img } : {})
	});
}

/**
 * Put a deleted Company back where it stood, with the picture it carried.
 * @param {Scene} scene
 * @returns {Promise<TokenDocument|null>} Null when there's nowhere to put them,
 *   or one already stands on the Realm.
 */
export async function standCompanyAgain(scene) {
	if (!game.user.isGM || findCompanyToken(scene)) return null;
	const hex = lastCompanyHex(scene);
	// Back where it stood, which isn't coming into the hex again.
	return hex ? setCompanyHex(scene, hex, { restored: true }) : null;
}

/**
 * What a Company Token is made of.
 *
 * It has no Actor on purpose. Foundry lets everybody move a Token without one
 * (v14 makes everybody its owner; v13 only lets anybody update it, so ask
 * canUserModify, never ownership), so every player can move the Company without
 * any actor being made, owned or shared out — and the Knights' own sheets stay where the book
 * keeps them, one per Knight.
 *
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @param {{img: string, name: string}} looks
 * @returns {object}
 */
function companyTokenData(g, hex, { img, name }) {
	return {
		name,
		...tokenSpot(g, hex),
		width: 1,
		height: 1,
		texture: { src: img },
		actorId: null,
		actorLink: false,
		disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
		lockRotation: true,
		sight: { enabled: false },
		flags: { [SYSTEM_ID]: { [COMPANY_FLAG]: true } }
	};
}

/**
 * Stand the Company in a hex, making its Token the first time and moving it
 * after that. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {object} [looks]
 * @param {string} [looks.img]  Only used when the Token is made. Defaults to the picture chosen with the Realm.
 * @param {string} [looks.name] Only used when the Token is made.
 * @param {boolean} [looks.forced] A move the Company didn't choose, such as a drift when travelling blind.
 * @param {boolean} [looks.returned] A move back to the hex the Company never left, which is no visit.
 * @param {boolean} [looks.restored] A Token made again where the Company stood when it went, which is no visit.
 * @returns {Promise<TokenDocument|null>}
 */
export async function setCompanyHex(scene, hex, { img, name, forced = false, returned = false, restored = false } = {}) {
	if (!game.user.isGM || !isRealmScene(scene) || !hex) return null;
	const g = sceneGeometry(scene);
	const standing = findCompanyToken(scene);

	if (standing) {
		await standing.update(tokenSpot(g, hex), { ...(forced ? { [FORCED_MOVE]: true } : {}), ...(returned ? { [RETURNED]: true } : {}) });
		return standing;
	}

	const data = companyTokenData(g, hex, { img: img || companyPicture(scene), name: name || t("company.name") });
	const [made] = await scene.createEmbeddedDocuments("Token", [data], restored ? { [NOT_A_MOVE]: true } : {});
	// A Company stood on a Realm made without one is on it now, and offered back if its Token goes.
	if (made && scene.getFlag?.(SYSTEM_ID, NO_COMPANY_FLAG)) await scene.unsetFlag(SYSTEM_ID, NO_COMPANY_FLAG);
	return made ?? null;
}

/**
 * Put the Company's Token back in the hex a move of its set off from, as
 * Foundry's own Undo (Ctrl+Z) does: a move of the method "undo", which no
 * Barrier bars and nothing counts as travel, naming the move it takes back so
 * that move's visits and pace are forgotten with it (journey.js, arrivals.js).
 * Foundry's Undo is only the mover's own, and only till they reload; this is
 * any Referee's, for as long as the move is kept. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex Where the move set off from.
 * @param {string} move The id of the Token's move taken back.
 * @returns {Promise<TokenDocument|null>} Null where no Company Token stands on the Realm.
 */
export async function undoCompanyMove(scene, hex, move) {
	const token = findCompanyToken(scene);
	if (!game.user.isGM || !token || !hex || !isRealmScene(scene)) return null;
	await scene.updateEmbeddedDocuments("Token", [{ _id: token.id }], {
		diff: false,
		animate: false,
		isUndo: true,
		movement: { [token.id]: { waypoints: [{ ...tokenSpot(sceneGeometry(scene), hex), action: "displace" }], method: "undo" } },
		[UNDOES_MOVE]: { [token.id]: move }
	});
	return token;
}

/**
 * Put the Company where its Start says it begins (p6). Only a Courtier's
 * Start names a place, the Seat of Power; for the others the Referee places
 * it, so the picture is kept on the Scene until they do.
 * @param {Scene} scene
 * @param {object} options
 * @param {string} options.start One of COMPANY_STARTS.
 * @param {string} [options.img]
 * @param {string} [options.name]
 * @returns {Promise<TokenDocument|null>} Null when the Referee chooses where.
 */
export async function placeCompanyAtStart(scene, { start, img, name }) {
	if (!game.user.isGM || !isRealmScene(scene)) return null;
	const hex = companyStart(getRealm(scene)?.realm, start);
	if (hex) return setCompanyHex(scene, hex, { img, name });
	if (img && img !== COMPANY_IMAGE) await scene.setFlag(SYSTEM_ID, COMPANY_IMG_FLAG, img);
	return null;
}
