import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/compat.js", () => ({ deletionEntry: (path) => [path, null] }));
vi.mock("../../module/actions/knights.js", () => ({ worldKnights: () => [] }));
vi.mock("../../module/actions/npc-knights.js", () => ({ npcFolder: vi.fn(async () => null) }));

const { WORLD_CREATE_CLASS, knightNeedsNoFolder, registerKnightCreateDialog, registerKnightFolderHooks } = await import("../../module/actions/knight-folders.js");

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

describe("a Knight made an NPC Knight", () => {
	afterEach(() => {
		delete globalThis.Actor;
		delete globalThis.fromUuidSync;
	});

	it("takes their steed, their Squire and the Squire's pony into the NPCs folder, and drops their own", async () => {
		const own = { id: "f1", type: "Actor", contents: [], children: [], delete: vi.fn(), getFlag: (_scope, key) => (key === "knight" ? "k1" : undefined) };
		game.folders = [own];
		const kept = (id, system = {}, type = "npc") => ({ id, uuid: `Actor.${id}`, documentName: "Actor", type, system, folder: own });
		const horse = kept("h1");
		const pony = kept("p1");
		const ned = kept("s1", { isSquire: true, serves: "Actor.k1", steed: "Actor.p1" }, "knight");
		const knight = { ...kept("k1", { steed: "Actor.h1", squire: "Actor.s1" }, "npcKnight"), name: "Sir Tal" };
		const actors = [knight, horse, pony, ned];
		globalThis.fromUuidSync = (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null;
		const updateDocuments = vi.fn(async () => []);
		globalThis.Actor = { implementation: { updateDocuments } };
		hooks.get("updateActor")(knight, { type: "npcKnight" });
		await vi.waitFor(() => expect(own.delete).toHaveBeenCalled());
		expect(updateDocuments.mock.calls[0][0].map(({ _id }) => _id)).toEqual(["k1", "h1", "s1", "p1"]);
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
