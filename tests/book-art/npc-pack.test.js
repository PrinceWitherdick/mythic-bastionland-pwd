import { afterEach, describe, expect, it, vi } from "vitest";
import { CAST_FLAG } from "../../module/rules/myth-cast.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The art index the next setup step reads. */
let artIndex = null;
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => artIndex, mendedIndex: (index) => index }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));

const { updateActors } = await import("../../module/actions/actor-updates.js");
const { NPC_PACK, fillNpcPack, lendBorrowedAttacks, markToolkitCast, mendCastLeadersAndBows, seedNpcPack } = await import("../../module/book-art/npc-pack.js");

// Names here are invented so no book text lives in the repository.

const index = {
	seers: [{ d6: 1, d12: 2, roll: "1-02", page: 30, name: "The Glass Seer", stats: { vig: 8, cla: 13, spi: 16, guard: 3 }, lines: [] }],
	knights: [],
	myths: [{ roll: "2-04", name: "The Heron", cast: [{ name: "Wade, the Grey Heron", stats: { vig: 12, cla: 14, spi: 9, guard: 4 }, lines: [] }] }],
	cityQuest: { cast: [{ name: "Ada, the Gatewarden", stats: { vig: 10, cla: 11, spi: 12, guard: 3 }, lines: [] }] }
};

/**
 * A world with the old Seers compendium in it, and none yet for the NPCs.
 * @returns {object} The fakes, for inspecting what was made and deleted.
 */
function installWorld({ hasNpcPack = false } = {}) {
	let nextId = 0;
	const folders = [];
	const documents = [];
	const oldSeers = { title: "Seers", deleteCompendium: vi.fn(async () => {}) };
	const npcPack = { collection: `world.${NPC_PACK.name}`, folders: [], getIndex: async () => ({ size: 0 }), configure: vi.fn(async () => {}) };
	const packs = new Map([["world.bastionland-seers", oldSeers]]);
	if (hasNpcPack) packs.set(`world.${NPC_PACK.name}`, npcPack);
	const createCompendium = vi.fn(async () => {
		packs.set(`world.${NPC_PACK.name}`, npcPack);
		return npcPack;
	});

	globalThis.game = { packs, i18n: { localize: (key) => key, format: (key) => key } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.foundry = {
		documents: { collections: { CompendiumCollection: { createCompendium } } },
		utils: {
			randomID: () => `f${nextId++}`,
			// The server hands back what it made in any order.
			getDocumentClass: (type) => type === "Folder"
				? { createDocuments: async (data, { keepId }) => data.map(({ _id, ...folder }) => (folders.push({ ...folder, id: keepId ? _id : `f${nextId++}` }), folders.at(-1))).reverse() }
				: { createDocuments: async (data) => documents.push(...data) }
		}
	};
	return { folders, documents, oldSeers, npcPack, createCompendium };
}

afterEach(() => {
	for (const key of ["game", "ui", "foundry"]) delete globalThis[key];
});

describe("fillNpcPack", () => {
	it("puts the Seers, the Myths' Casts and the City Quest's in one compendium, each in their own folder", async () => {
		const world = installWorld();
		await expect(fillNpcPack(index)).resolves.toEqual({ seers: 1, cast: 2 });

		expect(world.createCompendium).toHaveBeenCalledWith({ name: NPC_PACK.name, label: "bastionland.npcPack.label", type: "Actor" });
		expect(world.npcPack.configure).toHaveBeenCalledWith({ ownership: { ...NPC_PACK.ownership } });
		const named = (name) => world.folders.find((folder) => folder.name === name);
		const top = world.folders.filter((folder) => folder.folder === null).map((folder) => folder.name);
		expect(top).toEqual(["bastionland.npcPack.folders.seers", "bastionland.npcPack.folders.myths", "bastionland.cityQuest.title"]);
		// The Myths go by d6 and then by Myth; the Seers by d6.
		const heron = named("The Heron");
		expect(world.folders.find((folder) => folder.id === heron.folder).folder).toBe(named("bastionland.npcPack.folders.myths").id);
		expect(world.documents.map((actor) => [actor.name, world.folders.find((folder) => folder.id === actor.folder).name])).toEqual([
			["Ada", "bastionland.cityQuest.title"],
			["The Glass Seer", "bastionland.npcPack.d6.1"],
			["Wade", "The Heron"]
		]);
	});

	it("deletes the Seers compendium it replaces, once it's filled", async () => {
		const world = installWorld();
		await fillNpcPack(index);
		expect(world.oldSeers.deleteCompendium).toHaveBeenCalledOnce();
	});

	it("makes nothing, and deletes nothing, from an index with no NPCs", async () => {
		const world = installWorld();
		await expect(fillNpcPack({ seers: [], myths: [] })).resolves.toEqual({ seers: 0, cast: 0 });
		expect(world.createCompendium).not.toHaveBeenCalled();
		expect(world.oldSeers.deleteCompendium).not.toHaveBeenCalled();
	});
});

describe("seedNpcPack", () => {
	it("leaves a world that already has the compendium alone", async () => {
		const world = installWorld({ hasNpcPack: true });
		await expect(seedNpcPack()).resolves.toBe(true);
		expect(world.folders).toEqual([]);
	});
});

describe("mendCastLeadersAndBows", () => {
	const militia = {
		name: "Lantern Militia, led by Odrin",
		stats: { vig: 10, cla: 10, spi: 7, guard: 3 },
		lines: ["Spear (d8 long), shortbow (d6)", "Ordin has a crossbow (2d8) and a grudge against the reeve."]
	};
	const item = (id, name, damage, ranged = false) => ({ id, type: "weapon", name, system: { damage, ranged } });

	/** A Militia brought into the world as the stat block was read before. */
	function oldMilitia() {
		const flag = { myth: "6-01", from: militia.name };
		return {
			type: "npc",
			system: { notes: "<p>a grudge against the reeve.</p>" },
			items: [item("s1", "Spear", "d8"), item("b1", "Shortbow", "d6"), item("c1", "Ordin has a crossbow", "2d8")],
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === CAST_FLAG ? flag : null),
			updateEmbeddedDocuments: vi.fn(async () => []),
			deleteEmbeddedDocuments: vi.fn(async () => []),
			update: vi.fn(async () => {})
		};
	}

	afterEach(() => {
		artIndex = null;
	});

	it("marks the Cast's bows ranged, takes the leader's weapon away and keeps the leader's line in the notes", async () => {
		installWorld();
		artIndex = { seers: [], knights: [], myths: [{ roll: "6-01", name: "The Fog", cast: [militia] }] };
		const actor = oldMilitia();
		game.actors = [actor];
		await expect(mendCastLeadersAndBows()).resolves.toBe(true);
		expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "b1", "system.ranged": true }]);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["c1"]);
		expect(actor.update).toHaveBeenCalledWith({ "system.notes": "<p>Ordin has a crossbow (2d8) and a grudge against the reeve.</p>" });
	});

	it("is done in a world without the book's text", async () => {
		installWorld();
		const actor = oldMilitia();
		game.actors = [actor];
		await expect(mendCastLeadersAndBows()).resolves.toBe(true);
		expect(actor.update).not.toHaveBeenCalled();
	});
});

describe("lendBorrowedAttacks", () => {
	const line = "Beak (2d8). The Heron at Dusk has none in the book.";
	const dusk = { name: "The Heron at Dusk", stats: { vig: 15, cla: 16, spi: 5, guard: 7 }, lines: ["A2 (grey feathers)", line], borrowed: [line] };

	/** One of a Cast brought into the world, with the weapons given. */
	function made(entry, items = []) {
		const flag = { myth: "1-03", from: entry.name };
		return {
			type: "npc",
			system: { notes: "" },
			items,
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === CAST_FLAG ? flag : null),
			createEmbeddedDocuments: vi.fn(async () => []),
			update: vi.fn(async () => {})
		};
	}

	afterEach(() => {
		artIndex = null;
	});

	it("arms whoever was made before their attack was lent, and leaves those armed already", async () => {
		installWorld();
		const dawn = { name: "The Heron at Dawn", stats: dusk.stats, lines: ["A2 (grey feathers)", "Beak (2d8)"] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "1-03", name: "The Heron", cast: [dawn, dusk] }] };
		const [unarmed, armed, printed] = [made(dusk), made(dusk, [{ type: "weapon", name: "Talons" }]), made(dawn)];
		game.actors = [unarmed, armed, printed];
		await expect(lendBorrowedAttacks()).resolves.toBe(true);
		expect(unarmed.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [expect.objectContaining({ type: "weapon", name: "Beak" })]);
		expect(unarmed.update).toHaveBeenCalledWith({ "system.notes": "<p>The Heron at Dusk has none in the book.</p>" });
		expect(armed.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(printed.createEmbeddedDocuments).not.toHaveBeenCalled();
	});
});

describe("markToolkitCast", () => {
	afterEach(() => {
		artIndex = null;
		vi.mocked(updateActors).mockClear();
	});

	it("gives a Cast member made without them the scale the book prints, and leaves their notes alone", async () => {
		installWorld();
		const riders = { name: "Marsh Riders, Warband", stats: { vig: 10, cla: 10, spi: 10, guard: 4 }, lines: ["Lance (d10)"] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "1-03", name: "The Heron", castNote: "All of them fear frogs.", cast: [riders, { name: "Wade", stats: riders.stats, lines: [] }] }] };
		const made = (from, scale) => ({ type: "npc", system: { scale, notes: "" }, getFlag: () => ({ myth: "1-03", from }) });
		const [unmarked, marked, other] = [made(riders.name, "individual"), made(riders.name, "warband"), made("Wade", "individual")];
		game.actors = [unmarked, marked, other];
		await expect(markToolkitCast()).resolves.toBe(true);
		expect(updateActors).toHaveBeenCalledWith([[unmarked, { "system.scale": "warband" }]]);
	});

	it("leaves alone one brought in from the compendium, whose marks the Referee has taken off", async () => {
		installWorld();
		const riders = { name: "Marsh Riders, Warband", stats: { vig: 10, cla: 10, spi: 10, guard: 4 }, lines: ["Lance (d10)"] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "1-03", name: "The Heron", cast: [riders] }] };
		const made = (compendiumSource) => ({ type: "npc", system: { scale: "individual", notes: "" }, _stats: { compendiumSource }, getFlag: () => ({ myth: "1-03", from: riders.name }) });
		const byToolkit = made(null);
		game.actors = [made(`Compendium.world.${NPC_PACK.name}.Actor.abc`), byToolkit];
		await expect(markToolkitCast()).resolves.toBe(true);
		expect(updateActors).toHaveBeenCalledWith([[byToolkit, { "system.scale": "warband" }]]);
	});

	it("writes nothing where nobody is owed a mark", async () => {
		installWorld();
		artIndex = { seers: [], knights: [], myths: [] };
		game.actors = [];
		await expect(markToolkitCast()).resolves.toBe(true);
		expect(updateActors).not.toHaveBeenCalled();
	});
});
