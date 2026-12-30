import { afterEach, describe, expect, it, vi } from "vitest";
import { CAST_FLAG } from "../../module/rules/myth-cast.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The art index the next setup step reads. */
let artIndex = null;
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => artIndex, mendedIndex: (index) => index }));
vi.mock("../../module/actions/actor-updates.js", () => ({ updateActors: vi.fn(async () => {}) }));
const rereadDue = vi.fn(() => false);
vi.mock("../../module/rulebook/reread-due.js", () => ({ rereadDue: () => rereadDue() }));

const { updateActors } = await import("../../module/actions/actor-updates.js");
const { NPC_PACK, fillNpcPack, lendBorrowedAttacks, markThrownCast, markToolkitCast, mendCastLeadersAndBows, mendCastMisreadings, nameCastWeapons, seedNpcPack } = await import("../../module/book-art/npc-pack.js");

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

describe("filling it again as a world's Cast is mended", () => {
	/** The module as a load begins, with nothing filled yet. */
	async function freshLoad(due) {
		vi.resetModules();
		rereadDue.mockReturnValue(due);
		artIndex = index;
		const world = installWorld({ hasNpcPack: true });
		game.actors = [];
		return { world, pack: await import("../../module/book-art/npc-pack.js") };
	}

	afterEach(() => {
		artIndex = null;
		rereadDue.mockReturnValue(false);
	});

	it("fills it once a load, however many steps run", async () => {
		const { world, pack } = await freshLoad(false);
		await pack.nameCastWeapons();
		expect(world.documents).toHaveLength(3);
		await pack.mendCastMisreadings();
		await pack.fillOwedNpcPack();
		expect(world.documents).toHaveLength(3);
	});

	it("leaves it to the book being read again, which fills it itself", async () => {
		const { world, pack } = await freshLoad(true);
		await pack.nameCastWeapons();
		expect(world.documents).toHaveLength(0);
		// As Import PDF does.
		await pack.fillNpcPack(index);
		await pack.fillOwedNpcPack();
		expect(world.documents).toHaveLength(3);
	});

	it("fills it after all where the book couldn't be read again", async () => {
		const { world, pack } = await freshLoad(true);
		await pack.nameCastWeapons();
		await pack.fillOwedNpcPack();
		expect(world.documents).toHaveLength(3);
	});
});

describe("markThrownCast", () => {
	it("marks the javelins of a Cast already in the world ranged, and nothing else of theirs", async () => {
		installWorld();
		const hunters = { name: "Marsh Hunters", stats: { vig: 10, cla: 10, spi: 7, guard: 3 }, lines: ["Shortbow (d6), javelins (d6), axe (d6)"] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "6-01", name: "The Fog", cast: [hunters] }] };
		const item = (id, name) => ({ id, type: "weapon", name, system: { damage: "d6", ranged: false } });
		const flag = { myth: "6-01", from: hunters.name };
		const actor = {
			type: "npc",
			system: { notes: "" },
			// The Referee took the bow's reach away since, which stays so.
			items: [item("b1", "Shortbow"), item("j1", "Javelins"), item("a1", "Axe")],
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === CAST_FLAG ? flag : null),
			updateEmbeddedDocuments: vi.fn(async () => []),
			update: vi.fn(async () => {})
		};
		game.actors = [actor];
		await expect(markThrownCast()).resolves.toBe(true);
		expect(actor.updateEmbeddedDocuments.mock.calls).toEqual([["Item", [{ _id: "j1", "system.ranged": true }]]]);
		expect(actor.update).not.toHaveBeenCalled();
		artIndex = null;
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

describe("nameCastWeapons", () => {
	it("renames a weapon named by its sentence, and takes away what's one person's, keeping both in the notes", async () => {
		installWorld();
		const band = { name: "Lanterns, led by Odrin", stats: null, lines: ["At dusk: VIG 17 and longspears (d8 long), Odrin has a sling (d6)"] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "2-04", name: "The Fog", cast: [band] }] };
		const flag = { myth: "2-04", from: band.name };
		const actor = {
			type: "npc",
			system: { notes: "<p>Mine.</p>" },
			items: [{ id: "l1", type: "weapon", name: "At dusk: VIG 17 and longspears", system: { damage: "d8" } }, { id: "s1", type: "weapon", name: "Odrin has a sling", system: { damage: "d6" } }],
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === CAST_FLAG ? flag : null),
			updateEmbeddedDocuments: vi.fn(async () => []),
			deleteEmbeddedDocuments: vi.fn(async () => []),
			update: vi.fn(async () => {})
		};
		game.actors = [actor];
		await expect(nameCastWeapons()).resolves.toBe(true);
		artIndex = null;
		expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "l1", name: "Longspears" }]);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["s1"]);
		expect(actor.update).toHaveBeenCalledTimes(1);
		expect(actor.update).toHaveBeenCalledWith({ "system.notes": "<p>Mine.</p><p>Odrin has a sling (d6)</p><p>At dusk: VIG 17 and longspears</p>" });
	});
});

describe("mendCastMisreadings", () => {
	it("marks either-or attacks, takes the leader's weapon, and gives what else is owed in one update", async () => {
		installWorld();
		const stats = { vig: 10, cla: 10, spi: 7, guard: 3 };
		const guard = { name: "Lantern Guard, led by Odrin", stats, lines: ["Hook (d8) or net (d6 blast)", "Knows all Feats.", "Odrin wields a great maul (2d8 slow)."] };
		artIndex = { seers: [], knights: [], myths: [{ roll: "2-04", name: "The Fog", cast: [guard] }] };
		const flag = { myth: "2-04", from: guard.name };
		const item = (id, name, damage) => ({ id, type: "weapon", name, system: { damage } });
		const make = (items) => ({
			type: "npc",
			system: { notes: "<p>Knows all Feats.</p>", feats: {} },
			items,
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === CAST_FLAG ? flag : null),
			createEmbeddedDocuments: vi.fn(async () => []),
			updateEmbeddedDocuments: vi.fn(async () => []),
			deleteEmbeddedDocuments: vi.fn(async () => []),
			update: vi.fn(async () => {})
		});
		const actor = make([item("h", "Hook", "d8"), item("n", "Net", "d6"), item("m", "Odrin wields a great maul", "2d8")]);
		game.actors = [actor];
		await expect(mendCastMisreadings()).resolves.toBe(true);
		artIndex = null;
		expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "h", "system.either": "Hook" }, { _id: "n", "system.either": "Hook" }]);
		expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["m"]);
		expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
		expect(actor.update).toHaveBeenCalledTimes(1);
		expect(actor.update).toHaveBeenCalledWith({
			"system.notes": "<p>Knows all Feats.</p><p>Odrin wields a great maul (2d8 slow).</p>",
			"system.feats.smite": true, "system.feats.focus": true, "system.feats.deny": true
		});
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
