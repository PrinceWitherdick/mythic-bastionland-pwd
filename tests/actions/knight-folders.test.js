import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/compat.js", () => ({ deletionEntry: (path) => [path, null] }));
vi.mock("../../module/actions/knights.js", () => ({ worldKnights: (keep) => world.filter(keep) }));
vi.mock("../../module/actions/npc-knights.js", () => ({ npcFolder: async () => npcs }));

/** The world's Knights, and its NPCs folder, null where it can't be made. */
let world = [];
let npcs = null;

const { WORLD_CREATE_CLASS, fileLooseNpcKnights, knightNeedsNoFolder, registerKnightCreateDialog, registerKnightFolderHooks } = await import("../../module/actions/knight-folders.js");

/** The hooks registered, by name, and whether the Company's folder can be made. */
let hooks;
let companyRefused;

/** Folders as Foundry makes them, flagged as asked. */
const create = vi.fn(async (data) => {
	if (data.flags[SYSTEM_ID].company && companyRefused) throw new Error("refused");
	const folder = { ...data, id: `f${game.folders.length + 1}`, getFlag: (scope, key) => data.flags[scope]?.[key] };
	game.folders.push(folder);
	return folder;
});

/** A Knight just made at the top of the directory, waiting for a folder. */
const newKnight = () => ({ id: "k1", name: "Sir Tal", type: "knight", system: {}, getFlag: (_scope, key) => key === "wantsFolder", update: vi.fn() });

beforeEach(() => {
	hooks = new Map();
	companyRefused = false;
	create.mockClear();
	globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn) };
	globalThis.game = { users: { activeGM: { isSelf: true } }, folders: [], actors: { has: () => true } };
	globalThis.foundry = { utils: { getDocumentClass: () => ({ create }) } };
	vi.spyOn(console, "warn").mockImplementation(() => {});
	registerKnightFolderHooks();
});

afterEach(() => {
	delete globalThis.Hooks;
	delete globalThis.game;
	delete globalThis.foundry;
	vi.restoreAllMocks();
});

describe("a Knight's own folder", () => {
	it("goes inside the Company's folder", async () => {
		const knight = newKnight();
		hooks.get("createActor")(knight);
		await vi.waitFor(() => expect(knight.update).toHaveBeenCalled());
		const [company, own] = game.folders;
		expect(own).toMatchObject({ name: "Sir Tal", folder: company.id });
		expect(knight.update.mock.calls[0][0].folder).toBe(own.id);
	});

	it("isn't made at the top when the Company's folder can't be, so the Knight is left to file later", async () => {
		companyRefused = true;
		const knight = newKnight();
		hooks.get("createActor")(knight);
		await vi.waitFor(() => expect(create).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(create).toHaveBeenCalledTimes(1);
		expect(game.folders).toEqual([]);
		expect(knight.update).not.toHaveBeenCalled();
	});
});

describe("an NPC Knight's own folder", () => {
	/** @type {object[]} Everybody in the world. */
	let actors;
	const flagsOf = (flags) => (_scope, key) => flags[key];
	/** A folder that can be moved and renamed. */
	const folderOf = (id, flags, folder = null) => {
		const made = { id, type: "Actor", name: id, folder, getFlag: flagsOf(flags), update: vi.fn(async (changes) => Object.assign(made, changes)) };
		game.folders.push(made);
		return made;
	};
	const put = (actor, id) => {
		actor.folder = game.folders.find((folder) => folder.id === id) ?? null;
	};
	const person = (id, type, system = {}, folder = npcs) => {
		const made = { id, name: id, uuid: `Actor.${id}`, documentName: "Actor", type, system, folder, getFlag: () => undefined, update: vi.fn(async (changes) => put(made, changes.folder)) };
		actors.push(made);
		return made;
	};
	const folderIn = (id) => actors.find((actor) => actor.id === id).folder;
	/** Every write asked for so far has landed. */
	const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

	beforeEach(() => {
		actors = [];
		npcs = folderOf("npcs", { npcFolder: true });
		globalThis.fromUuidSync = (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null;
		globalThis.Actor = { implementation: { updateDocuments: async (moves) => moves.forEach(({ _id, folder }) => put(actors.find(({ id }) => id === _id), folder)) } };
	});

	afterEach(() => {
		world = [];
		npcs = null;
		delete globalThis.Actor;
		delete globalThis.fromUuidSync;
	});

	it("is made in the NPCs folder, and holds their steed but not the Domain they rule", async () => {
		const maud = person("maud", "npcKnight", { steed: "Actor.horse", domain: "Actor.skep" });
		person("horse", "npc");
		person("skep", "domain");
		hooks.get("createActor")(maud);
		await settled();
		const own = maud.folder;
		expect(create).toHaveBeenCalledOnce();
		expect(create.mock.calls[0][0]).toMatchObject({ name: "maud", folder: "npcs", flags: { [SYSTEM_ID]: { knight: "maud" } } });
		expect(own.id).not.toBe("npcs");
		expect([folderIn("horse"), folderIn("skep")]).toEqual([own, npcs]);
	});

	it("is made for one at the top of the directory, but not for one in a folder the Referee chose, or in a compendium", async () => {
		const villains = folderOf("villains", {});
		const top = person("top", "npcKnight", {}, null);
		const chosen = person("chosen", "npcKnight", {}, villains);
		const packed = Object.assign(person("packed", "npcKnight", {}, null), { pack: "world.knights" });
		for (const knight of [top, chosen, packed]) hooks.get("createActor")(knight);
		await settled();
		expect(top.folder.getFlag(SYSTEM_ID, "knight")).toBe("top");
		expect(chosen.folder).toBe(villains);
		expect(packed.folder).toBeNull();
		expect(create).toHaveBeenCalledOnce();
	});

	it("isn't made where the NPCs folder can't be", async () => {
		npcs = null;
		const maud = person("maud", "npcKnight", {}, null);
		hooks.get("createActor")(maud);
		await settled();
		expect(create).not.toHaveBeenCalled();
		expect(maud.update).not.toHaveBeenCalled();
	});

	it("follows their name", async () => {
		const own = folderOf("own", { knight: "maud" }, npcs);
		const maud = person("maud", "npcKnight", {}, own);
		maud.name = "Maud the Bold";
		hooks.get("updateActor")(maud, { name: maud.name });
		await settled();
		expect(own.name).toBe("Maud the Bold");
	});

	it("moves nobody when a Domain is gained, neither it nor a Squire the Referee filed elsewhere", async () => {
		const own = folderOf("own", { knight: "maud" }, npcs);
		const squires = folderOf("squires", {});
		const domains = folderOf("domains", { domainFolder: true });
		const maud = person("maud", "npcKnight", { squire: "Actor.ned", domain: "Actor.skep" }, own);
		person("ned", "knight", { isSquire: true }, squires);
		person("skep", "domain", {}, domains);
		hooks.get("updateActor")(maud, { system: { domain: "Actor.skep" } });
		await settled();
		expect([folderIn("ned"), folderIn("skep")]).toEqual([squires, domains]);
	});

	it("isn't needed for a Squire taken on to join them where the Referee keeps them, and nothing else moves one", async () => {
		const villains = folderOf("villains", {});
		const squires = folderOf("squires", {});
		const maud = person("maud", "npcKnight", { squire: "Actor.ned", steed: "Actor.horse", domain: "Actor.skep" }, villains);
		person("ned", "knight", { isSquire: true, steed: "Actor.pony" }, squires);
		person("pony", "npc", {}, squires);
		person("horse", "npc", {}, null);
		person("skep", "domain", {}, null);
		hooks.get("updateActor")(maud, { system: { domain: "Actor.skep" } });
		hooks.get("updateActor")(maud, { system: { steed: "Actor.horse" } });
		await settled();
		expect([folderIn("ned"), folderIn("pony")]).toEqual([squires, squires]);
		hooks.get("updateActor")(maud, { system: { squire: "Actor.ned" } });
		await settled();
		expect([folderIn("ned"), folderIn("pony")]).toEqual([villains, villains]);
	});

	it("is the one they had in the Company, moved across, and moved back if they rejoin it", async () => {
		const company = folderOf("company", { company: true });
		const own = folderOf("own", { knight: "tal" }, company);
		const tal = person("tal", "npcKnight", { steed: "Actor.horse", squire: "Actor.ned" }, own);
		person("horse", "npc", {}, own);
		person("ned", "knight", { isSquire: true, steed: "Actor.pony" }, own);
		person("pony", "npc", {}, own);
		hooks.get("updateActor")(tal, { type: "npcKnight" });
		await settled();
		expect(own.update).toHaveBeenLastCalledWith({ folder: "npcs" });
		for (const id of ["tal", "horse", "ned", "pony"]) expect(folderIn(id)).toBe(own);
		tal.type = "knight";
		own.folder = npcs;
		hooks.get("updateActor")(tal, { type: "knight" });
		await settled();
		expect(own.update).toHaveBeenLastCalledWith({ folder: "company" });
		expect(create).not.toHaveBeenCalled();
	});

	it("is given once to those from before, loose in the NPCs folder, and to nobody the Referee moved", async () => {
		const villains = folderOf("villains", {});
		const maud = person("maud", "npcKnight", { steed: "Actor.horse", domain: "Actor.skep" });
		const warin = person("warin", "npcKnight");
		const rival = person("rival", "npcKnight", {}, villains);
		const seer = person("seer", "npc");
		person("horse", "npc");
		person("skep", "domain");
		world = [maud, warin, rival];
		expect(await fileLooseNpcKnights()).toBe(true);
		expect(create).toHaveBeenCalledTimes(2);
		expect(maud.folder.getFlag(SYSTEM_ID, "knight")).toBe("maud");
		expect([folderIn("horse"), folderIn("skep")]).toEqual([maud.folder, npcs]);
		expect(warin.folder.getFlag(SYSTEM_ID, "knight")).toBe("warin");
		expect([rival.folder, seer.folder]).toEqual([villains, npcs]);
	});

	it("is tried again next load for one who couldn't be filed", async () => {
		world = [person("maud", "npcKnight")];
		create.mockRejectedValueOnce(new Error("refused"));
		expect(await fileLooseNpcKnights()).toBe(false);
	});
});

describe("Create Actor, for a Knight", () => {
	/**
	 * A Create Actor window as far as knightNeedsNoFolder reads it: the type and
	 * folder lists, the folder's row, and the form that hears a change.
	 * @param {object} [made]
	 * @param {string} [made.type] The type it opens on.
	 * @param {string} [made.folder] The folder it opens on.
	 * @param {boolean} [made.world] Whether it's the world's own, not a compendium's.
	 * @param {boolean} [made.folders] Whether the world has any folder to offer.
	 */
	const createWindow = ({ type = "knight", folder = "", world = true, folders = true } = {}) => {
		const listeners = [];
		const form = { addEventListener: (_name, fn) => listeners.push(fn) };
		const row = { style: { display: "" } };
		const typeSelect = { value: type, form };
		const folderSelect = { value: folder, closest: () => row };
		const element = {
			classList: { contains: (name) => world && name === WORLD_CREATE_CLASS },
			querySelector: (selector) => ({ 'select[name="type"]': typeSelect, 'select[name="folder"]': folders ? folderSelect : null })[selector] ?? null
		};
		const dialog = { setPosition: vi.fn() };
		/** Choose a type, or who plays the Knight, as a click does. */
		const pick = (value) => {
			typeSelect.value = value;
			for (const fn of listeners) fn();
		};
		return { element, dialog, row, folderSelect, pick, listeners };
	};
	/** Once every hook on the window has run. */
	const drawn = () => new Promise((resolve) => queueMicrotask(resolve));

	it("offers no folder, and drops the one the window opened on, so the Knight gets their own in the Company", async () => {
		const made = createWindow({ folder: "company" });
		knightNeedsNoFolder(made.dialog, made.element);
		await drawn();
		expect(made.row.style.display).toBe("none");
		expect(made.folderSelect.value).toBe("");
		expect(made.dialog.setPosition).toHaveBeenCalledWith({ height: "auto" });
	});

	it("gives the folder back, with what it held, for an NPC Knight or another type", async () => {
		const made = createWindow({ folder: "villains" });
		knightNeedsNoFolder(made.dialog, made.element);
		await drawn();
		made.pick("npcKnight");
		expect(made.row.style.display).toBe("");
		expect(made.folderSelect.value).toBe("villains");
		made.folderSelect.value = "court";
		made.pick("knight");
		expect(made.row.style.display).toBe("none");
		expect(made.folderSelect.value).toBe("");
		made.pick("npc");
		expect(made.folderSelect.value).toBe("court");
	});

	it("goes by the type as the window's other hooks leave it", async () => {
		// Opened on a Knight the Referee plays: the list under Knight makes the type NPC Knight after this hook.
		const made = createWindow({ type: "knight", folder: "villains" });
		knightNeedsNoFolder(made.dialog, made.element);
		made.pick("npcKnight");
		await drawn();
		expect(made.row.style.display).toBe("");
		expect(made.folderSelect.value).toBe("villains");
	});

	it("leaves a compendium's window alone, and one with no folders to offer", async () => {
		const packed = createWindow({ world: false, folder: "f1" });
		knightNeedsNoFolder(packed.dialog, packed.element);
		const bare = createWindow({ folders: false });
		knightNeedsNoFolder(bare.dialog, bare.element);
		await drawn();
		expect(packed.row.style.display).toBe("");
		expect(packed.folderSelect.value).toBe("f1");
		expect(packed.listeners).toHaveLength(0);
		expect(bare.listeners).toHaveLength(0);
	});

	it("marks only the world's own Create Actor, and keeps the classes it was given", () => {
		const createDialog = vi.fn();
		globalThis.Actor = { createDialog };
		try {
			registerKnightCreateDialog();
			expect(hooks.get("renderDialogV2")).toBe(knightNeedsNoFolder);
			Actor.createDialog({ name: "A" }, {}, { classes: ["bastionland-dialog"] });
			expect(createDialog).toHaveBeenLastCalledWith({ name: "A" }, {}, { classes: ["bastionland-dialog", WORLD_CREATE_CLASS] });
			Actor.createDialog({}, undefined);
			expect(createDialog).toHaveBeenLastCalledWith({}, undefined, { classes: [WORLD_CREATE_CLASS] });
			const inPack = { classes: ["bastionland-dialog"] };
			Actor.createDialog({}, { pack: "world.knights" }, inPack);
			expect(createDialog).toHaveBeenLastCalledWith({}, { pack: "world.knights" }, inPack);
		} finally {
			delete globalThis.Actor;
		}
	});
});
