import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/compat.js", () => ({ deletionUpdate: (path) => ({ [path]: null }) }));
vi.mock("../../module/actions/dominion.js", () => ({ worldDomains: () => actors.filter(({ type }) => type === "domain") }));
vi.mock("../../module/actions/knights.js", () => ({ worldKnights: (keep) => actors.filter((actor) => /knight/i.test(actor.type) && keep(actor)) }));
vi.mock("../../module/actions/warbands.js", () => ({ warbandsOf: (domain) => actors.filter((actor) => actor.flags.musteredBy === domain.id) }));

/** Everybody in the world. */
let actors = [];

const { fileExistingDomains, fileWaitingDomains, registerDomainFolderHooks } = await import("../../module/actions/domain-folder.js");

const WANTS = `flags.${SYSTEM_ID}.wantsDomainFolder`;
let hooks;

const folderOf = (id, flags = {}, data = {}) => {
	const made = { type: "Actor", ...data, id, getFlag: (_scope, key) => flags[key] };
	game.folders.push(made);
	return made;
};
const create = vi.fn(async (data) => folderOf(`f${game.folders.length + 1}`, data.flags[SYSTEM_ID], data));
const put = (actor, id) => {
	actor.folder = game.folders.find((folder) => folder.id === id) ?? null;
};
const person = (id, type, { folder = null, system = {}, flags = {}, pack = null } = {}) => {
	const made = {
		id, uuid: `Actor.${id}`, type, folder, system, flags, pack,
		getFlag: (_scope, key) => flags[key],
		update: vi.fn(async (changes) => {
			if (WANTS in changes) delete flags.wantsDomainFolder;
		})
	};
	actors.push(made);
	return made;
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const domainsFolder = () => game.folders.find((folder) => folder.getFlag(SYSTEM_ID, "domainFolder"));

beforeEach(() => {
	actors = [];
	hooks = new Map();
	create.mockClear();
	globalThis.Hooks = { on: (name, fn) => hooks.set(name, fn) };
	globalThis.game = { users: { activeGM: { isSelf: true } }, folders: [], actors: { has: (id) => actors.some((actor) => actor.id === id) } };
	globalThis.foundry = { utils: { getDocumentClass: () => ({ create }) } };
	globalThis.Actor = { implementation: { updateDocuments: vi.fn(async (moves) => moves.forEach(({ _id, folder }) => put(actors.find(({ id }) => id === _id), folder))) } };
	vi.spyOn(console, "warn").mockImplementation(() => {});
	registerDomainFolderHooks();
});

afterEach(() => {
	for (const name of ["Hooks", "game", "foundry", "Actor"]) delete globalThis[name];
	vi.restoreAllMocks();
});

describe("a Domain being made", () => {
	/** What preCreateActor writes on an actor about to be made. */
	const written = (data, options = {}) => {
		const updateSource = vi.fn();
		hooks.get("preCreateActor")({ type: data.type, _source: data, updateSource }, data, options);
		return updateSource.mock.calls[0]?.[0] ?? null;
	};

	it("goes straight in the Domains folder, or waits for one to be made", () => {
		expect(written({ type: "domain" })).toEqual({ [WANTS]: true });
		folderOf("domains", { domainFolder: true });
		expect(written({ type: "domain" })).toEqual({ folder: "domains" });
	});

	it("stays in a folder somebody chose or a compendium, and nobody else is touched", () => {
		folderOf("domains", { domainFolder: true });
		expect(written({ type: "domain", folder: "lands" })).toBeNull();
		expect(written({ type: "domain" }, { pack: "world.domains" })).toBeNull();
		expect(written({ type: "npcKnight" })).toBeNull();
	});

	it("has the folder made for it once, however many are made together", async () => {
		const made = [person("skep", "domain", { flags: { wantsDomainFolder: true } }), person("mill", "domain", { flags: { wantsDomainFolder: true } })];
		for (const domain of made) hooks.get("createActor")(domain);
		await settled();
		expect(create).toHaveBeenCalledOnce();
		expect(create.mock.calls[0][0]).toMatchObject({ name: "domainFolder.name", type: "Actor" });
		for (const domain of made) {
			expect(domain.folder).toBe(domainsFolder());
			expect(domain.flags.wantsDomainFolder).toBeUndefined();
		}
	});

	it("is filed by the active GM alone, on arriving where none was on, with a Warband mustered since", async () => {
		const skep = person("skep", "domain", { flags: { wantsDomainFolder: true } });
		const levy = person("levy", "npc", { flags: { musteredBy: "skep" } });
		game.users.activeGM = { isSelf: false };
		hooks.get("createActor")(skep);
		fileWaitingDomains();
		await settled();
		expect(skep.folder).toBeNull();
		game.users.activeGM = { isSelf: true };
		fileWaitingDomains();
		await settled();
		expect([skep.folder, levy.folder]).toEqual([domainsFolder(), domainsFolder()]);
		expect(domainsFolder()).toBeDefined();
	});
});

describe("Domains from before they had a folder", () => {
	it("are moved out from among the Knights, with the Warbands beside them", async () => {
		const npcs = folderOf("npcs", { npcFolder: true });
		const company = folderOf("company", { company: true });
		const own = folderOf("own", { knight: "maud" });
		const north = folderOf("north");
		const maud = person("maud", "npcKnight", { folder: own, system: { domain: "Actor.skep" } });
		person("tal", "knight", { folder: north, system: { domain: "Actor.mill" } });
		const moved = [
			person("skep", "domain", { folder: own }),
			person("levy", "npc", { folder: own, flags: { musteredBy: "skep" } }),
			person("vacant", "domain"),
			person("loose", "domain", { folder: npcs }),
			person("shared", "domain", { folder: company }),
			person("mill", "domain", { folder: north })
		];
		const away = person("away", "npc", { folder: north, flags: { musteredBy: "skep" } });
		expect(await fileExistingDomains()).toBe(true);
		for (const actor of moved) expect([actor.id, actor.folder]).toEqual([actor.id, domainsFolder()]);
		expect([maud.folder, away.folder]).toEqual([own, north]);
	});

	it("stay where the Referee filed them away from their ruler, and in the test world", async () => {
		const lands = folderOf("lands");
		const test = folderOf("test", { testWorld: true });
		person("tal", "knight", { system: { domain: "Actor.mill" } });
		person("isolde", "knight", { folder: test, system: { domain: "Actor.keep" } });
		const mill = person("mill", "domain", { folder: lands });
		const keep = person("keep", "domain", { folder: test, flags: { testWorld: true } });
		expect(await fileExistingDomains()).toBe(true);
		expect([mill.folder, keep.folder]).toEqual([lands, test]);
		expect(create).not.toHaveBeenCalled();
	});

	it("are tried again next load where the folder couldn't be made", async () => {
		const skep = person("skep", "domain");
		create.mockRejectedValueOnce(new Error("refused"));
		expect(await fileExistingDomains()).toBe(false);
		expect(skep.folder).toBeNull();
	});
});
