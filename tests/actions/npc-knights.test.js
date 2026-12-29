import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SYSTEM = "mythic-bastionland";
let folders = [];
const createFolder = vi.fn(async (data) => {
	const folder = {
		id: `f${folders.length + 1}`,
		...data,
		getFlag: (scope, key) => data.flags?.[scope]?.[key],
		getSubfolders: () => folders.filter((other) => other.ancestors?.includes(folder))
	};
	folders.push(folder);
	return folder;
});
const createActor = vi.fn(async (data) => ({ id: "a1", ...data }));
const makeCompanions = vi.fn(async () => ({ made: ["steed actor"], steed: "Actor.steed", gone: new Set() }));
const markCompanions = vi.fn();

vi.mock("../../module/system-id.js", () => ({ SYSTEM_ID: "mythic-bastionland", SYSTEM_PATH: "systems/mythic-bastionland" }));
const warn = vi.fn();
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key, warn: (...args) => warn(...args) }));
vi.mock("../../module/actions/abilities.js", () => ({ kitWeaponNames: () => ({}) }));
/** The world's actors, as worldKnights reads them. */
let world = [];
vi.mock("../../module/actions/knights.js", () => ({
	COMPANY_KNIGHT_FLAG: "companyKnight",
	worldKnights: (keep = () => true) => world.filter((actor) => ["knight", "npcKnight"].includes(actor.type) && keep(actor))
}));
vi.mock("../../module/actions/ledger.js", () => ({ withoutLedger: () => ({ ledgerLeftOut: true }) }));
vi.mock("../../module/actions/property.js", () => ({ makeCompanions: (...args) => makeCompanions(...args), markCompanions: (...args) => markCompanions(...args) }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineJoined: () => null }));

const { KNIGHT_KIND_CHOICE, changesKind, convertImportedNpcKnights, convertNpcKnights, foldNpcKnightType, joinCompany, knightKindChoice, makeNpcKnight, npcFolder, onJoinQuery, setKnightKind, watchHeldNpcKnights } = await import("../../module/actions/npc-knights.js");
const { NPC_FOLDER_FLAG } = await import("../../module/actions/folders.js");

const index = {
	knights: [{ roll: "3-07", name: "The Silk Knight", path: "silk.webp", property: [], ability: null, passion: null }],
	seers: [{ roll: "3-07", name: "The Loom Seer" }]
};

beforeEach(() => {
	globalThis.game = { user: { isGM: true }, folders: { find: (test) => folders.find(test), get contents() {
		return folders;
	} } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.foundry = { utils: { getDocumentClass: () => ({ create: createFolder }), expandObject: (flat) => {
		const out = {};
		for (const [path, value] of Object.entries(flat)) {
			const keys = path.split(".");
			let at = out;
			for (const key of keys.slice(0, -1)) at = at[key] ??= {};
			at[keys.at(-1)] = value;
		}
		return out;
	} } };
	globalThis.Actor = { implementation: { create: createActor } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
		}
		async evaluate() {
			this.total = 9;
			return this;
		}
	};
});

afterEach(() => {
	folders = [];
	world = [];
	for (const name of ["game", "foundry", "Actor", "Roll", "ui"]) delete globalThis[name];
	vi.clearAllMocks();
});

describe("the NPCs folder", () => {
	it("is made once, and found again by its flag however it's renamed", async () => {
		const made = await npcFolder();
		expect(createFolder).toHaveBeenCalledWith({ name: "npcFolder.name", type: "Actor", flags: { [SYSTEM]: { [NPC_FOLDER_FLAG]: true } } });
		made.name = "Rivals";
		expect(await npcFolder()).toBe(made);
		expect(createFolder).toHaveBeenCalledTimes(1);
	});
});

describe("an NPC Knight", () => {
	it("is one of the book's Knights, rolled as a Ruler and kept with their steed in the NPCs folder", async () => {
		const knight = await makeNpcKnight("3-07", index);
		const data = createActor.mock.calls[0][0];
		expect(data.type).toBe("npcKnight");
		expect(data.folder).toBe("f1");
		expect(data.name).toBeTruthy();
		expect(data.system.knightType).toBe("Silk");
		expect(data.system.seer).toBe("The Loom Seer");
		expect(data.system.steed).toBe("Actor.steed");
		expect(data.img).toBe("silk.webp");
		// No players own them, so they never join the Company.
		expect(data).not.toHaveProperty("ownership");
		expect(makeCompanions.mock.calls[0][1]).toEqual({ folder: "f1" });
		expect(markCompanions).toHaveBeenCalledWith(["steed actor"], knight);
	});

	it("has a Ruler's Glory, or more where the part they're made for asks it, never less (p6)", async () => {
		await makeNpcKnight("3-07", index);
		await makeNpcKnight("3-07", index, { glory: 9 });
		await makeNpcKnight("3-07", index, { glory: 2 });
		const glory = (call) => createActor.mock.calls[call][0].system.glory;
		expect([glory(0), glory(1), glory(2)]).toEqual([6, 9, 6]);
	});

	it("is the Referee's to make", async () => {
		game.user.isGM = false;
		expect(await makeNpcKnight("3-07", index)).toBeNull();
		expect(createActor).not.toHaveBeenCalled();
	});
});

/**
 * A Knight in the world, written through update.
 * @param {object} details
 * @returns {object}
 */
function worldKnight({ id = "k1", name = "Sir Brand", type = "knight", folder = null, isSquire = false, hasPlayerOwner = false, flags = {}, ownership = {} } = {}) {
	const actor = {
		id,
		uuid: `Actor.${id}`,
		name,
		type,
		ownership,
		folder: folder && { id: folder },
		hasPlayerOwner,
		system: { isSquire, knightType: "Silk", toObject: () => ({ isSquire, knightType: "Silk" }) },
		getFlag: (scope, key) => flags[key],
		update: vi.fn(async () => actor)
	};
	return actor;
}

describe("changing a Knight's kind", () => {
	it("makes them an NPC Knight with all they have, the old solo mark gone, unlogged", async () => {
		const actor = worldKnight({ flags: { companyKnight: false } });
		expect(await setKnightKind(actor, true)).toBe(true);
		const [changes, options] = actor.update.mock.calls[0];
		expect(changes.type).toBe("npcKnight");
		// A fresh stamp, so the replaced data always differs and Foundry 14 sends the new type to every client.
		expect(changes["==system"]).toEqual({ isSquire: false, knightType: "Silk", kindChanged: expect.any(Number) });
		expect(changes["==system"].kindChanged).toBeGreaterThan(0);
		expect(changes).toHaveProperty(["flags.mythic-bastionland.-=companyKnight"], null);
		expect(options).toEqual({ ledgerLeftOut: true });
	});

	it("brings an NPC Knight into the Company as a Knight, even one already given to a player", async () => {
		const actor = worldKnight({ type: "npcKnight" });
		expect(await setKnightKind(actor, false)).toBe(true);
		expect(actor.update.mock.calls[0][0].type).toBe("knight");
		const given = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		expect(await setKnightKind(given, false)).toBe(true);
	});

	// Every player may look at a Knight of the Company's; an NPC Knight is the Referee's alone (knights-seen.js).
	it("hides them from the table as an NPC Knight, with their steed, and shows them again in the Company", async () => {
		const steed = { id: "h1", uuid: "Actor.h1", documentName: "Actor", ownership: { default: 2 }, system: {} };
		globalThis.fromUuidSync = (uuid) => (uuid === "Actor.h1" ? steed : null);
		game.actors = [steed];
		Actor.implementation.updateDocuments = vi.fn(async () => []);
		const actor = worldKnight({ ownership: { default: 2 } });
		actor.system.steed = "Actor.h1";
		expect(await setKnightKind(actor, true)).toBe(true);
		expect(actor.update.mock.calls[0][0]["ownership.default"]).toBe(0);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "h1", "ownership.default": 0 }]);
		steed.ownership.default = 0;
		const rival = worldKnight({ type: "npcKnight", ownership: { default: 0 } });
		rival.system.steed = "Actor.h1";
		expect(await setKnightKind(rival, false)).toBe(true);
		expect(rival.update.mock.calls[0][0]["ownership.default"]).toBe(2);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "h1", "ownership.default": 2 }]);
		delete globalThis.fromUuidSync;
	});

	it("leaves a Squire, a player's Knight and one already of that kind alone, and is the Referee's to do", async () => {
		const squire = worldKnight({ isSquire: true });
		const owned = worldKnight({ hasPlayerOwner: true });
		const already = worldKnight({ type: "npcKnight" });
		expect(await setKnightKind(squire, true)).toBe(false);
		expect(await setKnightKind(owned, true)).toBe(false);
		expect(await setKnightKind(already, true)).toBe(false);
		// The sheet's NPC Knight button shows by the same test, so a player never sees it.
		expect(changesKind(worldKnight())).toBe(true);
		game.user.isGM = false;
		expect(changesKind(worldKnight())).toBe(false);
		expect(await setKnightKind(worldKnight(), true)).toBe(false);
		for (const actor of [squire, owned, already]) expect(actor.update).not.toHaveBeenCalled();
	});
});

describe("a Knight a Squire serves", () => {
	afterEach(() => {
		delete globalThis.fromUuidSync;
	});

	// The book bars no NPC Knight from having a Squire: p7 only lets a small Company give its Knights one.
	it("is made an NPC Knight, keeping the Squire", async () => {
		const squire = { documentName: "Actor", system: { isSquire: true } };
		globalThis.fromUuidSync = (uuid) => (uuid === "Actor.sq" ? squire : null);
		const actor = worldKnight();
		actor.system.squire = "Actor.sq";
		actor.system.toObject = () => ({ isSquire: false, knightType: "Silk", squire: "Actor.sq" });
		expect(await setKnightKind(actor, true)).toBe(true);
		const [update] = actor.update.mock.calls[0];
		expect(update.type).toBe("npcKnight");
		const system = Object.entries(update).find(([key]) => key.endsWith("system"))?.[1];
		expect(system.squire).toBe("Actor.sq");
	});
});

describe("a player taking up their NPC Knight", () => {
	const player = { id: "u1", isGM: false };

	it("asks the active Referee to make them one of the Company", async () => {
		const actor = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		const query = vi.fn(async () => true);
		game.user.isGM = false;
		game.users = { activeGM: { query } };
		expect(await joinCompany(actor)).toBe(true);
		expect(query).toHaveBeenCalledWith("mythic-bastionland.npcKnightJoins", { actorId: "k1" }, { timeout: 10000 });
		expect(actor.update).not.toHaveBeenCalled();
	});

	it("isn't taken up with no Referee to ask, or when the Referee refuses", async () => {
		const actor = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		game.user.isGM = false;
		game.users = { activeGM: null };
		expect(await joinCompany(actor)).toBe(false);
		game.users = { activeGM: { query: vi.fn(async () => false) } };
		expect(await joinCompany(actor)).toBe(false);
		expect(warn.mock.calls.map(([key]) => key)).toEqual(["npcKnight.joinNeedsReferee", "npcKnight.joinRefused"]);
	});

	it("is answered by the Referee only for an NPC Knight the asker owns", async () => {
		const owned = worldKnight({ id: "k1", type: "npcKnight", hasPlayerOwner: true });
		owned.testUserPermission = (user) => user === player;
		const other = worldKnight({ id: "k2", type: "npcKnight" });
		other.testUserPermission = () => false;
		game.actors = { get: (id) => [owned, other].find((actor) => actor.id === id) };
		expect(await onJoinQuery({ actorId: "k2" }, { user: player })).toBe(false);
		expect(await onJoinQuery({ actorId: "k1" }, { user: player })).toBe(true);
		expect(owned.update.mock.calls[0][0].type).toBe("knight");
		expect(other.update).not.toHaveBeenCalled();
	});
});

describe("an NPC Knight given to a player", () => {
	let onUpdate;

	beforeEach(() => {
		onUpdate = null;
		globalThis.Hooks = { on: (name, fn) => {
			if (name === "updateActor") onUpdate = fn;
		} };
		game.users = { activeGM: { isSelf: true } };
	});

	afterEach(() => {
		delete globalThis.Hooks;
	});

	it("joins the Company as a Knight, and the Referee is told", async () => {
		watchHeldNpcKnights();
		const actor = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		onUpdate(actor, { ownership: { u1: 3 } });
		await vi.waitFor(() => expect(ui.notifications.info).toHaveBeenCalledWith("npcKnight.joinedWhenHeld"));
		expect(actor.update.mock.calls[0][0].type).toBe("knight");
	});

	it("is brought only once while the change is on its way", async () => {
		watchHeldNpcKnights();
		const actor = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		onUpdate(actor, { ownership: { u1: 3 } });
		onUpdate(actor, { ownership: { u2: 3 } });
		await vi.waitFor(() => expect(ui.notifications.info).toHaveBeenCalledOnce());
		expect(actor.update).toHaveBeenCalledOnce();
	});

	it("joins when the world loads, if a player already holds them", async () => {
		const held = worldKnight({ id: "a", type: "npcKnight", hasPlayerOwner: true });
		const kept = worldKnight({ id: "b", type: "npcKnight" });
		const company = worldKnight({ id: "c", hasPlayerOwner: true });
		world = [held, kept, company];
		watchHeldNpcKnights();
		await vi.waitFor(() => expect(held.update).toHaveBeenCalledOnce());
		for (const actor of [kept, company]) expect(actor.update).not.toHaveBeenCalled();
	});

	it("stays as they are unless ownership changed, a player holds them, and this is the active GM", () => {
		watchHeldNpcKnights();
		const held = worldKnight({ type: "npcKnight", hasPlayerOwner: true });
		const kept = worldKnight({ type: "npcKnight" });
		const onToken = Object.assign(worldKnight({ type: "npcKnight", hasPlayerOwner: true }), { isToken: true });
		onUpdate(held, { name: "Sir Renamed" });
		onUpdate(kept, { ownership: { u1: 1 } });
		onUpdate(onToken, { ownership: { u1: 3 } });
		game.users.activeGM = { isSelf: false };
		onUpdate(held, { ownership: { u1: 3 } });
		for (const actor of [held, kept, onToken]) expect(actor.update).not.toHaveBeenCalled();
	});
});

describe("the Referee's Knights from before NPC Knights", () => {
	it("become NPC Knights: those in the NPCs folder or a folder in it, and those a solo Referee marked as their own", async () => {
		const npcs = await npcFolder();
		folders.push({ id: "inner", type: "Actor", ancestors: [npcs], getFlag: () => undefined });
		const inFolder = worldKnight({ id: "a", folder: npcs.id });
		const inInner = worldKnight({ id: "b", folder: "inner" });
		const marked = worldKnight({ id: "c", flags: { companyKnight: false } });
		const company = worldKnight({ id: "d" });
		const squire = worldKnight({ id: "e", folder: npcs.id, isSquire: true });
		const held = worldKnight({ id: "f", folder: npcs.id, hasPlayerOwner: true });
		world = [inFolder, inInner, marked, company, squire, held];
		await convertNpcKnights();
		for (const actor of [inFolder, inInner, marked]) expect(actor.update.mock.calls[0][0].type).toBe("npcKnight");
		for (const actor of [company, squire, held]) expect(actor.update).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenCalledTimes(1);
	});

	it("are made NPC Knights as they're brought in, when marked as the Referee's own and brought in here", async () => {
		const hooks = [];
		globalThis.Hooks = { on: (name, fn) => hooks.push([name, fn]) };
		game.user.id = "me";
		convertImportedNpcKnights();
		const [[name, onCreate]] = hooks;
		expect(name).toBe("createActor");
		const marked = worldKnight({ flags: { companyKnight: false } });
		const byAnother = worldKnight({ flags: { companyKnight: false } });
		const plain = worldKnight();
		const squire = worldKnight({ isSquire: true, flags: { companyKnight: false } });
		onCreate(marked, {}, "me");
		onCreate(byAnother, {}, "them");
		onCreate(plain, {}, "me");
		onCreate(squire, {}, "me");
		await vi.waitFor(() => expect(marked.update).toHaveBeenCalledOnce());
		expect(marked.update.mock.calls[0][0].type).toBe("npcKnight");
		for (const actor of [byAnother, plain, squire]) expect(actor.update).not.toHaveBeenCalled();
		delete globalThis.Hooks;
	});

	it("needs no NPCs folder, and makes none", async () => {
		world = [worldKnight()];
		await convertNpcKnights();
		expect(createFolder).not.toHaveBeenCalled();
		expect(world[0].update).not.toHaveBeenCalled();
		expect(ui.notifications.info).not.toHaveBeenCalled();
	});
});

describe("Create Actor's NPC Knight choice", () => {
	/**
	 * A Create Actor window, as far as foldNpcKnightType reads it: the type
	 * select and its options, the name box, and the list it adds.
	 * @param {string[]} types
	 * @param {string} [chosen]
	 */
	const createWindow = (types, chosen = types[0]) => {
		const options = types.map((value) => ({ value, selected: value === chosen }));
		const listeners = { select: [], choice: [] };
		const select = {
			options,
			querySelector: (selector) => options.find((option) => selector === `option[value="${option.value}"]`) ?? null,
			closest: () => group,
			addEventListener: (_type, fn) => listeners.select.push(fn)
		};
		for (const option of options) option.remove = () => options.splice(options.indexOf(option), 1);
		let choice = null;
		const group = {
			insertAdjacentHTML: (where, html) => {
				choice = { where, html, style: {}, addEventListener: (_type, fn) => listeners.choice.push(fn) };
			}
		};
		const nameInput = { placeholder: "" };
		const element = {
			querySelector: (selector) => ({ 'select[name="type"]': select, "[data-knight-kind]": choice, 'input[name="name"]': nameInput })[selector] ?? null
		};
		/** Choose a type in the select, as a click does. */
		const pick = (value) => {
			for (const option of options) option.selected = option.value === value;
			for (const fn of listeners.select) fn();
		};
		/** Choose who plays the Knight. */
		const runBy = (value) => {
			for (const fn of listeners.choice) fn({ target: { name: KNIGHT_KIND_CHOICE, value } });
		};
		const dialog = { setPosition: vi.fn() };
		return { options, element, dialog, nameInput, pick, runBy, choice: () => choice };
	};

	beforeEach(() => {
		globalThis.Actor.implementation.defaultName = ({ type }) => `New ${type}`;
	});

	it("leaves NPC Knight out of the types, and asks who plays a Knight", () => {
		const made = createWindow(["domain", "knight", "npc", "npcKnight"], "knight");
		foldNpcKnightType(made.dialog, made.element);
		expect(made.options.map((option) => option.value)).toEqual(["domain", "knight", "npc"]);
		expect(made.choice().where).toBe("afterend");
		expect(made.choice().html).toContain('value="knight" checked');
		expect(made.choice().style.display).toBe("");
	});

	it("makes the Knight an NPC Knight from the start when the Referee is picked, and back again", () => {
		const made = createWindow(["knight", "npc", "npcKnight"]);
		foldNpcKnightType(made.dialog, made.element);
		made.runBy("npcKnight");
		expect(made.options[0].value).toBe("npcKnight");
		expect(made.nameInput.placeholder).toBe("New npcKnight");
		made.runBy("knight");
		expect(made.options[0].value).toBe("knight");
		expect(made.nameInput.placeholder).toBe("New knight");
	});

	it("shows the choice only while Knight is the type", () => {
		const made = createWindow(["knight", "npc", "npcKnight"]);
		foldNpcKnightType(made.dialog, made.element);
		made.pick("npc");
		expect(made.choice().style.display).toBe("none");
		made.pick("knight");
		expect(made.choice().style.display).toBe("");
		expect(made.dialog.setPosition).toHaveBeenLastCalledWith({ height: "auto" });
	});

	it("starts on the Referee when the window was opened for an NPC Knight", () => {
		const made = createWindow(["knight", "npc", "npcKnight"], "npcKnight");
		foldNpcKnightType(made.dialog, made.element);
		expect(made.options.map((option) => option.value)).toEqual(["npcKnight", "npc"]);
		expect(made.options[0].selected).toBe(true);
		expect(made.choice().html).toContain('value="npcKnight" checked');
	});

	it("leaves a player's window, and every other window, alone", () => {
		const player = createWindow(["knight"]);
		foldNpcKnightType(player.dialog, player.element);
		expect(player.choice()).toBeNull();
		expect(() => foldNpcKnightType(null, { querySelector: () => null })).not.toThrow();
		expect(() => foldNpcKnightType(null, null)).not.toThrow();
	});

	it("draws the choice as the system's other pick lists", () => {
		const html = knightKindChoice(false);
		expect(html).toContain('class="bastionland-choice-list bastionland-choice-list--full"');
		expect(html).toContain(`name="${KNIGHT_KIND_CHOICE}"`);
		expect(html).toContain("npcKnight.kindChoice.legend");
		expect(html).toContain("npcKnight.kindChoice.refereeDetail");
	});
});
