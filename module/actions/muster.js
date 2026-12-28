/**
 * One button in the Combat tracker brings the Company onto the Scene the
 * Referee is looking at and into its fight: a Token for each Knight and Squire
 * not there yet, side by side in the middle of the view, and all of them added
 * to the Combat, which is made if there is none. It stands where a fight is
 * started from, so a fight no longer begins with a drag from the sidebar for
 * each Knight. A Myth's Cast is brought the same way from the Referee Toolkit.
 */

import { t, warn } from "../chat/cards.js";
import { absentFrom, musterRow } from "../rules/muster.js";
import { inCompany } from "./knights.js";

/** The button's action in the tracker. */
const MUSTER_ACTION = "bastionlandMuster";

/**
 * @param {Scene} scene
 * @returns {{x: number, y: number}} The middle of what the Referee sees of the Scene, or of the Scene itself.
 */
function viewCentre(scene) {
	const pivot = canvas?.scene === scene ? canvas.stage?.pivot : null;
	if (pivot) return { x: pivot.x, y: pivot.y };
	const { sceneX = 0, sceneY = 0, sceneWidth = 0, sceneHeight = 0 } = scene.dimensions ?? {};
	return { x: sceneX + sceneWidth / 2, y: sceneY + sceneHeight / 2 };
}

/**
 * What a Token is made of, standing centred on a point of the Scene.
 * @param {TokenDocument} token The actor's prototype, as `getTokenDocument` gives it.
 * @param {{x: number, y: number}} centre
 * @param {number} grid The Scene's grid size.
 * @returns {object}
 */
export function tokenAt(token, centre, grid) {
	const corner = { x: centre.x - ((token.width ?? 1) * grid) / 2, y: centre.y - ((token.height ?? 1) * grid) / 2 };
	const { x, y } = token.getSnappedPosition?.(corner) ?? corner;
	return { ...token.toObject(), x: Math.round(x), y: Math.round(y) };
}

/**
 * Add Tokens to a Combat, those hidden from the players fighting hidden too.
 * The tracker lists each side in the order given (turn-order.js).
 * @param {Combat} combat
 * @param {TokenDocument[]} tokens
 * @param {Scene} scene The Scene they stand on.
 * @returns {Promise<void>}
 */
export async function joinCombat(combat, tokens, scene) {
	if (!tokens.length) return;
	await combat.createEmbeddedDocuments("Combatant", tokens.map((token) => ({
		tokenId: token.id,
		sceneId: scene.id,
		actorId: token.actorId,
		hidden: token.hidden
	})));
}

/**
 * Bring the Company onto a Scene and into its Combat. GMs only.
 * @param {Scene} [scene] The Scene on the canvas by default.
 * @returns {Promise<{placed: TokenDocument[], joined: TokenDocument[]}|null>} The Tokens made, and those added to the Combat.
 */
export async function bringCompany(scene = canvas?.scene) {
	if (!game.user.isGM || !scene) return null;
	const standing = game.actors.filter((actor) => inCompany(actor) && !actor.system.slain);
	if (!standing.length) {
		warn("muster.nobody");
		return null;
	}
	return bringToFight(standing, scene, { already: "muster.alreadyHere" });
}

/**
 * Bring some of a Myth's Cast onto a Scene and into its Combat, as the Company
 * is brought. GMs only.
 * @param {Actor[]} actors
 * @param {object} [options]
 * @param {Scene} [options.scene] The Scene on the canvas by default.
 * @param {boolean} [options.hidden] Placed and fighting hidden from the players, as an Alt-drag places a Token.
 * @returns {Promise<{placed: TokenDocument[], joined: TokenDocument[]}|null>}
 */
export async function bringCast(actors, { scene = canvas?.scene, hidden = false } = {}) {
	if (!game.user.isGM) return null;
	if (!scene) {
		warn("muster.noScene");
		return null;
	}
	const standing = actors.filter((actor) => actor && !actor.system?.slain);
	if (!standing.length) return null;
	return bringToFight(standing, scene, { hidden, already: "muster.castHere" });
}

/**
 * Put a Token on a Scene for each of those given who has none there yet, side
 * by side in the middle of the view, and add all their Tokens to the Combat
 * being looked at where it's this Scene's, or one made for it.
 * @param {Actor[]} actors Those to bring, none of them Slain.
 * @param {Scene} scene
 * @param {object} options
 * @param {string} options.already Said when everybody was there and fighting already.
 * @param {boolean} [options.hidden]
 * @returns {Promise<{placed: TokenDocument[], joined: TokenDocument[]}>}
 */
async function bringToFight(actors, scene, { already, hidden = false }) {
	const absent = absentFrom(actors, scene.tokens.map((token) => token.actorId));
	const grid = scene.grid?.size ?? canvas?.grid?.size ?? 100;
	// Made in the Scene, so each snaps to the Scene's own grid and not Foundry's default square one.
	const prototypes = await Promise.all(absent.map((actor) => actor.getTokenDocument({}, { parent: scene })));
	const spots = musterRow(viewCentre(scene), prototypes.map((token) => token.width ?? 1), grid);
	const data = prototypes.map((token, index) => tokenAt(token, spots[index], grid));
	if (hidden) for (const token of data) token.hidden = true;
	const placed = data.length ? await scene.createEmbeddedDocuments("Token", data) : [];

	const viewed = game.combats.viewed;
	const combat = viewed && (!viewed.scene || viewed.scene.id === scene.id)
		? viewed
		: await CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
	const ids = new Set(actors.map((actor) => actor.id));
	const theirs = scene.tokens.filter((token) => ids.has(token.actorId));
	const joining = absentFrom(theirs, combat.combatants.map((combatant) => combatant.tokenId));
	await joinCombat(combat, joining, scene);

	// Everyone brought: those placed on the Scene, and those already on it who only joined the fight.
	const brought = [...new Map([...placed, ...joining].map((token) => [token.id, token])).values()];
	if (!brought.length) ui.notifications.info(t(already));
	else ui.notifications.info(t("muster.brought", { names: brought.map((token) => token.name).join(", ") }));
	return { placed, joined: joining };
}

/**
 * @param {HTMLElement|{0: HTMLElement}} html The tracker as drawn.
 * @param {string} action What marks a Referee's button in it.
 * @returns {HTMLElement|null} The tracker, where that button is still to be added: none for a player.
 */
function trackerWithout(html, action) {
	const root = html instanceof HTMLElement ? html : html?.[0];
	return game.user.isGM && root && !root.querySelector(`[data-action="${action}"]`) ? root : null;
}

/**
 * A button for the tracker. A press of it does its own work and nothing of the
 * tracker's, which listens for every `data-action` drawn in it.
 * @param {string} action
 * @param {() => unknown} onClick
 * @returns {HTMLButtonElement}
 */
function trackerButton(action, onClick) {
	const button = document.createElement("button");
	button.type = "button";
	button.dataset.action = action;
	button.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		return onClick();
	});
	return button;
}

/**
 * Add a Referee's button to the Combat tracker's controls, in the tracker's
 * own dress, unless it is there already.
 * @param {HTMLElement|{0: HTMLElement}} html The tracker as drawn.
 * @param {object} button
 * @param {string} button.action What marks it, so it is added once.
 * @param {string} button.icon Font Awesome classes.
 * @param {string} button.label Said on hover, and to a screen reader.
 * @param {() => unknown} button.onClick
 */
export function addTrackerButton(html, { action, icon, label, onClick }) {
	const left = trackerWithout(html, action)?.querySelector(".encounter-controls .control-buttons.left");
	if (!left) return;
	const button = trackerButton(action, onClick);
	button.className = `inline-control combat-control icon ${icon}`;
	button.dataset.tooltip = label;
	button.setAttribute("aria-label", label);
	// Ahead of Foundry's own two, which come and go with the fighters, so this keeps its place at the edge.
	// The round's title is kept in the middle by the stylesheet (.encounter-controls).
	left.prepend(button);
}

/**
 * Add a Referee's button beside the Combat tracker's Create Combat, in the
 * dress core gives that one, unless it is there already. With no fight on the
 * Scene core draws Create Combat wide, with its name on it, and this shares
 * the row with it; with one it is a plus, and this is an icon after it.
 * @param {HTMLElement|{0: HTMLElement}} html The tracker as drawn.
 * @param {object} button
 * @param {string} button.action What marks it, so it is added once.
 * @param {string} button.icon Font Awesome classes.
 * @param {string} button.label Written on the wide button; said on hover of the icon, and to a screen reader.
 * @param {() => unknown} button.onClick
 */
export function addCreateButton(html, { action, icon, label, onClick }) {
	const create = trackerWithout(html, action)?.querySelector('.encounters [data-action="createCombat"]');
	if (!create) return;
	const button = trackerButton(action, onClick);
	if (create.classList.contains("combat-control-lg")) {
		button.className = "combat-control-lg";
		const mark = document.createElement("i");
		mark.className = icon;
		mark.setAttribute("inert", "");
		const words = document.createElement("span");
		words.textContent = label;
		button.append(mark, words);
	} else {
		button.className = `inline-control icon ${icon}`;
		button.dataset.tooltip = label;
		button.setAttribute("aria-label", label);
	}
	create.after(button);
}

/** Called during init. */
export function registerMuster() {
	Hooks.on("renderCombatTracker", (_app, html) => addTrackerButton(html, {
		action: MUSTER_ACTION,
		icon: "fa-solid fa-chess-knight",
		label: t("muster.button"),
		onClick: () => bringCompany()
	}));
}
