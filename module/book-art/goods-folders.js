import { t } from "../chat/cards.js";
import { GOODS_ACTOR_KINDS, GOODS_ITEM_KINDS } from "../rules/arms-and-goods.js";
import { THROWN_NAME } from "../rules/stat-blocks.js";
import { SYSTEM_ID } from "../system-id.js";
import { isSetupDone, markSetupDone } from "../world-setup.js";
import { whileUnlocked } from "./packs.js";

/** The world compendiums filled from Arms & Goods, by what they hold, and the tint of their world folders. */
export const GOODS_PACKS = Object.freeze({
	items: Object.freeze({ name: "bastionland-arms-and-goods", type: "Item", kinds: GOODS_ITEM_KINDS, label: "goods.itemsPack", color: "#8a6d3b" }),
	actors: Object.freeze({ name: "bastionland-beasts-and-hirelings", type: "Actor", kinds: GOODS_ACTOR_KINDS, label: "goods.actorsPack", color: "#5f7a4f" })
});

/**
 * What one of the Arms & Goods compendiums holds, once Import PDF has filled
 * it. None when it hasn't, this user can't see it, or it can't be read.
 * @param {{name: string}} pack One of GOODS_PACKS.
 * @param {object} [query] Only those it matches, as `{ type: "weapon" }`.
 * @returns {Promise<foundry.abstract.Document[]>}
 */
export async function goodsDocuments({ name }, query = {}) {
	const pack = game.packs?.get(`world.${name}`);
	if (!pack?.visible) return [];
	try {
		return await pack.getDocuments(query);
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't read ${pack.collection}`, error);
		return [];
	}
}

/**
 * The book's beasts, or its Warbands: those filed so in the Beasts & Hirelings
 * compendium. None where goodsDocuments gives none.
 * @param {"beasts"|"warbands"} folder
 * @returns {Promise<Actor[]>}
 */
export async function goodsActorsIn(folder) {
	const name = t(`goods.folders.${folder}`);
	return (await goodsDocuments(GOODS_PACKS.actors)).filter((actor) => actor.type === "npc" && actor.folder?.name === name);
}

/**
 * What one of the Arms & Goods compendiums lists, without opening the documents
 * themselves. None where goodsDocuments gives none.
 * @param {{name: string}} pack One of GOODS_PACKS.
 * @param {string[]} [fields] What to read of each besides its name and type, as `["system.guard"]`.
 * @returns {Promise<object[]>}
 */
export async function goodsIndex({ name }, fields = []) {
	const pack = game.packs?.get(`world.${name}`);
	if (!pack?.visible) return [];
	try {
		return [...await pack.getIndex({ fields })];
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't list ${pack.collection}`, error);
		return [];
	}
}

/** The world setup step that gives a world its folders of Arms & Goods. */
export const GOODS_FOLDERS_STEP = "goodsFolders";

/** What a world remembers having had its folders of Arms & Goods put right by. */
export const GOODS_REFILED_STEP = "goodsRefiled";

/**
 * A world setup step: give the world its folders of Arms & Goods on the first
 * load after the compendiums have been filled. A GM who deletes the folders
 * keeps them deleted, until Import PDF is run again.
 * @returns {Promise<boolean>} False while there are no compendiums to copy yet.
 */
export async function seedGoodsFolders() {
	if (!Object.values(GOODS_PACKS).some(({ name }) => game.packs.get(`world.${name}`))) return false;
	const { items, actors } = await copyGoodsToWorld();
	if (items || actors) ui.notifications.info(t("goods.foldersSeeded", { items, actors }));
	return true;
}

/**
 * Copy both Arms & Goods compendiums into the Items and Actors directories,
 * under a folder named for each compendium with a subfolder per kind, as in
 * the compendium. Anything already there by name is left as it is, so a GM's
 * edits survive and running it again only adds what's missing. GMs only.
 * @returns {Promise<{items: number, actors: number}>} How many documents were added.
 */
export async function copyGoodsToWorld() {
	const counts = { items: 0, actors: 0 };
	if (!game.user.isGM) return counts;

	for (const [group, { name, type, label, color }] of Object.entries(GOODS_PACKS)) {
		const pack = game.packs.get(`world.${name}`);
		if (!pack) continue;
		try {
			counts[group] = await copyPack(pack, { type, name: t(label), color });
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't copy ${pack.collection} into the world`, error);
		}
	}
	await markSetupDone(GOODS_FOLDERS_STEP);
	return counts;
}

/**
 * Put right a world's folders of Arms & Goods, copied from a compendium an
 * older Import PDF had filed in each other's folders, as a saw under Remedies.
 * Run once in each world, after the compendiums have been filled again: later
 * on, anything in another folder was put there by the Referee. GMs only.
 * @returns {Promise<number>} How many documents were moved.
 */
export async function refileGoodsOnce() {
	if (!game.user.isGM || isSetupDone(GOODS_REFILED_STEP)) return 0;
	let moved = 0;
	for (const { name, type, label } of Object.values(GOODS_PACKS)) {
		const pack = game.packs.get(`world.${name}`);
		if (pack) moved += await refileCopies(pack, { type, name: t(label) });
	}
	await markSetupDone(GOODS_REFILED_STEP);
	return moved;
}

/**
 * Move what was copied from a compendium, and is still in one of the folders
 * made for it, into the folder the compendium has it in. Told by name, since
 * an older Import PDF gave everything in it a new id each time. Nothing the
 * Referee made, renamed or filed elsewhere is touched.
 * @param {object} pack
 * @param {{type: string, name: string}} root The world folder it was copied into.
 * @returns {Promise<number>} How many documents were moved.
 */
async function refileCopies(pack, { type, name }) {
	const rootId = findFolder(type, name, null)?.id;
	if (!rootId) return 0;
	const worldFolders = new Map([...pack.folders].filter((folder) => !folder.folder).map((folder) => [folder.name, findFolder(type, folder.name, rootId)?.id]));
	const ours = new Set(worldFolders.values());
	const rightFolder = new Map((await pack.getDocuments()).map((document) => [document.name, worldFolders.get(document.folder?.name)]));

	const updates = game.collections.get(type)
		.filter((document) => document.folder && ours.has(document.folder.id) && String(document._stats?.compendiumSource ?? "").startsWith(`Compendium.${pack.collection}.`))
		.map((document) => ({ document, folder: rightFolder.get(document.name) }))
		.filter(({ document, folder }) => folder && folder !== document.folder.id)
		.map(({ document, folder }) => ({ _id: document.id, folder }));
	if (updates.length) await foundry.utils.getDocumentClass(type).updateDocuments(updates);
	return updates.length;
}

/** The world setup step giving the javelins bought from the Arms page, and its hirelings', their reach. */
export const GOODS_THROWN_STEP = "goodsThrown";

/**
 * A world setup step for a world that imported the book before a javelin
 * bought was ranged: each one brought from the Arms & Goods compendium, in the
 * Items directory or carried by anybody in the world, strikes at a distance
 * now. So do those of the page's hirelings, as the Guide's, in their compendium
 * and brought into the world. One the Referee made is left as it is.
 * @returns {Promise<void>}
 */
export async function markThrownGoods() {
	const isFrom = (document, { name }) => String(document._stats?.compendiumSource ?? "").startsWith(`Compendium.world.${name}.`);
	const owed = (items, isOurs = () => true) => [...items]
		.filter((item) => item.type === "weapon" && !item.system.ranged && THROWN_NAME.test(item.name) && isOurs(item))
		.map((item) => ({ _id: item.id, "system.ranged": true }));
	const bought = (item) => isFrom(item, GOODS_PACKS.items);
	const mark = async (actor, items) => {
		if (items.length) await actor.updateEmbeddedDocuments("Item", items);
	};

	const loose = owed(game.items, bought);
	if (loose.length) await foundry.utils.getDocumentClass("Item").updateDocuments(loose);
	// What a hireling carries came with them, so has no source of its own.
	for (const actor of game.actors) await mark(actor, owed(actor.items, isFrom(actor, GOODS_PACKS.actors) ? undefined : bought));

	const hirelings = (await goodsDocuments(GOODS_PACKS.actors)).filter((actor) => owed(actor.items ?? []).length);
	if (!hirelings.length) return;
	await whileUnlocked(game.packs.get(`world.${GOODS_PACKS.actors.name}`), async () => {
		for (const actor of hirelings) await mark(actor, owed(actor.items));
	});
}

/**
 * @param {object} pack
 * @param {{type: string, name: string, color: string}} root The world folder to copy into.
 * @returns {Promise<number>} How many documents were added.
 */
async function copyPack(pack, { type, name, color }) {
	const documents = await pack.getDocuments();
	if (!documents.length) return 0;

	const rootId = findFolder(type, name, null)?.id
		?? (await foundry.utils.getDocumentClass("Folder").create({ type, name, color, folder: null, sort: 0 })).id;

	// A world folder for each of the compendium's top folders, the missing ones made together.
	const kinds = [...pack.folders].filter((folder) => !folder.folder);
	const missing = kinds.filter((folder) => !findFolder(type, folder.name, rootId));
	if (missing.length) {
		await foundry.utils.getDocumentClass("Folder").createDocuments(missing.map((folder) => ({ type, name: folder.name, color, folder: rootId, sort: folder.sort })));
	}
	const worldFolderIds = new Map(kinds.map((folder) => [folder.id, findFolder(type, folder.name, rootId)?.id ?? rootId]));

	const collection = game.collections.get(type);
	const present = new Set(collection.filter((document) => document.folder).map((document) => `${document.folder.id}.${document.name}`));
	const data = [];
	for (const document of documents) {
		const folder = worldFolderIds.get(document.folder?.id) ?? rootId;
		if (present.has(`${folder}.${document.name}`)) continue;
		data.push({ ...collection.fromCompendium(document, { clearSort: false }), folder });
	}
	if (!data.length) return 0;

	await foundry.utils.getDocumentClass(type).createDocuments(data);
	return data.length;
}

/**
 * @param {string} type
 * @param {string} name
 * @param {string|null} parentId
 * @returns {Folder|undefined} The world folder by that type, name and parent.
 */
function findFolder(type, name, parentId) {
	return game.folders.find((folder) => folder.type === type && folder.name === name && (folder.folder?.id ?? null) === parentId);
}
