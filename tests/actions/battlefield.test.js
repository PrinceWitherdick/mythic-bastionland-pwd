import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BATTLEFIELD_FLAG, BATTLEFIELD_FOLDER_FLAG, PAGE } from "../../module/rules/battlefield.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** What the window was opened with, and what it answers. */
let asked;
let answer;

vi.mock("../../module/apps/ui.js", () => ({
	inputDialog: vi.fn(async (options) => {
		asked = options;
		return typeof answer === "function" ? answer(options.context) : answer;
	}),
	confirmDelete: vi.fn(async () => true),
	viewport: () => ({ width: 1920, height: 1080 }),
	wireSearchBox: vi.fn()
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data?.name ? `${key}:${data.name}` : key), warn: vi.fn() }));
vi.mock("../../module/book-art/goods-folders.js", () => ({ GOODS_PACKS: { actors: { name: "beasts" } } }));
vi.mock("../../module/book-art/npc-pack.js", () => ({ NPC_PACK: { name: "npcs" } }));
vi.mock("../../module/actions/knights.js", () => ({
	inCompany: (actor) => Boolean(actor.company),
	sidesWithCompany: (actor) => Boolean(actor.company || actor.ally)
}));
vi.mock("../../module/actions/muster.js", async (original) => ({ ...(await original()), addTrackerButton: vi.fn() }));
vi.mock("../../module/actions/myth-cast.js", () => ({ castFolder: vi.fn(async (key) => ({ id: `folder-${key}` })) }));
vi.mock("../../module/actions/belonging.js", () => ({
	livingSteedOf: ({ system }) => globalThis.game.actors.find((actor) => actor.uuid === system?.steed && !actor.system.slain) ?? null
}));

const { confirmDelete, wireSearchBox } = await import("../../module/apps/ui.js");
const { warn } = await import("../../module/chat/cards.js");
const { addTrackerButton } = await import("../../module/actions/muster.js");
const { castFolder } = await import("../../module/actions/myth-cast.js");
const { newBattlefield, plainInk, putAwayBattlefield, registerBattlefield, rememberWhence, wireFoeSearch } = await import("../../module/actions/battlefield.js");

/** An actor as far as a Battlefield looks at one. Its Token is one grid space unless told otherwise. */
function actor(id, more = {}) {
	const { size = 1, ...rest } = more;
	return {
		id,
		uuid: `Actor.${id}`,
		name: id,
		type: "npc",
		system: {},
		prototypeToken: { name: id },
		getFlag: () => undefined,
		getTokenDocument: vi.fn(async () => ({ width: size, height: size, toObject: () => ({ name: id, actorId: id, actorLink: true }) })),
		...rest
	};
}

const knight = (id, more = {}) => actor(id, { type: "knight", company: true, ...more });

/** A Scene that knows it is a Battlefield once it's made as one. */
function sceneFrom(data) {
	const scene = {
		id: "field",
		...data,
		active: false,
		isView: false,
		tokens: [],
		getFlag: (scope, key) => scene.flags?.[scope]?.[key],
		createEmbeddedDocuments: vi.fn(async (_type, tokens) => {
			// In no order of Foundry's promising: the last made comes first.
			const made = tokens.map((token, index) => ({ hidden: false, ...token, id: `tok${index}` })).reverse();
			scene.tokens.push(...made);
			return made;
		}),
		activate: vi.fn(async () => { scene.active = true; }),
		view: vi.fn(async () => {}),
		delete: vi.fn(async () => {})
	};
	return scene;
}

let scene;
let combat;
let realm;

/** Tick the whole Company, and whoever of the foes is named, with how many of each. */
const tick = (foes = {}, more = {}) => (context) => {
	const data = { name: context.name, steeds: true, go: true, ...more };
	for (const { id } of context.company) data[`who-${id}`] = true;
	for (const { name, index } of context.sections.flatMap(({ rows }) => rows)) {
		if (!(name in foes)) continue;
		data[`foe-${index}`] = true;
		data[`count-${index}`] = foes[name];
	}
	return data;
};

beforeEach(() => {
	vi.clearAllMocks();
	asked = null;
	answer = null;
	scene = null;
	combat = { createEmbeddedDocuments: vi.fn(async () => []) };
	realm = { id: "realm", name: "The Realm", active: true, getFlag: () => undefined, activate: vi.fn(async () => {}), view: vi.fn(async () => {}) };
	const actors = [];
	actors.fromCompendium = (source) => ({ ...source.data, _stats: { compendiumSource: source.uuid } });
	const folders = [];
	const scenes = { active: realm, get: (id) => (id === "realm" ? realm : null) };
	globalThis.game = { user: { id: "gm", isGM: true }, actors, folders, scenes, packs: { get: () => null }, combats: [] };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.CONFIG = {
		Scene: { documentClass: { create: vi.fn(async (data) => (scene = sceneFrom(data))) } },
		Combat: { documentClass: { create: vi.fn(async () => combat) } }
	};
	globalThis.foundry = {
		utils: {
			getDocumentClass: () => ({
				create: vi.fn(async (data) => {
					const made = { id: "bf-folder", ...data, getFlag: (scope, key) => data.flags?.[scope]?.[key] };
					folders.push(made);
					return made;
				})
			}),
			getProperty: (object, path) => path.split(".").reduce((node, part) => node?.[part], object),
			setProperty: (object, path, value) => {
				const parts = path.split(".");
				const last = parts.pop();
				parts.reduce((node, part) => (node[part] ??= {}), object)[last] = value;
			}
		}
	};
	globalThis.Actor = { implementation: { create: vi.fn(async (data) => { const made = actor(data.name, data); game.actors.push(made); return made; }) } };
});

afterEach(() => {
	for (const key of ["game", "ui", "CONFIG", "foundry", "Actor", "Hooks"]) delete globalThis[key];
});

describe("the window that asks who fights", () => {
	it("lists the Company ticked, Squires under their Knight, and everybody else of the world to be fought", async () => {
		const alys = knight("Alys");
		const wat = knight("Wat", { system: { isSquire: true, serves: "Actor.Alys" } });
		const charger = actor("Charger");
		alys.system.steed = "Actor.Charger";
		game.actors.push(wat, alys, charger, actor("Wolf", { folder: { name: "Beasts" } }), actor("Rival", { type: "npcKnight" }), actor("Gate", { type: "structure" }),
			actor("Court", { type: "domain" }), actor("Dead", { system: { slain: true } }), knight("Fallen", { system: { slain: true } }),
			knight("Blank", { company: false, getFlag: (_scope, key) => key === "unchosen" }),
			actor("Dummy", { flags: { [SYSTEM_ID]: { practice: { role: "foe", of: "gm" } } }, getFlag: (scope, key) => (key === "practice" ? { role: "foe", of: "gm" } : undefined) }));
		await newBattlefield();
		expect(asked.template).toBe("battlefield");
		expect(asked.context.name).toBe("battlefield.name");
		expect(asked.context.company).toEqual([{ id: "Alys", name: "Alys", step: 0 }, { id: "Wat", name: "Wat", step: 1 }]);
		// Not the Company, their steeds, the Slain, a Domain, a blank Knight's page, nor anybody of the practice ground.
		expect(asked.context.sections).toHaveLength(1);
		expect(asked.context.sections[0].legend).toBe("battlefield.world");
		expect(asked.context.sections[0].rows.map(({ name, detail, checked }) => [name, detail, checked])).toEqual([["Gate", "", false], ["Rival", "", false], ["Wolf", "Beasts", false]]);
		// Closed without an answer, nothing is made.
		expect(CONFIG.Scene.documentClass.create).not.toHaveBeenCalled();
	});

	it("lists a compendium's own after the world's, by where each is filed, but for whoever is in the world already", async () => {
		game.actors.push(actor("Wyvern", { _stats: { compendiumSource: "Compendium.world.npcs.Actor.w1" } }));
		const folders = new Map([
			["f2", { name: "The Wyvern", ancestors: [{ name: "One" }, { name: "Myths" }] }]
		]);
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders,
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: vi.fn(async () => [
				{ _id: "w1", name: "Wyvern", type: "npc", folder: "f2" },
				{ _id: "w2", name: "Wyvern Cultist", type: "npc", folder: "f2" },
				{ _id: "t1", name: "A Table", type: "domain", folder: null }
			])
		};
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield();
		expect(npcs.getIndex).toHaveBeenCalledWith({ fields: ["folder", `flags.${SYSTEM_ID}.cast`] });
		expect(asked.context.sections.map(({ legend }) => legend)).toEqual(["battlefield.world", "NPCs"]);
		expect(asked.context.sections[1].rows.map(({ name, detail }) => [name, detail])).toEqual([["Wyvern Cultist", "Myths \u203a One \u203a The Wyvern"]]);
	});

	it("knows whoever is in the world though the compendium was filled again or the Toolkit made them, and lists the Slain's entry anew", async () => {
		const cast = (myth, from) => ({ [SYSTEM_ID]: { cast: { myth, from } } });
		const flagged = (id, flags, more = {}) => actor(id, { getFlag: (scope, key) => flags[scope]?.[key], ...more });
		game.actors.push(
			// Made by the Toolkit, renamed since, and with no compendium behind them.
			flagged("Old Tom", cast("11", "Cultist")),
			// Brought in before the compendium's ids changed.
			actor("Boar", { _stats: { compendiumSource: "Compendium.world.npcs.Actor.before" } }),
			flagged("Ogre", cast("12", "Ogre"), { system: { slain: true } })
		);
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [
				{ _id: "c1", name: "Cultist", type: "npc", folder: null, flags: cast("11", "Cultist") },
				// Another Cast's of the same name is somebody else.
				{ _id: "c2", name: "Cultist", type: "npc", folder: null, flags: cast("13", "Cultist") },
				{ _id: "b1", name: "Boar", type: "npc", folder: null },
				{ _id: "o1", name: "Ogre", type: "npc", folder: null, flags: cast("12", "Ogre") }
			]
		};
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield();
		expect(asked.context.sections.map(({ legend, rows }) => [legend, rows.map(({ name, id }) => id ?? name)])).toEqual([
			["battlefield.world", ["Boar", "Old Tom"]],
			["NPCs", ["c2", "o1"]]
		]);
	});

	it("still lists the kind of beast a Knight rides, a follower is or the practice ground holds, and brings in another to face", async () => {
		const from = (id) => ({ _stats: { compendiumSource: `Compendium.world.beasts.Actor.${id}` } });
		const practice = (_scope, key) => (key === "practice" ? { role: "foe", of: "gm" } : undefined);
		game.actors.push(
			knight("Alys", { system: { steed: "Actor.Griffin" } }),
			actor("Griffin", from("g1")),
			actor("Hound", { ally: true, ...from("h1") }),
			actor("Boar", { flags: { [SYSTEM_ID]: { practice: { role: "foe", of: "gm" } } }, getFlag: practice, ...from("b1") })
		);
		const sources = { g1: "Griffin", h1: "Hound", b1: "Boar" };
		const beasts = {
			collection: "world.beasts",
			title: "Beasts",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.beasts.Actor.${id}`,
			getIndex: async () => Object.entries(sources).map(([_id, name]) => ({ _id, name, type: "npc", folder: null })),
			getDocument: async (id) => ({ uuid: `Compendium.world.beasts.Actor.${id}`, data: { id: "Another", name: sources[id], type: "npc" }, getFlag: () => undefined })
		};
		game.packs.get = (id) => (id === "world.beasts" ? beasts : null);
		answer = tick({ Griffin: 1 }, { steeds: false });
		await newBattlefield();
		expect(asked.context.sections.map(({ legend, rows }) => [legend, rows.map(({ name }) => name)])).toEqual([
			["battlefield.world", ["Hound"]],
			["Beasts", ["Boar", "Griffin", "Hound"]]
		]);
		// Another of its kind is made: the Knight's own steed isn't stood among the foes.
		expect(Actor.implementation.create).toHaveBeenCalledOnce();
		expect(game.actors.at(-1).name).toBe("Griffin");
		expect(scene.tokens.find(({ x }) => x > PAGE.width / 2)).toBeDefined();
	});

	it("opened from a Cast, lists that Cast first, with whoever of it the world has ticked, and takes the Myth's name", async () => {
		const wyvern = actor("Wyvern");
		game.actors.push(wyvern, actor("Wolf"));
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [
				{ _id: "c1", name: "Cultist", type: "npc", folder: null, flags: { [SYSTEM_ID]: { cast: { myth: "11", from: "Cultist" } } } },
				{ _id: "o1", name: "Ogre", type: "npc", folder: null, flags: { [SYSTEM_ID]: { cast: { myth: "12", from: "Ogre" } } } }
			]
		};
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield({ name: "The Wyvern", cast: { key: "11", name: "The Wyvern", actors: [wyvern] } });
		expect(asked.context.name).toBe("The Wyvern");
		expect(asked.context.sections.map(({ legend, rows }) => [legend, rows.map(({ name, checked }) => [name, Boolean(checked)])])).toEqual([
			["battlefield.castOf:The Wyvern", [["Cultist", false], ["Wyvern", true]]],
			["battlefield.world", [["Wolf", false]]],
			["NPCs", [["Ogre", false]]]
		]);
	});

	it("wants somebody ticked", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = { name: "The Ford", go: true };
		expect(await newBattlefield()).toBeNull();
		expect(warn).toHaveBeenCalledWith("battlefield.nobody");
		expect(CONFIG.Scene.documentClass.create).not.toHaveBeenCalled();
	});

	it("is the Referee's alone", async () => {
		game.user.isGM = false;
		expect(await newBattlefield()).toBeNull();
		expect(asked).toBeNull();
	});
});

describe("setting a Battlefield out", () => {
	it("makes the page, the Company down its left and their foes down its right, and a Combat with all of them", async () => {
		game.actors.push(knight("Alys"), knight("Bors"), actor("Wolf"));
		answer = tick({ Wolf: 1 }, { name: "The Ford" });
		const made = await newBattlefield();
		expect(made).toBe(scene);
		expect(scene).toMatchObject({
			name: "The Ford",
			folder: "bf-folder",
			grid: { type: 0, size: PAGE.grid },
			width: PAGE.width,
			flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } }
		});
		// Kept in a folder of their own, made the first time and found by its mark after.
		expect(game.folders).toHaveLength(1);
		expect(game.folders[0]).toMatchObject({ name: "battlefield.folder", type: "Scene", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FOLDER_FLAG]: true } } });

		const at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(Object.keys(at).sort()).toEqual(["Alys", "Bors", "Wolf"]);
		// Each Token's corner, half a space up and left of where its middle stands.
		expect(at.Alys.x).toBe(PAGE.companyFront - PAGE.grid / 2);
		expect(at.Bors.x).toBe(at.Alys.x);
		expect(at.Bors.y - at.Alys.y).toBe(PAGE.step);
		expect(at.Wolf.x).toBe(PAGE.foeFront - PAGE.grid / 2);
		// Made in the Scene, as a Token dragged onto it is.
		expect(game.actors[0].getTokenDocument).toHaveBeenCalledWith({}, { parent: scene });

		expect(CONFIG.Combat.documentClass.create).toHaveBeenCalledWith({ scene: "field", active: true });
		const joined = combat.createEmbeddedDocuments.mock.calls[0][1];
		expect(joined.map(({ actorId }) => actorId).sort()).toEqual(["Alys", "Bors", "Wolf"]);
		// Each Combatant is its own Token's, in whatever order the Tokens came back.
		for (const { tokenId, actorId, sceneId } of joined) {
			expect(scene.tokens.find(({ id }) => id === tokenId).actorId).toBe(actorId);
			expect(sceneId).toBe("field");
		}
		expect(scene.activate).toHaveBeenCalledOnce();

		// A second Battlefield goes in the same folder.
		await newBattlefield();
		expect(game.folders).toHaveLength(1);
	});

	it("stands only whoever of the Company stayed ticked", async () => {
		game.actors.push(knight("Alys"), knight("Bors"), actor("Wolf"));
		answer = (context) => ({ ...tick({ Wolf: 1 })(context), "who-Bors": false });
		await newBattlefield();
		expect(scene.tokens.map(({ name }) => name).sort()).toEqual(["Alys", "Wolf"]);
	});

	it("brings several of one foe as Tokens of their own, numbered", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 3 });
		await newBattlefield();
		const wolves = scene.tokens.filter(({ actorId }) => actorId === "Wolf");
		expect(wolves.map(({ name }) => name).sort()).toEqual(["Wolf 1", "Wolf 2", "Wolf 3"]);
		expect(wolves.every(({ actorLink }) => actorLink === false)).toBe(true);
		expect(new Set(wolves.map(({ y }) => y)).size).toBe(3);
		// One alone keeps the Token it has: its name, and its link if it has one.
		expect(scene.tokens.find(({ actorId }) => actorId === "Alys")).toMatchObject({ name: "Alys", actorLink: true });
		expect(combat.createEmbeddedDocuments.mock.calls[0][1]).toHaveLength(4);
	});

	it("hides the foes to start where that is ticked, in the tracker too, and never the Company", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 2 }, { hidden: true });
		await newBattlefield();
		expect(scene.tokens.filter(({ hidden }) => hidden).map(({ actorId }) => actorId)).toEqual(["Wolf", "Wolf"]);
		const joined = combat.createEmbeddedDocuments.mock.calls[0][1];
		expect(joined.filter(({ hidden }) => hidden).map(({ actorId }) => actorId)).toEqual(["Wolf", "Wolf"]);
		expect(joined.find(({ actorId }) => actorId === "Alys").hidden).toBe(false);
	});

	it("stands each rider's steed behind them, out of the turn order, unless told not to", async () => {
		const alys = knight("Alys", { system: { steed: "Actor.Charger" } });
		game.actors.push(alys, actor("Charger"), actor("Nag", { system: { slain: true } }), knight("Bors", { system: { steed: "Actor.Nag" } }), actor("Wolf"));
		answer = tick({ Wolf: 1 });
		await newBattlefield();
		const at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		// A steed that lives stands a step behind; one that is Slain stays off the page.
		expect(Object.keys(at).sort()).toEqual(["Alys", "Bors", "Charger", "Wolf"]);
		expect(at.Charger).toEqual({ x: at.Alys.x - PAGE.step, y: at.Alys.y });
		expect(combat.createEmbeddedDocuments.mock.calls[0][1].map(({ actorId }) => actorId).sort()).toEqual(["Alys", "Bors", "Wolf"]);

		answer = tick({ Wolf: 1 }, { steeds: false });
		await newBattlefield();
		expect(scene.tokens.map(({ name }) => name).sort()).toEqual(["Alys", "Bors", "Wolf"]);
	});

	it("stands a Squire on the row under their Knight, and alone if their Knight stays behind", async () => {
		game.actors.push(knight("Alys"), knight("Wat", { system: { isSquire: true, serves: "Actor.Alys" } }));
		answer = tick();
		await newBattlefield();
		let at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(at.Wat).toEqual({ x: at.Alys.x - PAGE.step, y: at.Alys.y + PAGE.step });

		answer = (context) => ({ ...tick()(context), "who-Alys": false });
		await newBattlefield();
		at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(at).toEqual({ Wat: { x: PAGE.companyFront - PAGE.grid / 2, y: (PAGE.top + PAGE.bottom) / 2 - PAGE.grid / 2 } });
	});

	it("stands anybody on the Company's side with the Company, though ticked among the foes", async () => {
		game.actors.push(knight("Alys"), actor("Hound", { ally: true }), actor("Wolf"));
		answer = tick({ Hound: 1, Wolf: 1 });
		await newBattlefield();
		const at = Object.fromEntries(scene.tokens.map(({ name, x }) => [name, x]));
		expect(at.Hound).toBe(at.Alys);
		expect(at.Wolf).toBeGreaterThan(at.Hound);
	});

	it("brings several of one on the Company's side too, numbered, and never hidden", async () => {
		game.actors.push(knight("Alys"), actor("Hound", { ally: true }), actor("Wolf"));
		answer = tick({ Hound: 3, Wolf: 1 }, { hidden: true });
		await newBattlefield();
		const hounds = scene.tokens.filter(({ actorId }) => actorId === "Hound");
		expect(hounds.map(({ name }) => name).sort()).toEqual(["Hound 1", "Hound 2", "Hound 3"]);
		expect(hounds.every(({ actorLink, hidden }) => actorLink === false && !hidden)).toBe(true);
		expect(new Set(hounds.map(({ y }) => y)).size).toBe(3);
		expect(hounds.every(({ x }) => x < PAGE.width / 2)).toBe(true);
		expect(combat.createEmbeddedDocuments.mock.calls[0][1]).toHaveLength(5);
	});

	it("brings one of a compendium into the world to fight, filed with its Cast, and whoever was brought in before as they are", async () => {
		const source = {
			uuid: "Compendium.world.npcs.Actor.c1",
			data: { name: "Cultist", type: "npc" },
			getFlag: (_scope, key) => (key === "cast" ? { myth: "11", from: "Cultist" } : undefined)
		};
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map([["f1", { name: "The Wyvern", ancestors: [] }]]),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [{ _id: "c1", name: "Cultist", type: "npc", folder: "f1" }],
			getDocument: vi.fn(async () => source)
		};
		game.packs.get = (id) => (id === "world.npcs" || id === "world.world.npcs" ? npcs : null);
		game.actors.push(knight("Alys"));
		answer = tick({ Cultist: 2 });
		await newBattlefield();
		expect(npcs.getDocument).toHaveBeenCalledWith("c1");
		expect(castFolder).toHaveBeenCalledWith("11", "The Wyvern");
		expect(Actor.implementation.create).toHaveBeenCalledWith({ name: "Cultist", type: "npc", folder: "folder-11", _stats: { compendiumSource: "Compendium.world.npcs.Actor.c1" } });
		expect(scene.tokens.filter(({ actorId }) => actorId === "Cultist").map(({ name }) => name).sort()).toEqual(["Cultist 1", "Cultist 2"]);

		// Next time they are the world's, listed once, and nobody is made twice.
		await newBattlefield();
		expect(asked.context.sections.map(({ legend, rows }) => [legend, rows.map(({ name }) => name)])).toEqual([["battlefield.world", ["Cultist"]]]);
		expect(Actor.implementation.create).toHaveBeenCalledOnce();
	});

	it("set out ahead, waits in the Scenes list: nobody is taken there, and the fight in hand elsewhere stays the one in hand", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 1 }, { go: false, unready: true });
		await newBattlefield();
		expect(scene.activate).not.toHaveBeenCalled();
		expect(CONFIG.Combat.documentClass.create).toHaveBeenCalledWith({ scene: "field", active: false });
		expect(ui.notifications.info).toHaveBeenCalledWith(`battlefield.waiting:${scene.name}`);
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].unready).toBe(true);
	});

	it("made from one Battlefield, a second goes back to wherever the first would", async () => {
		game.actors.push(knight("Alys"));
		game.scenes.active = { id: "other-field", getFlag: (_scope, key) => (key === BATTLEFIELD_FLAG ? { from: "realm", unready: false } : undefined) };
		answer = tick();
		await newBattlefield();
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
	});

	it("made with no Scene active, has nowhere to go back to", async () => {
		game.actors.push(knight("Alys"));
		game.scenes.active = null;
		answer = tick();
		await newBattlefield();
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBeNull();
	});
});

describe("putting a Battlefield away", () => {
	const field = (more = {}) => sceneFrom({ name: "The Ford", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } }, ...more });

	it("asks first, takes everybody back to the Scene they came from, and deletes the page", async () => {
		const page = field();
		page.active = true;
		expect(await putAwayBattlefield(page)).toBe(true);
		expect(confirmDelete).toHaveBeenCalledOnce();
		expect(confirmDelete.mock.calls[0][0].message).toEqual(["battlefield.putAway.ask:The Ford", "battlefield.putAway.back:The Realm"]);
		expect(realm.activate).toHaveBeenCalledOnce();
		expect(page.delete).toHaveBeenCalledOnce();
		// Back first: the page is gone only once everybody has somewhere to be.
		expect(realm.activate.mock.invocationCallOrder[0]).toBeLessThan(page.delete.mock.invocationCallOrder[0]);
	});

	it("leaves everything as it is on a no", async () => {
		confirmDelete.mockResolvedValueOnce(false);
		const page = field();
		page.active = true;
		expect(await putAwayBattlefield(page)).toBe(false);
		expect(realm.activate).not.toHaveBeenCalled();
		expect(page.delete).not.toHaveBeenCalled();
	});

	it("moves nobody from a page the players were never taken to, only the Referee looking at it", async () => {
		const page = field();
		page.isView = true;
		await putAwayBattlefield(page);
		expect(confirmDelete.mock.calls[0][0].message).toEqual(["battlefield.putAway.ask:The Ford"]);
		expect(realm.activate).not.toHaveBeenCalled();
		expect(realm.view).toHaveBeenCalledOnce();
		expect(page.delete).toHaveBeenCalledOnce();
	});

	it("is never asked of any other Scene, nor by a player", async () => {
		expect(await putAwayBattlefield(sceneFrom({ name: "A Map" }))).toBe(false);
		game.user.isGM = false;
		expect(await putAwayBattlefield(field())).toBe(false);
		expect(confirmDelete).not.toHaveBeenCalled();
	});

	it("names nobody's markup as its own", async () => {
		await putAwayBattlefield(field({ name: "<b>Ford</b>" }));
		expect(confirmDelete.mock.calls[0][0].message[0]).toBe("battlefield.putAway.ask:&lt;b&gt;Ford&lt;/b&gt;");
	});
});

describe("a Battlefield's hooks", () => {
	const hooks = {};
	beforeEach(() => {
		for (const key of Object.keys(hooks)) delete hooks[key];
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerBattlefield();
	});
	const field = (more = {}) => sceneFrom({ name: "The Ford", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: null, unready: false } } }, ...more });

	it("adds its button to the Combat tracker, which opens the window", async () => {
		hooks.renderCombatTracker({}, "tracker");
		expect(addTrackerButton).toHaveBeenCalledWith("tracker", expect.objectContaining({ icon: "fa-solid fa-scroll", label: "battlefield.button" }));
		await addTrackerButton.mock.calls[0][1].onClick();
		expect(asked.template).toBe("battlefield");
	});

	it("offers to put the page away once its fight is ended, to the Referee who ended it", async () => {
		const page = field();
		hooks.deleteCombat({ scene: page }, {}, "someone-else");
		hooks.deleteCombat({ scene: sceneFrom({ name: "A Map" }) }, {}, "gm");
		hooks.deleteCombat({ scene: null }, {}, "gm");
		expect(confirmDelete).not.toHaveBeenCalled();
		hooks.deleteCombat({ scene: page }, {}, "gm");
		await vi.waitFor(() => expect(page.delete).toHaveBeenCalledOnce());
	});

	it("remembers the Scene everybody is leaving as it is activated", () => {
		const changes = { active: true };
		hooks.preUpdateScene(field(), changes);
		expect(changes.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
		// Not for any other change, nor any other Scene.
		for (const [target, change] of [[field(), { name: "x" }], [sceneFrom({ name: "A Map" }), { active: true }]]) {
			rememberWhence(target, change);
			expect(change.flags).toBeUndefined();
		}
		game.scenes.active = field({ id: "other" });
		const again = { active: true };
		rememberWhence(field(), again);
		expect(again.flags).toBeUndefined();
		// From another Battlefield, it is wherever that one would go back to.
		game.scenes.active = field({ id: "other", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } } });
		const onward = { active: true };
		rememberWhence(field(), onward);
		expect(onward.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
	});

	it("makes a fight set out ahead the one in hand once everybody is taken there", () => {
		const page = field();
		const waiting = { scene: { id: "field" }, active: false, activate: vi.fn(async () => {}) };
		const elsewhere = { scene: { id: "realm" }, active: false, activate: vi.fn(async () => {}) };
		game.combats.push(elsewhere, waiting);
		hooks.updateScene(page, { active: true }, {}, "someone-else");
		hooks.updateScene(page, { name: "x" }, {}, "gm");
		expect(waiting.activate).not.toHaveBeenCalled();
		hooks.updateScene(page, { active: true }, {}, "gm");
		expect(waiting.activate).toHaveBeenCalledOnce();
		expect(elsewhere.activate).not.toHaveBeenCalled();
	});

	it("takes the stroke and the shadow off the words on a Battlefield, and no other Drawing's", () => {
		const drawing = (marked) => ({
			text: { style: { dropShadow: true, strokeThickness: 3 } },
			document: { getFlag: (scope, key) => (marked && scope === SYSTEM_ID && key === BATTLEFIELD_FLAG ? true : undefined) }
		});
		const title = drawing(true);
		hooks.refreshDrawing(title);
		expect(title.text.style).toEqual({ dropShadow: false, strokeThickness: 0 });
		const other = drawing(false);
		plainInk(other);
		expect(other.text.style).toEqual({ dropShadow: true, strokeThickness: 3 });
		// A Drawing with no words has nothing to change.
		expect(() => plainInk({ text: null, document: title.document })).not.toThrow();
	});
});

describe("the window's search", () => {
	/** The real one, which the rest of these tests do without. */
	let shared;
	beforeEach(async () => {
		shared = await vi.importActual("../../module/apps/ui.js");
		vi.mocked(wireSearchBox).mockImplementation(shared.wireSearchBox);
	});

	/** A row of the lists, as far as the search looks at one. */
	const row = (search, checked) => ({ hidden: false, dataset: { search }, querySelector: () => ({ checked }) });

	/** The window with one list of rows in it, and what typing in its search does. */
	function searched(rows) {
		const section = { hidden: false, querySelector: () => rows.find(({ hidden }) => !hidden) ?? null };
		const none = { hidden: true };
		const listeners = {};
		const box = { value: "", addEventListener: (name, fn) => { listeners[name] = fn; } };
		const lists = {
			querySelectorAll: (selector) => (selector === "[data-search]" ? rows : [section]),
			querySelector: () => none
		};
		wireFoeSearch({ querySelector: (selector) => (selector.includes("search") ? box : lists) });
		return { section, none, type: (words) => { box.value = words; listeners.input(); } };
	}

	it("never hides whoever is ticked, nor says nobody was found while one of them shows", () => {
		const rows = [row("wolf", true), row("bear", false)];
		const { section, none, type } = searched(rows);
		type("griffin");
		expect(rows.map(({ hidden }) => hidden)).toEqual([false, true]);
		expect(section.hidden).toBe(false);
		expect(none.hidden).toBe(true);
	});

	it("hides everybody it doesn't find where nobody is ticked, and says so", () => {
		const rows = [row("wolf", false), row("bear", false)];
		const { section, none, type } = searched(rows);
		type("griffin");
		expect(rows.every(({ hidden }) => hidden)).toBe(true);
		expect(section.hidden).toBe(true);
		expect(none.hidden).toBe(false);
	});

	it("does nothing in a window without one", () => {
		expect(() => wireFoeSearch(null)).not.toThrow();
		expect(() => wireFoeSearch({ querySelector: () => null })).not.toThrow();
	});
});
