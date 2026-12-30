import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fillPack } from "../../module/book-art/packs.js";

/**
 * A world compendium that remembers what was made in it. As Foundry's server
 * does, it keeps an id only when told to, and hands back what it made in
 * another order than it was asked for.
 */
function fakePack() {
	let next = 0;
	const made = { folders: [], documents: [] };
	const createFolders = vi.fn(async (data, { keepId } = {}) => data.map(({ _id, ...folder }) => {
		const created = { ...folder, id: (keepId && _id) || `folder${++next}` };
		made.folders.push(created);
		return created;
	}).reverse());
	const createDocuments = vi.fn(async (data, { keepId } = {}) => {
		made.documents.push(...data.map(({ _id, ...document }) => ({ ...document, _id: (keepId && _id) || `document${++next}` })));
		return data;
	});
	const deleteDocuments = vi.fn(async () => []);
	const pack = { collection: "world.test", folders: [], getIndex: async () => ({ size: 0, map: () => [] }) };
	return { pack, made, createFolders, createDocuments, deleteDocuments };
}

describe("fillPack", () => {
	let fake;
	let ids;

	beforeEach(() => {
		ids = 0;
		fake = fakePack();
		globalThis.game = { packs: { get: () => fake.pack } };
		globalThis.foundry = {
			documents: { collections: { CompendiumCollection: {} } },
			utils: { randomID: () => `id${++ids}`, getDocumentClass: (type) => (type === "Folder" ? { createDocuments: fake.createFolders, deleteDocuments: fake.deleteDocuments } : { createDocuments: fake.createDocuments, deleteDocuments: fake.deleteDocuments }) }
		};
	});

	afterEach(() => {
		delete globalThis.game;
		delete globalThis.foundry;
	});

	it("files documents in folders, and folders inside folders, leaving out empty ones", async () => {
		await fillPack({ name: "test", type: "Actor", label: "Test" }, [
			{ name: "One", documents: [], folders: [{ name: "Heron", sort: 300, documents: [{ name: "Wade" }] }, { name: "Empty", documents: [] }] },
			{ name: "Nothing", documents: [], folders: [{ name: "Also empty", documents: [] }] },
			{ name: "City", documents: [{ name: "Ada" }] }
		]);

		const byName = Object.fromEntries(fake.made.folders.map((folder) => [folder.name, folder]));
		expect(Object.keys(byName)).toEqual(["One", "City", "Heron"]);
		expect(byName.One).toMatchObject({ folder: null, sort: 100, type: "Actor" });
		expect(byName.City).toMatchObject({ folder: null, sort: 300 });
		expect(byName.Heron).toMatchObject({ folder: byName.One.id, sort: 300 });
		expect(fake.made.documents.map(({ name, folder }) => ({ name, folder }))).toEqual([{ name: "Ada", folder: byName.City.id }, { name: "Wade", folder: byName.Heron.id }]);
		// A level at a time, then every document at once.
		expect(fake.createFolders).toHaveBeenCalledTimes(2);
		expect(fake.createDocuments).toHaveBeenCalledTimes(1);
	});

	it("unlocks one the Referee locked while it's filled, and locks it again even where filling it fails", async () => {
		const locks = [];
		fake.pack.locked = true;
		fake.pack.configure = vi.fn(async ({ locked }) => locks.push(fake.pack.locked = locked));
		fake.createDocuments.mockImplementationOnce(async () => {
			expect(fake.pack.locked).toBe(false);
			throw new Error("refused");
		});
		const folders = [{ name: "City", documents: [{ name: "Ada" }] }];
		await expect(fillPack({ name: "test", type: "Actor", label: "Test" }, folders)).rejects.toThrow("refused");
		expect(locks).toEqual([false, true]);
		await fillPack({ name: "test", type: "Actor", label: "Test" }, folders);
		expect(locks).toEqual([false, true, false, true]);
	});

	it("keeps the places given inside a folder, and lists by name what has none", async () => {
		await fillPack({ name: "test", type: "Actor", label: "Test" }, [
			{ name: "Myths", documents: [], folders: [{ name: "One", documents: [{ name: "Wade", sort: 100 }, { name: "Ada", sort: 200 }] }, { name: "Two", documents: [{ name: "Bea" }] }] }
		]);
		expect(Object.fromEntries(fake.made.folders.map(({ name, sorting }) => [name, sorting]))).toEqual({ Myths: "m", One: "m", Two: "a" });
	});

	it("gives what it held before the same id again, told by its folders and its name", async () => {
		const myths = { id: "f1", name: "Myths" };
		const heron = { id: "f2", name: "Heron", ancestors: [myths] };
		const crane = { id: "f3", name: "Crane", ancestors: [myths] };
		fake.pack.folders = Object.assign([myths, heron, crane], { get: (id) => [myths, heron, crane].find((folder) => folder.id === id) });
		// Two Guards in one folder, listed out of their order, and another of the name in the next.
		const held = [
			{ _id: "guardB", name: "Guard", folder: "f2", sort: 200 },
			{ _id: "guardA", name: "Guard", folder: "f2", sort: 100 },
			{ _id: "guardC", name: "Guard", folder: "f3", sort: 100 },
			{ _id: "gone", name: "Gone", folder: "f3", sort: 200 }
		];
		fake.pack.getIndex = async () => Object.assign([...held], { size: held.length });
		await fillPack({ name: "test", type: "Actor", label: "Test" }, [{ name: "Myths", documents: [], folders: [
			{ name: "Heron", documents: [{ name: "Guard", sort: 100, mark: 1 }, { name: "Guard", sort: 200, mark: 2 }, { name: "Wade", sort: 300 }] },
			{ name: "Crane", documents: [{ name: "Guard", sort: 100, mark: 3 }] }
		] }]);

		expect(fake.deleteDocuments).toHaveBeenCalledWith(["guardB", "guardA", "guardC", "gone"], { pack: "world.test" });
		const ids = fake.made.documents.map(({ name, mark, _id }) => [name, mark, _id]);
		expect(ids.filter(([name]) => name === "Guard")).toEqual([["Guard", 1, "guardA"], ["Guard", 2, "guardB"], ["Guard", 3, "guardC"]]);
		// One it didn't hold gets an id of its own.
		expect(ids.find(([name]) => name === "Wade")[2]).toMatch(/^id\d+$/);
	});

	it("files everything under its own folder, whatever order the server hands the folders back in", async () => {
		const kinds = { Weapons: "Mace", Armour: "Helm", Tools: "Saw", Remedies: "Sustenance", Poisons: "Rare Poison" };
		await fillPack({ name: "test", type: "Item", label: "Test" }, Object.entries(kinds).map(([name, item]) => ({ name, documents: [{ name: item }] })));

		const folderName = new Map(fake.made.folders.map((folder) => [folder.id, folder.name]));
		expect(Object.fromEntries(fake.made.documents.map((document) => [folderName.get(document.folder), document.name]))).toEqual(kinds);
	});
});
