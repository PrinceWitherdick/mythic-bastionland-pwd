/**
 * @typedef {object} PackFolder
 * @property {string} name
 * @property {object[]} documents
 * @property {number} [sort] Its place among its siblings, else the order given.
 * @property {PackFolder[]} [folders] Folders inside it.
 */

/**
 * @param {PackFolder} folder
 * @returns {boolean} Whether it holds anything, however deep.
 */
const holdsDocuments = (folder) => folder.documents.length > 0 || (folder.folders ?? []).some(holdsDocuments);

/**
 * @param {PackFolder[]} folders
 * @returns {PackFolder[]} Those holding anything, each given its place.
 */
const placed = (folders) => folders
	.map((folder, index) => ({ ...folder, sort: folder.sort ?? (index + 1) * 100 }))
	.filter(holdsDocuments);

/**
 * How Foundry lists what's in a folder: by name, unless it's told to keep the
 * places given. Folders inside it always have one, as One to Six do, and so
 * does a Cast in the order printed; a list of weapons has none.
 * @param {PackFolder} folder
 * @returns {"m"|"a"}
 */
const sortingOf = (folder) => ((folder.folders ?? []).length || folder.documents.every((data) => data.sort) ? "m" : "a");

/**
 * @param {CompendiumCollection} pack
 * @param {string|null|undefined} id A folder of it.
 * @returns {string[]} The folder's name under those it is filed in, outermost first.
 */
export function folderPath(pack, id) {
	const folder = id ? pack.folders?.get(id) : null;
	if (!folder) return [];
	return [...(folder.ancestors ?? [])].reverse().concat(folder).map(({ name }) => name);
}

/** @returns {string} What tells a document of a compendium from the others: where it's filed, and its name. */
const placeOf = (path, name) => JSON.stringify([...path, name]);

/**
 * The ids a compendium's documents have now, by where each is filed and its
 * name. Filled again, each keeps its own, so a link to it still finds it, and
 * what was brought into the world from it is still known to be its.
 * @param {CompendiumCollection} pack
 * @param {{_id: string, name: string, folder?: string|null, sort?: number}[]} entries Its index.
 * @returns {(path: string[], name: string) => string|null} The id to give a document, each once, or null for a new one.
 */
function idsKept(pack, entries) {
	const ids = new Map();
	// Two of a name in one folder are told apart by their order.
	for (const { _id, name, folder } of [...entries].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))) {
		const place = placeOf(folderPath(pack, folder), name);
		ids.set(place, [...(ids.get(place) ?? []), _id]);
	}
	return (path, name) => ids.get(placeOf(path, name))?.shift() ?? null;
}

/**
 * Empty a world compendium, creating it first if needed, then fill it folder
 * by folder. What it held before under the same name and folder keeps its id.
 * One the Referee has locked is filled all the same: left unfilled, its world
 * would read the whole book again on every load.
 * @param {{name: string, type: string, label: string, ownership?: object}} metadata
 *   `ownership` is set only when the compendium is created, so a GM's own choice stays.
 * @param {PackFolder[]} folders
 */
export async function fillPack({ name, type, label, ownership }, folders) {
	const { CompendiumCollection } = foundry.documents.collections;
	let pack = game.packs.get(`world.${name}`);
	if (!pack) {
		pack = await CompendiumCollection.createCompendium({ name, label, type });
		if (ownership) await pack.configure({ ownership: { ...ownership } });
	}
	await whileUnlocked(pack, () => refillPack(pack, type, folders));
}

/**
 * Write to a compendium the Referee may have locked: it's unlocked for the
 * writing, then locked again.
 * @param {CompendiumCollection} pack
 * @param {() => Promise<void>} write
 * @returns {Promise<void>}
 */
export async function whileUnlocked(pack, write) {
	const { locked } = pack;
	if (locked) await pack.configure({ locked: false });
	try {
		await write();
	} finally {
		if (locked) await pack.configure({ locked: true });
	}
}

/**
 * Empty a compendium and fill it again.
 * @param {CompendiumCollection} pack
 * @param {string} type
 * @param {PackFolder[]} folders
 */
async function refillPack(pack, type, folders) {
	const operation = { pack: pack.collection };
	const documentClass = foundry.utils.getDocumentClass(type);
	const folderClass = foundry.utils.getDocumentClass("Folder");

	const index = await pack.getIndex();
	// Read before anything is deleted, while the folders are still there to say where each is filed.
	const keptId = idsKept(pack, index.size ? index.map((entry) => entry) : []);
	if (index.size) await documentClass.deleteDocuments(index.map((entry) => entry._id), operation);
	const oldFolders = pack.folders.map((folder) => folder.id);
	if (oldFolders.length) await folderClass.deleteDocuments(oldFolders, operation);

	// A level at a time, so a folder's parent is there before it. Each is given its id here: Foundry's server hands
	// back what it made in any order, so the folders made can't be told apart by their place in the list.
	const documents = [];
	const withIds = (level, parent, above) => placed(level).map((folder) => ({ folder, parent, path: [...above, folder.name], id: foundry.utils.randomID() }));
	let level = withIds(folders, null, []);
	while (level.length) {
		await folderClass.createDocuments(level.map(({ folder, parent, id }) => ({ _id: id, name: folder.name, type, sort: folder.sort, sorting: sortingOf(folder), folder: parent })), { ...operation, keepId: true });
		level = level.flatMap(({ folder, id, path }) => {
			documents.push(...folder.documents.map((data) => ({ ...data, _id: keptId(path, data.name) ?? foundry.utils.randomID(), folder: id })));
			return withIds(folder.folders ?? [], id, path);
		});
	}
	if (documents.length) await documentClass.createDocuments(documents, { ...operation, keepId: true });
}
