/**
 * Draw Straws for the table: the Referee starts a draw among Knights of the
 * Company, each is called on in a random order, and their player pulls a straw
 * from the cup on every screen (module/apps/StrawDraw.js) until the short one
 * comes out.
 *
 * The draw is kept in a world setting, so every screen shows the same cup, and
 * a browser that reloads or joins late picks it up. Players can't write world
 * settings, so a player's pull is asked of the active GM, who checks whose turn
 * it is. A straw being pulled is told to the other screens over the system's
 * socket as it moves; that is only for show, and nothing is believed from it.
 */
import { isActiveGM } from "../active-gm.js";
import { confirmDialog, waitDialog } from "../apps/ui.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { postCard, t, warn } from "../chat/cards.js";
import { queryAsker } from "../compat.js";
import { registerQuery } from "../queries.js";
import { serialWrites } from "../rules/queue.js";
import { asDraw, drawerNow, mayPull, newDraw, pull, pulledStraws, shortDrawer } from "../rules/straws.js";
import { SYSTEM_ID } from "../system-id.js";
import { companyKnights } from "./knights.js";

/** The world setting the draw is kept in: empty while there is none. */
const DRAW_SETTING = "strawDraw";

/** Called on every client with the draw, or null, whenever it changes. */
export const STRAWS_HOOK = `${SYSTEM_ID}.strawDraw`;

/** Called on a client with `{id, slot, lift}` when someone else moves a straw. */
export const STRAW_LIFT_HOOK = `${SYSTEM_ID}.strawLift`;

/** The query a player's pull is asked of the active GM through. */
const PULL_QUERY = `${SYSTEM_ID}.pullStraw`;

/** The system's socket, which system.json asks Foundry for. */
const SOCKET = `system.${SYSTEM_ID}`;

/** The icon the start window and the chat card wear. */
const ICON = "fa-solid fa-wheat-awn";

/** @returns {number} A random number from 0 up to 1, from Foundry's own source where there is one. */
const random = () => globalThis.CONFIG?.Dice?.randomUniform?.() ?? Math.random();

/** @returns {import("../rules/straws.js").Draw|null} The draw under way or just ended, or null. */
export function getDraw() {
	return asDraw(game.settings.get(SYSTEM_ID, DRAW_SETTING));
}

/**
 * @param {import("../rules/straws.js").Draw|null} draw
 * @returns {Promise<unknown>}
 */
const writeDraw = (draw) => game.settings.set(SYSTEM_ID, DRAW_SETTING, draw ?? {});

/**
 * @param {import("../rules/straws.js").Draw} draw
 * @returns {boolean} Whether this user may pull a straw now.
 */
export const mayPullHere = (draw) => mayPull(draw, { isGM: game.user.isGM, owns: (actorId) => Boolean(game.actors.get(actorId)?.isOwner) });

/** One pull at a time: a second waits for the first to be written, so it reads the cup as the first left it. */
const inTurn = serialWrites();

/**
 * Tell the table who drew the short straw, in chat, where it stays.
 * @param {import("../rules/straws.js").Draw} draw
 */
async function announce(draw) {
	const short = shortDrawer(draw);
	if (!short) return;
	const others = pulledStraws(draw).filter((straw) => !straw.short).map((straw) => straw.drawer.name);
	await postCard(game.actors.get(short.actorId) ?? null, "report", {
		icon: ICON,
		title: t("straws.title"),
		result: { who: short.name, what: t("straws.card.short") },
		hint: others.length ? t("straws.card.long", { names: others.join(", ") }) : null
	}, { mode: "public" });
}

/**
 * Pull a straw for whoever's turn it is, and write the cup as that leaves it. GMs only.
 * @param {{id: string, turn: number}} asked The draw as it stood when the pull was made: one made on an
 *   earlier turn is nobody's now.
 * @param {number} slot
 * @returns {Promise<boolean>} Whether it was pulled.
 */
function applyPull(asked, slot) {
	return inTurn(async () => {
		const draw = getDraw();
		if (!draw || draw.id !== asked.id || draw.turn !== asked.turn) return false;
		const next = pull(draw, slot, random);
		if (!next) return false;
		await writeDraw(next);
		if (next.ended) await announce(next);
		return true;
	});
}

/**
 * The active GM pulling a straw a player, or another GM, asked for.
 * @param {{id?: string, turn?: number, slot?: number}} data
 * @param {object} [context]
 * @returns {Promise<boolean>}
 */
export async function onPullQuery(data = {}, context = {}) {
	// Asked before anything is waited on, as compat.js needs.
	const asker = queryAsker(context);
	if (!asker || !isActiveGM()) return false;
	const draw = getDraw();
	if (!draw || typeof data?.id !== "string" || draw.id !== data.id || draw.turn !== data.turn) return false;
	const owns = (actorId) => Boolean(game.actors.get(actorId)?.testUserPermission(asker, "OWNER"));
	if (!mayPull(draw, { isGM: Boolean(asker.isGM), owns })) return false;
	return applyPull(draw, Number(data.slot));
}

/**
 * Pull a straw from the cup, for whoever's turn it is: a player's own Knight,
 * or anyone for the Referee. The active GM's client pulls every one, so they
 * all wait in the one queue.
 * @param {number} slot Which straw.
 * @returns {Promise<boolean>} Whether it was pulled.
 */
export async function pullStraw(slot) {
	const draw = getDraw();
	if (!draw || !drawerNow(draw) || !mayPullHere(draw)) return false;
	if (isActiveGM()) return applyPull(draw, slot);
	return Boolean(await askActiveGMOrWarn(PULL_QUERY, { id: draw.id, turn: draw.turn, slot }, "Couldn't ask the active GM to pull a straw", { absent: "straws.noReferee", refused: "straws.refused" }));
}

/**
 * Put the cup away on every screen: a draw called off, or one that has ended. GMs only.
 * @returns {Promise<boolean>} Whether there was one to put away.
 */
export async function clearDraw() {
	if (!game.user.isGM || !getDraw()) return false;
	await writeDraw(null);
	return true;
}

/**
 * Tell the other screens how far a straw has been pulled up, so they see it move.
 * @param {string} id The draw.
 * @param {number} slot
 * @param {number} lift As a share of the cup's height.
 */
export function sendLift(id, slot, lift) {
	game.socket?.emit(SOCKET, { strawLift: { id, slot, lift } });
}

/** @param {unknown} message What came over the system's socket. */
function onSocket(message) {
	const lift = message?.strawLift;
	if (!lift || typeof lift.id !== "string" || !Number.isInteger(lift.slot) || !Number.isFinite(lift.lift)) return;
	Hooks.callAll(STRAW_LIFT_HOOK, lift);
}

/**
 * The Knights a draw may be made among: the Company's, the living, by name.
 * @returns {{actorId: string, name: string, img: string, squire: boolean}[]}
 */
function knightsToDraw() {
	return companyKnights()
		.filter((knight) => !knight.system?.slain)
		.map((knight) => ({ actorId: knight.id, name: knight.name, img: knight.img, squire: Boolean(knight.system?.isSquire) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Ask the Referee who draws.
 * @param {ReturnType<typeof knightsToDraw>} knights
 * @returns {Promise<string[]|null>} The Knights ticked, or null if the window was closed.
 */
async function askWhoDraws(knights) {
	const { escapeHTML } = foundry.utils;
	const rows = knights.map(({ actorId, name, squire }) => `<label class="bastionland-check">
			<input type="checkbox" name="knight" value="${actorId}" ${squire ? "" : "checked"}>
			<span class="bastionland-check__label">${escapeHTML(squire ? t("straws.start.squire", { name }) : name)}</span>
		</label>`).join("");
	const picked = await waitDialog({
		window: { title: t("straws.title"), icon: ICON },
		content: `<p>${t("straws.start.who")}</p>
			<div class="bastionland-choice-list">${rows}</div>
			<p class="hint">${t("straws.start.hint")}</p>`,
		buttons: [{
			action: "draw",
			label: t("straws.start.go"),
			icon: ICON,
			default: true,
			callback: (_event, button) => [...button.form.querySelectorAll('input[name="knight"]:checked')].map((input) => input.value)
		}]
	});
	return Array.isArray(picked) ? picked : null;
}

/**
 * A draw is under way: ask the Referee whether to call it off, so one that can't go on,
 * its player gone or its card unseen, never stands in the way of the next.
 * @param {import("../rules/straws.js").Draw} draw
 * @returns {Promise<boolean>} Whether it was called off.
 */
async function askToCallOff(draw) {
	const name = foundry.utils.escapeHTML(drawerNow(draw)?.name ?? "");
	const off = await confirmDialog({
		title: t("straws.title"),
		icon: ICON,
		message: t("straws.underWay", { name }),
		yes: { label: t("straws.callOff"), icon: "fa-solid fa-xmark" },
		no: { label: t("straws.leave"), icon: "fa-solid fa-hourglass-half" }
	});
	if (!off) return false;
	await writeDraw(null);
	return true;
}

/**
 * Start a draw: the Referee ticks the Knights taking part, and the cup comes up
 * on every screen. With one already under way, asks whether to call that off first. GMs only.
 * @returns {Promise<import("../rules/straws.js").Draw|null>} The draw, or null if none was started.
 */
export async function drawStraws() {
	if (!game.user.isGM) {
		warn("straws.refereeOnly");
		return null;
	}
	const underWay = getDraw();
	if (underWay && !underWay.ended && !(await askToCallOff(underWay))) return null;
	const knights = knightsToDraw();
	if (knights.length < 2) {
		warn("straws.tooFew");
		return null;
	}
	const picked = await askWhoDraws(knights);
	if (!picked) return null;
	const draw = newDraw(knights.filter((knight) => picked.includes(knight.actorId)), { id: foundry.utils.randomID(), random });
	if (!draw) {
		warn("straws.tooFew");
		return null;
	}
	await writeDraw(draw);
	return draw;
}

/** Register the draw's setting, its query and its socket. Called during init. */
export function registerStrawDraw() {
	game.settings.register(SYSTEM_ID, DRAW_SETTING, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: (value) => Hooks.callAll(STRAWS_HOOK, asDraw(value))
	});
	registerQuery(PULL_QUERY, onPullQuery);
	game.socket?.on(SOCKET, onSocket);
}
