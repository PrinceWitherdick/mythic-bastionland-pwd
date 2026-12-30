import { afterEach, describe, expect, it, vi } from "vitest";
import { GOODS_FOLDERS_STEP, GOODS_PACKS, GOODS_REFILED_STEP, copyGoodsToWorld, markThrownGoods, refileGoodsOnce, seedGoodsFolders } from "../../module/book-art/goods-folders.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * A world as the folder copier sees it, with both Arms & Goods compendiums filled.
 * @returns {object} The fakes, for inspecting what was created.
 */
function installWorld({ isGM = true, packs = true, worldFolders = [], worldDocuments = {}, done = {} } = {}) {
	const user = { id: "gm", isGM };
	const folders = [...worldFolders];
	const created = { Item: [], Actor: [] };
	const moved = [];
	const setSetting = vi.fn();
	const info = vi.fn();
	let nextId = 0;
	const makeFolder = (data) => {
		const folder = { ...data, id: `f${nextId++}`, folder: data.folder ? { id: data.folder } : null };
		folders.push(folder);
		return folder;
	};

	const packFolder = (id, name, sort) => ({ id, name, sort, folder: null });
	const compendium = (type, packFolders, documents) => ({
		collection: `world.${type}`,
		folders: packFolders,
		getDocuments: vi.fn(async () => documents.map(([name, folderId]) => ({ name, type, folder: packFolders.find((folder) => folder.id === folderId) ?? null })))
	});
	const itemsPack = compendium("Item", [packFolder("pw", "bastionland.goods.folders.weapons", 100), packFolder("pa", "bastionland.goods.folders.armour", 200)], [["Sword", "pw"], ["Mail", "pa"]]);
	const actorsPack = compendium("Actor", [packFolder("pb", "bastionland.goods.folders.beasts", 100)], [["Horse", "pb"]]);

	const collection = (type) => ({
		filter: (test) => (worldDocuments[type] ?? []).filter(test),
		fromCompendium: (document, options) => ({ name: document.name, type: document.type, clearSort: options.clearSort })
	});
	const collections = { Item: collection("Item"), Actor: collection("Actor") };

	globalThis.game = {
		user,
		packs: new Map(packs ? [[`world.${GOODS_PACKS.items.name}`, itemsPack], [`world.${GOODS_PACKS.actors.name}`, actorsPack]] : []),
		folders,
		collections: { get: (type) => collections[type] },
		settings: { get: () => done, set: setSetting },
		i18n: { localize: (key) => key, format: (key) => key }
	};
	globalThis.ui = { notifications: { info } };
	globalThis.foundry = {
		utils: {
			getDocumentClass: (type) => type === "Folder"
				? { create: async (data) => makeFolder(data), createDocuments: async (data) => data.map(makeFolder) }
				: { createDocuments: async (data) => created[type].push(...data), updateDocuments: async (updates) => moved.push(...updates) }
		}
	};
	return { folders, created, moved, setSetting, info, itemsPack };
}

afterEach(() => {
	for (const key of ["game", "ui", "foundry"]) delete globalThis[key];
});

describe("copyGoodsToWorld", () => {
	it("copies each compendium into a tinted folder with a subfolder per kind", async () => {
		const { folders, created, setSetting } = installWorld();
		await expect(copyGoodsToWorld()).resolves.toEqual({ items: 2, actors: 1 });

		const root = folders.find((folder) => folder.type === "Item" && !folder.folder);
		expect(root).toMatchObject({ name: "bastionland.goods.itemsPack", color: GOODS_PACKS.items.color });
		const weapons = folders.find((folder) => folder.name === "bastionland.goods.folders.weapons");
		expect(weapons).toMatchObject({ type: "Item", folder: { id: root.id }, sort: 100, color: GOODS_PACKS.items.color });
		expect(created.Item).toContainEqual({ name: "Sword", type: "Item", clearSort: false, folder: weapons.id });
		expect(created.Actor).toEqual([expect.objectContaining({ name: "Horse" })]);
		expect(folders.find((folder) => folder.type === "Actor" && !folder.folder).name).toBe("bastionland.goods.actorsPack");
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, "worldSetupDone", { [GOODS_FOLDERS_STEP]: true });
	});

	it("reuses the world's folders and leaves what's already in them alone", async () => {
		const root = { id: "root", type: "Item", name: "bastionland.goods.itemsPack", folder: null };
		const weapons = { id: "weapons", type: "Item", name: "bastionland.goods.folders.weapons", folder: { id: "root" } };
		const { folders, created } = installWorld({
			worldFolders: [root, weapons],
			worldDocuments: { Item: [{ name: "Sword", folder: weapons }, { name: "Mail", folder: null }] }
		});

		await expect(copyGoodsToWorld()).resolves.toEqual({ items: 1, actors: 1 });
		expect(created.Item.map((item) => item.name)).toEqual(["Mail"]);
		expect(folders.filter((folder) => folder.name === "bastionland.goods.folders.weapons")).toHaveLength(1);
	});

	it("does nothing for players", async () => {
		const { created, setSetting, itemsPack } = installWorld({ isGM: false });
		await expect(copyGoodsToWorld()).resolves.toEqual({ items: 0, actors: 0 });
		expect(itemsPack.getDocuments).not.toHaveBeenCalled();
		expect(created.Item).toHaveLength(0);
		expect(setSetting).not.toHaveBeenCalled();
	});
});

describe("refileGoodsOnce", () => {
	const root = { id: "root", type: "Item", name: "bastionland.goods.itemsPack", folder: null };
	const weapons = { id: "weapons", type: "Item", name: "bastionland.goods.folders.weapons", folder: { id: "root" } };
	const armour = { id: "armour", type: "Item", name: "bastionland.goods.folders.armour", folder: { id: "root" } };
	const mine = { id: "mine", type: "Item", name: "My Favourites", folder: { id: "root" } };
	const worldFolders = [root, weapons, armour, mine];
	const copied = (id, name, folder) => ({ id, name, folder, _stats: { compendiumSource: `Compendium.world.Item.Item.old${id}` } });

	it("moves what was copied into the wrong folder, and remembers having done it", async () => {
		const { moved, setSetting } = installWorld({ worldFolders, worldDocuments: { Item: [copied("a", "Sword", armour), copied("b", "Mail", weapons)] } });
		await expect(refileGoodsOnce()).resolves.toBe(2);
		expect(moved).toEqual([{ _id: "a", folder: "weapons" }, { _id: "b", folder: "armour" }]);
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, "worldSetupDone", { [GOODS_REFILED_STEP]: true });
	});

	it("leaves alone what's right already, and what the Referee made, renamed or filed elsewhere", async () => {
		const { moved } = installWorld({ worldFolders, worldDocuments: { Item: [
			copied("right", "Sword", weapons),
			{ id: "own", name: "Sword", folder: armour, _stats: { compendiumSource: null } },
			copied("renamed", "Grandfather's Sword", armour),
			copied("elsewhere", "Sword", mine),
			copied("loose", "Sword", null)
		] } });
		await expect(refileGoodsOnce()).resolves.toBe(0);
		expect(moved).toEqual([]);
	});

	it("does nothing the second time, nor for players", async () => {
		const worldDocuments = { Item: [copied("a", "Sword", armour)] };
		for (const world of [{ done: { [GOODS_REFILED_STEP]: true } }, { isGM: false }]) {
			const { moved, setSetting } = installWorld({ worldFolders, worldDocuments, ...world });
			await expect(refileGoodsOnce()).resolves.toBe(0);
			expect(moved).toEqual([]);
			expect(setSetting).not.toHaveBeenCalled();
		}
	});
});

describe("seedGoodsFolders", () => {
	it("copies the compendiums and says what it added", async () => {
		const { created, info } = installWorld();
		await expect(seedGoodsFolders()).resolves.toBe(true);
		expect(created.Item).toHaveLength(2);
		expect(info).toHaveBeenCalledWith("bastionland.goods.foldersSeeded");
	});

	it("waits for the compendiums", async () => {
		const { created, setSetting } = installWorld({ packs: false });
		await expect(seedGoodsFolders()).resolves.toBe(false);
		expect(created.Item).toHaveLength(0);
		expect(setSetting).not.toHaveBeenCalled();
	});
});

describe("markThrownGoods", () => {
	const from = `Compendium.world.${GOODS_PACKS.items.name}.Item.j`;
	const weapon = (id, name, { source = from, ranged = false } = {}) => ({ id, name, type: "weapon", system: { ranged }, _stats: { compendiumSource: source } });

	it("makes a javelin bought from Arms & Goods ranged, in the Items tab or in somebody's hands", async () => {
		const { moved } = installWorld();
		const knight = { items: [weapon("k1", "Javelin")], updateEmbeddedDocuments: vi.fn(async () => []) };
		// A Squire's own, or one the Referee made, came from no compendium.
		const squire = { items: [weapon("s1", "Javelins", { source: null })], updateEmbeddedDocuments: vi.fn(async () => []) };
		game.items = [weapon("w1", "Javelin"), weapon("w2", "Spear"), weapon("w3", "Javelin", { source: null }), weapon("w4", "Javelin", { ranged: true })];
		game.actors = [knight, squire];
		await markThrownGoods();
		expect(moved).toEqual([{ _id: "w1", "system.ranged": true }]);
		expect(knight.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "k1", "system.ranged": true }]);
		expect(squire.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it("makes a hireling's javelin ranged, in the world and in their compendium, locked or not", async () => {
		installWorld();
		const hireling = (source) => ({ items: [weapon("h1", "Javelin", { source: null }), weapon("h2", "Handaxe", { source: null })], _stats: { compendiumSource: source }, updateEmbeddedDocuments: vi.fn(async () => []) });
		const guide = hireling(`Compendium.world.${GOODS_PACKS.actors.name}.Actor.g`);
		// One the Referee wrote themselves.
		const own = hireling(null);
		const printed = hireling(null);
		const pack = game.packs.get(`world.${GOODS_PACKS.actors.name}`);
		const locks = [];
		Object.assign(pack, { visible: true, locked: true, configure: vi.fn(async ({ locked }) => locks.push(locked)), getDocuments: async () => [printed] });
		printed.updateEmbeddedDocuments.mockImplementation(async () => locks.push("written"));
		game.items = [];
		game.actors = [guide, own];
		await markThrownGoods();
		expect(guide.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "h1", "system.ranged": true }]);
		expect(own.updateEmbeddedDocuments).not.toHaveBeenCalled();
		expect(printed.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "h1", "system.ranged": true }]);
		expect(locks).toEqual([false, "written", true]);
	});
});
