import { t } from "../chat/cards.js";
import { deletionEntry } from "../compat.js";
import { changesKept, keptWith, wantsOwnFolder } from "../rules/knight-folders.js";
import { KNIGHT_TYPE, isCompanyKnight, isKnight, isNpcKnight } from "../rules/knight-types.js";
import { serialWrites } from "../rules/queue.js";
import { SYSTEM_ID } from "../system-id.js";
import { findFlaggedFolder, flaggedFolder } from "./folders.js";
import { worldKnights } from "./knights.js";
import { npcFolder } from "./npc-knights.js";

/**
 * Each Knight made gets a folder of their own in the Actors directory, named
 * after them and inside a "Company" folder, and their steed and Squire are
 * kept in it. Players can't make folders, so the active GM files everyone;
 * a Knight made while no GM is on is filed when one arrives. Folders are
 * found by flag, so renaming or moving the Company folder doesn't lose it.
 */

/** Marks a Knight still waiting for a folder. */
const WANTS = "wantsFolder";

/** @returns {boolean} Whether this user is the one who files Knights. */
const isKeeper = () => Boolean(game.users.activeGM?.isSelf);

/** Filing runs one at a time, so two Knights made together don't make two Company folders. */
const filing = serialWrites();
const enqueue = (task) => filing(task).catch((error) => console.error(`${SYSTEM_ID} | Couldn't file a Knight in their folder`, error));

/**
 * @param {Actor} knight
 * @returns {Folder|null} The folder made for this Knight.
 */
const ownFolder = (knight) => findFlaggedFolder("Actor", "knight", knight.id);

/** @returns {Promise<Folder|null>} The folder every Knight's is kept in, made if it's missing. */
const companyFolder = () => flaggedFolder("Actor", "company", true, { name: t("company.folder") });

/**
 * Who is kept with a Knight: their steed, their Squire, and the Squire's own
 * steed, as they're in the world rather than a compendium.
 * @param {Actor} knight
 * @returns {Actor[]}
 */
function keptActors(knight) {
	const kept = [];
	const pending = keptWith(knight.system);
	while (pending.length) {
		const actor = fromUuidSync(pending.shift());
		if (actor?.documentName !== "Actor" || actor.pack || actor === knight || kept.includes(actor)) continue;
		kept.push(actor);
		if (isCompanyKnight(actor)) pending.push(...keptWith(actor.system));
	}
	return kept;
}

/**
 * Move actors into a folder in one go, rather than a write apiece.
 * @param {Actor[]} actors Any there already stay as they are.
 * @param {string|null} folder Its id, or null for the top of the directory.
 */
async function moveInto(actors, folder) {
	const moves = actors.filter((actor) => (actor.folder?.id ?? null) !== folder).map((actor) => ({ _id: actor.id, folder }));
	if (moves.length) await Actor.implementation.updateDocuments(moves);
}

/**
 * Move a Knight's steed and Squire, and the Squire's own steed, into the
 * Knight's folder, if the Knight has one of their own.
 * @param {Actor} knight
 */
async function fileKept(knight) {
	const folder = knight.folder;
	if (!folder?.getFlag(SYSTEM_ID, "knight")) return;
	await moveInto(keptActors(knight), folder.id);
}

/**
 * Give a Knight a folder of their own inside the Company's, move them into
 * it, and bring their steed and Squire along.
 * @param {Actor} knight
 */
async function fileKnight(knight) {
	if (!game.actors.has(knight.id)) return;
	let folder = ownFolder(knight);
	if (!folder) {
		// Without the Company's folder the Knight is left unfiled, rather than given one at the top that is never moved in.
		const company = await companyFolder();
		if (!company) return;
		folder = await flaggedFolder("Actor", "knight", knight.id, { name: knight.name, folder: company.id });
	}
	if (!folder) return;
	await knight.update(Object.fromEntries([["folder", folder.id], deletionEntry(`flags.${SYSTEM_ID}.${WANTS}`)]));
	await fileKept(knight);
}

/**
 * Move an NPC Knight, and the steed and Squire kept with them, into the NPCs
 * folder, and take away the folder of their own they had as one of the
 * Company once it holds nobody else.
 * @param {Actor} knight
 */
async function fileNpcKnight(knight) {
	if (!game.actors.has(knight.id)) return;
	const own = ownFolder(knight);
	const folder = (await npcFolder())?.id ?? null;
	await moveInto([knight, ...keptActors(knight).filter((actor) => !own || actor.folder?.id === own.id)], folder);
	if (own && !own.contents.length && !own.children?.length) await own.delete();
}

/**
 * Move an NPC Knight's Squire, and the Squire's steed, into the NPC Knight's folder.
 * @param {Actor} knight
 */
async function fileWithNpcKnight(knight) {
	const squire = fromUuidSync(knight.system.squire);
	if (squire?.documentName !== "Actor" || squire.pack || !squire.system?.isSquire) return;
	await moveInto([squire, ...keptActors(squire)], knight.folder?.id ?? null);
}

/**
 * @param {Actor} actor
 * @param {object} changes
 */
function onUpdate(actor, changes) {
	if (!isKnight(actor) || !isKeeper()) return;
	// Made an NPC Knight, or brought back into the Company from one.
	if ("type" in changes) {
		if (isNpcKnight(actor)) enqueue(() => fileNpcKnight(actor));
		else if (!actor.system.isSquire) enqueue(() => fileKnight(actor));
		return;
	}
	// A Squire an NPC Knight takes on joins them wherever the Referee keeps them.
	if (isNpcKnight(actor)) {
		if (changes.system?.squire) enqueue(() => fileWithNpcKnight(actor));
		return;
	}
	const renamed = "name" in changes;
	const knighted = changes.system?.isSquire === false;
	// Looking the folder up walks every Actor folder, so only an update worth acting on does.
	if (!renamed && !knighted && !changesKept(changes)) return;
	// A Knight's folder follows their name.
	const folder = ownFolder(actor);
	if (renamed && folder && folder.name !== actor.name) enqueue(() => folder.update({ name: actor.name }));
	// A Squire who is Knighted leaves their Knight's folder for one of their own.
	if (knighted && !folder) enqueue(() => fileKnight(actor));
	else if (changesKept(changes)) enqueue(() => fileKept(actor));
}

/** Watch for Knights being made, renamed, Knighted or given a steed or Squire. */
export function registerKnightFolderHooks() {
	// Marked on whoever makes them, so a GM can file them even if they arrive later.
	Hooks.on("preCreateActor", (actor, data, options) => {
		if (!options.pack && wantsOwnFolder(actor._source)) actor.updateSource({ [`flags.${SYSTEM_ID}.${WANTS}`]: true });
	});
	Hooks.on("createActor", (actor) => {
		if (!isKeeper()) return;
		if (actor.getFlag(SYSTEM_ID, WANTS)) enqueue(() => fileKnight(actor));
		// An NPC Knight made at the top of the directory is kept with the other NPCs.
		else if (isNpcKnight(actor) && !actor.folder && !actor.pack) enqueue(() => fileNpcKnight(actor));
	});
	Hooks.on("updateActor", onUpdate);
}

/** Marks Create Actor opened on the world's own Actors, where Knights are filed: a compendium keeps its folders. */
export const WORLD_CREATE_CLASS = "bastionland-create-world-actor";

/**
 * A Knight made for a player is one of the Company, so they go in a folder of
 * their own inside the Company's, which is only made for a Knight with no
 * folder chosen. Create Actor therefore offers no folder while its type is
 * Knight, and drops the one it opened on: the row comes back, with what it
 * held, for an NPC Knight or any other type.
 * @param {foundry.applications.api.ApplicationV2} dialog
 * @param {HTMLElement} element
 */
export function knightNeedsNoFolder(dialog, element) {
	if (!element?.classList?.contains(WORLD_CREATE_CLASS)) return;
	const type = element.querySelector('select[name="type"]');
	const folder = element.querySelector('select[name="folder"]');
	if (!type || !folder) return;
	const row = folder.closest(".form-group") ?? folder;
	let hidden = false;
	let chosen = folder.value;
	const sync = () => {
		const knight = type.value === KNIGHT_TYPE;
		if (knight === hidden) return;
		if (knight) chosen = folder.value;
		hidden = knight;
		// Set straight, as a skin's own display would win over the hidden attribute.
		row.style.display = knight ? "none" : "";
		folder.value = knight ? "" : chosen;
		dialog?.setPosition?.({ height: "auto" });
	};
	// The form hears the type change and, after the list itself has, who plays a Knight (npc-knights.js).
	(type.form ?? element).addEventListener("change", sync);
	// Once every hook on the window has run, so the type is as the others leave it.
	queueMicrotask(sync);
}

/** Leave the folder out of Create Actor for a player's Knight. Called during init. */
export function registerKnightCreateDialog() {
	// On Actor itself, so a module's subclass of it inherits the same.
	const createDialog = Actor.createDialog;
	Actor.createDialog = function (data, createOptions, options = {}, ...rest) {
		const world = !createOptions?.pack && !createOptions?.parent;
		const marked = world ? { ...options, classes: [...(options?.classes ?? []), WORLD_CREATE_CLASS] } : options;
		return createDialog.call(this, data, createOptions, marked, ...rest);
	};
	Hooks.on("renderDialogV2", knightNeedsNoFolder);
}

/**
 * Show these Knights in the Actors tab, once they're filed: the sidebar opens
 * on it, with their folders and the Company's opened. Another GM filing them
 * may not have finished, so a Knight not yet in a folder is shown where it is.
 * @param {Actor[]} knights
 */
export async function showKnightsFiled(knights) {
	await filing.settled();
	for (const knight of knights) {
		for (let folder = knight.folder; folder; folder = folder.folder) game.folders._expanded[folder.uuid] = true;
	}
	ui.sidebar?.expand();
	ui.sidebar?.changeTab("actors", "primary");
	await ui.actors?.render();
}

/** File any Knight made while no GM was on to do it. */
export function fileWaitingKnights() {
	if (!isKeeper()) return;
	for (const actor of worldKnights()) if (actor.getFlag(SYSTEM_ID, WANTS)) enqueue(() => fileKnight(actor));
}
